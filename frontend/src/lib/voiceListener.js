// Voice mode's ears: one open microphone for the whole conversation.
//
// Voice mode used to listen through the browser's speech recognition, one
// phrase at a time: the mic was shut while VetroAI talked (so you couldn't
// cut in), every restart beeped on Android, Firefox and the desktop app had
// none, and it heard one language. Now the app keeps the microphone open,
// notices when you start and stop talking (an energy detector that learns the
// room's noise), keeps the half second before you started so first words
// aren't clipped, and hands each thing you say over as audio for the server
// to write down (POST /api/transcribe, Whisper, any language).
//
// While VetroAI is speaking it listens harder to be sure it's you and not
// its own voice from the speaker (the browser's echo cancellation removes
// most of that); voice mode turns VetroAI down when you start and decides
// once it knows what you said.

import { voiceConfig } from "./voiceConfig.js";

const FRAME_MS_HINT = 43;          // 2048 samples at 48 kHz
// The numbers live in voiceConfig.js.
const {
  prerollMs: PREROLL_MS, onsetMs: ONSET_MS, onsetWhileSpeakingMs: ONSET_MS_WHILE_SPEAKING, minSpeechMs: MIN_SPEECH_MS,
  maxUtteranceMs: MAX_UTTERANCE_MS, calibrateMs: CALIBRATE_MS, maxEarlyTries: MAX_EARLY_TRIES, maxEarlyMs: MAX_EARLY_MS,
} = voiceConfig;
// A pause this long ends what you said (was 750 ms: every turn waited for
// it before anything else could start)…
export const END_SILENCE_MS = voiceConfig.endOfSpeechMs;
// …or this long after only a word or two ("Um, so…"), was 1000 ms.
export const END_SILENCE_SHORT_MS = voiceConfig.endOfShortSpeechMs;
// This much quiet and what was said so far is already sent to be written
// down, while the rest of the pause is waited for. If they go on talking,
// that early try is dropped.
export const EARLY_PAUSE_MS = voiceConfig.earlyPauseMs;
// Talking this long, without stopping, over VetroAI: they're cutting in, so
// it stops at once, as ChatGPT's voice does, instead of carrying on (turned
// down) until they finish and what they said has been written down. Long
// enough that a cough, a click or a blip of its own voice doesn't stop it.
export const CUT_IN_MS = voiceConfig.cutInMs;
const TARGET_RATE = 16000;         // what Whisper works at

/** Loudness of a block of samples in dBFS (-100 for silence). */
export function levelDb(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
}

/**
 * The speech detector, fed one loudness reading per audio frame. Pure, so it
 * can be tested without a microphone.
 *
 * feed(db, { frameMs, assistantSpeaking }) returns one of:
 *   null      nothing changed
 *   "start"   speech began (the frames since the pre-roll belong to it)
 *   "end"     what was said is over; take the utterance
 *   "cancel"  it was too short to be speech; drop it
 *   "sustained" they've talked over VetroAI for CUT_IN_MS: once per utterance
 */
