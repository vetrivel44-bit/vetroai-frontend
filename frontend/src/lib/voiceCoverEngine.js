// Voice Cover engine: VetroAI's own worker (modal/voice_cover.py) separates
// the singer from the music, re-sings the vocals in the user's voice and mixes
// them back. The browser only cuts the clip, sends it and waits.
//
// There used to be a second way, through free public Hugging Face Spaces. It
// ran out after a cover or two a day and hid why the worker itself was down,
// so it is gone (the owner's choice): when the worker can't be used, the app
// says why.

const REFERENCE_SECONDS = 30; // Seed-VC only uses ~25 s of reference anyway

const WORKER_URL = String(import.meta.env?.VITE_VOICE_COVER_URL
  || "https://vetrivel44-bit--vetroai-voice-cover-web.modal.run").replace(/\/+$/, "");

const abortError = () => new DOMException("Voice cover cancelled", "AbortError");

/** What is wrong, in plain words, from the worker's answer (or none: status 0). */
export function workerProblem(status, message = "") {
  const said = String(message || "").trim();
  if (status === 0) return "Voice Cover's server can't be reached. Check your internet connection and try again in a minute.";
  if (status === 404) return "Voice Cover's server isn't running right now (it hasn't been set up, or it was stopped).";
  if (status === 429) return said || "Today's voice covers are used up. Try again tomorrow.";
  if (status === 402 || /billing|spend limit|credit/i.test(said)) return "This month's free time on Voice Cover's server is used up. It comes back next month.";
  return said || `Voice Cover's server had a problem (${status}). Please try again.`;
}

