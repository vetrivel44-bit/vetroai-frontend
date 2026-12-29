// Audio overview: two hosts talk through an answer, a document or a topic
// (backend services/audioOverview.js writes the talk and speaks each line).
//
// The talk is spoken a few lines at a time, as exchanges between the hosts,
// and plays as they arrive, so it starts in seconds instead of waiting for
// ten minutes of audio. The next exchanges are fetched ahead.

import { authHeaders, UsageLimitError } from "./usageClient.js";

// [code, the language's own name, its English name]. Same codes as the
// backend's LANGUAGES (checked by a test).
export const OVERVIEW_LANGUAGES = [
  ["en", "English", "English"], ["en-in", "English (India)", "English (India)"], ["ta", "தமிழ்", "Tamil"], ["hi", "हिन्दी", "Hindi"], ["te", "తెలుగు", "Telugu"],
  ["kn", "ಕನ್ನಡ", "Kannada"], ["ml", "മലയാളം", "Malayalam"], ["bn", "বাংলা", "Bengali"], ["mr", "मराठी", "Marathi"], ["gu", "ગુજરાતી", "Gujarati"],
  ["pa", "ਪੰਜਾਬੀ", "Punjabi"], ["or", "ଓଡ଼ିଆ", "Odia"], ["ur", "اردو", "Urdu"], ["ne", "नेपाली", "Nepali"], ["si", "සිංහල", "Sinhala"],
  ["ar", "العربية", "Arabic"], ["zh", "中文", "Chinese"], ["nl", "Nederlands", "Dutch"], ["fil", "Filipino", "Filipino"], ["fr", "Français", "French"],
  ["de", "Deutsch", "German"], ["el", "Ελληνικά", "Greek"], ["he", "עברית", "Hebrew"], ["id", "Bahasa Indonesia", "Indonesian"], ["it", "Italiano", "Italian"],
  ["ja", "日本語", "Japanese"], ["ko", "한국어", "Korean"], ["ms", "Bahasa Melayu", "Malay"], ["fa", "فارسی", "Persian"], ["pl", "Polski", "Polish"],
  ["pt", "Português", "Portuguese"], ["ro", "Română", "Romanian"], ["ru", "Русский", "Russian"], ["es", "Español", "Spanish"], ["sw", "Kiswahili", "Swahili"],
  ["sv", "Svenska", "Swedish"], ["th", "ไทย", "Thai"], ["tr", "Türkçe", "Turkish"], ["uk", "Українська", "Ukrainian"], ["vi", "Tiếng Việt", "Vietnamese"],
];
export const OVERVIEW_LENGTHS = [["short", "Short", "2 min"], ["standard", "Medium", "5 min"], ["long", "Long", "10 min"]];

/** Has the talk written. `onStatus(text)`; resolves to { title, lines: [{ host, text }], language, sources }. */
export async function requestOverview(api, { text = "", topic = "", title = "", language = "en", length = "standard", timeZone } = {}, { onStatus, signal, fetchImpl = globalThis.fetch } = {}) {
  const res = await fetchImpl(`${api}/audio-overview`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ text: text.slice(0, 200000), topic, title, language, length, timeZone }),
    signal,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || "The audio overview couldn't be made. Please try again.");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = done ? "" : parts.pop();
    for (const line of parts) {
      if (!line.startsWith("data: ")) continue;
      const event = JSON.parse(line.slice(6));
      if (event.type === "status") onStatus?.(event.data);
      if (event.type === "error") {
        if (event.code === "USAGE_LIMIT") throw new UsageLimitError(event.data, event.usage);
        throw new Error(event.data);
      }
      if (event.type === "script") return event.data;
    }
    if (done) throw new Error("The connection dropped before the talk was ready. Please try again.");
  }
}

// An exchange: long enough for the hosts to react to each other, short enough
// to arrive quickly. The first is shorter, so the talk starts sooner.
const FIRST = { lines: 3, chars: 260 };
const REST = { lines: 6, chars: 620 };
// A short line still takes a moment to say.
const weight = (line) => line.text.length + 14;

/** The talk cut into exchanges: [{ from, to }], `to` not included. */
export function exchangesOf(lines) {
  const out = [];
  let from = 0;
  while (from < lines.length) {
    const { lines: most, chars } = out.length ? REST : FIRST;
    let to = from;
    let size = 0;
    while (to < lines.length && to - from < most && (to === from || size + weight(lines[to]) <= chars)) size += weight(lines[to++]);
    out.push({ from, to });
    from = to;
  }
  return out;
}

/** Which line is being spoken `share` (0-1) of the way through an exchange. */
export function lineAt(lines, { from, to }, share) {
  const part = lines.slice(from, to).map(weight);
  let left = Math.max(0, Math.min(1, share)) * part.reduce((a, b) => a + b, 0);
  for (let i = 0; i < part.length; i++) { left -= part[i]; if (left < 0) return from + i; }
  return to - 1;
}

/** How far into its exchange a line starts, 0-1. */
export function startOf(lines, { from, to }, line) {
  const part = lines.slice(from, to).map(weight);
  const all = part.reduce((a, b) => a + b, 0) || 1;
  return part.slice(0, line - from).reduce((a, b) => a + b, 0) / all;
}

/**
 * Fetches the talk's exchanges as audio, each once, a few at a time, in the
 * same voices throughout: the first one's voices (X-Overview-Engine) are asked
 * for in all the others.
 */
export function createExchangeLoader(api, script, { fetchImpl = globalThis.fetch, signal } = {}) {
  const exchanges = exchangesOf(script.lines);
  const clips = new Map();
  let engine = "";
  let first = null;
  const load = async (i) => {
    // The others wait for the first one, which decides the voices.
    if (first && !engine) await first.catch(() => {});
    const { from, to } = exchanges[i];
    const res = await fetchImpl(`${api}/audio-overview/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ turns: script.lines.slice(from, to).map((l) => ({ host: l.host, text: l.said || l.text, mood: l.mood || "" })), language: script.language, engine }),
      signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || "The voices are busy right now. Try again in a moment.");
    }
    engine ||= res.headers.get("X-Overview-Engine") || "";
    return res.blob();
  };
  const get = (i) => {
    if (!clips.has(i)) {
      const clip = load(i);
      first ||= clip;
      clips.set(i, clip);
      // One that failed can be asked for again.
      clip.catch(() => { clips.delete(i); if (first === clip) first = null; });
    }
    return clips.get(i);
  };
  return {
    exchanges,
    exchangeOf: (line) => exchanges.findIndex((e) => line >= e.from && line < e.to),
    get,
    ahead(from, n = 2) { for (let i = from; i < Math.min(exchanges.length, from + n); i++) get(i).catch(() => {}); },
    /** The whole talk as one MP3. `onProgress(done, total)`. */
    async whole(onProgress) {
      const total = exchanges.length;
      const parts = new Array(total);
      let next = 0;
      let done = 0;
      const worker = async () => {
        while (next < total) {
          const i = next++;
          parts[i] = await get(i).catch(() => get(i));
          onProgress?.(++done, total);
        }
      };
      await Promise.all([worker(), worker()]);
      return new Blob(parts, { type: "audio/mpeg" });
    },
  };
}

/** "Photosynthesis: how leaves eat light!" → "photosynthesis-how-leaves-eat-light.mp3" */
export function overviewFileName(title) {
  const name = String(title || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${name || "audio-overview"}.mp3`;
}