export function createVad({ onsetMs = ONSET_MS, onsetWhileSpeakingMs = ONSET_MS_WHILE_SPEAKING } = {}) {
  let noise = -60;
  let calibratingMs = CALIBRATE_MS;
  let quietest = 0;
  let speaking = false;
  let aboveMs = 0;
  let voicedMs = 0;
  let silentMs = 0;
  let lengthMs = 0;
  let sustained = false;
  let lastPauseMs = 0; // the silence waited for before the last "end"

  const threshold = (assistantSpeaking) => (assistantSpeaking
    ? Math.max(noise + voiceConfig.speechOverNoiseWhileSpeakingDb, voiceConfig.speechFloorWhileSpeakingDb)
    : Math.max(noise + voiceConfig.speechOverNoiseDb, voiceConfig.speechFloorDb));

  return {
    get speaking() { return speaking; },
    get noiseFloor() { return noise; },
    get lastPauseMs() { return lastPauseMs; },
    /** They've gone quiet, but not for long enough yet to be finished. */
    get pausing() { return speaking && silentMs >= EARLY_PAUSE_MS && voicedMs >= MIN_SPEECH_MS; },
    feed(db, { frameMs = FRAME_MS_HINT, assistantSpeaking = false } = {}) {
      // First, the room: the quietest moment of the first 300 ms is its
      // noise, so a fan or traffic isn't taken for someone talking.
      if (calibratingMs > 0) {
        quietest = Math.min(quietest, db);
        calibratingMs -= frameMs;
        if (calibratingMs <= 0) noise = Math.max(-80, Math.min(-30, quietest));
        return null;
      }
      const limit = threshold(assistantSpeaking);
      if (!speaking) {
        // The room's noise: falls quickly, rises more slowly, so speech
        // doesn't teach the detector that speech is noise.
        if (db < noise) noise = Math.max(-80, noise + (db - noise) * 0.5);
        else noise = Math.min(-30, noise + (db - noise) * 0.05);
        aboveMs = db > limit ? aboveMs + frameMs : 0;
        if (aboveMs >= (assistantSpeaking ? onsetWhileSpeakingMs : onsetMs)) {
          speaking = true;
          voicedMs = aboveMs;
          silentMs = 0;
          lengthMs = aboveMs;
          aboveMs = 0;
          sustained = false;
          return "start";
        }
        return null;
      }
      lengthMs += frameMs;
      // A little below the start threshold still counts as talking.
      if (db > limit - 6) { voicedMs += frameMs; silentMs = 0; } else silentMs += frameMs;
      // Only over VetroAI: that's the only time it matters.
      if (assistantSpeaking && !sustained && voicedMs >= CUT_IN_MS && silentMs === 0) { sustained = true; return "sustained"; }
      const pause = voicedMs < 1000 ? END_SILENCE_SHORT_MS : END_SILENCE_MS;
      if (silentMs >= pause || lengthMs >= MAX_UTTERANCE_MS) {
        speaking = false;
        const enough = voicedMs >= MIN_SPEECH_MS;
        lastPauseMs = silentMs;
        voicedMs = 0; silentMs = 0; lengthMs = 0;
        return enough ? "end" : "cancel";
      }
      return null;
    },
    /** End now (a tap on the shape): "end" if there was speech, else "cancel". */
    flush() {
      if (!speaking) return null;
      speaking = false;
      lastPauseMs = 0;
      const enough = voicedMs >= MIN_SPEECH_MS;
      voicedMs = 0; silentMs = 0; lengthMs = 0;
      return enough ? "end" : "cancel";
    },
    reset() { speaking = false; aboveMs = 0; voicedMs = 0; silentMs = 0; lengthMs = 0; },
  };
}

/** Joins Float32 frames and resamples them to `to` Hz (averaging, which also smooths). */
export function downsample(frames, from, to = TARGET_RATE) {
  const total = frames.reduce((n, f) => n + f.length, 0);
  const input = new Float32Array(total);
  let offset = 0;
  for (const f of frames) { input.set(f, offset); offset += f.length; }
  if (from === to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(total / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(total, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = end > start ? sum / (end - start) : input[start] || 0;
  }
  return out;
}

/** 16-bit mono PCM WAV. */
export function encodeWav(samples, sampleRate = TARGET_RATE) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);           // PCM
  view.setUint16(22, 1, true);           // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

const words = (text) => String(text || "").toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}']+/gu) || [];

/**
 * Is what the mic heard just VetroAI's own voice coming back from the
 * speaker? True when nearly every word heard is in what was being said.
 */
export function looksLikeEcho(heard, spoken) {
  const said = new Set(words(spoken));
  const got = words(heard);
  if (!got.length) return true;
  if (!said.size) return false;
  const inSpoken = got.filter((w) => said.has(w)).length;
  return inSpoken / got.length >= 0.75;
}

