const test = require("node:test");
const assert = require("node:assert/strict");

const orchestrator = require("../src/services/AIOrchestrator");

// Providers only bill a repeated prompt *prefix* at the cheap cached rate, up
// to the first character that differs. The system prompt therefore has to
// start with everything that is the same on every request, and keep what
// changes (clock, memories, custom instructions, search results) at the end.

const clockAt = (iso) => ({ now: new Date(iso), timeZone: "Asia/Kolkata", known: true });

function commonPrefixLength(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

test("two different users and messages share almost the whole system prompt as a prefix", async () => {
  const a = await orchestrator.buildSystemPrompt("normal", {
    userQuery: "what is a binary search tree",
    clock: clockAt("2026-11-30T09:15:00Z"),
    memories: ["Studies computer science"],
    customInstructions: "Answer briefly.",
  });
  const b = await orchestrator.buildSystemPrompt("normal", {
    userQuery: "teach me photosynthesis, I can't understand it",
    clock: clockAt("2026-12-01T21:47:00Z"),
    memories: ["Prefers Tamil examples", "Is preparing for NEET"],
    customInstructions: "Be detailed.",
    webContext: "[1] Example result",
  });
  const shared = commonPrefixLength(a, b);
  // The fixed rules are thousands of tokens; only the short tail may differ.
  assert.ok(shared > 20000, `only ${shared} chars shared`);
  assert.ok(shared / a.length > 0.85, `only ${Math.round((shared / a.length) * 100)}% of the prompt is cacheable`);
});

test("fresh data is still sent on every request, after the cached part", async () => {
  const prompt = await orchestrator.buildSystemPrompt("normal", {
    userQuery: "latest news on ISRO",
    clock: clockAt("2026-11-30T09:15:00Z"),
    memories: ["Lives in Chennai"],
    customInstructions: "Use simple words.",
    webContext: "[1] ISRO launched a satellite today",
  });
  const fixedEnd = prompt.indexOf("# NOW");
  assert.ok(fixedEnd > 0, "the per-request tail is missing");
  // Today's date, the live search results and the user's own context are all
  // there, and all in the tail, so caching can never make them stale.
  assert.match(prompt.slice(fixedEnd), /2026/);
  assert.ok(prompt.indexOf("ISRO launched a satellite today") > fixedEnd);
  assert.ok(prompt.indexOf("Lives in Chennai") > fixedEnd);
  assert.ok(prompt.indexOf("Use simple words.") > fixedEnd);
  // Nothing that changes per request is in the first line any more.
  assert.doesNotMatch(prompt.split("\n")[0], /\d{4}|Today/);
});

test("token usage, including cached prompt tokens, is read from the stream", async () => {
  const res = { write() {} };
  async function* chunks() {
    yield Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: { content: "Hi" } }] })}\n`);
    yield Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 9000, completion_tokens: 12, prompt_tokens_details: { cached_tokens: 8192 } } })}\n`);
  }
  const info = {};
  await orchestrator.pipeStream(chunks(), res, "airouter", info);
  assert.deepEqual(info.usage, { input: 9000, cached: 8192, output: 12 });
});
