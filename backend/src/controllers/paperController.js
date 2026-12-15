const ApiError = require("../utils/apiError");
const logger = require("../utils/logger");
const usage = require("../services/usageService");
const { buildPaper } = require("../services/paperService");

// The usage model a paper is counted as: one premium message for the whole
// paper (config/usageLimits.js matches "research").
const PAPER_MODEL = "VetroAI Research Paper";
const MAX_PAPERS = 5;
const MAX_PAPER_CHARS = 60000;

// POST /api/paper { topic, papers?: [{ name, text }], provider?, modelLabel? }
// — server-sent events (see paperService.buildPaper for the event types).
// The reader leaving stops the writing.
async function paper(req, res) {
  const topic = String(req.body?.topic || "").trim().slice(0, 1000);
  const papers = (Array.isArray(req.body?.papers) ? req.body.papers : [])
    .slice(0, MAX_PAPERS)
    .map((p) => ({ name: String(p?.name || "").slice(0, 200), text: String(p?.text || "").slice(0, MAX_PAPER_CHARS) }))
    .filter((p) => p.text.trim());
  if (!topic && !papers.length) throw new ApiError(400, "topic or papers is required");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let closed = false;
  const cancel = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) { closed = true; cancel.abort(); }
  });
  const send = (type, data, extra) => { if (!closed) res.write(`data: ${JSON.stringify({ type, data, ...(extra || {}) })}\n\n`); };

  const usageId = usage.identityOf(req);
  try {
    const gate = await usage.check(usageId.key, usageId.plan, PAPER_MODEL, Date.now(), usageId.cloud);
    if (!gate.allowed) {
      send("error", usage.limitMessage(gate.block, PAPER_MODEL), { code: "USAGE_LIMIT", usage: { ...gate.block, model: PAPER_MODEL } });
      return res.end();
    }
  } catch (err) {
    logger.warn("paper.usageCheckFailed", { error: err.message }); // never block on a usage-store error
  }

  const heartbeat = setInterval(() => { if (!closed) res.write(": ping\n\n"); }, 12000);
  try {
    const written = await buildPaper(topic || "a research paper based on the attached papers", {
      papers,
      preferredProvider: String(req.body?.provider || ""),
      modelLabel: String(req.body?.modelLabel || req.body?.provider || ""),
      send,
      signal: cancel.signal,
    });
    if (written > 0) {
      usage.record(usageId.key, usageId.plan, PAPER_MODEL, Date.now(), usageId.cloud)
        .catch((err) => logger.warn("paper.usageRecordFailed", { error: err.message }));
    }
    logger.info("paper.done", { written, attached: papers.length, cancelled: closed });
  } catch (err) {
    if (!closed) {
      logger.error("paper.failed", { error: err.message });
      send("error", err.message || "The paper couldn't be written. Please try again.");
    }
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}

module.exports = { paper, PAPER_MODEL };
