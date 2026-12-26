"use strict";

// VetroAI's voice: Grok's voices (default), tts-1 or Voxtral, via AI Router.
//
// The reply text goes to POST {AIROUTER_BASE_URL}/audio/speech and the audio
// streams back chunk by chunk, so the browser plays on the first bytes.
//
// Voxtral has ONE natural voice (no voice parameter accepted), ignores speed,
// and can't produce AAC (opus/mp3/flac/wav only). When Voxtral is selected the
// service omits voice and speed; the frontend applies playback speed in-browser
// instead (signalled by the X-TTS-Honors-Rate: false header).

const { Readable } = require("stream");
const { config } = require("../config/env");
const logger = require("../utils/logger");
const { startTimeout } = require("../utils/withTimeout");

// Grok's voices, the ones offered in the app; each speaks every language.
const VOICES = ["eve", "ara", "una", "leo", "rex", "sal"];
const DEFAULT_VOICE = "eve";
// tts-1's voices (Voxtral has only one and rejects any voice parameter), each
// with the Grok voice nearest to it, for a pick saved by an older app.
const TTS1 = { nova: "eve", shimmer: "ara", alloy: "una", echo: "leo", fable: "sal", onyx: "rex" };
const isGrok = (m) => /grok-tts/i.test(m);
const FORMATS = { aac: "audio/aac", mp3: "audio/mpeg", opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac" };
const FORMAT = () => (FORMATS[String(config.airouterTtsFormat || "").toLowerCase()] ? String(config.airouterTtsFormat).toLowerCase() : "opus");
const isVoxtral = (m) => /voxtral/i.test(m);
// OpenAI's gpt-4o-mini-tts can be told how to speak (tts-1 and Voxtral
// can't, and get no such note). Read flat, a voice reply lost the feeling in
// its words; the voice picks the mood from the text itself.
const takesStyle = (m) => /gpt-4o[\w.-]*-tts/i.test(m);
const SPEAKING_STYLE = "Speak like a warm, friendly person talking to a close friend, not like a narrator. Let the feeling in the words come through in your voice: excited and bright for good news, soft and gentle for sad news, curious on questions, a real laugh in your voice when it's funny. Natural pace, with small pauses where there are commas and '...'.";
// tts-1 reads up to 4096 characters a request. Voice Mode speaks in clips far
// shorter than that; this only guards a direct call.
const MAX_CHARS = 4096;
// How long AI Router gets to answer with headers. Only the wait for the reply
// to start is timed: aborting a streamed body would cut the audio off.
const START_TIMEOUT_MS = () => config.airouterTtsStartTimeoutMs || 45000;

// The voices people already have saved in their browser (Edge's neural voices,
// Google's free voice, Sarvam's Premium ones) map to the closest tts-1 voice,
// so an old pick still speaks instead of falling silent.
const LEGACY = [
  [/^(?:en-US-Ava|google-|sarvam-(?:aparna|sanchita|ishita|priya))/i, "nova"],
  [/^(?:en-US-(?:Jenny|Aria|Emma|Michelle)|en-GB-(?:Sonia|Libby)|en-IN-Neerja|en-AU-Natasha)/i, "shimmer"],
  [/^(?:en-US-(?:Guy|Andrew|Brian|Steffan)|en-GB-(?:Ryan|Thomas)|en-IN-Prabhat|en-AU-William|sarvam-(?:dev|shubh|ratan))/i, "onyx"],
];

/** The voice to speak with, for a new id or one saved by an older build. */
function voiceFor(id, model = config.airouterTtsModel) {
  const wanted = String(id || "").trim();
  const older = TTS1[wanted] ? wanted : LEGACY.find(([pattern]) => pattern.test(wanted))?.[1];
  if (isGrok(model)) return VOICES.includes(wanted) ? wanted : TTS1[older] || DEFAULT_VOICE;
  return older || Object.keys(TTS1).find((voice) => TTS1[voice] === wanted) || "nova";
}

/** The format to ask `model` for: the server's, or one the model can make. */
function formatFor(model) {
  if (isGrok(model)) return FORMAT() === "wav" ? "wav" : "mp3";
  return isVoxtral(model) && FORMAT() === "aac" ? "opus" : FORMAT();
}

/** "a person speaks a little faster" as tts-1's speed: "+6%" → 1.06, within 0.25–4. */
function speedFor(rate, speed) {
  const match = /^([+-]\d{1,3})%$/.exec(String(rate || ""));
  const asked = Number(speed) > 0 ? Number(speed) : 1;
  const factor = (1 + (match ? Number(match[1]) / 100 : 0)) * asked;
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 0.01) return 1;
  return Math.min(4, Math.max(0.25, Math.round(factor * 100) / 100));
}

