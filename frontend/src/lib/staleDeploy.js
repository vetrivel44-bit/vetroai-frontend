// A tab opened before a new version was deployed asks the server for files of
// the old version ("reportPdf-B10IF1pi.js"). Their names carry a hash that
// changes on every build, and the host deletes the old ones, so the request
// comes back as the home page (HTML) and the browser says "Failed to fetch
// dynamically imported module". Every deploy broke PDF export, charts and
// diagrams in every tab left open.
//
// Two things here: a tab that finds out it is out of date says so, with a
// Reload button, before and when it matters; and an error from a missing
// file reads as "VetroAI was updated" instead of a browser message.

const CHUNK_ERROR = /dynamically imported module|importing a module script failed|error loading dynamically|ChunkLoadError|Unable to preload CSS|Loading chunk [\w-]+ failed/i;

/** Whether an error is a lazily loaded file that couldn't be fetched. */
export function isChunkLoadError(error) {
  const text = typeof error === "string" ? error : `${error?.name || ""} ${error?.message || ""}`;
  return CHUNK_ERROR.test(text);
}

/** What to tell the user: plain words for a missing file, the error's own message otherwise. */
export function friendlyError(error, fallback = "Something went wrong.") {
  if (isChunkLoadError(error)) return "VetroAI was updated while this page was open. Reload the page, then try again.";
  return error?.message || fallback;
}

const ENTRY = /\/assets\/(main-[A-Za-z0-9_-]+\.js)/;

/** The app's main file name in a page's HTML or in a script address ("main-Cta4Qq5o.js"), or "". */
export function entryFile(text) {
  return ENTRY.exec(String(text || ""))?.[1] || "";
}

/** True when the server's page runs a different build than the one loaded here. */
export function isNewerBuild(serverHtml, loadedSrc) {
  const served = entryFile(serverHtml);
  const loaded = entryFile(loadedSrc);
  return Boolean(served && loaded && served !== loaded);
}

const BANNER_ID = "vetro-update-banner";

/** Shows (once) a small bar: "VetroAI was updated" with a Reload button. */
export function showUpdateBanner(message = "VetroAI was updated. Reload to get the latest version.") {
  if (typeof document === "undefined" || document.getElementById(BANNER_ID)) return;
  const bar = document.createElement("div");
  bar.id = BANNER_ID;
  bar.setAttribute("role", "status");
  bar.style.cssText = "position:fixed;left:50%;bottom:92px;transform:translateX(-50%);z-index:100000;display:flex;align-items:center;gap:12px;max-width:min(92vw,520px);padding:10px 12px 10px 16px;border-radius:12px;background:#1f1e1d;color:#f5f1ea;font:500 14px/1.4 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.28)";
  const text = document.createElement("span");
  text.textContent = message;
  const reload = document.createElement("button");
  reload.type = "button";
  reload.textContent = "Reload";
  reload.style.cssText = "flex:none;border:0;border-radius:8px;padding:6px 12px;background:#d97757;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer";
  reload.addEventListener("click", () => window.location.reload());
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Dismiss");
  close.textContent = "×";
  close.style.cssText = "flex:none;border:0;background:transparent;color:inherit;font:400 20px/1 system-ui,sans-serif;cursor:pointer;opacity:.7";
  close.addEventListener("click", () => bar.remove());
  bar.append(text, reload, close);
  document.body.appendChild(bar);
}

const CHECK_EVERY_MS = 10 * 60 * 1000;

async function checkForUpdate() {
  try {
    const loaded = [...document.scripts].map((s) => s.src).find((src) => entryFile(src));
    if (!loaded) return; // the dev server has no hashed files
    const response = await fetch(`/?v=${Date.now()}`, { cache: "no-store" });
    if (response.ok && isNewerBuild(await response.text(), loaded)) showUpdateBanner();
  } catch { /* offline: nothing to tell */ }
}

/**
 * Starts watching: a failed lazy file (Vite's event) shows the banner at
 * once, and the server's build is compared with this one when the tab comes
 * back into view and every ten minutes, so the bar appears before a click
 * fails. Nothing reloads by itself: a reply may be on its way.
 */
export function installUpdateGuard() {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    showUpdateBanner("VetroAI was updated and this feature needs the new version. Reload to continue.");
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (isChunkLoadError(event.reason)) showUpdateBanner("VetroAI was updated and this feature needs the new version. Reload to continue.");
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });
  setInterval(checkForUpdate, CHECK_EVERY_MS);
}
