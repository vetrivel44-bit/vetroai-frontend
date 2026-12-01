import test from "node:test";
import assert from "node:assert/strict";

import { isChunkLoadError, friendlyError, entryFile, isNewerBuild } from "../src/lib/staleDeploy.js";

// After a deploy, a tab left open asked for reportPdf-B10IF1pi.js, which the
// host had deleted (the server answered with the home page), and PDF export
// failed with the browser's own "Failed to fetch dynamically imported module".

test("a missing lazily loaded file is recognised, in every browser's wording", () => {
  for (const message of [
    "Failed to fetch dynamically imported module: https://vetroai-frontend.pages.dev/assets/reportPdf-B10IF1pi.js", // Chrome
    "error loading dynamically imported module: https://x.dev/assets/a.js", // Firefox
    "Importing a module script failed.", // Safari
    "Unable to preload CSS for /assets/index-abc.css",
    "Loading chunk 12 failed.",
  ]) {
    assert.equal(isChunkLoadError(new TypeError(message)), true, message);
    assert.equal(isChunkLoadError(message), true, `as text: ${message}`);
  }
  const named = new Error("boom");
  named.name = "ChunkLoadError";
  assert.equal(isChunkLoadError(named), true);
});

test("ordinary errors are not mistaken for it", () => {
  for (const error of [new Error("Network request failed"), new TypeError("x is not a function"), "Download failed.", null, undefined]) {
    assert.equal(isChunkLoadError(error), false, String(error));
  }
});

test("the user reads 'VetroAI was updated', not the browser's message", () => {
  const chunk = new TypeError("Failed to fetch dynamically imported module: https://x.dev/assets/reportPdf-B10IF1pi.js");
  assert.match(friendlyError(chunk), /VetroAI was updated while this page was open\. Reload the page, then try again\./);
  assert.doesNotMatch(friendlyError(chunk), /dynamically imported/);
  assert.equal(friendlyError(new Error("Out of memory")), "Out of memory");
  assert.equal(friendlyError({}, "Download failed."), "Download failed.");
});

test("a tab compares its own build with the one the server is serving", () => {
  const page = (file) => `<!doctype html><script type="module" crossorigin src="/assets/${file}"></script><link rel="modulepreload" href="/assets/react-vendor-C3C0z01s.js">`;
  assert.equal(entryFile(page("main-Cta4Qq5o.js")), "main-Cta4Qq5o.js");
  assert.equal(entryFile("https://vetroai-frontend.pages.dev/assets/main-Cta4Qq5o.js"), "main-Cta4Qq5o.js");
  assert.equal(entryFile("http://localhost:5180/src/main.jsx"), "", "the dev server has no hashed files");

  const loaded = "https://vetroai-frontend.pages.dev/assets/main-OLDHASH1.js";
  assert.equal(isNewerBuild(page("main-Cta4Qq5o.js"), loaded), true, "a new deploy");
  assert.equal(isNewerBuild(page("main-OLDHASH1.js"), loaded), false, "the same build");
  assert.equal(isNewerBuild("<html>offline page</html>", loaded), false, "no entry file: nothing to say");
  assert.equal(isNewerBuild(page("main-Cta4Qq5o.js"), ""), false, "dev server");
});
