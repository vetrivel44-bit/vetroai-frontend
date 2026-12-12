const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const sarvam = require("../src/providers/sarvamAdapter");
const providerManager = require("../src/services/ProviderManager");
const { tierFor } = require("../src/config/usageLimits");

function withFetch(responses, fn) {
  return async () => {
    const calls = [];
    const originalFetch = global.fetch;
    const saved = { key: config.sarvamApiKey, model: config.sarvamModel };
    config.sarvamApiKey = "test-key";
    config.sarvamModel = "sarvam-105b";
    sarvam.resetReplacements();
    global.fetch = async (url, init) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      const next = responses.shift();
      return new Response(next.body, { status: next.status });
    };
    try {
      await fn(calls);
    } finally {
      global.fetch = originalFetch;
      config.sarvamApiKey = saved.key;
      config.sarvamModel = saved.model;
    }
  };
}

test("the picker's names choose the Sarvam model", () => {
  // Sarvam retired sarvam-30b; a tab still showing "Sarvam 30B" gets 105B.
  assert.equal(sarvam.modelFor("Sarvam 30B"), "sarvam-105b");
  assert.equal(sarvam.modelFor("Sarvam 105B"), "sarvam-105b");
  assert.equal(sarvam.modelFor("Sarvam 105B Chat"), "sarvam-105b-conversations");
  assert.equal(sarvam.modelFor("sarvam"), config.sarvamModel || "sarvam-105b");
  // Any other model leaves the field unset, so no other provider gets it.
  assert.equal(sarvam.modelFor("Mistral"), null);
  assert.equal(sarvam.modelFor(""), null);
});

test("picking Sarvam routes to the sarvam provider once its key is set", () => {
  const saved = config.sarvamApiKey;
  config.sarvamApiKey = "test-key";
  try {
    assert.equal(providerManager.getBestProvider("chat", "Sarvam 105B"), "sarvam");
    assert.equal(providerManager.getBestProvider("chat", "Sarvam 105B Chat"), "sarvam");
  } finally {
    config.sarvamApiKey = saved;
  }
  assert.equal(providerManager.isConfigured("sarvam"), Boolean(saved));
});

test("history is folded into alternating turns with one system message first", () => {
  const shaped = sarvam.shapeMessages([
    { role: "system", content: "Be brief." },
    { role: "assistant", content: "Hello!" },
    { role: "user", content: "Hi" },
    { role: "user", content: "Are you there?" },
    { role: "system", content: "Answer in Tamil." },
    { role: "assistant", content: "" },
    { role: "assistant", content: "ஆம்" },
  ]);
  assert.deepEqual(shaped.map((m) => m.role), ["system", "user", "assistant", "user", "assistant"]);
  assert.equal(shaped[0].content, "Be brief.\n\nAnswer in Tamil.");
  assert.equal(shaped[3].content, "Hi\n\nAre you there?");
});

test("a chat streams from Sarvam with the chosen model and the key in its header", withFetch([{ status: 200, body: "data: [DONE]\n\n" }], async (calls) => {
  assert.ok(await sarvam.generateStream([{ role: "user", content: "vanakkam" }], { sarvamModel: "sarvam-105b", maxTokens: 999999 }));
  assert.equal(calls[0].url, "https://api.sarvam.ai/v1/chat/completions");
  assert.equal(calls[0].headers["api-subscription-key"], "test-key");
  assert.equal(calls[0].body.model, "sarvam-105b");
  assert.equal(calls[0].body.stream, true);
  assert.equal(calls[0].body.max_tokens, 16384);
}));

test("without a model chosen, the configured default is used", withFetch([{ status: 200, body: "data: [DONE]\n\n" }], async (calls) => {
  await sarvam.generateStream([{ role: "user", content: "hi" }]);
  assert.equal(calls[0].body.model, "sarvam-105b");
}));

test("a rejected request fails with Sarvam's status, so the fallback chain takes over", withFetch([{ status: 401, body: '{"error":{"message":"Invalid API key"}}' }], async () => {
  await assert.rejects(sarvam.generateStream([{ role: "user", content: "hi" }]), (err) => err.statusCode === 401 || /401/.test(err.message));
}));

