// Speak a reply while it is still streaming, a few sentences at a time.
//
// Voice mode used to wait for the whole reply (and any extra lookups), then
// turn up to 800 characters into speech in one request, so the first word was
// heard many seconds after the answer started. Here the first sentence is
// sent to /api/tts as soon as it has streamed in, the next ones are fetched
// while it plays, and playback stays in order: speech starts about a second
// after the model starts answering.
//
// Read aloud uses the same speaker on a finished reply. It used to speak one
// sentence per clip, which dragged:
//   • every clip carries its own silence at the start and the end, and a new
//     audio element has to start for each one, so each full stop became a
//     long wait;
//   • a sentence voiced on its own starts flat every time, with none of the
//     tone carried over from the sentence before;
//   • a long reply asked for dozens of clips at once, ran into the server's
//     rate limit, and those sentences were read by the browser's robotic
//     voice instead.
// Now, after the opening sentence, each clip holds a few sentences (the voice
// reads them with natural flow and its own pauses), only a few clips are
// fetched ahead of the one playing, a clip that fails is asked for again
// before giving up on it, and clips are played back to back with their
// silence trimmed and a short, natural pause between them.
import { detectSpeechLanguage } from "./speechLanguage.js";
import { voiceConfig } from "./voiceConfig.js";

export const MAX_SPOKEN_CHARS = voiceConfig.maxSpokenChars; // a spoken reply should not read out an essay
// Clips fetched ahead of the one playing. Enough that the next one is always
// ready; few enough that a long Read aloud doesn't ask for dozens at once.
export const MAX_AHEAD = voiceConfig.clipsAhead;
// Times a clip is asked for again after the server was busy or failed.
export const MAX_RETRIES = voiceConfig.clipRetries;
const MIN_CHUNK = 24; // very short sentences ride along with the next one
// The first words are sent as soon as a clause this long is complete, rather
// than waiting for the end of a long first sentence.
const FIRST_CLAUSE = voiceConfig.firstPieceMinChars;
// Characters per clip after the opening sentence: voice mode's replies are
// short and stream in, Read aloud's are long and already there. The clip after
// the opening one is kept shorter so it's ready before the opening one ends.
export const VOICE_CHUNK_CHARS = voiceConfig.maxPieceChars;
export const READ_ALOUD_CHUNK_CHARS = 420;
export const SECOND_CHUNK_CHARS = voiceConfig.secondPieceChars;

// Emoji and the invisible characters that build them (skin tones, joiners,
// variation selectors, keycaps, flags). A speech engine reads "😂" out as
// "face with tears of joy".
const EMOJI = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}]|‍|︎|️|⃣)+/gu;

// An emoji carries the tone of the words before it. Dropped, "So happy for
// you 🥳" was read flat; a happy one becomes "!" (said with excitement) and
// a sad one "..." (said softly, trailing off), when no punctuation is there.
const HAPPY_EMOJI = /(?:😂|🤣|😄|😁|😆|😃|😀|😊|🎉|🥳|😍|🤩|🙌|👏|🔥|💯|❤️|❤|💖|✨)/u;
const SAD_EMOJI = /(?:😢|😭|🥺|😞|😔|💔|😟|😕)/u;
const toneOf = (emoji) => (SAD_EMOJI.test(emoji) ? "..." : HAPPY_EMOJI.test(emoji) ? "!" : "");

