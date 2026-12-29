"use strict";

const WebSocket = require("ws");
const { Readable } = require("stream");
const { config } = require("../config/env");
const logger = require("../utils/logger");
const { startTimeout } = require("../utils/withTimeout");

const SARVAM_WS = "wss://api.sarvam.ai/text-to-speech/ws";
const SARVAM_HTTP = "https://api.sarvam.ai/text-to-speech/stream";
const MAX_HTTP_CHARS = 3500;
const SUPPORTED = new Set(["bn", "en", "gu", "hi", "kn", "ml", "mr", "od", "or", "pa", "ta", "te"]);
const LANGUAGE_CODE = {
  bn: "bn-IN", en: "en-IN", gu: "gu-IN", hi: "hi-IN", kn: "kn-IN",
  ml: "ml-IN", mr: "mr-IN", od: "od-IN", or: "od-IN", pa: "pa-IN",
  ta: "ta-IN", te: "te-IN",
};
const PERSONAS = {
  bn: "arnab_bn_conversation", en: "simran_en_conversation",
  gu: "bhavik_gu_conversation", hi: "roopa_hi_conversational",
  kn: "chaitra_kn_conversation", ml: "anagha_ml_companion",
  mr: "ishita_mr_conversational", od: "rashmita_or_companion",
  pa: "anand_pa_conversation", ta: "nila_ta_customer",
  te: "kavitha_te_conversation",
};

function available() {
  return Boolean(String(config.sarvamApiKey || "").trim());
}

function supportsLanguage(languageCode = "") {
  return SUPPORTED.has(String(languageCode || "").toLowerCase().split(/[-_]/)[0]);
}

function languageFor(languageCode = "") {
  const lang = String(languageCode || "").toLowerCase().split(/[-_]/)[0];
  return LANGUAGE_CODE[lang] || "en-IN";
}

function paceFor(rate) {
  const match = /^([+-]\d{1,2})%$/.exec(String(rate || ""));
  const factor = match ? 1 + Number(match[1]) / 100 : 1;
  return Math.min(2, Math.max(0.5, Math.round(factor * 100) / 100));
}

function expressiveSettings(text = "", languageCode = "en") {
  const settings = conversationalSettings(text);
  return {
    ...settings,
    speaker: config.sarvamTtsVoice || PERSONAS[String(languageCode).split(/[-_]/)[0]] || PERSONAS.en,
  };
}

async function streamSpeech({ text, rate, languageCode }, res) {
  const input = String(text || "").trim();
  if (!input) throw new Error("Nothing to speak.");
  const settings = expressiveSettings(input, languageCode);
  const pace = Math.min(2, Math.max(0.5, paceFor(rate) * settings.pace));
  const body = {
    text: input.slice(0, MAX_HTTP_CHARS),
    language_code: languageFor(languageCode),
    model: config.sarvamTtsModel || "bulbul:v4-flash",
    speaker: settings.speaker,
    output_audio_codec: "mp3",
    speech_sample_rate: 22050,
    output_audio_bitrate: "128k",
    pace,
    pitch: settings.pitch,
    loudness: settings.loudness,
    temperature: settings.temperature,
    enable_preprocessing: true,
  };
  const wait = startTimeout(Number(config.sarvamTtsStartTimeoutMs) || 15000);
  let upstream;
  try {
    upstream = await fetch(SARVAM_HTTP, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": String(config.sarvamApiKey).trim(),
      },
      body: JSON.stringify(body),
      signal: wait.signal,
    });
  } finally {
    wait.started();
  }
  if (!upstream.ok) throw new Error(`Sarvam voice returned ${upstream.status}`);
  res.status(200);
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-TTS-Provider", "sarvam");
  res.setHeader("X-TTS-Model", body.model);
  res.setHeader("X-TTS-Voice", body.speaker);
  res.setHeader("X-TTS-Honors-Rate", "true");
  res.flushHeaders?.();
  if (!upstream.body) {
    res.end(Buffer.from(await upstream.arrayBuffer()));
    return;
  }
  Readable.fromWeb(upstream.body).pipe(res);
}