test("no key, no request", async () => {
  const saved = config.sarvamApiKey;
  config.sarvamApiKey = "";
  try {
    await assert.rejects(sarvam.generateStream([{ role: "user", content: "hi" }]), /not configured/);
  } finally {
    config.sarvamApiKey = saved;
  }
});

test("Sarvam 105B counts as a balanced model", () => {
  assert.equal(tierFor("Sarvam 105B").tier, "standard");
});

// Sarvam's real reply when sarvam-30b was retired (Render logs, 19 Oct 2026).
const RETIRED_30B = { status: 400, body: '{"error":{"message":"Model \'sarvam-30b\' has been deprecated. Please use one of the available models instead: sarvam-105b, sarvam-105b-conversations.","code":"invalid_request_error","request_id":"20261019_1a31c3cb"}}' };
const OK = { status: 200, body: "data: [DONE]\n\n" };

test("a retired model is swapped for the one Sarvam names, and remembered", withFetch([RETIRED_30B, OK, OK], async (calls) => {
  assert.ok(await sarvam.generateStream([{ role: "user", content: "hi" }], { sarvamModel: "sarvam-30b" }));
  assert.deepEqual(calls.map((c) => c.body.model), ["sarvam-30b", "sarvam-105b"]);
  // The next chat goes straight to the replacement.
  await sarvam.generateStream([{ role: "user", content: "hi again" }], { sarvamModel: "sarvam-30b" });
  assert.deepEqual(calls.map((c) => c.body.model), ["sarvam-30b", "sarvam-105b", "sarvam-105b"]);
}));

test("other 400s are not mistaken for a retired model", withFetch([{ status: 400, body: '{"error":{"message":"messages: first message must be from the user"}}' }], async (calls) => {
  await assert.rejects(sarvam.generateStream([{ role: "user", content: "hi" }]), /400/);
  assert.equal(calls.length, 1);
}));