/** Text that can be read aloud: no code, markdown, links, math, emoji or citations. */
export function speakableText(raw) {
  // Even parts are outside code fences; an unclosed fence drops its tail.
  const text = String(raw || "").split("```").filter((_, i) => i % 2 === 0).join(" ");
  return text
    .replace(/`[^`]*`/g, "")
    .replace(/\$\$[\s\S]*?\$\$/g, " equation ")
    .replace(/\$[^$\n]+\$/g, " math ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    // Source numbers from web answers: "[1]", "[2, 3]", "【4】".
    .replace(/\s*(?:\[\d+(?:\s*[,\u2013-]\s*\d+)*\]|【\d+】)/g, "")
    // An emoji that ends a sentence (no punctuation) gives its tone: ! or ...
    .replace(new RegExp(`([\\p{L}\\p{N}])[ \\t]*(${EMOJI.source})(?=[ \\t]*(?:$|\\n|[.!?]|\\p{Lu}))`, "gu"), (all, ch, emoji) => ch + toneOf(emoji) + " ")
    .replace(EMOJI, " ")
    // Emoticons typed as text.
    .replace(/(?:^|\s)(?:[:;=8][-^']?[)(DPpOo3/\\|*]|<3|\^_\^|xD)(?=\s|$|[.,!?])/g, " ")
    // A table's |---|---| row and a horizontal rule aren't read at all...
    .replace(/^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*$/gm, "")
    .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, "")
    // ...and a table row is read as its cells: "Chennai, 38°C".
    .replace(/^[ \t]*\|(.*?)\|?[ \t]*$/gm, (_, cells) => cells.split("|").map((c) => c.trim()).filter(Boolean).join(", "))
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, "")
    .replace(/[*#_~>|]/g, "")
    .replace(/[ \t]*(?:→|⟶|➜|➡|->)[ \t]*/g, " to ")
    .replace(/\be\.g\.(?=[\s,])/gi, "for example")
    .replace(/\bi\.e\.(?=[\s,])/gi, "that is")
    // A line that ends without punctuation (a heading, a list item, a table
    // row) gets a full stop, so it's said as a phrase of its own instead of
    // running straight into the next line.
    .replace(/([^\s.!?:;,])[ \t]*(?=\n)/g, "$1.")
    .replace(/\n{2,}/g, ". ")
    .replace(/\n/g, " ")
    .replace(/\s+([.!?,])/g, "$1")
    // "...", "…" and ". . ." are a pause the voice should make: kept as
    // "..." (a stray full stop after ! or ? is still dropped).
    .replace(/…|\.(?:[ \t]*\.){2,}/g, "\u2026")
    .replace(/([.!?])(?:\s*\.)+/g, "$1")
    .replace(/\u2026(?:\s*[.\u2026])*/g, "...")
    .replace(/([!?])\.\.\./g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function leavesNothingOpen(prefix) {
  const count = (re) => (prefix.match(re) || []).length;
  const lastLink = prefix.lastIndexOf("](");
  return count(/`/g) % 2 === 0
    && count(/\$/g) % 2 === 0
    && count(/\[/g) === count(/\]/g)
    && (lastLink === -1 || prefix.indexOf(")", lastLink) !== -1);
}

/**
 * For the opening words only: the end of the first clause (at a comma, colon,
 * semicolon or dash) once there are FIRST_CLAUSE characters before it, so a
 * long first sentence starts being spoken before it is finished. 0 if none.
 */
export function firstClauseCut(raw) {
  const text = String(raw || "");
  const re = /[,;:—–।](?=\s|$)| - /g;
  let match;
  while ((match = re.exec(text))) {
    const cut = match.index + match[0].trimEnd().length;
    if (cut >= FIRST_CLAUSE && leavesNothingOpen(text.slice(0, cut))) return cut;
  }
  return 0;
}

/**
 * Length of the longest prefix of a streaming reply that ends a sentence and
 * leaves no code, math or link half-written, i.e. the part safe to speak now.
 */
export function stableCut(raw) {
  const text = String(raw || "");
  const cuts = [];
  const re = /[.!?।](?=\s|$)|\n/g;
  let match;
  while ((match = re.exec(text))) cuts.push(match[0] === "\n" ? match.index : match.index + 1);
  for (let i = cuts.length - 1; i >= 0; i--) {
    if (leavesNothingOpen(text.slice(0, cuts[i]))) return cuts[i];
  }
  return 0;
}