const available = () => Boolean(String(config.airouterApiKey || "").trim());

function apiKey() {
  return String(config.airouterApiKey || "").trim()
    .replace(/^["']|["']$/g, "")
    .replace(/^Bearer\s+/i, "")
    .trim();
}

function endpoint() {
  const base = String(config.airouterBaseUrl || "https://api.airouter.in/v1").replace(/\/+$/, "");
  return `${base}/audio/speech`;
}

class SpeechError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "SpeechError";
    this.status = status;
  }
}

/**
 * Ask AI Router for the audio and resolve with the upstream response still
 * unread, so the caller can stream it. Rejects with a SpeechError.
 */
async function requestSpeech({ text, voice, rate, speed, model: wantedModel, format, style }) {
  const input = String(text ?? "");
  if (!input.trim()) throw new SpeechError(400, "Nothing to speak.");
  if (!available()) throw new SpeechError(503, "Voice playback isn't set up on this server (AIROUTER_API_KEY).");

  // `model`, `format` and `style` are the audio overview's own (audioOverview.js).
  const model = wantedModel || config.airouterTtsModel;
  const voxtral = isVoxtral(model);
  const fmt = format || formatFor(model);
  const body = {
    model,
    input: input.slice(0, MAX_CHARS),
    response_format: fmt,
  };
  // Voxtral rejects tts-1's voices and a speed.
  if (takesStyle(model)) body.instructions = style || SPEAKING_STYLE;
  if (wantedModel) {
    // The audio overview names a voice its model really has, Voxtral's too.
    if (voice) body.voice = voice;
  } else if (!voxtral) {
    body.voice = voiceFor(voice, model);
    const pace = speedFor(rate, speed);
    if (pace !== 1) body.speed = pace;
  }

  const wait = startTimeout(START_TIMEOUT_MS());
  let res;
  try {
    res = await fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey()}` },
      body: JSON.stringify(body),
      signal: wait.signal,
    });
  } catch (err) {
    logger.warn("tts.airouter.failed", { error: err?.message });
    throw new SpeechError(502, `AI Router's voice couldn't be reached: ${err?.message || "network error"}`);
  } finally {
    // Headers (or failure) arrived: the body may now take as long as it needs.
    wait.started();
  }

  if (!res.ok) {
    const detail = typeof res.text === "function" ? (await res.text().catch(() => "")).slice(0, 200) : "";
    logger.warn("tts.airouter.status", { status: res.status, detail });
    if (res.status === 429) throw new SpeechError(429, "Voice is busy right now. Try again in a moment.");
    throw new SpeechError(502, `AI Router's voice returned ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  const usedVoice = voxtral ? "voxtral" : body.voice;
  const honorsRate = !voxtral;
  return { res, model: body.model, voice: usedVoice, honorsRate, format: fmt };
}

/** The whole clip as a Buffer (a direct call, or a player that can't stream). */
async function synthesize({ text, voice, rate, speed, model: wantedModel, format, style }) {
  const { res, model, voice: used, honorsRate, format: fmt } = await requestSpeech({ text, voice, rate, speed, model: wantedModel, format, style });
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 200) throw new SpeechError(502, "AI Router's voice returned no audio.");
  return { buffer, contentType: FORMATS[fmt], provider: "airouter", model, voice: `${model}/${used}`, honorsRate };
}

// Short lines voice mode says again and again ("Oh nice!", "One sec, let me
// check."). Making any clip takes about two seconds however short it is, and
// these are the first sound of a reply, so their audio is kept: said again,
// they play at once. Only in memory, and only complete clips.
const KEEP_MAX_CHARS = 60;
const KEEP_CLIPS = 400;
const KEEP_MAX_BYTES = 100 * 1024;
const kept = new Map();

