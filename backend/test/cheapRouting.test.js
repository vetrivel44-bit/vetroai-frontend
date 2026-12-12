const test = require("node:test");
const assert = require("node:assert/strict");

const { classifyComplexity } = require("../src/services/queryComplexity");
const providerManager = require("../src/services/ProviderManager");
const { config } = require("../src/config/env");

const level = (q, ctx) => classifyComplexity(q, ctx).level;

test("small talk, thanks and questions about VetroAI are easy, even mid-conversation", () => {
  for (const q of ["hi", "hello bro", "thank you so much", "ok bye", "how are you", "who are you", "what can you do"]) {
    assert.equal(level(q, { priorTurns: 6 }), "easy", q);
  }
});

test("a short, simple opening question is easy", () => {
  for (const q of ["what is photosynthesis", "capital of australia?", "who wrote thirukkural", "meaning of serendipity"]) {
    assert.equal(level(q), "easy", q);
  }
});

test("real work is hard: code, maths, writing tasks, analysis, detail", () => {
  for (const q of [
    "fix this: `const x = [1,2,3].map(n => n*2`",
    "write a python function to reverse a linked list",
    "solve 3x + 7 = 22",
    "what is 234 * 19",
    "write an essay on climate change",
    "compare react vs vue for a startup",
    "explain transformers step by step",
    "analyse my business plan",
  ]) {
    assert.equal(level(q), "hard", q);
  }
});

test("heavy modes, attachments and long messages are hard", () => {
  assert.equal(level("hi", { mode: "design" }), "hard");
  assert.equal(level("what is this", { fileNames: ["sales.csv"] }), "hard");
  assert.equal(level("what is this", { hasImages: true }), "hard");
  assert.equal(level("tell me about it ".repeat(30)), "hard");
});

test("a short follow-up in a conversation is left to the normal router", () => {
  assert.equal(level("and why is that", { priorTurns: 4 }), "unknown");
  assert.equal(level("now do it for 2025", { priorTurns: 2 }), "unknown");
});

// ─── routing ─────────────────────────────────────────────────────────────────

function withProviders(configured, fn) {
  const saved = { isConfigured: providerManager.isConfigured, key: config.airouterApiKey, cheap: config.cheapRouting };
  providerManager.isConfigured = (name) => configured.includes(name);
  // No decider key: a decider call fails at once and falls back to weights.
  config.airouterApiKey = "";
  return Promise.resolve(fn()).finally(() => {
    providerManager.isConfigured = saved.isConfigured;
    config.airouterApiKey = saved.key;
    config.cheapRouting = saved.cheap;
  });
}

test("an easy message in Auto goes to the cheapest healthy provider", () =>
  withProviders(["fable", "chatgpt", "airouter", "groq"], async () => {
    config.cheapRouting = true;
    // AI Router first: on Auto it answers with Claude Haiku 5.5, cheap and strong.
    assert.equal(await providerManager.smartRoute("normal", "auto", "hi"), "airouter");
    // AI Router down: the next cheapest, not the premium ones.
    providerManager.providers.airouter.isSuspended = true;
    providerManager.providers.airouter.lastFailure = Date.now();
    try {
      assert.equal(await providerManager.smartRoute("normal", "auto", "what is photosynthesis"), "groq");
    } finally {
      providerManager.providers.airouter.isSuspended = false;
    }
  }));

test("when only premium providers are set up, an easy message still gets an answer", () =>
  withProviders(["fable", "chatgpt"], async () => {
    config.cheapRouting = true;
    assert.ok(["fable", "chatgpt"].includes(await providerManager.smartRoute("normal", "auto", "hi")));
  }));

test("a model picked in the picker is never overridden, even for an easy message", () =>
  withProviders(["fable", "groq"], async () => {
    config.cheapRouting = true;
    assert.equal(await providerManager.smartRoute("normal", "fable", "hi"), "fable");
  }));

test("hard messages and CHEAP_ROUTING=off keep the normal weight-based pick", () =>
  withProviders(["fable", "groq"], async () => {
    config.cheapRouting = true;
    assert.equal(await providerManager.smartRoute("design", "auto", "hi"), "fable");
    config.cheapRouting = false;
    assert.equal(await providerManager.smartRoute("normal", "auto", "hi"), "groq");
  }));