// A full stop that ends a short form rather than a sentence: "Dr. Rao",
// "Mr. Kumar", "No. 5", "etc. and", "U.S. visa". Breaking a clip there would
// put a pause in the middle of a sentence.
const SHORT_FORM = /(?:^|[\s(])(?:mr|mrs|ms|dr|prof|sr|jr|st|mt|vs|etc|no|nos|approx|fig|vol|inc|ltd|co|dept|govt|rs|[a-z]\.[a-z]|[a-z])\.$/i;

/**
 * The sentences of `text`, each with the space after it. A sentence ends at
 * . ! ? or danda followed by space (so "3.5" and "VetroAI.com" stay whole), and
 * not after a short form like "Dr.".
 */
export function sentencesOf(text) {
  const source = String(text || "");
  const out = [];
  const re = /[.!?।]+["'’”)\]]*(?=\s|$)/g;
  let start = 0;
  let match;
  while ((match = re.exec(source))) {
    const end = match.index + match[0].length;
    if (match[0] === "." && end < source.length && SHORT_FORM.test(source.slice(start, end))) continue;
    // "Well... I think so": a pause inside the sentence, not the end of it.
    if (/^\.{3}$/.test(match[0]) && /^\s+\p{Ll}/u.test(source.slice(end))) continue;
    const after = end + (/^\s*/.exec(source.slice(end))?.[0].length || 0);
    out.push(source.slice(start, after));
    start = after;
    re.lastIndex = after;
  }
  if (start < source.length) out.push(source.slice(start));
  return out.filter((sentence) => sentence.trim());
}

/**
 * Clip-sized chunks of text.
 * - With no `target`: one sentence per chunk, very short ones merged into
 *   the next.
 * - With `target` (characters, or a function of the chunk's index): as many
 *   whole sentences as fit, so the voice reads them with its own flow.
 * `first`: these are the reply's opening words, so the first sentence goes
 * out on its own however short ("Oh nice!") and speech starts sooner.
 */
export function splitSentences(text, { first = false, target = 0 } = {}) {
  const chunks = [];
  let buffer = "";
  const limitFor = (index) => (typeof target === "function" ? target(index) : target) || 0;
  for (const sentence of sentencesOf(text)) {
    const opening = first && !chunks.length;
    const minimum = opening ? 2 : MIN_CHUNK;
    const limit = limitFor(chunks.length);
    // This sentence would overflow the chunk: close it first.
    if (limit && !opening && buffer.trim().length >= minimum && (buffer + sentence).trim().length > limit) {
      chunks.push(buffer.trim());
      buffer = "";
    }
    buffer += sentence;
    if ((!limit || opening) && buffer.trim().length >= minimum) { chunks.push(buffer.trim()); buffer = ""; }
  }
  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks;
}

// ── Playback ────────────────────────────────────────────────────────────────
// Clips are played through the Web Audio API where it's safe to, which lets
// them be trimmed of silence and started exactly when wanted. iPhones and
// iPads keep the plain <audio> element: Web Audio there goes quiet whenever
// the ring/silent switch is on.

export const isAppleMobile = () => {
  const nav = globalThis.navigator;
  const ua = String(nav?.userAgent || "");
  return /iP(?:hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && Number(nav?.maxTouchPoints) > 1);
};

let sharedContext = null;
export function audioContext() {
  if (sharedContext && sharedContext.state !== "closed") return sharedContext;
  const win = globalThis.window;
  const Context = win?.AudioContext || win?.webkitAudioContext;
  if (typeof Context !== "function" || isAppleMobile()) return null;
  try { sharedContext = new Context(); } catch { sharedContext = null; }
  return sharedContext;
}

/**
 * Call from a click (Read aloud, opening voice mode): browsers only let audio
 * start after the person has interacted with the page.
 */
export function unlockSpeechAudio() {
  const ctx = audioContext();
  if (ctx?.state === "suspended") ctx.resume().catch(() => {});
}

export const running = async (ctx) => {
  if (ctx.state === "running") return true;
  try { await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, 400))]); } catch { /* not allowed yet */ }
  return ctx.state === "running";
};

