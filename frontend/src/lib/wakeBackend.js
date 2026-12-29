// Waits for a sleeping server to start.
//
// The backend's free host stops it after 15 idle minutes, and starting takes
// up to a minute or more. Meanwhile the host's own error page answers without
// CORS headers, which the browser reports as "blocked by CORS policy" /
// "Failed to fetch". Chat used to retry once, 0.8 s later, and give up.

const MAX_WAIT_MS = 150000;
// One request may be held by the host until the server is up.
const REQUEST_MS = 60000;
// Asking too often makes the host refuse (HTTP 429), so the gap grows.
const GAPS_MS = [2000, 4000, 6000, 8000];

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, ms);
    if (signal?.aborted) abort(); else signal?.addEventListener("abort", abort, { once: true });
  });
}

/**
 * Resolves to true once the server answers its health check, or false after
 * `maxWaitMs`. `onWaiting(ms)` is called each time it still isn't up. Throws
 * AbortError when `signal` is aborted (the user pressed stop).
 */
export async function waitForBackend(apiBase, { signal, onWaiting, fetchImpl = globalThis.fetch, maxWaitMs = MAX_WAIT_MS, gaps = GAPS_MS } = {}) {
  const started = Date.now();
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const left = maxWaitMs - (Date.now() - started);
    if (left <= 0) return false;
    // Stops waiting for this one request after a while, or when the user stops.
    const one = new AbortController();
    const stop = () => one.abort();
    const timer = setTimeout(stop, Math.min(REQUEST_MS, left));
    signal?.addEventListener("abort", stop, { once: true });
    try {
      const res = await fetchImpl(`${apiBase}/health`, { cache: "no-store", signal: one.signal });
      if (res.ok) return true;
    } catch { /* still starting */ } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    onWaiting?.(Date.now() - started);
    await pause(gaps[Math.min(attempt, gaps.length - 1)], signal);
  }
}