function conversationalSettings(text = "") {
  const clean = String(text);
  const excited = /!|(?:\b(?:wow|yay|amazing|awesome|wonderful|fantastic|congrats|congratulations|love this|so happy|so glad|can't wait|lets go|let's go)\b)|(?:ஆஹா|அருமை|வாவ்|சூப்பர்|வா|वाह|बढ़िया|मज़ा|खुश|शानदार|बहुत अच्छा)/i.test(clean);
  const playful = /(?:\b(?:haha|hehe|lol|kidding|funny|teasing)\b)|(?:சிரி|மஜா|हँस|मजाक)/i.test(clean);
  const sad = /(?:\b(?:sorry|oh no|that's hard|that's tough|that's awful|i'm sad|so sad|condolence|miss you|i'm here)\b)|(?:சோகம்|வருத்தம்|பாவம்|दुख|अफ़सोस|माफ़|दुखी)/i.test(clean);
  const warm = /(?:\b(?:take your time|it's okay|i get it|that makes sense|proud of you|i understand)\b)|(?:ஆறுதல்|பரவாயில்லை|चिंता मत|कोई बात नहीं)/i.test(clean);
  const question = /\?\s*$/.test(clean.trim());
  if (excited) return { pace: 1.12, pitch: 0.08, loudness: 1.12, temperature: 0.86 };
  if (playful) return { pace: 1.08, pitch: 0.06, loudness: 1.06, temperature: 0.84 };
  if (sad) return { pace: 0.92, pitch: -0.07, loudness: 0.9, temperature: 0.7 };
  if (warm) return { pace: 0.98, pitch: -0.02, loudness: 0.98, temperature: 0.76 };
  if (question) return { pace: 1.04, pitch: 0.05, loudness: 1.02, temperature: 0.8 };
  // A friend on the phone, not a flat news reader.
  return { pace: 1.05, pitch: 0.03, loudness: 1.03, temperature: 0.8 };
}

function attachRealtimeTts(server) {
  const wss = new WebSocket.Server({ noServer: true, maxPayload: 1024 * 1024 });
  server.on("upgrade", (request, socket, head) => {
    if (new URL(request.url, "http://localhost").pathname !== "/api/realtime-tts") return;
    wss.handleUpgrade(request, socket, head, (client) => wss.emit("connection", client, request));
  });

  wss.on("connection", (client) => {
    let upstream = null;
    let closed = false;
    let configured = false;
    let sentText = "";
    let upstreamReady = false;
    const pending = [];
    const upstreamSend = (payload) => {
      if (upstreamReady && upstream?.readyState === WebSocket.OPEN) {
        upstream.send(JSON.stringify(payload));
      } else {
        pending.push(payload);
      }
    };

    const send = (payload) => {
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(payload));
    };
    const close = () => {
      if (closed) return;
      closed = true;
      try { upstream?.close(); } catch { /* already closed */ }
      try { client.close(); } catch { /* already closed */ }
    };

    if (!available()) {
      send({ type: "error", data: { message: "Sarvam realtime voice isn't configured.", code: 503 } });
      close();
      return;
    }

    const model = encodeURIComponent(config.sarvamTtsModel || "bulbul:v4-flash");
    upstream = new WebSocket(`${SARVAM_WS}?model=${model}&send_completion_event=true`, {
      headers: { "Api-Subscription-Key": String(config.sarvamApiKey).trim() },
    });
    upstream.on("open", () => {
      upstreamReady = true;
      while (pending.length) upstream.send(JSON.stringify(pending.shift()));
      send({ type: "ready" });
    });
    upstream.on("message", (raw) => {
      if (closed) return;
      let message;
      try { message = JSON.parse(String(raw)); } catch { return; }
      if (message.type === "audio") send({ type: "audio", data: message.data });
      else if (message.type === "event" && message.data?.event_type === "final") send({ type: "final" });
      else if (message.type === "error") send({ type: "error", data: message.data });
    });
    upstream.on("error", (err) => {
      logger.warn("tts.sarvamRealtime.upstreamError", { error: err?.message });
      send({ type: "error", data: { message: "Sarvam realtime voice failed.", code: 502 } });
      close();
    });

    client.on("message", (raw) => {
      let message;
      try { message = JSON.parse(String(raw)); } catch { return; }
      if (closed) return;

      if (message.type === "config") {
        const lang = supportsLanguage(message.languageCode) ? message.languageCode : "en";
        const speaker = config.sarvamTtsVoice || PERSONAS[String(lang).split(/[-_]/)[0]] || PERSONAS.en;
        const settings = conversationalSettings(message.text || "");
        configured = true;
        upstreamSend({
          type: "config",
          data: {
            language_code: languageFor(lang),
            speaker,
            pace: settings.pace,
            pitch: settings.pitch,
            loudness: settings.loudness,
            temperature: settings.temperature,
            output_audio_codec: "mp3",
            output_audio_bitrate: "128k",
            speech_sample_rate: 22050,
            min_buffer_size: 30,
            max_chunk_length: 60,
            enable_preprocessing: true,
          },
        });
        return;
      }

      if (message.type === "text") {
        const text = String(message.text || "");
        if (!text) return;
        const delta = text.startsWith(sentText) ? text.slice(sentText.length) : text;
        sentText = text;
        if (!configured) {
          send({ type: "error", data: { message: "Realtime voice config is missing.", code: 400 } });
          return;
        }
        upstreamSend({ type: "text", data: { text: delta } });
        return;
      }

      if (message.type === "flush") upstreamSend({ type: "flush" });
      if (message.type === "end") close();
    });

    client.on("close", () => close());
  });

  return wss;
}

module.exports = {
  attachRealtimeTts,
  available,
  supportsLanguage,
  languageFor,
  conversationalSettings,
  paceFor,
  expressiveSettings,
  streamSpeech,
};