test("a chat with Sarvam 105B picked is answered by Sarvam, end to end", async (t) => {
  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const saved = config.sarvamApiKey;
  const realFetch = global.fetch;
  const sent = [];
  config.sarvamApiKey = "test-key";
  global.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.sarvam.ai/")) return realFetch(url, init);
    sent.push(JSON.parse(init.body));
    const frames = ["வணக்கம்! ", "நான் VetroAI."].map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`);
    return new Response(frames.join("") + "data: [DONE]\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  t.after(() => { global.fetch = realFetch; config.sarvamApiKey = saved; });

  const res = await realFetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: "Say hello in Tamil", provider: "Sarvam 105B", modelLabel: "Sarvam 105B", mode: "normal" }),
  });
  const body = await res.text();
  const events = body.split("\n").filter((l) => l.startsWith("data:")).map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);
  const text = events.filter((e) => e.type === "content").map((e) => e.data).join("");

  assert.ok(sent.length >= 1, "Sarvam was called");
  assert.equal(sent[0].model, "sarvam-105b");
  assert.match(text, /வணக்கம்! நான் VetroAI\./);
  assert.ok(events.some((e) => e.type === "model" && /Sarvam/.test(JSON.stringify(e.data))), "the answering model is reported as Sarvam");
});

test("picked again after failing or timing out, Sarvam is tried first again", () => {
  const saved = config.sarvamApiKey;
  config.sarvamApiKey = "test-key";
  const sarvamState = providerManager.providers.sarvam;
  try {
    // A model or key problem parks a provider for a long time…
    providerManager.suspendProvider("sarvam", "Configuration problem: bad_model", 30 * 60 * 1000);
    assert.equal(sarvamState.isSuspended, true);
    // …but a message sent with Sarvam picked still starts with Sarvam.
    assert.equal(providerManager.getBestProvider("chat", "Sarvam 105B"), "sarvam");
    assert.equal(sarvamState.isSuspended, false);

    // Five timeouts in a row suspend it too; the next pick still tries it.
    for (let i = 0; i < 5; i++) providerManager.updateMetrics("sarvam", false, 30000);
    assert.equal(sarvamState.isSuspended, true);
    assert.equal(providerManager.getBestProvider("chat", "Sarvam 105B"), "sarvam");
  } finally {
    config.sarvamApiKey = saved;
    sarvamState.isSuspended = false;
    sarvamState.consecutiveErrors = 0;
  }
});

test("Auto still skips a Sarvam that is failing", () => {
  const saved = { sarvam: config.sarvamApiKey, mistral: config.mistralApiKey };
  config.sarvamApiKey = "test-key";
  config.mistralApiKey = "test-key";
  const sarvamState = providerManager.providers.sarvam;
  try {
    providerManager.suspendProvider("sarvam", "Configuration problem: bad_model", 30 * 60 * 1000);
    assert.notEqual(providerManager.getBestProvider("chat", "Auto"), "sarvam");
  } finally {
    config.sarvamApiKey = saved.sarvam;
    config.mistralApiKey = saved.mistral;
    sarvamState.isSuspended = false;
    sarvamState.consecutiveErrors = 0;
  }
});

// /api/chat with Sarvam picked, Sarvam's replies scripted one per call. Mistral
// is configured too, so a test can see that no other model was asked.
async function chatWithSarvam(t, replies, extraBody = {}) {
  const orchestrator = require("../src/services/AIOrchestrator");
  orchestrator.setPickedAloneRetryDelay(1);
  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const saved = { sarvam: config.sarvamApiKey, mistral: config.mistralApiKey };
  const realFetch = global.fetch;
  const calls = { sarvam: 0, other: [], bodies: [] };
  config.sarvamApiKey = "test-key";
  config.mistralApiKey = "test-key";
  sarvam.resetReplacements();
  global.fetch = async (url, init) => {
    const href = String(url);
    if (href.startsWith("http://127.0.0.1")) return realFetch(url, init);
    if (!href.startsWith("https://api.sarvam.ai/")) { calls.other.push(href); throw new Error("no other model should be asked"); }
    calls.bodies.push(JSON.parse(init.body));
    const reply = replies[calls.sarvam++];
    return reply();
  };
  t.after(() => {
    global.fetch = realFetch;
    config.sarvamApiKey = saved.sarvam;
    config.mistralApiKey = saved.mistral;
    orchestrator.setPickedAloneRetryDelay(1000);
    const s = providerManager.providers.sarvam;
    s.isSuspended = false;
    s.consecutiveErrors = 0;
  });

  const res = await realFetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: "Hi", provider: "Sarvam 105B", modelLabel: "Sarvam 105B", mode: "normal", ...extraBody }),
  });
  const events = (await res.text()).split("\n").filter((l) => l.startsWith("data:"))
    .map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);
  return {
    calls,
    text: events.filter((e) => e.type === "content").map((e) => e.data).join(""),
    cleared: events.some((e) => e.type === "clear"),
    statuses: events.filter((e) => e.type === "status").map((e) => String(e.data)),
    error: events.find((e) => e.type === "error")?.data || "",
  };
}

const sarvamSays = (text) => () => new Response(
  `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`,
  { status: 200, headers: { "content-type": "text/event-stream" } },
);
const timesOut = () => { throw new TypeError("fetch failed: Connect Timeout Error"); };
// Starts answering, then the connection drops part-way through.
const breaksOffAfter = (text) => () => new Response(new ReadableStream({
  start(controller) {
    controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`));
    setTimeout(() => controller.error(new Error("socket hang up")), 5);
  },
}), { status: 200, headers: { "content-type": "text/event-stream" } });
const busy = () => new Response('{"error":{"message":"Too many requests"}}', { status: 429 });

test("picked, a Sarvam timeout is retried on Sarvam — no other model", async (t) => {
  const r = await chatWithSarvam(t, [timesOut, sarvamSays("வணக்கம்!")]);
  assert.equal(r.calls.sarvam, 2);
  assert.deepEqual(r.calls.other, []);
  assert.equal(r.text, "வணக்கம்!");
  assert.ok(r.statuses.some((s) => /Sarvam timed out\. Trying Sarvam again/.test(s)), r.statuses.join(" | "));
});

test("picked, a busy Sarvam is retried on Sarvam too", async (t) => {
  const r = await chatWithSarvam(t, [busy, timesOut, sarvamSays("Hello!")]);
  assert.equal(r.calls.sarvam, 3);
  assert.deepEqual(r.calls.other, []);
  assert.equal(r.text, "Hello!");
});

