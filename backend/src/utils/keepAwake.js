// Keeps a free Render instance from falling asleep.
//
// Render stops a free web service after 15 minutes without a request. While
// it starts again, Render's own error page (HTTP 429/502) answers for the
// app. That page has no CORS headers, so the browser reported "blocked by
// CORS policy" and the chat failed, though the app's CORS was fine. The
// GitHub schedule meant to prevent it (scheduled-tasks.yml, every 10 minutes)
// really runs every few hours. So the server asks for its own public address
// every 10 minutes, which counts as a request.
//
// RENDER_EXTERNAL_URL is set by Render; anywhere else this does nothing.
// KEEP_AWAKE=off turns it off (on a paid instance it isn't needed).

const logger = require("./logger");

const PING_EVERY_MS = 10 * 60 * 1000;

function startKeepAwake({ url = process.env.RENDER_EXTERNAL_URL, setting = process.env.KEEP_AWAKE, fetchImpl = globalThis.fetch, everyMs = PING_EVERY_MS } = {}) {
  if (!url || /^(off|false|0|no)$/i.test(String(setting || "").trim())) return null;
  const target = `${String(url).replace(/\/+$/, "")}/api/health`;
  const ping = async () => {
    try {
      const res = await fetchImpl(target, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) logger.warn("keepAwake.failed", { status: res.status });
    } catch (err) {
      logger.warn("keepAwake.failed", { message: err.message });
    }
  };
  const timer = setInterval(ping, everyMs);
  timer.unref?.();
  logger.info("keepAwake.started", { everyMinutes: everyMs / 60000 });
  return timer;
}

module.exports = { startKeepAwake, PING_EVERY_MS };
