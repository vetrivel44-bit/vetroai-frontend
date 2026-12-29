import { detectSpeechLanguage } from "./speechLanguage.js";
import { speakableText, getActive, setActive } from "./voiceSpeech.js";
import { createClipSpeaker } from "./voiceClips.js";

function canStreamRealtime() {
  if (typeof MediaSource === "undefined") return false;
  if (typeof MediaSource.isTypeSupported === "function" && !MediaSource.isTypeSupported("audio/mpeg")) return false;
  return true;
}

/**
 * Speaks the reply as the words arrive. Text is forwarded to the realtime
 * voice immediately (the server starts audio after a few dozen characters),
 * and the first sound is played without waiting for a sentence or for a
 * filler reaction to finish. Browsers without MediaSource keep the clip player.
 */
export function createRealtimeSpeaker({ apiBase, voice, lang, rate, onReady, beforeStart, onStart, onDone, onStop }) {
  if (!canStreamRealtime()) {
    return createClipSpeaker({ apiBase, voice, lang, rate, onReady, beforeStart, onStart, onDone, onStop });
  }

  getActive()?.stop();
  let generation = 0;
  let ws = null;
  let outbox = [];
  let mediaSource = null;
  let audio = null;
  let url = null;
  let sourceBuffer = null;
  let queue = [];
  let sent = "";
  let latest = "";
  let configured = false;
  let stopped = false;
  let done = false;
  let finishing = false;
  let hasAudio = false;
  let started = false;
  let paused = false;
  let holdTimer = null;
  window.isTTSLoading = true;
  // Settle a filler ("Hmm") if one is still going, but do not wait for it.
  // The async function runs settle() before its first await.
  try { const pending = beforeStart?.(); pending?.catch?.(() => {}); } catch { /* the reply still starts */ }

  const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
  const sendJson = (obj) => {
    const payload = JSON.stringify(obj);
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(payload);
    else outbox.push(payload);
  };
  const transmit = (cleaned) => {
    if (stopped || !cleaned || cleaned === sent) return;
    if (!configured) {
      configured = true;
      const detected = lang || detectSpeechLanguage(cleaned) || "en";
      // The opening words choose the feeling (pace and pitch) on the server.
      sendJson({ type: "config", languageCode: detected, text: cleaned.slice(0, 180) });
    }
    sendJson({ type: "text", text: cleaned });
    sent = cleaned;
  };
  const consider = (raw, force) => {
    if (stopped || done) return;
    latest = String(raw || "");
    const cleaned = speakableText(latest);
    if (configured || force || cleaned.length >= 30 || /[.!?\u2026]/.test(cleaned)) {
      clearHold();
      transmit(cleaned);
      return;
    }
    if (!holdTimer) {
      holdTimer = setTimeout(() => { holdTimer = null; transmit(speakableText(latest)); }, 40);
    }
  };

  const finishPlayback = (spoken = hasAudio) => {
    if (done || stopped) return;
    done = true;
    clearHold();
    window.isTTSLoading = false;
    try { ws?.close(); } catch { /* already closed */ }
    if (spoken) {
      try { if (sourceBuffer && !sourceBuffer.updating) mediaSource?.endOfStream(); } catch { /* already ended */ }
    }
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (getActive() === speaker) setActive(null);
    onDone?.({ spoken });
  };
  const stop = () => {
    if (stopped || done) return;
    stopped = true;
    clearHold();
    window.isTTSLoading = false;
    try { ws?.close(); } catch { /* already closed */ }
    try { audio?.pause(); } catch { /* already stopped */ }
    if (url) URL.revokeObjectURL(url);
    if (window.currentAudio === audio) window.currentAudio = null;
    if (getActive() === speaker) setActive(null);
    onStop?.();
  };
  const appendQueue = () => {
    if (!sourceBuffer || sourceBuffer.updating || !queue.length) return;
    try { sourceBuffer.appendBuffer(queue.shift()); } catch { queue = []; stop(); }
  };
  const startPlayback = () => {
    if (started || stopped) return;
    started = true;
    mediaSource = new MediaSource();
    url = URL.createObjectURL(mediaSource);
    audio = new Audio(url);
    audio.preload = "auto";
    audio.volume = 1;
    window.currentAudio = audio;
    onReady?.();
    mediaSource.addEventListener("sourceopen", () => {
      try {
        sourceBuffer = mediaSource.addSourceBuffer("audio/mpeg");
        sourceBuffer.addEventListener("updateend", appendQueue);
        appendQueue();
      } catch { stop(); }
    }, { once: true });
    onStart?.();
    audio.play().catch(() => {});
  };

  const openSocket = () => {
    const gen = generation;
    outbox = [];
    const endpoint = `${String(apiBase).replace(/^http/, "ws").replace(/\/+$/, "")}/realtime-tts`;
    const socket = new WebSocket(endpoint);
    ws = socket;
    socket.addEventListener("open", () => {
      if (gen !== generation || socket !== ws) { try { socket.close(); } catch { /* replaced */ } return; }
      const queued = outbox;
      outbox = [];
      for (const payload of queued) if (socket.readyState === WebSocket.OPEN) socket.send(payload);
    });
    socket.addEventListener("message", (event) => {
      if (stopped || gen !== generation || socket !== ws) return;
      let message;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (message.type === "ready") return;
      if (message.type === "error") { stop(); return; }
      if (message.type === "audio") {
        const encoded = String(message.data?.audio || "");
        if (!encoded) return;
        const binary = atob(encoded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        hasAudio = true;
        startPlayback();
        queue.push(bytes);
        appendQueue();
        return;
      }
      if (message.type === "final") finishPlayback(true);
    });
    socket.addEventListener("error", () => { if (gen === generation && socket === ws) stop(); });
    socket.addEventListener("close", () => {
      if (gen !== generation || socket !== ws) return;
      if (!done && !stopped) finishPlayback(hasAudio);
    });
  };

  const speaker = {
    push(raw) { if (!stopped && !finishing) consider(raw, false); },
    say(line) {
      if (stopped || finishing || sent) return;
      const text = speakableText(line);
      if (!text) return;
      clearHold();
      transmit(text);
    },
    finish(raw) {
      if (stopped || finishing) return;
      finishing = true;
      clearHold();
      consider(raw || latest, true);
      sendJson({ type: "flush" });
    },
    pause() { paused = true; audio?.pause(); },
    resume() { paused = false; audio?.play().catch(() => {}); },
    stop,
    restart() {
      if (stopped) return;
      generation++;
      clearHold();
      try { ws?.close(); } catch { /* already closed */ }
      try { audio?.pause(); } catch { /* already stopped */ }
      if (url) URL.revokeObjectURL(url);
      if (window.currentAudio === audio) window.currentAudio = null;
      ws = null; audio = null; url = null; mediaSource = null; sourceBuffer = null;
      queue = []; outbox = [];
      sent = ""; latest = ""; configured = false;
      done = false; finishing = false; hasAudio = false; started = false; paused = false;
      window.isTTSLoading = true;
      openSocket();
    },
    skip() {},
    duck(down) { if (audio) audio.volume = down ? 0.35 : 1; },
    get paused() { return paused; },
    get finished() { return finishing || done || stopped; },
  };
  setActive(speaker);
  openSocket();
  return speaker;
}

export {
  VOICE_CHUNK_CHARS,
  READ_ALOUD_CHUNK_CHARS,
  speakableText,
  firstClauseCut,
  stableCut,
  sentencesOf,
  splitSentences,
  unlockSpeechAudio,
  fetchShortClip,
  playShortClip,
  speechBounds,
  pauseAfter,
  stopActiveSpeaker,
  duckActiveSpeaker,
} from "./voiceSpeech.js";

export {
  freeReadAloudVoice,
  READ_SPEEDS,
  combinedRate,
  sentenceAt,
  fractionBefore,
  seekPoint,
} from "./voiceClips.js";

export function createStreamingSpeaker(options) {
  // Voice mode has nothing to highlight, so it speaks as the words arrive.
  // Read aloud passes onSentence and keeps the clip player. Tests have no
  // MediaSource, so they keep it too.
  if (!options?.onSentence && canStreamRealtime()) return createRealtimeSpeaker(options);
  return createClipSpeaker(options);
}
