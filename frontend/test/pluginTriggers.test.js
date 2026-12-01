import test from "node:test";
import assert from "node:assert/strict";

import { PLUGIN_CATALOG, pluginsForPrompt } from "../src/plugins/catalog.js";

const allOn = Object.fromEntries(PLUGIN_CATALOG.map((plugin) => [plugin.id, { installed: true }]));

// Matched anywhere in the text, "live" set off Web Search for "are u alive"
// (a question to VetroAI about itself) and "deliver".
test("plugin trigger words count only as whole words", () => {
  for (const q of ["are u alive", "deliver my parcel", "give an example", "write a paragraph", "replace this word", "a resource list", "olive oil recipe"]) {
    assert.deepEqual(pluginsForPrompt(allOn, q), [], q);
  }
});

test("trigger words still match with plain endings, and @mentions still work", () => {
  assert.deepEqual(pluginsForPrompt(allOn, "latest news"), ["web-search"]);
  assert.ok(pluginsForPrompt(allOn, "ipl matches today").includes("sports-live"));
  assert.ok(pluginsForPrompt(allOn, "studying for exams").includes("study-coach"));
  assert.ok(pluginsForPrompt(allOn, "restaurants near me").includes("maps"));
  assert.ok(pluginsForPrompt(allOn, "@web who is the cm").includes("web-search"));
  assert.deepEqual(pluginsForPrompt({}, "latest news"), [], "only installed plugins");
});

// A typed-out question paper switched on PDF Tools, Charts, Docs and Study
// from words inside the questions ("pdf", "graph", "compare", "notes").
const PAPER = [
  "Answer these questions as a PDF, medium length.",
  "1. (a) Define Young's modulus. (2 marks)",
  "2. Draw the front view of an L-shaped block for the exam. (10 marks)",
  "3. Plot the graph of y = x^2 - 2x - 3 and mark its roots. (5 marks)",
  "4. Compare mitosis and meiosis, with notes. (5 marks)",
].join("\n");

test("words inside the questions of a paper don't switch plugins on", () => {
  const ids = pluginsForPrompt(allOn, PAPER);
  for (const id of ["chart-maker", "study-coach"]) assert.ok(!ids.includes(id), `${id} came in from a question's words`);
  // The same words in a request of their own still switch them on.
  assert.ok(pluginsForPrompt(allOn, "plot the graph of y = x^2 - 4").includes("chart-maker"));
  assert.ok(pluginsForPrompt(allOn, "help me with notes for my exam").includes("study-coach"));
});

test("a document for download gets no plugin from a word, but a picked one stays", () => {
  assert.deepEqual(pluginsForPrompt(allOn, PAPER, [], { triggers: false }), []);
  assert.deepEqual(pluginsForPrompt(allOn, "answer these as a PDF: latest news on EVs", ["web-search"], { triggers: false }), ["web-search"]);
  assert.ok(pluginsForPrompt(allOn, "@pdf what does page 2 say", [], { triggers: false }).includes("pdf-tools"), "typed @name still counts");
});
