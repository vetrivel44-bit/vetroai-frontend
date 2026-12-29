"use strict";

const { Readable } = require("stream");
const { config } = require("../config/env");
const logger = require("../utils/logger");
const { startTimeout } = require("../utils/withTimeout");

const ENDPOINT = "https://api.sarvam.ai/text-to-speech/stream";
const MAX_CHARS = 3500;
const SUPPORTED = new Set(["bn", "en", "gu", "hi", "kn", "ml", "mr", "od", "or", "pa", "ta", "te"]);
const LANGUAGE_CODE = {
  bn: "bn-IN", en: "en-IN", gu: "gu-IN", hi: "hi-IN", kn: "kn-IN",
  ml: "ml-IN", mr: "mr-IN", od: "od-IN", or: "od-IN", pa: "pa-IN",
  ta: "ta-IN", te: "te-IN",
};
const PERSONAS = {
  bn: "arnab_bn_conversation",
  en: "simran_en_conversation",
  gu: "bhavik_gu_conversation",
  hi: "roopa_hi_conversational",
  kn: "chaitra_kn_conversation",
  ml: "anagha_ml_companion",
  mr: "ishita_mr_conversational",
  od: "rashmita_or_companion",
  pa: "anand_pa_conversation",
  ta: "nila_ta_customer",
  te: "kavitha_te_conversation",
};
const FORMATS = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  flac: "audio/flac",
  opus: "audio/opus",
};

class SpeechError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "SpeechError";
    this.status = status;
  }
}

function available() {
  return Boolean(String(config.sarvamApiKey || "").trim());
}

function supportsLanguage(languageCode = "") {
  const lang = String(languageCode || "").toLowerCase().split(/[-_]/)[0];
  return SUPPORTED.has(lang);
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

function expressiveSettings(text, languageCode) {
  const clean = String(text || "");
  const excited = /!{1,}|(?:\b(?:amazing|awesome|excited|fantastic|great|wonderful|woohoo)\b)/i.test(clean);
  const caring = /(?:\b(?:sorry|understand|care|here for you|take your time|it's okay|you can)\b)/i.test(clean);
  const question = /\?$/.test(clean.trim());
  const lang = String(languageCode || "").toLowerCase().split(/[-_]/)[0];
  return {
    speaker: config.sarvamTtsVoice || PERSONAS[lang] || PERSONAS.en,
    pace: excited ? 1.08 : caring ? 0.94 : question ? 0.98 : 1.02,
    pitch: excited ? 0.05 : caring ? -0.03 : question ? 0.02 : 0,
    loudness: excited ? 1.08 : caring ? 0.98 : 1,
    temperature: excited ? 0.78 : caring ? 0.68 : 0.72,
  };
}

async function requestSpeech({ text, rate, languageCode }) {
  const input = String(text ?? "").trim();
  if (!input) throw new SpeechError(400, "Nothing to speak.");
  if (!available()) throw new SpeechError(503, "Sarvam voice isn't configured.");
  const format = String(config.sarvamTtsFormat || "mp3").toLowerCase();
  const outputFormat = FORMATS[format] ? format : "mp3";
  const settings = expressiveSettings(input, languageCode);
  const requestedPace = paceFor(rate);
  const pace = requestedPace === 1 ? settings.pace : Math.min(2, Math.max(0.5, settings.pace * requestedPace));
  const body = {
    text: input.slice(0, MAX_CHARS),
    language_code: languageFor(languageCode),
    model: config.sarvamTtsModel || "bulbul:v4-flash",
    speaker: settings.speaker,
    output_audio_codec: outputFormat,
    speech_sample_rate: outputFormat === "opus" ? 24000 : 22050,
    output_audio_bitrate: "128k",
    pace,
    pitch: settings.pitch,
    loudness: settings.loudness,
    temperature: settings.temperature,
    enable_preprocessing: true,
  };
  const wait = startTimeout(Number(config.sarvamTtsStartTimeoutMs) || 15000);
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": String(config.sarvamApiKey).trim(),
      },
      body: JSON.stringify(body),
      signal: wait.signal,
    });
  } catch (err) {
    logger.warn("tts.sarvam.failed", { error: err?.message });
    throw new SpeechError(502, `Sarvam voice couldn't be reached: ${err?.message || "network error"}`);
  } finally {
    wait.started();
  }
  if (!res.ok) {
    const detail = typeof res.text === "function" ? (await res.text().catch(() => "")).slice(0, 200) : "";
    logger.warn("tts.sarvam.status", { status: res.status, detail });
    if (res.status === 429) throw new SpeechError(429, "Voice is busy right now. Try again in a moment.");
    throw new SpeechError(502, `Sarvam voice returned ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  return { res, body };
}

async function streamSpeech({ text, rate, languageCode }, res) {
  const { res: upstream, body } = await requestSpeech({ text, rate, languageCode });
  const contentType = String(upstream.headers?.get?.("content-type") || "").startsWith("audio/")
    ? upstream.headers.get("content-type")
    : FORMATS[body.output_audio_codec];
  res.status(200);
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-TTS-Provider", "sarvam");
  res.setHeader("X-TTS-Model", body.model);
  res.setHeader("X-TTS-Voice", body.speaker);
  res.setHeader("X-TTS-Honors-Rate", "true");
  res.flushHeaders?.();
  if (!upstream.body) {
    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (!buffer.length) throw new SpeechError(502, "Sarvam voice returned no audio.");
    res.end(buffer);
    return;
  }
  const audio = Readable.fromWeb(upstream.body);
  audio.on("error", (err) => {
    logger.warn("tts.sarvam.streamError", { error: err?.message });
    try { res.end(); } catch { /* client went away */ }
  });
  audio.pipe(res);
}

module.exports = {
  available,
  supportsLanguage,
  languageFor,
  paceFor,
  expressiveSettings,
  streamSpeech,
  SpeechError,
  MAX_CHARS,
};
