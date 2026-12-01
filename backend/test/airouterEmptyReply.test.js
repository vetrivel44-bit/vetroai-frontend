const test = require("node:test");
const assert = require("node:assert/strict");

const orchestrator = require("../src/services/AIOrchestrator");
const providerManager = require("../src/services/ProviderManager");
const { config } = require("../src/config/env");

// "AI Router didn't answer. Trying AI Router again (2 of 5)", over and over:
// a model that thinks first (Claude Haiku on AI Router) spent every token of a
// Low-effort reply on thinking, the thinking came in a form that wasn't
// recognised, and the same request was sent again five times.

const sse = (frames) => new Response(frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join("") + "data: [DONE]\n\n").body;

async function ask(t, framesFor, options, effort = "quick") {
  const asked = [];
  const adapter = {
    reasonsNatively: () => true,
    reasoningAlwaysOn: () => true,
    generateStream: async (messages, opts) => { asked.push(opts.maxTokens); return sse(framesFor(asked.length)); },
  };
  const saved = { getAdapter: providerManager.getAdapter, getAvailableProviders: providerManager.getAvailableProviders, getBestProvider: providerManager.getBestProvider, isConfigured: providerManager.isConfigured };
  Object.assign(providerManager, { getAdapter: () => adapter, getAvailableProviders: () => ["airouter"], getBestProvider: () => "airouter", isConfigured: () => true });
  // The response cache would answer a repeated question without calling the
  // model; these tests are about the model's reply.
  const cacheWas = config.responseCache;
  config.responseCache = false;
  t.after(() => { Object.assign(providerManager, saved); config.responseCache = cacheWas; });
  const written = [];
  const res = { write: (c) => written.push(c), end() {}, writableEnded: false, locals: {} };
  const answered = await orchestrator.processRequest("empty_reply_test", {
    messages: [{ role: "user", content: "explain how a transistor works" }], mode: "normal", effort, options,
  }, res);
  return { answered, asked, events: written.join("") };
}

test("a Low-effort reply that ran out of room before any answer is asked again with more room", async (t) => {
  const { answered, asked, events } = await ask(t, (n) => (n === 1
    ? [{ choices: [{ delta: {}, finish_reason: "length" }] }] // no readable thinking at all
    : [{ choices: [{ delta: { content: "A transistor switches current." } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }]),
  { temperature: 0.5, maxTokens: 2048 });
  assert.equal(answered, true);
  assert.deepEqual(asked, [4096, 8192], "the second try has twice the room");
  assert.match(events, /A transistor switches current\./);
  assert.doesNotMatch(events, /"type":"error"/);
});

test("Claude's thinking (reasoning_details) is read as thinking, and still earns more room", async (t) => {
  const { answered, asked, events } = await ask(t, (n) => (n === 1
    ? [{ choices: [{ delta: { reasoning_details: [{ type: "reasoning.text", text: "Let me think about transistors. " }] } }] }, { choices: [{ delta: {}, finish_reason: "length" }] }]
    : [{ choices: [{ delta: { content: "Done." } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }]),
  { temperature: 0.5, maxTokens: 2048 });
  assert.equal(answered, true);
  assert.equal(asked.length, 2);
  assert.match(events, /Let me think about transistors\./, "the thinking reaches the thinking panel");
  assert.match(events, /Done\./);
});

test("more room goes past Low effort's cap, up to 32k, but no further", async (t) => {
  const { asked } = await ask(t, (n) => (n < 3
    ? [{ choices: [{ delta: {}, finish_reason: "length" }] }]
    : [{ choices: [{ delta: { content: "ok" } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }]),
  { temperature: 0.5, maxTokens: 2048 });
  assert.deepEqual(asked, [4096, 8192, 16384]);
});

// A whole document (a PDF request with a file attached) asks for 16k to start with; more room
// must really be more, not a retry capped at about the same size.
test("a document that ran out of room is retried with twice the room, up to 32k", async (t) => {
  const { answered, asked } = await ask(t, (n) => (n < 3
    ? [{ choices: [{ delta: {}, finish_reason: "length" }] }]
    : [{ choices: [{ delta: { content: "ok" } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }]),
  { temperature: 0.5, maxTokens: 16000 }, "balanced");
  assert.equal(answered, true);
  assert.deepEqual(asked, [16384, 32768, 32768]);
});

test("an error the provider sends inside the stream is an error, not an empty answer", async () => {
  const info = {};
  const res = { write() {}, end() {}, writableEnded: false, locals: {} };
  await assert.rejects(
    orchestrator.pipeStream(sse([{ error: { message: "Rate limit exceeded: too many requests" } }]), res, "airouter", info),
    /Provider stream error: Rate limit exceeded/,
  );
  // …and the orchestrator reads it as a rate limit, so it waits and retries.
  assert.equal(orchestrator.classifyProviderError("Provider stream error: Rate limit exceeded: too many requests").kind, "rate_limit");
  // A normal stream that ends with its finish reason is untouched.
  const ok = {};
  const text = await orchestrator.pipeStream(sse([{ choices: [{ delta: { content: "Hi" } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }]), res, "airouter", ok);
  assert.equal(text, "Hi");
});