/** Is the worker up? { ok, device, maxSeconds, leftToday } or { ok: false, reason }. */
export async function checkWorker({ fetchImpl = globalThis.fetch, timeoutMs = 60000 } = {}) {
  try {
    const res = await fetchImpl(`${WORKER_URL}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) return { ok: false, reason: workerProblem(res.status, body?.message || body?.detail) };
    if (body.leftToday === 0) return { ok: false, reason: workerProblem(429) };
    return { ok: true, device: body.device || "gpu", maxSeconds: Number(body.maxSeconds) || 300, leftToday: body.leftToday ?? null };
  } catch {
    return { ok: false, reason: workerProblem(0) };
  }
}

/** Roughly how long a cover of `seconds` of song takes, in words. */
export function coverTime(seconds, device) {
  if (device !== "cpu") return "about a minute or two";
  const minutes = Math.max(3, Math.round((90 + seconds * 9) / 60));
  return `about ${minutes} to ${minutes + 5} minutes`;
}

async function decode(blob) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    return await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    ctx.close?.();
  }
}

function encodeWav(channels, sampleRate) {
  const frames = channels[0].length;
  const numCh = channels.length;
  const buffer = new ArrayBuffer(44 + frames * numCh * 2);
  const view = new DataView(buffer);
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  writeStr(0, "RIFF"); view.setUint32(4, 36 + frames * numCh * 2, true); writeStr(8, "WAVE");
  writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * numCh * 2, true); view.setUint16(32, numCh * 2, true); view.setUint16(34, 16, true);
  writeStr(36, "data"); view.setUint32(40, frames * numCh * 2, true);
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/** The user's reference recording as a short mono WAV (webm/m4a decode in the browser). */
async function referenceWav(file) {
  const audio = await decode(file);
  const frames = Math.min(audio.length, Math.floor(REFERENCE_SECONDS * audio.sampleRate));
  const mono = new Float32Array(frames);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < frames; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  return new File([encodeWav([mono], audio.sampleRate)], "my-voice.wav", { type: "audio/wav" });
}

/** The first `seconds` of a song as WAV, and its length. */
async function trimmedSong(file, seconds) {
  const audio = await decode(file);
  if (!seconds || audio.duration <= seconds + 0.5) return { clip: file, duration: audio.duration };
  const frames = Math.floor(seconds * audio.sampleRate);
  const channels = [];
  for (let c = 0; c < Math.min(2, audio.numberOfChannels); c++) channels.push(audio.getChannelData(c).slice(0, frames));
  const name = file.name.replace(/\.[^.]+$/, "") + `-first-${seconds}s.wav`;
  return { clip: new File([encodeWav(channels, audio.sampleRate)], name, { type: "audio/wav" }), duration: seconds };
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(abortError()); return; }
  const stop = () => { clearTimeout(timer); reject(abortError()); };
  const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
  signal?.addEventListener("abort", stop, { once: true });
});

async function answered(res) {
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new Error(workerProblem(res.status, body?.message || body?.detail));
}

const clock = (secs) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

/**
 * Sends the clip and the voice to the worker and waits for the cover. A
 * dropped connection while waiting is tried again: the job goes on without it.
 */
export async function coverOnWorker({ clip, reference, format, duration = 60, device = "gpu", signal, onStage, onDetail, fetchImpl = globalThis.fetch, pollMs = 4000, maxMs = 45 * 60 * 1000 }) {
  const form = new FormData();
  form.append("song", clip, clip.name || "song.wav");
  form.append("voice", reference, reference.name || "voice.wav");
  form.append("format", format === "wav" ? "wav" : "mp3");
  onStage?.("Uploading");
  onDetail?.("Uploading the song and your voice…");
  const start = await fetchImpl(`${WORKER_URL}/cover`, { method: "POST", body: form, signal }).catch((err) => {
    if (err?.name === "AbortError") throw err;
    throw new Error(workerProblem(0));
  });
  const { job } = await (await answered(start)).json();
  if (!job) throw new Error("Voice Cover's server didn't start the job. Please try again.");
  const began = Date.now();
  // Where it probably is: separating takes about a third of the time.
  const expected = device === "cpu" ? 90 + duration * 9 : 80;
  let dropped = 0;
  for (;;) {
    await sleep(pollMs, signal);
    if (Date.now() - began > maxMs) throw new Error("This cover took too long and was stopped. Try a shorter clip.");
    let res;
    try {
      res = await fetchImpl(`${WORKER_URL}/cover/${encodeURIComponent(job)}`, { signal });
      dropped = 0;
    } catch (err) {
      if (err?.name === "AbortError" || signal?.aborted) throw abortError();
      if (++dropped > 15) throw new Error(workerProblem(0));
      continue;
    }
    if (res.status === 202) {
      const secs = Math.round((Date.now() - began) / 1000);
      onStage?.(secs < expected * 0.35 ? "Separating Vocals" : secs < expected * 0.45 ? "Learning My Voice" : "Converting Singer");
      onDetail?.(`Working on it: ${clock(secs)} so far, usually ${coverTime(duration, device)}. Keep this page open.`);
      continue;
    }
    await answered(res);
    onStage?.("Mixing");
    const blob = await res.blob();
    if (!blob.size) throw new Error("The cover came back empty. Please try again.");
    return blob;
  }
}

/**
 * Make a cover of `song` sung in the voice from `referenceVoice`.
 * @param {{ song: File, referenceVoice: File, format?: "mp3"|"wav", signal?: AbortSignal,
 *           onStage?: (stage: string) => void, onDetail?: (text: string) => void, maxSeconds?: number }} options
 * @returns {Promise<Blob>}
 */
export async function createVoiceCover({ song, referenceVoice, format = "mp3", signal, onStage, onDetail, maxSeconds = 30 }) {
  onStage?.("Uploading");
  onDetail?.("Starting Voice Cover's server…");
  const worker = await checkWorker();
  if (signal?.aborted) throw abortError();
  if (!worker.ok) throw new Error(worker.reason);
  const seconds = maxSeconds ? Math.min(maxSeconds, worker.maxSeconds) : worker.maxSeconds;
  onDetail?.(`Preparing the first ${seconds} seconds of the song…`);
  const { clip, duration } = await trimmedSong(song, seconds);
  const reference = await referenceWav(referenceVoice);
  if (signal?.aborted) throw abortError();
  const blob = await coverOnWorker({ clip, reference, format, duration, device: worker.device, signal, onStage, onDetail });
  onDetail?.("");
  return blob;
}