test("picked, after five failed tries the user is told — still no other model", async (t) => {
  const r = await chatWithSarvam(t, [timesOut, timesOut, timesOut, timesOut, timesOut]);
  assert.equal(r.calls.sarvam, 5);
  assert.deepEqual(r.calls.other, []);
  assert.match(r.error, /Sarvam didn't answer after 5 tries/);
});

test("picked, a Sarvam answer cut off part-way continues from where it stopped", async (t) => {
  const r = await chatWithSarvam(t, [breaksOffAfter("The heart has four chambers: "), timesOut, sarvamSays("two atria and two ventricles.")]);
  assert.equal(r.calls.sarvam, 3);
  assert.deepEqual(r.calls.other, []);
  // Nothing is wiped and nothing is said twice.
  assert.equal(r.cleared, false);
  assert.equal(r.text, "The heart has four chambers: two atria and two ventricles.");
  assert.ok(r.statuses.some((s) => /Continuing from where it left off/.test(s)), r.statuses.join(" | "));
  // Each retry hands Sarvam the answer so far and asks it to carry on.
  for (const body of r.calls.bodies.slice(1)) {
    const [answerSoFar, ask] = body.messages.slice(-2);
    assert.equal(answerSoFar.role, "assistant");
    assert.equal(answerSoFar.content, "The heart has four chambers: ");
    assert.equal(ask.role, "user");
    assert.match(ask.content, /Continue it exactly from where it stopped/);
  }
});

test("a drawing or a greeting skips Sarvam's reasoning; a real question reasons at the chosen depth", async (t) => {
  const drawing = await chatWithSarvam(t, [sarvamSays("Here is the heart.")], {
    input: "draw a labelled diagram of the heart",
    systemPrompt: "[DRAWING REQUEST — FOLLOW EXACTLY]\nThe user asked: \"draw a labelled diagram of the heart\".",
  });
  assert.equal(drawing.text, "Here is the heart.");
  assert.ok("reasoning_effort" in drawing.calls.bodies[0], "reasoning_effort is sent");
  assert.equal(drawing.calls.bodies[0].reasoning_effort, null);

  // "Hi" used to wait behind Sarvam's default "medium" reasoning.
  const hi = await chatWithSarvam(t, [sarvamSays("Hello!")]);
  assert.equal(hi.text, "Hello!");
  assert.ok("reasoning_effort" in hi.calls.bodies[0], "reasoning_effort is sent");
  assert.equal(hi.calls.bodies[0].reasoning_effort, null);

  const question = "Why does my Python loop throw an IndexError on a short list?";
  const balanced = await chatWithSarvam(t, [sarvamSays("Because…")], { input: question, effort: "balanced" });
  assert.equal(balanced.calls.bodies[0].reasoning_effort, "low");
  const deep = await chatWithSarvam(t, [sarvamSays("Because…")], { input: question, effort: "deep" });
  assert.equal(deep.calls.bodies[0].reasoning_effort, "medium");
});

test("the effort setting maps to Sarvam's reasoning depth", () => {
  assert.equal(sarvam.reasoningEffortFor({ effort: "quick" }), null);
  assert.equal(sarvam.reasoningEffortFor({ effort: "balanced" }), "low");
  assert.equal(sarvam.reasoningEffortFor({ effort: "deep" }), "medium");
  assert.equal(sarvam.reasoningEffortFor({ effort: "max" }), "high");
  // An unknown or missing setting is treated as the default, never as "max".
  assert.equal(sarvam.reasoningEffortFor({}), "low");
  assert.equal(sarvam.reasoningEffortFor({ effort: "toString" }), "low");
  // A light turn or a drawing is off whatever the setting.
  assert.equal(sarvam.reasoningEffortFor({ effort: "max", light: true }), null);
  assert.equal(sarvam.reasoningEffortFor({ effort: "max", drawing: true }), null);
});

test("a drawing that stops at its token limit mid-sketch is finished, not left half-drawn", async (t) => {
  const firstHalf = `Here is the heart.\n\`\`\`sketch\n<svg viewBox="0 0 520 380"><title>The heart</title>\n${'<path d="M 100 100 C 120 80 140 80 160 100" fill="#e57373" stroke="#222"/>\n'.repeat(8)}`;
  const secondHalf = '<text x="20" y="40" font-size="14">Left atrium</text>\n</svg>\n```\n- The heart has four chambers.';
  const r = await chatWithSarvam(t, [sarvamSays(firstHalf), sarvamSays(secondHalf)], {
    input: "draw the heart",
    systemPrompt: "[DRAWING REQUEST — FOLLOW EXACTLY]\nDraw the heart.",
  });
  assert.equal(r.calls.sarvam, 2);
  assert.equal(r.cleared, false);
  assert.equal(r.text, firstHalf + secondHalf);
  const [answerSoFar, ask] = r.calls.bodies[1].messages.slice(-2);
  assert.equal(answerSoFar.content, firstHalf);
  assert.match(ask.content, /Continue it exactly from where it stopped/);
});

test("a drawing is sent lean: no chart rules, no <think> ask, a bounded reply", async (t) => {
  const systemOf = (body) => body.messages.filter((m) => m.role === "system").map((m) => m.content).join("");
  const sketch = { input: "draw the heart", systemPrompt: "[DRAWING REQUEST — FOLLOW EXACTLY]\nDraw the heart." };
  const small = await chatWithSarvam(t, [sarvamSays("ok")], { ...sketch, maxTokens: 2048 });
  const big = await chatWithSarvam(t, [sarvamSays("ok")], { ...sketch, maxTokens: 16000 });
  const chat = await chatWithSarvam(t, [sarvamSays("ok")], { input: "tell me about the human heart in detail" });

  const drawingPrompt = systemOf(small.calls.bodies[0]);
  assert.ok(drawingPrompt.includes("[DRAWING REQUEST"), "the drawing instruction is kept");
  assert.ok(drawingPrompt.length < systemOf(chat.calls.bodies[0]).length / 2, "well under half an ordinary prompt");
  assert.doesNotMatch(drawingPrompt, /<think>/);
  // Enough room for a whole sketch, never a runaway reply.
  assert.equal(small.calls.bodies[0].max_tokens, 4096);
  assert.equal(big.calls.bodies[0].max_tokens, 6000);
});

test("picked, a key problem is reported at once instead of retried", async (t) => {
  const r = await chatWithSarvam(t, [() => new Response('{"error":{"message":"Invalid API key"}}', { status: 401 })]);
  assert.equal(r.calls.sarvam, 1);
  assert.deepEqual(r.calls.other, []);
  assert.ok(r.error, "an error is shown");
});

test("Sarvam gets longer than other models to start answering", () => {
  // sarvam-105b thinks before its first byte; at the general 30s budget the
  // first tries timed out ("Trying Sarvam 105B again…").
  const sarvam = require("../src/providers/sarvamAdapter");
  assert.ok(sarvam.startTimeoutMs() >= 60000);
});

// The Render log of 28 Oct: try 1 was all reasoning and no answer ("empty
// response"), try 2 answered but was read as cut off, and tries 3-5 each
// "continued" a finished answer.
const sse = (...frames) => () => new Response(
  frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join("") + "data: [DONE]\n\n",
  { status: 200, headers: { "content-type": "text/event-stream" } },
);
const thinksOnly = sse({ choices: [{ delta: { reasoning_content: "Let me think about this at length… ".repeat(40) } }] }, { choices: [{ delta: {}, finish_reason: "length" }] });
const longAnswer = "Chennai gets most of its rain from the northeast monsoon. ".repeat(12);

test("all thinking and no answer: the retry goes without reasoning", async (t) => {
  const r = await chatWithSarvam(t, [thinksOnly, sarvamSays("Here is the answer.")], { input: "Compare the rainfall of Chennai and Mumbai" });
  assert.equal(r.calls.sarvam, 2);
  assert.notEqual(r.calls.bodies[0].reasoning_effort, null, "the first try reasons");
  assert.equal(r.calls.bodies[1].reasoning_effort, null, "the retry doesn't");
  assert.equal(r.text, "Here is the answer.");
});

test("a finished answer is not continued, whatever its backticks", async (t) => {
  // An odd count of ``` used to read as "cut off"; the finish reason says it isn't.
  const finished = sse({ choices: [{ delta: { content: `${longAnswer} Use \`\`\` to open a code block.` } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] });
  const r = await chatWithSarvam(t, [finished], { input: "Compare the rainfall of Chennai and Mumbai" });
  assert.equal(r.calls.sarvam, 1);
  assert.ok(!r.statuses.some((s) => /Continuing from where it left off/.test(s)), r.statuses.join(" | "));
});

test("a reply that really ran out of tokens is continued, and stops once a try adds nothing", async (t) => {
  const cut = sse({ choices: [{ delta: { content: `${longAnswer}\n\n\`\`\`chartjs\n{"type": "bar",` } }] }, { choices: [{ delta: {}, finish_reason: "length" }] });
  const nothingMore = sse({ choices: [{ delta: { content: "." } }] }, { choices: [{ delta: {}, finish_reason: "length" }] });
  const r = await chatWithSarvam(t, [cut, nothingMore, nothingMore, nothingMore, nothingMore], { input: "Compare the rainfall of Chennai and Mumbai" });
  assert.equal(r.calls.sarvam, 2, "one continuation, then it stops");
});

test("Sarvam reasons in its own channel, so it is never also asked for a <think> block", () => {
  assert.equal(require("../src/providers/sarvamAdapter").reasonsNatively(), true);
});

test("a long answer that keeps reaching its token limit is continued until it's finished", async (t) => {
  // Seven parts: more than the five tries kept for errors.
  const part = (n, finish) => sse({ choices: [{ delta: { content: `Part ${n}. ${"More detail. ".repeat(50)}` } }] }, { choices: [{ delta: {}, finish_reason: finish }] });
  const replies = [1, 2, 3, 4, 5, 6].map((n) => part(n, "length")).concat(part(7, "stop"));
  const r = await chatWithSarvam(t, replies, { input: "Write a very long, detailed guide to the history of Chennai" });
  assert.equal(r.calls.sarvam, 7);
  assert.equal(r.cleared, false, "nothing written is erased");
  for (let n = 1; n <= 7; n++) assert.match(r.text, new RegExp(`Part ${n}\\.`));
  assert.equal(r.error, "");
});

test("Auto: a long answer that breaks off part-way is continued by the next model, not erased", async (t) => {
  const orchestrator = require("../src/services/AIOrchestrator");
  const saved = {};
  for (const key of ["chatgptApiKey", "groqApiKey", "agnesApiKey", "airouterApiKey", "geminiApiKey", "fableRapidApiKey", "sarvamApiKey", "mistralApiKey"]) saved[key] = config[key];
  for (const key of Object.keys(saved)) config[key] = "";
  config.sarvamApiKey = "test-key";
  config.mistralApiKey = "test-key";
  sarvam.resetReplacements();
  const realFetch = global.fetch;
  const opening = `The history of Chennai is long. ${"It grew as a port. ".repeat(20)}`;
  const bodies = [];
  global.fetch = async (url, init) => {
    const href = String(url);
    if (!/api\.sarvam\.ai|api\.mistral\.ai/.test(href)) throw new Error(`unexpected request to ${href}`);
    bodies.push(JSON.parse(init.body));
    return bodies.length === 1 ? breaksOffAfter(opening)() : sarvamSays("Today it is a major city.")();
  };
  t.after(() => {
    global.fetch = realFetch;
    Object.assign(config, saved);
    for (const name of ["sarvam", "mistral"]) {
      const p = providerManager.providers[name];
      if (p) { p.isSuspended = false; p.consecutiveErrors = 0; }
    }
  });

  const written = [];
  const res = { write: (chunk) => written.push(chunk), end: () => {}, writableEnded: false, locals: {} };
  const answered = await orchestrator.processRequest("test_long", {
    messages: [{ role: "user", content: "Tell me the history of Chennai" }],
    mode: "normal",
    options: { temperature: 0.7, maxTokens: 256 },
  }, res);
  const events = written.join("").split("\n").filter((l) => l.startsWith("data:"))
    .map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);

  assert.equal(answered, true);
  assert.ok(!events.some((e) => e.type === "clear"), "the half-written answer is kept");
  assert.equal(events.filter((e) => e.type === "content").map((e) => e.data).join(""), `${opening}Today it is a major city.`);
  const [soFar, ask] = bodies[1].messages.slice(-2);
  assert.equal(soFar.content, opening);
  assert.match(ask.content, /Continue it exactly from where it stopped/);
});
