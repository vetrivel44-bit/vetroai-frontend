const test = require("node:test");
const assert = require("node:assert/strict");

const { aboutAttachedDocument } = require("../src/services/documentQuestion");
const orchestrator = require("../src/services/AIOrchestrator");
const providerManager = require("../src/services/ProviderManager");

test("a follow-up about the attached order is the document; a fresh question is not", () => {
  const earlier = "Here is the order\n\n[Files the user attached with this message]\nAttached file (senthur mur.txt):\nAppeal by Sri Senthur Murugan Traders.";
  assert.equal(aboutAttachedDocument([
    { role: "user", content: earlier },
    { role: "assistant", content: "I only saw the first pages." },
    { role: "user", content: "did they win the case?" },
  ]), true);
  assert.equal(aboutAttachedDocument([
    { role: "user", content: earlier },
    { role: "user", content: "capital of france" },
  ]), false);
  assert.equal(aboutAttachedDocument([
    { role: "user", content: "Attached file (order.pdf, PDF, 9 pages):\nThe appeal is allowed.\n\nUser's question about the file: what are they saying" },
  ]), true);
  assert.equal(aboutAttachedDocument([{ role: "user", content: "did they win the case?" }]), false);
});

function withAdapters(t, adapters) {
  const originals = [];
  const patch = (target, name, fn) => { originals.push([target, name, target[name]]); target[name] = fn; };
  patch(providerManager, "isConfigured", (name) => name in adapters);
  patch(providerManager, "getAdapter", (name) => adapters[name]);
  patch(providerManager, "updateMetrics", () => {});
  for (const p of Object.values(providerManager.providers)) { p.isSuspended = false; p.consecutiveErrors = 0; }
  t.after(() => {
    for (const [target, name, fn] of originals.reverse()) target[name] = fn;
    for (const p of Object.values(providerManager.providers)) { p.isSuspended = false; p.consecutiveErrors = 0; }
  });
}

const say = (text) => (async function* () {
  yield `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n`;
  yield "data: [DONE]\n";
})();

test("Auto answers a document follow-up with Gemini 2.5 Flash Lite and does not search", async (t) => {
  const calls = [];
  let searches = 0;
  const previousSearch = orchestrator.setSearchWeb(async () => { searches += 1; return { context: "SOURCES:\n[1] unrelated", results: [] }; });
  t.after(() => orchestrator.setSearchWeb(previousSearch));
  withAdapters(t, {
    airouter: { generateStream: async (_m, options) => { calls.push(options?.airouterModel); return say("The appeal was allowed. They won."); } },
    gemini: { generateStream: async () => { calls.push("gemini"); return say("no"); } },
  });
  const written = [];
  const res = { write: (chunk) => written.push(chunk), end: () => {}, writableEnded: false, locals: {} };
  const ok = await orchestrator.processRequest("doc_follow", {
    messages: [
      { role: "user", content: "See the order\n\n[Files the user attached with this message]\nAttached file (senthur mur.txt):\nIn the appeal of Sri Senthur Murugan Traders the order dated 27 November 2026 allows the appeal." },
      { role: "assistant", content: "I could not see the last page." },
      { role: "user", content: "did they win the case?" },
    ],
    mode: "normal",
    provider: "Auto",
    webSearch: "true",
    options: {},
  }, res);
  assert.equal(ok, true);
  assert.equal(searches, 0, "the order is not replaced by a web search");
  assert.equal(calls[0], "google/gemini-2.5-flash-lite");
  const events = written.join("").split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
  assert.ok(events.some((e) => e.type === "model" && e.data === "Gemini 2.5 Flash Lite"));
});