// Said over VetroAI, these mean "stop talking" however short they are.
const STOP_PHRASE = /^(?:(?:ok(?:ay)?|no|hey|please)[\s,]+)*(?:stop|wait|hold on|hang on|pause|enough|shut up|be quiet|quiet|cancel|one sec(?:ond)?|listen|excuse me|sorry|nillu|niruthu|nirutthu|ruko|ruk jao|bas|chup|para|arr[eê]te|halt)\b/i;
// Sounds people make while listening, and what Whisper writes for a cough,
// a fan or the TV ("you", "thank you"). None of them is a new turn.
const BACKCHANNEL = new Set([
  "yeah", "yes", "yep", "ya", "ok", "okay", "hmm", "mm", "mhm", "uh", "um", "ah", "oh", "right", "sure", "nice", "cool", "wow",
  "haha", "aha", "uh huh", "mm hmm", "you", "thank you", "thanks", "bye", "yeah yeah", "ok ok", "okay okay", "i see", "got it",
  "achha", "acha", "haan", "han", "seri", "sari", "aama", "ama", "hmm hmm",
]);

/**
 * Should what the mic heard while VetroAI was talking cut it off? Only if
 * it's the person, saying something: a stop word ("wait", "stop"), or at
 * least two words of their own that aren't a "yeah" or "okay". One stray
 * word, a cough or the TV that Whisper turned into "you" or "thank you",
 * and VetroAI's own voice from the speaker used to stop the reply after its
 * first sentence and send that as a new message.
 */
export function interruptsReply(heard, spoken) {
  const text = String(heard || "").trim();
  const got = words(text);
  if (!got.length) return false;
  if (STOP_PHRASE.test(text)) return true;
  if (looksLikeEcho(text, spoken)) return false;
  if (got.length < 2) return false;
  if (BACKCHANNEL.has(got.join(" "))) return false;
  return true;
}

/** Can this browser run the listener? */
export function canListen(win = globalThis.window) {
  return Boolean(win?.navigator?.mediaDevices?.getUserMedia && (win.AudioContext || win.webkitAudioContext));
}

/**
 * Opens the microphone and calls back as the person talks.
 *   onSpeechStart()        they started talking
 *   onSpeechCancel()       it was a click or a cough after all
 *   onSpeechSustained()    they've kept talking for CUT_IN_MS (cut VetroAI off)
 *   onEarlyPause(wavBlob)  they've paused: probably all they'll say (a head start)
 *   onEarlyDropped()       they went on talking: forget that recording
 *   onUtterance(wavBlob, { silenceMs, early })  what they said, as 16 kHz WAV;
 *                          early: the last onEarlyPause recording has all of it
 *   onError(err)           the microphone couldn't be opened or was lost
 *   isAssistantSpeaking()  whether VetroAI is talking right now
 * Returns { start(), stop(), pause(), resume(), flush(), get open, get paused }.
 */
