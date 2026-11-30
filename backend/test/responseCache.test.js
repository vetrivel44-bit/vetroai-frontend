const test = require("node:test");
const assert = require("node:assert/strict");

const cache = require("../src/services/responseCache");
const { config } = require("../src/config/env");

const B = "normal|";

test.beforeEach(() => {
  cache.clear();
  config.responseCache = true;
  // No real embedding calls in tests: a fake that only says "same meaning"
  // for texts with the same letters (so word order alone never decides).
  cache.setEmbedder(async (text) => {
    const v = new Array(26).fill(0);
    for (const ch of text.toLowerCase()) if (ch >= "a" && ch <= "z") v[ch.charCodeAt(0) - 97]++;
    return v;
  });
});

test("the same question asked another way gets the stored answer", async () => {
  cache.store("What is photosynthesis?", B, "Photosynthesis is how plants make food from light.", "Groq");
  for (const q of ["what is photosynthesis", "What's photosynthesis", "explain photosynthesis", "can you explain photosynthesis to me?", "Define photosynthesis."]) {
    const hit = await cache.lookup(q, B);
    assert.ok(hit, q);
    assert.equal(hit.answer, "Photosynthesis is how plants make food from light.");
    assert.equal(hit.answeredBy, "Groq");
  }
});

test("a question that differs in any meaningful word never gets the stored answer", async () => {
  cache.store("capital of australia", B, "Canberra.", "Groq");
  cache.store("who invented the telephone", B, "Alexander Graham Bell.", "Groq");
  cache.store("is coffee good for health", B, "In moderation, yes.", "Groq");
  cache.store("explain photosynthesis", B, "A long explanation of photosynthesis.", "Groq");
  for (const q of [
    "capital of austria",
    "when was the telephone invented",
    "is coffee bad for health",
    "is coffee not good for health",
    "explain photosynthesis briefly",
    "explain photosynthesis in tamil",
  ]) {
    assert.equal(await cache.lookup(q, B), null, q);
  }
});

test("only the same mode and effort share answers", async () => {
  cache.store("explain gravity", "normal|quick", "Short.", "Groq");
  assert.equal(await cache.lookup("explain gravity", "normal|deep"), null);
  assert.ok(await cache.lookup("explain gravity", "normal|quick"));
});

test("time-bound, personal and creative questions are never cached", () => {
  for (const q of [
    "who is the prime minister of india",
    "latest iphone price",
    "weather in chennai today",
    "ipl score",
    "news about isro",
    "what happened in 2025",
    "best phone under 20000",
    "write a poem about rain",
    "tell me a joke",
    "summarise https://example.com/page",
    "fix this ```code```",
  ]) {
    assert.equal(cache.isCacheableQuestion(q), false, q);
  }
  assert.equal(cache.isCacheableQuestion("what is photosynthesis"), true);
});

test("answers that show they depend on time or sources are never stored", async () => {
  for (const answer of [
    "As of 2024, the population is 1.4 billion.",
    "It is currently the tallest building.",
    "According to [1], it was founded in 1998.",
    "My knowledge has a cut-off, so check the latest figures.",
  ]) {
    assert.equal(cache.store("how tall is the burj khalifa", B, answer, "Groq"), false, answer);
  }
  assert.equal(await cache.lookup("how tall is the burj khalifa", B), null);
});

test("entries expire", async () => {
  config.responseCacheTtlHours = 1;
  cache.store("explain osmosis", B, "Water moving across a membrane.", "Groq");
  const realNow = Date.now;
  Date.now = () => realNow() + 2 * 3600 * 1000;
  try {
    assert.equal(await cache.lookup("explain osmosis", B), null);
  } finally {
    Date.now = realNow;
    config.responseCacheTtlHours = 72;
  }
});

test("RESPONSE_CACHE=off stores and finds nothing", async () => {
  config.responseCache = false;
  assert.equal(cache.store("explain osmosis", B, "Water moving.", "Groq"), false);
  config.responseCache = true;
  assert.equal(await cache.lookup("explain osmosis", B), null);
});

// ─── in the chat path ────────────────────────────────────────────────────────

function chatHarness(answerText) {
  const orchestrator = require("../src/services/AIOrchestrator");
  const providerManager = require("../src/services/ProviderManager");
  let calls = 0;
  const adapter = {
    generateStream: async () => {
      calls++;
      return (async function* () {
        yield `data: ${JSON.stringify({ choices: [{ delta: { content: answerText }, finish_reason: "stop" }] })}\n`;
      })();
    },
  };
  const originals = [];
  const patch = (target, name, fn) => { originals.push([target, name, target[name]]); target[name] = fn; };
  patch(providerManager, "getBestProvider", () => "fake");
  patch(providerManager, "smartRoute", async () => "fake");
  patch(providerManager, "getAdapter", (name) => (name === "fake" ? adapter : undefined));
  patch(providerManager, "getAvailableProviders", () => ["fake"]);
  patch(providerManager, "isConfigured", (name) => name === "fake");
  patch(providerManager, "updateMetrics", () => {});
  const send = async (content, extra = {}) => {
    const written = [];
    const res = { write: (c) => written.push(c), end: () => {}, writableEnded: false };
    const ok = await orchestrator.processRequest(`t_${Math.random()}`, {
      messages: [{ role: "user", content }],
      mode: "normal",
      options: { maxTokens: 256 },
      ...extra,
    }, res);
    const events = written.join("").split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
    return { ok, text: events.filter((e) => e.type === "content").map((e) => e.data).join("") };
  };
  return { send, calls: () => calls, restore: () => originals.reverse().forEach(([t, n, f]) => { t[n] = f; }) };
}

test("a repeated timeless question is answered from the cache without a model call", async () => {
  const h = chatHarness("Osmosis is water moving across a membrane.");
  try {
    const first = await h.send("explain osmosis");
    assert.equal(first.text, "Osmosis is water moving across a membrane.");
    assert.equal(h.calls(), 1);
    const second = await h.send("Explain osmosis?");
    assert.equal(second.ok, true);
    assert.equal(second.text, "Osmosis is water moving across a membrane.");
    assert.equal(h.calls(), 1, "no second model call");
  } finally {
    h.restore();
  }
});

test("custom instructions or memories always get a fresh answer", async () => {
  const h = chatHarness("Osmosis is water moving across a membrane.");
  try {
    await h.send("explain osmosis");
    await h.send("explain osmosis", { systemPrompt: "Answer like a pirate." });
    await h.send("explain osmosis", { memories: ["Is a biology student"] });
    assert.equal(h.calls(), 3);
  } finally {
    h.restore();
  }
});
