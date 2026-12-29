// Shared chat links.
//
// A link carries the conversation itself, after "#share=" in the address:
// that part never goes to a server, so there's no length limit to run into
// (the old ?share= link cut every message at 500 characters and the chat at
// 20 messages, so answers arrived cut off mid-word). It's JSON, [{r, c}]
// with r "u" or "a", compressed where the browser can (deflate), then
// base64url:
//   #share=z.<deflated>   or   #share=j.<plain JSON>
// Links already sent still open: the old "U|…⏎…" lines, and {r, c} JSON
// whether URL-encoded or base64.

const MAX_MESSAGES = 200;
// A link longer than this is trimmed from the oldest messages (still far
// past anything a chat app or browser refuses).
const MAX_LINK_CHARS = 120000;

const toBase64Url = (bytes) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64 = (text) => {
  const b64 = String(text).replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "");
  const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};
const utf8 = { encode: (s) => new TextEncoder().encode(s), decode: (b) => new TextDecoder().decode(b) };

async function pipeThrough(bytes, stream) {
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}
const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

/** The messages a link carries: user and assistant text only. */
export function shareableMessages(messages = []) {
  return (Array.isArray(messages) ? messages : [])
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_MESSAGES)
    .map((m) => ({ r: m.role === "user" ? "u" : "a", c: m.content }));
}

/** The "#share=…" part for these messages. */
export async function encodeShare(messages) {
  let items = shareableMessages(messages);
  for (;;) {
    const json = utf8.encode(JSON.stringify(items));
    let code = `j.${toBase64Url(json)}`;
    if (canCompress()) {
      try { code = `z.${toBase64Url(await pipeThrough(json, new CompressionStream("deflate-raw")))}`; } catch { /* plain JSON then */ }
    }
    if (code.length <= MAX_LINK_CHARS || items.length <= 1) return `share=${code}`;
    items = items.slice(Math.ceil(items.length / 4));
  }
}

/** The whole link for these messages. */
export async function shareUrl(messages, { origin = globalThis.location?.origin || "", path = "/" } = {}) {
  return `${origin}${path}#${await encodeShare(messages)}`;
}

const asMessages = (list) => (Array.isArray(list) ? list : [])
  .map((m) => ({
    role: m?.r === "u" || m?.role === "user" ? "user" : "assistant",
    content: String(m?.c ?? m?.content ?? ""),
  }))
  .filter((m) => m.content.trim())
  .slice(-MAX_MESSAGES);

function tryJson(text) {
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? asMessages(parsed) : Array.isArray(parsed?.messages) ? asMessages(parsed.messages) : null;
  } catch { return null; }
}

// The first link format: "U|text" / "A|text" lines, "⏎" for line breaks.
function tryLines(text) {
  const lines = String(text).split("\n").filter(Boolean);
  if (!lines.length || !lines.every((line) => /^[UA]\|/.test(line))) return null;
  return lines.map((line) => ({ role: line[0] === "U" ? "user" : "assistant", content: line.slice(2).replace(/⏎/g, "\n") }))
    .filter((m) => m.content.trim());
}

const safeDecodeUri = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/**
 * The messages in a shared link's data (what follows "share="), whatever
 * format it was made in, or null if it can't be read. Never the raw text.
 */
export async function decodeShare(data) {
  let raw = String(data || "").trim();
  if (!raw) return null;
  // Percent-encoded once or twice (a link pasted through a chat app).
  for (let i = 0; i < 2 && /%[0-9A-Fa-f]{2}/.test(raw); i++) raw = safeDecodeUri(raw);

  if (raw.startsWith("z.") && canCompress()) {
    try {
      const list = tryJson(utf8.decode(await pipeThrough(fromBase64(raw.slice(2)), new DecompressionStream("deflate-raw"))));
      return list?.length ? list : null;
    } catch { return null; }
  }
  if (raw.startsWith("j.")) {
    try { return tryJson(utf8.decode(fromBase64(raw.slice(2)))) || null; } catch { return null; }
  }
  // JSON as it is.
  const direct = tryJson(raw) || tryLines(raw);
  if (direct?.length) return direct;
  // Base64 of any of the above (old links: base64 of UTF-8 lines).
  try {
    const text = utf8.decode(fromBase64(raw));
    const parsed = tryJson(text) || tryJson(safeDecodeUri(text)) || tryLines(text);
    if (parsed?.length) return parsed;
  } catch { /* not base64 */ }
  return null;
}

/** The share data in an address (hash or ?share=), or "". */
export function shareDataIn(location = globalThis.location) {
  const hash = String(location?.hash || "").replace(/^#/, "");
  const fromHash = /(?:^|&)share=([^&]*)/.exec(hash)?.[1];
  if (fromHash) return fromHash;
  try { return new URLSearchParams(location?.search || "").get("share") || ""; } catch { return ""; }
}

/** A Recents title that is encoded share data rather than words. */
export function looksEncoded(title) {
  const s = String(title || "").trim();
  return /%[0-9A-F]{2}.*%[0-9A-F]{2}/i.test(s) || /^[A-Za-z0-9+/_=-]{24,}…?$/.test(s) || /^[UA]\|/.test(s);
}
