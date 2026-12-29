const test = require("node:test");
const assert = require("node:assert/strict");

const searchController = require("../src/controllers/searchController");
let searched = null;
searchController.searchWeb = async (query, options) => {
  searched = { query, options };
  return { context: "[1] RBI raises repo rate to 6.00% from 5.50% on 4 December 2026", results: [{ title: "RBI raises repo rate", url: "https://example.com/rbi" }] };
};

const { config } = require("../src/config/env");
const airouter = require("../src/providers/airouterAdapter");
const orchestrator = require("../src/services/AIOrchestrator");
const providerManager = require("../src/services/ProviderManager");
const intent = require("../src/services/searchIntentService");

const say = (text) => (async function* () {
  yield `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n`;
  yield "data: [DONE]\n";
})();

async function chat(t, draft, corrected) {
  const undo = [];
  const patch = (target, name, value) => { const was = target[name]; undo.push(() => { target[name] = was; }); target[name] = value; };
  const asked = [];
  patch(config, "airouterApiKey", "");
  patch(providerManager, "isConfigured", (name) => name === "airouter");
  patch(providerManager, "getAdapter", () => ({ generateStream: async () => say(draft), reasonsNatively: () => true }));
  patch(providerManager, "updateMetrics", () => {});
  patch(airouter, "complete", async (messages) => { asked.push(messages[messages.length - 1].content); return corrected; });
  intent.clearCache();
  intent.setModel(async (m) => (/Rewrite the user's/.test(m[0].content) ? "RBI repo rate December 2026\nRBI governor December 2026" : "SEARCH"));
  t.after(() => { undo.reverse().forEach((f) => f()); intent.setModel(async () => { throw new Error("no model in tests"); }); intent.clearCache(); });
  const input = "What is the RBI repo rate right now and who is the RBI governor?";
  const written = [];
  await orchestrator.processRequest("t", { messages: [{ role: "user", content: input }], mode: "normal", provider: "Auto", webSearch: "true", clock: { now: new Date("2026-12-22T06:00:00Z"), timeZone: "Asia/Kolkata", known: true }, options: {} },
    { write: (c) => written.push(c), end() {}, writableEnded: false, locals: {} });
  const events = written.join("").split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  return { asked, events, shown: events.filter((e) => e.type === "content").map((e) => e.data).join("") };
}

test("a wrong rate on screen is replaced with the corrected answer", async (t) => {
  const { asked, events, shown } = await chat(t, "The repo rate is 6.50% as of 8 Dec 2026 [1].", "The repo rate is 6.00% as of 4 December 2026 [1].");
  assert.deepEqual(searched.options.queries, ["RBI repo rate December 2026", "RBI governor December 2026"]);
  assert.equal(asked.length, 1);
  const swap = events.find((e) => e.type === "content_replace");
  assert.ok(shown.includes(swap.data.find), "the app can find the text to replace");
  assert.match(swap.data.replace, /6\.00%/);
});

test("a right answer isn't checked by a model", async (t) => {
  const { asked, events } = await chat(t, "The repo rate is 6% as of 4 Dec 2026 [1].", "x");
  assert.equal(asked.length, 0);
  assert.equal(events.some((e) => e.type === "content_replace"), false);
});