function clipKey({ text, voice, rate, speed }) {
  const input = String(text ?? "").trim();
  if (!input || input.length > KEEP_MAX_CHARS) return null;
  return speechKey({ text: input, voice, rate, speed });
}

function speechKey({ text, voice, rate, speed }) {
  const model = config.airouterTtsModel;
  return JSON.stringify([model, formatFor(model), isVoxtral(model) ? "" : voiceFor(voice, model), isVoxtral(model) ? 1 : speedFor(rate, speed), String(text).trim()]);
}

const headersFor = ({ contentType, model, voice, honorsRate }) => ({
  "Content-Type": contentType,
  "Cache-Control": "no-store",
  "X-TTS-Provider": "airouter",
  "X-TTS-Model": model,
  "X-TTS-Voice": String(`${model}/${voice}`).slice(0, 80),
  "X-TTS-Honors-Rate": honorsRate ? "true" : "false",
});

// Clips being made before the app asks for them (services/voiceHead.js): the
// app's own request for the same words is given that one.
const PREPARED_MS = 30000;
const prepared = new Map();

/** Starts making the audio for `text` now. A failure is left to the app's own request. */
function prepareSpeech({ text, voice, rate, speed }) {
  const key = speechKey({ text, voice, rate, speed });
  if (!available() || !String(text || "").trim() || prepared.has(key) || kept.has(key)) return;
  const making = (async () => {
    const { res, model, voice: used, honorsRate, format } = await requestSpeech({ text, voice, rate, speed });
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 200) throw new SpeechError(502, "AI Router's voice returned no audio.");
    const clip = { buffer, headers: headersFor({ contentType: FORMATS[format], model, voice: used, honorsRate }) };
    keepClip(clipKey({ text, voice, rate, speed }), clip);
    return clip;
  })().catch((err) => { logger.info("tts.prepare.failed", { error: err?.message }); return null; });
  prepared.set(key, making);
  setTimeout(() => prepared.delete(key), PREPARED_MS).unref?.();
}

function keepClip(key, clip) {
  if (!key || clip.buffer.length < 200 || clip.buffer.length > KEEP_MAX_BYTES) return;
  kept.delete(key);
  kept.set(key, clip);
  if (kept.size > KEEP_CLIPS) kept.delete(kept.keys().next().value);
}

/**
 * Write the audio to an Express response as it arrives: no temp file, no
 * buffering of the whole clip, so playback starts on the first chunk.
 */
async function streamSpeech({ text, voice, rate, speed }, res) {
  const key = available() ? clipKey({ text, voice, rate, speed }) : null;
  // Kept from before, or being made already.
  const again = (key && kept.get(key)) || await prepared.get(speechKey({ text, voice, rate, speed }));
  if (again) {
    keepClip(key, again); // the most recently used are kept longest
    res.status(200);
    for (const [name, value] of Object.entries(again.headers)) res.setHeader(name, value);
    res.end(again.buffer);
    return;
  }
  const { res: upstream, model, voice: used, honorsRate } = await requestSpeech({ text, voice, rate, speed });
  const fmt = formatFor(model);
  const contentType = String(upstream.headers?.get?.("content-type") || "").startsWith("audio/")
    ? upstream.headers.get("content-type")
    : FORMATS[fmt];

  const headers = headersFor({ contentType, model, voice: used, honorsRate });
  res.status(200);
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.flushHeaders?.();

  if (!upstream.body) {
    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (!buffer.length) throw new SpeechError(502, "AI Router's voice returned no audio.");
    keepClip(key, { buffer, headers });
    res.end(buffer);
    return;
  }
  // Node's web streams read from AI Router's body straight through to the socket.
  const audio = Readable.fromWeb(upstream.body);
  audio.on("error", (err) => {
    logger.warn("tts.airouter.streamError", { error: err?.message });
    try { res.end(); } catch { /* the client went away */ }
  });
  if (key) {
    const chunks = [];
    audio.on("data", (chunk) => chunks.push(chunk));
    audio.on("end", () => keepClip(key, { buffer: Buffer.concat(chunks), headers }));
  }
  audio.pipe(res);
}

module.exports = {
  synthesize,
  streamSpeech,
  prepareSpeech,
  voiceFor,
  speedFor,
  available,
  SpeechError,
  VOICES,
  DEFAULT_VOICE,
  MAX_CHARS,
};
