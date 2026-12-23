const ApiError = require("../utils/apiError");
const logger = require("../utils/logger");
const { config } = require("../config/env");
const usage = require("../services/usageService");
const airouter = require("../providers/airouterAdapter");
const overview = require("../services/audioOverview");
const { clientClock, clockLine } = require("../services/clockService");

// One overview counts as one premium message, however long it is.
const USAGE_MODEL = "Audio Overview";
const WRITE_TIMEOUT_MS = 180000;

const write = (messages, { try: n = 0 } = {}) => {
  const models = [config.audioOverviewModel, ...(config.airouterAutoModels || [])].filter(Boolean);
  return airouter.complete(messages, { temperature: 0.7, maxTokens: 16000, timeoutMs: WRITE_TIMEOUT_MS, model: models[n % models.length] });
};

// POST /api/audio-overview { text | topic, title?, language, length } →
// server-sent events: status, script { title, lines, language, sources }, error.
async function script(req, res) {
  const text = String(req.body?.text || "").trim();
  const topic = String(req.body?.topic || "").replace(/\s+/g, " ").trim().slice(0, 300);
  const title = String(req.body?.title || "").trim().slice(0, 200);
  const language = String(req.body?.language || "en").toLowerCase().slice(0, 8);
  const length = String(req.body?.length || "standard");
  if (!text && !topic) throw new ApiError(400, "Add some text, a file or a topic first.");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  let closed = false;
  res.on("close", () => { if (!res.writableEnded) closed = true; });
  const send = (type, data, extra) => { if (!closed) res.write(`data: ${JSON.stringify({ type, data, ...(extra || {}) })}\n\n`); };
  const heartbeat = setInterval(() => { if (!closed) res.write(": ping\n\n"); }, 12000);

  try {
    const who = usage.identityOf(req);
    try {
      const gate = await usage.check(who.key, who.plan, USAGE_MODEL, Date.now(), who.cloud);
      if (!gate.allowed) {
        send("error", usage.limitMessage(gate.block, USAGE_MODEL), { code: "USAGE_LIMIT", usage: { ...gate.block, model: USAGE_MODEL } });
        return;
      }
    } catch (err) {
      logger.warn("audioOverview.usageCheckFailed", { error: err.message }); // never block on a usage-store error
    }

    const clock = clientClock(req.body || {});
    let source = text;
    let sources = [];
    if (!text) {
      send("status", "Finding good sources…");
      // Loaded here: tests replace it.
      const found = await require("./searchController").searchWeb(topic, { clock, effort: "deep" });
      if (!found.results.length) throw new Error("Nothing was found on that topic. Try other words, or paste some text.");
      source = found.context;
      sources = found.results.slice(0, 12).map((r) => ({ title: r.title || r.url, url: r.url }));
    }
    if (closed) return;
    send("status", "Writing the conversation…");
    const result = await overview.writeScript({ source, title: title || topic, language, length, dated: clockLine(clock), ask: write });
    send("script", { ...result, sources });
    if (!closed) {
      usage.record(who.key, who.plan, USAGE_MODEL, Date.now(), who.cloud).catch((err) => logger.warn("audioOverview.usageRecordFailed", { error: err.message }));
    }
    logger.info("audioOverview.done", { language, length, lines: result.lines.length, fromTopic: !text });
  } catch (err) {
    logger.warn("audioOverview.failed", { error: err.message, cause: err.cause?.message });
    send("error", err.message || "The audio overview couldn't be made. Please try again.");
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}

// POST /api/audio-overview/speech { turns: [{ host, text, mood }], language,
// engine? } → MP3 of that exchange.
// X-Overview-Engine says which voices read it; the app sends it back so the
// hosts keep their voices.
async function speech(req, res) {
  const { turns, language, engine } = req.body || {};
  if (!Array.isArray(turns) || !turns.length) throw new ApiError(400, "turns are required");
  let audio;
  try {
    audio = await overview.speakTurns({ turns, language: String(language || "en").toLowerCase(), engine: String(engine || "") });
  } catch (err) {
    throw new ApiError(503, err.message);
  }
  res.setHeader("Content-Type", audio.contentType);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Overview-Engine", audio.engine);
  res.end(audio.buffer);
}

module.exports = { script, speech, USAGE_MODEL };