export function createVoiceListener({ onSpeechStart, onSpeechCancel, onSpeechSustained, onEarlyPause, onEarlyDropped, onUtterance, onAudioChunk, onError, isAssistantSpeaking = () => false } = {}) {
  let stream = null;
  let context = null;
  let source = null;
  let processor = null;
  let sink = null;
  let paused = false;
  let starting = null;
  const vad = createVad();
  let preroll = [];
  let prerollMs = 0;
  let utterance = null;
  let early = false;    // an early recording of this utterance still stands
  let earlyTries = 0;

  const dropEarly = () => { if (early) { early = false; onEarlyDropped?.(); } };
  // Each frame while they talk: a head start when they pause, dropped when
  // they go on.
  const checkEarly = (rate) => {
    if (!vad.pausing) { dropEarly(); return; }
    if (early || !onEarlyPause || earlyTries >= MAX_EARLY_TRIES || isAssistantSpeaking()) return;
    const samples = utterance.reduce((n, f) => n + f.length, 0);
    if ((samples / rate) * 1000 > MAX_EARLY_MS) return;
    early = true;
    earlyTries++;
    try { onEarlyPause(encodeWav(downsample(utterance, rate))); } catch { early = false; }
  };

  const take = (frames, rate) => {
    const hasEarly = early;
    early = false;
    if (!frames?.length) return;
    // silenceMs: how long a pause was waited for (the voice-timing log).
    try { onUtterance?.(encodeWav(downsample(frames, rate)), { silenceMs: vad.lastPauseMs, early: hasEarly }); } catch (err) { onError?.(err); }
  };

  const onFrame = (event) => {
    if (paused || !context) return;
    const data = event.inputBuffer.getChannelData(0);
    try { onAudioChunk?.(data, context.sampleRate); } catch { /* the mic remains usable */ }
    const frame = new Float32Array(data);
    const frameMs = (frame.length / context.sampleRate) * 1000;
    const result = vad.feed(levelDb(frame), { frameMs, assistantSpeaking: Boolean(isAssistantSpeaking()) });
    if (utterance) utterance.push(frame);
    else {
      preroll.push(frame);
      prerollMs += frameMs;
      while (prerollMs > PREROLL_MS && preroll.length > 1) prerollMs -= (preroll.shift().length / context.sampleRate) * 1000;
    }
    if (result === "start") {
      utterance = preroll;
      preroll = [];
      prerollMs = 0;
      earlyTries = 0;
      onSpeechStart?.();
    } else if (result === "end") {
      const frames = utterance;
      utterance = null;
      take(frames, context.sampleRate);
    } else if (result === "cancel") {
      utterance = null;
      dropEarly();
      onSpeechCancel?.();
    } else if (result === "sustained") {
      onSpeechSustained?.();
    } else if (utterance) checkEarly(context.sampleRate);
  };

  const release = () => {
    try { processor && (processor.onaudioprocess = null); } catch { /* gone */ }
    try { source?.disconnect(); processor?.disconnect(); sink?.disconnect(); } catch { /* gone */ }
    stream?.getTracks().forEach((track) => track.stop());
    context?.close?.().catch(() => {});
    stream = null; context = null; source = null; processor = null; sink = null;
    utterance = null; preroll = []; prerollMs = 0;
    dropEarly();
    vad.reset();
  };

  const listener = {
    get open() { return Boolean(stream); },
    get paused() { return paused; },
    get hearing() { return Boolean(utterance); },
    /** Opens the mic. Call from a tap, so the audio can start. */
    async start() {
      if (stream) { paused = false; return; }
      if (starting) return starting;
      starting = (async () => {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        // Created inside the tap that opened voice mode, before any await,
        // so mobile browsers let it run.
        context = new AudioContext();
        const ctx = context;
        try {
          const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
          if (context !== ctx) { media.getTracks().forEach((t) => t.stop()); return; }
          stream = media;
          if (ctx.state === "suspended") await ctx.resume().catch(() => {});
          source = ctx.createMediaStreamSource(media);
          processor = ctx.createScriptProcessor(2048, 1, 1);
          processor.onaudioprocess = onFrame;
          // The processor only runs when connected to the output; a silent
          // gain keeps the microphone out of the speakers.
          sink = ctx.createGain();
          sink.gain.value = 0;
          source.connect(processor);
          processor.connect(sink);
          sink.connect(ctx.destination);
          paused = false;
          media.getAudioTracks()[0]?.addEventListener("ended", () => { release(); onError?.(Object.assign(new Error("The microphone was disconnected."), { name: "NotFoundError" })); });
        } catch (err) {
          release();
          throw err;
        }
      })().finally(() => { starting = null; });
      return starting;
    },
    /** Lets go of the microphone entirely. */
    stop() { paused = false; release(); },
    /** Stops listening (mute) without closing anything. */
    pause() { paused = true; utterance = null; dropEarly(); vad.reset(); },
    resume() { paused = false; },
    /** Treat what has been said so far as finished (a tap on the shape). */
    flush() {
      const result = vad.flush();
      if (!context) return;
      if (result === "end") { const frames = utterance; utterance = null; take(frames, context.sampleRate); }
      else if (result === "cancel") { utterance = null; dropEarly(); onSpeechCancel?.(); }
    },
  };
  return listener;
}
