"use strict";

// Voice mode's head start: the reply is begun the moment the words are known.
//
// The app used to get the words back, send them to /api/chat, read the first
// sentence and ask /api/tts for it: three trips between the phone and the
// server, one after another, before anything was heard. Now the recording
// comes with what the next chat request will need, and as soon as it's
// written down the server runs that very request on its own, keeping what it
// would have sent, and has the first sentence spoken. The chat request, when
// it arrives, is given what's ready and then the rest as it comes.
//
// It is the same request, run early: if what the app then sends differs in
// any way (a plugin came in, another mode, an edited history), the head start
// is thrown away and the message is answered as usual.

const crypto = require("crypto");
const logger = require("../utils/logger");
const { firstSpoken } = require("../utils/firstSpoken");
const { clientClock } = require("./clockService");

const KEEP_MS = 20000; // not asked for by then: the turn was dropped
const MAX_HEADS = 200;
const heads = new Map();

// Everything that shapes the reply, by name (the log says which one differed).
const shapeOf = (p) => Object.fromEntries(Object.entries({
  messages: p.messages, mode: p.mode || "normal", memories: p.memories || [], // A form field's line breaks arrive as \r\n, those inside the head's JSON don't.
  systemPrompt: String(p.systemPrompt || "").replace(/\r\n?/g, "\n"), browse: Boolean(p.browse),
  plugins: p.activePlugins || [], pluginContext: p.pluginContext || [], effort: p.effort || "", timeZone: p.clock?.timeZone || "",
  temperature: Number(p.options?.temperature), video: p.videoGiven || null, attachments: Boolean(p.hasAttachments),
}).map(([name, value]) => [name, JSON.stringify(value)]));

/** Stands in for the response: keeps what's written, and passes it on once there's a reader. */
function createRecording(onContent) {
  const written = [];
  let reader = null;
  let readyNow;
  const ready = new Promise((resolve) => { readyNow = resolve; });
  return {
    locals: {}, headersSent: true, writableEnded: false,
    ready, searched: false, started: false,
    setHeader() {}, flushHeaders() {}, on() { return this; }, once() { return this; },
    write(chunk) {
      const text = String(chunk);
      written.push(text);
      reader?.write(text);
      if (text.startsWith("data: ")) {
        try {
          const event = JSON.parse(text.slice(6));
          if (event.type === "search" || event.type === "sources" || (event.type === "status" && /^(?:searching|checking the web)/i.test(event.data))) this.searched = true;
          if (event.type === "content") { this.started = true; onContent(event.data); }
        } catch { /* not one of ours */ }
      }
      if (this.started || this.searched) readyNow();
      return true;
    },
    end() { this.writableEnded = true; readyNow(); },
    readInto(res) { for (const text of written) res.write(text); reader = res; },
  };
}

/**
 * Begins the reply to `text`. `head` is what the app sent with the recording:
 * { messages (before this one), systemPrompt, memories, effort, temperature,
 *   clientTimeZone, voice, rate }. Resolves to an id for the chat request.
 */
function startHead(text, head) {
  // Loaded here: the orchestrator and the controller load a good part of the
  // server, and this file is loaded by one of the first routes.
  const orchestrator = require("./AIOrchestrator");
  const { normalizeMessages, sanitizePrompt, SYSTEM_PROMPT_LIMIT } = require("../controllers/chatController");
  const tts = require("./airouterTtsService");
  const before = Array.isArray(head?.messages) ? head.messages : [];
  const abort = new AbortController();
  const params = {
    messages: normalizeMessages([...before, { role: "user", content: text }], sanitizePrompt(text, false)),
    mode: "normal",
    memories: Array.isArray(head?.memories) ? head.memories : [],
    systemPrompt: String(head?.systemPrompt || "").trim().slice(0, SYSTEM_PROMPT_LIMIT),
    webSearch: true, // the server decides from the words, as it does for any voice turn
    browse: false, videoGiven: null, hasAttachments: false, fileNames: [], activePlugins: [], pluginContext: [],
    clock: clientClock(head || {}),
    effort: String(head?.effort || "balanced").slice(0, 16),
    voiceMode: true,
    signal: abort.signal,
    options: { temperature: Number(head?.temperature ?? 0.7), maxTokens: 300, drawing: false },
  };
  let reply = "";
  let spoken = false;
  const recording = createRecording((more) => {
    if (spoken) return;
    reply += more;
    const piece = firstSpoken(reply);
    if (!piece) return;
    spoken = true;
    tts.prepareSpeech({ text: piece, voice: head?.voice, rate: head?.rate });
  });
  const id = crypto.randomUUID();
  const shape = shapeOf(params);
  const done = orchestrator.processRequest(`head_${id.slice(0, 8)}`, params, recording)
    .then((answered) => answered === true, (err) => { logger.warn("voiceHead.failed", { error: err?.message }); return false; })
    .finally(() => recording.end());
  const timer = setTimeout(() => { if (heads.delete(id)) abort.abort(); }, KEEP_MS);
  timer.unref?.();
  heads.set(id, { shape, recording, done, abort, timer });
  if (heads.size > MAX_HEADS) { const oldest = heads.keys().next().value; heads.get(oldest)?.abort.abort(); heads.delete(oldest); }
  return id;
}

/**
 * The head start for this chat request, or null when there's none, it's for a
 * different request, or it came to nothing. Resolves to a function that sends
 * the reply to `res` and resolves to whether it was answered.
 */
async function claimHead(id, params) {
  const head = id ? heads.get(String(id)) : null;
  if (!head) return null;
  heads.delete(String(id));
  clearTimeout(head.timer);
  const drop = (why) => { head.abort.abort(); logger.info("voiceHead.dropped", { why }); return null; };
  const now = shapeOf(params);
  const differs = Object.keys(now).filter((name) => now[name] !== head.shape[name]);
  if (differs.length) return drop(`different ${differs.join(", ")}`);
  params.signal?.addEventListener?.("abort", () => head.abort.abort(), { once: true });
  await head.recording.ready;
  if (!head.recording.started && !head.recording.searched) return drop("no reply");
  // The app said this message needs no lookup (small talk, about itself).
  if (head.recording.searched && params.webSearch !== true) return drop("searched");
  return async (res) => {
    head.recording.readInto(res);
    const answered = await head.done;
    if (res.locals) Object.assign(res.locals, head.recording.locals);
    if (!res.writableEnded) res.end();
    logger.info("voiceHead.used", { answered });
    return answered;
  };
}

module.exports = { startHead, claimHead };
