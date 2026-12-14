const test = require("node:test");
const assert = require("node:assert/strict");
const providerManager = require("../src/services/ProviderManager");
const orchestrator = require("../src/services/AIOrchestrator");
const { estimateTokens, fitRequest } = require("../src/providers/groqAdapter");

const streamOf = (lines) => new ReadableStream({ start(c) { for (const l of lines) c.enqueue(new TextEncoder().encode(`${l}\n\n`)); c.close(); } });

function withGroq(t, onCall) {
  const originals = [];
  const patch = (target, name, fn) => { originals.push([target, name, target[name]]); target[name] = fn; };
  const adapters = { groq: { generateStream: async (messages, options) => { onCall(messages, options); return streamOf(['data: {"choices":[{"delta":{"content":"Here you go!"}}]}']); } } };
  patch(providerManager, "getBestProvider", () => "groq");
  patch(providerManager, "getAdapter", (name) => adapters[name]);
  patch(providerManager, "getAvailableProviders", () => ["groq"]);
  patch(providerManager, "isConfigured", (name) => name in adapters);
  patch(providerManager, "updateMetrics", () => {});
  patch(providerManager, "suspendProvider", () => {});
  t.after(() => { for (const [target, name, fn] of originals.reverse()) target[name] = fn; });
}

// A shortened copy of the app's quiz brief (frontend lib/quizSetup.js).
const BRIEF = "Quiz settings: difficulty Hard; total 25 marks. Your whole reply is one short encouraging line and then one ```quiz block of strict JSON; never write an answer key as text. "
  + "Every question is multiple choice. ".repeat(60);

test("a quiz on VetroAI Fast gets a short tutor prompt, leaving room to write the whole quiz", async (t) => {
  let seen;
  withGroq(t, (messages, options) => { seen = { messages, options }; });
  const res = { write: () => {}, end: () => {}, writableEnded: false };
  await orchestrator.processRequest("t_quiz", {
    messages: [{ role: "user", content: `Make a hard quiz for 25 marks on biology\n\n${BRIEF}` }],
    mode: "normal", provider: "Groq", options: { maxTokens: 16000 },
  }, res);
  const system = seen.messages[0].content;
  assert.match(system, /expert tutor and examiner/);
  assert.doesNotMatch(system, /CHOOSING|# FORMAT/, "not the ~5k-token chat prompt");
  const fitted = fitRequest(seen.messages, seen.options.maxTokens);
  assert.ok(fitted.maxTokens >= 5000, `only ${fitted.maxTokens} tokens left for the quiz`);
  assert.ok(estimateTokens(seen.messages) < 2500);
});

test("an ordinary question on VetroAI Fast keeps its usual prompt", async (t) => {
  let seen;
  withGroq(t, (messages) => { seen = messages; });
  const res = { write: () => {}, end: () => {}, writableEnded: false };
  await orchestrator.processRequest("t_plain", { messages: [{ role: "user", content: "What is osmosis?" }], mode: "normal", provider: "Groq", options: { maxTokens: 2048 } }, res);
  assert.doesNotMatch(seen[0].content, /expert tutor and examiner/);
});

test("a quiz doesn't convene the council of other models first", async () => {
  const council = require("../src/services/councilService");
  const src = require("node:fs").readFileSync(require.resolve("../src/services/AIOrchestrator"), "utf8");
  assert.match(src, /!isQuizBrief\(userQuery\) && council\.needsCouncil/);
  // Without that check the brief's own words would convene it on Deep/Max.
  assert.equal(council.needsCouncil({ query: `Make a quiz\n\n${BRIEF}`, effort: "deep" }), true);
});