export const decode = (ctx, data) => new Promise((resolve, reject) => {
  // Older Safari only has the callback form.
  const result = ctx.decodeAudioData(data, resolve, reject);
  if (result && typeof result.then === "function") result.then(resolve, reject);
});

/** Asks the server for one clip of VetroAI's voice: { blob, buffer } (decoded where it can be). */
export async function fetchShortClip(apiBase, text, { voice, rate, fetchImpl = globalThis.fetch } = {}) {
  const res = await fetchImpl(`${apiBase}/tts`, { method: "POST", body: new URLSearchParams({ text, ...(voice ? { voice } : {}), ...(rate ? { rate } : {}) }) });
  if (!res.ok) throw new Error(`TTS ${res.status}`);
  const blob = await res.blob();
  const ctx = audioContext();
  let buffer = null;
  if (ctx) { try { buffer = await decode(ctx, await blob.arrayBuffer()); } catch { buffer = null; } }
  return { blob, buffer };
}

/** Plays a clip there already, at once. Returns { done, stop() }; `done` always resolves. */
export function playShortClip({ blob, buffer }) {
  let finish;
  let halt = () => {};
  const done = new Promise((resolve) => { finish = resolve; });
  const ctx = buffer ? audioContext() : null;
  if (ctx && ctx.state === "running") {
    const { start, end } = speechBounds(buffer.getChannelData(0), buffer.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => finish();
    halt = () => { try { source.stop(); } catch { /* over */ } };
    source.start(0, start, Math.max(0.05, end - start));
  } else {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    const over = () => { URL.revokeObjectURL(url); finish(); };
    audio.onended = over;
    audio.onerror = over;
    halt = () => { try { audio.pause(); } catch { /* over */ } over(); };
    audio.play().catch(over);
  }
  return { done, stop: () => { halt(); finish(); } };
}

/**
 * Where the speech in a clip starts and ends, in seconds: the silence speech
 * engines put before and after every clip is left out, keeping a breath of it
 * so no sound is clipped.
 */
export function speechBounds(samples, sampleRate, { threshold = 0.006, lead = 0.03, tail = 0.08 } = {}) {
  const length = samples?.length || 0;
  const duration = length / sampleRate;
  const step = Math.max(1, Math.round(sampleRate * 0.01));
  let first = -1;
  let last = -1;
  for (let i = 0; i < length; i += step) {
    const end = Math.min(length, i + step);
    let peak = 0;
    for (let j = i; j < end; j++) {
      const value = Math.abs(samples[j]);
      if (value > peak) peak = value;
    }
    if (peak > threshold) {
      if (first < 0) first = i;
      last = end;
    }
  }
  if (first < 0) return { start: 0, end: duration };
  return { start: Math.max(0, first / sampleRate - lead), end: Math.min(duration, last / sampleRate + tail) };
}

/**
 * The pause to leave after a clip, in seconds, from how its text ends: about
 * what a person leaves after a sentence, less after a clause. With the clip's
 * own silence trimmed, this is the whole gap.
 */
export function pauseAfter(text) {
  const end = String(text || "").trim();
  if (/[.!?]["'’”)\]]*$/.test(end)) return 0.26;
  if (/[,;:—–-]$/.test(end)) return 0.1;
  return 0.18;
}

export const sleep = (ms, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener?.("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
});


let active = null;
export const getActive = () => active;
export const setActive = (value) => { active = value; };
export const DUCKED_VOLUME = voiceConfig.duckedVolume;

/** Stop whatever reply is being spoken (tap-to-interrupt, closing voice mode). */
export function stopActiveSpeaker() {
  active?.stop();
}

/**
 * Turn the reply being spoken down while the person starts talking over it,
 * and back up if it turns out they didn't (a cough, the TV). Voice mode
 * decides once it has heard what they said.
 */
export function duckActiveSpeaker(down) {
  active?.duck(down);
}
