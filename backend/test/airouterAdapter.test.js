const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const airouter = require("../src/providers/airouterAdapter");

function withFetch(responses, fn) {
  return async () => {
    const calls = [];
    const originalFetch = global.fetch;
    const saved = { key: config.airouterApiKey, model: config.airouterModel };
    config.airouterApiKey = "test-key";
    config.airouterModel = "";
    airouter.resetResolvedModels();
    global.fetch = async (url, init) => {
      calls.push({ url, body: init.body ? JSON.parse(init.body) : null, headers: init.headers });
      const next = responses.shift();
      return new Response(next.body, { status: next.status, headers: next.headers });
    };
    try {
      await fn(calls);
    } finally {
      global.fetch = originalFetch;
      config.airouterApiKey = saved.key;
      config.airouterModel = saved.model;
    }
  };
}

const OK = { status: 200, body: "data: [DONE]\n\n" };

test("streams DeepSeek V4.1 Flash from AI Router", withFetch([OK], async (calls) => {
  await airouter.generateStream([{ role: "user", content: "hi" }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.airouter.in/v1/chat/completions");
  assert.equal(calls[0].body.model, "deepseek/deepseek-v4.1-flash");
  assert.equal(calls[0].body.stream, true);
  assert.equal(calls[0].headers.Authorization, "Bearer test-key");
  assert.equal(calls[0].headers["x-api-key"], "test-key");
}));

test("the key fingerprint shows only the last 4 characters and the length", () => {
  const saved = config.airouterApiKey;
  try {
    config.airouterApiKey = ' "Bearer sk-abcdef123456" ';
    assert.equal(airouter.keyFingerprint(), "…3456 (15 chars)");
    config.airouterApiKey = "";
    assert.equal(airouter.keyFingerprint(), "");
  } finally {
    config.airouterApiKey = saved;
  }
});

test("a model name meant for another provider is never sent to AI Router", withFetch([OK], async (calls) => {
  await airouter.generateStream([{ role: "user", content: "hi" }], { model: "openai/gpt-5" });
  assert.equal(calls[0].body.model, airouter.MODEL);
}));

test("a pasted key with quotes and a Bearer prefix is cleaned up", withFetch([OK], async (calls) => {
  config.airouterApiKey = ' "Bearer abc123" ';
  await airouter.generateStream([{ role: "user", content: "hi" }]);
  assert.equal(calls[0].headers.Authorization, "Bearer abc123");
}));

test("errors other than a rate limit are not retried", withFetch([
  { status: 401, body: '{"error":{"message":"Invalid API key"}}' },
], async (calls) => {
  await assert.rejects(airouter.generateStream([{ role: "user", content: "hi" }]), /AI Router service error: 401/);
  assert.equal(calls.length, 1);
}));

const RATE_429 = { status: 429, body: '{"error":{"message":"Rate limit exceeded, retry shortly","type":"rate_limit_exceeded"}}' };

test("a short-lived 429 is retried after a pause instead of failing over", withFetch([
  RATE_429,
  { ...RATE_429, headers: { "retry-after": "0" } },
  OK,
], async (calls) => {
  airouter.setRateLimitDelays([1, 1]);
  try {
    assert.ok(await airouter.generateStream([{ role: "user", content: "hi" }]));
    assert.equal(calls.length, 3);
  } finally {
    airouter.setRateLimitDelays([1500, 3000]);
  }
}));

test("a 429 that outlasts the retries still reaches the orchestrator as a rate limit", withFetch([RATE_429, RATE_429, RATE_429], async () => {
  airouter.setRateLimitDelays([1, 1]);
  try {
    await assert.rejects(airouter.generateStream([{ role: "user", content: "hi" }]), /AI Router service error: 429/);
  } finally {
    airouter.setRateLimitDelays([1500, 3000]);
  }
}));

test("a credit or spend limit is not retried — waiting seconds won't clear it", withFetch([
  { status: 429, body: '{"error":{"message":"Insufficient credits. Add credits to continue."}}' },
], async (calls) => {
  await assert.rejects(airouter.generateStream([{ role: "user", content: "hi" }]), /429/);
  assert.equal(calls.length, 1);
}));

test("no key configured is reported, not sent", withFetch([], async (calls) => {
  config.airouterApiKey = "";
  await assert.rejects(airouter.generateStream([{ role: "user", content: "hi" }]), /not configured/);
  assert.equal(calls.length, 0);
}));

test("complete() returns the reply text for short side tasks", withFetch([
  { status: 200, body: '{"choices":[{"message":{"content":"Paris"}}]}' },
], async (calls) => {
  assert.equal(await airouter.complete([{ role: "user", content: "capital of France?" }], { maxTokens: 10 }), "Paris");
  assert.equal(calls[0].body.model, airouter.MODEL);
  assert.equal(calls[0].body.stream, false);
  assert.equal(calls[0].body.max_tokens, 10);
}));

test("the picker label picks the AI Router model", () => {
  assert.equal(airouter.modelFor("Ling 3.0 Flash"), "inclusionai/ling-3.0-flash");
  assert.equal(airouter.modelFor("DeepSeek V4.1 Flash"), airouter.MODEL);
  assert.equal(airouter.modelFor("Groq"), null);
});

test("Ling 3.0 Flash is sent when picked, and DeepSeek otherwise", withFetch([OK, OK], async (calls) => {
  await airouter.generateStream([{ role: "user", content: "hi" }], { airouterModel: airouter.modelFor("Ling 3.0 Flash") });
  await airouter.generateStream([{ role: "user", content: "hi" }]);
  assert.deepEqual(calls.map((c) => c.body.model), ["inclusionai/ling-3.0-flash", "deepseek/deepseek-v4.1-flash"]);
}));

test("VetroAI is Qwen 3.7 Flash on AI Router", () => {
  assert.equal(airouter.modelFor("VetroAI"), "alibaba/qwen3.7-flash");
  assert.equal(airouter.modelFor("vetroai"), "alibaba/qwen3.7-flash");
  assert.equal(airouter.modelFor("VetroAI Computer"), null, "only the exact model name");
});

const MODELS = { status: 200, body: JSON.stringify({ data: [{ id: "deepseek-v4.1-flash" }, { id: "ling-3.0-flash" }, { id: "qwen3.7-flash" }] }) };
const NO_MODEL = { status: 400, body: '{"error":{"message":"model inclusionai/ling-3.0-flash does not exist"}}' };

test("a rejected model id is looked up in AI Router's model list, retried, and remembered", withFetch([NO_MODEL, MODELS, OK, OK], async (calls) => {
  const picked = { airouterModel: airouter.modelFor("Ling 3.0 Flash") };
  await airouter.generateStream([{ role: "user", content: "hi" }], picked);
  assert.equal(calls[1].url, "https://api.airouter.in/v1/models");
  assert.equal(calls[2].body.model, "ling-3.0-flash");
  await airouter.generateStream([{ role: "user", content: "again" }], picked);
  assert.equal(calls.length, 4, "the next message goes straight to the right id");
  assert.equal(calls[3].body.model, "ling-3.0-flash");
}));

test("with no matching model in the list, the original error reaches the orchestrator", withFetch([
  { status: 404, body: '{"error":{"message":"model qwen/qwen3.7-flash not found"}}' },
  { status: 200, body: JSON.stringify({ data: [{ id: "deepseek-v4.1-flash" }] }) },
], async (calls) => {
  await assert.rejects(airouter.generateStream([{ role: "user", content: "hi" }], { airouterModel: airouter.QWEN_MODEL }), /AI Router service error: 404/);
  assert.equal(calls.length, 2);
}));

test("model names match across AI Router's naming styles", () => {
  assert.equal(airouter.matchModel("alibaba/qwen3.7-flash", ["qwen-3.7-plus", "qwen-3.7-flash"]), "qwen-3.7-flash");
  assert.equal(airouter.matchModel("inclusionai/ling-3.0-flash", ["inclusionai/ling-coder-lite", "Ling 3.0 Flash"]), "Ling 3.0 Flash");
  assert.equal(airouter.matchModel("deepseek/deepseek-v4.1-flash", ["openai/gpt-5"]), null);
});

test("each AI Router model's reply is labelled with its own picker name", () => {
  assert.equal(airouter.displayName(airouter.modelFor("Ling 3.0 Flash")), "Ling 3.0 Flash");
  assert.equal(airouter.displayName(airouter.modelFor("VetroAI")), "VetroAI");
  assert.equal(airouter.displayName(airouter.modelFor("DeepSeek V4.1 Flash")), "DeepSeek V4.1 Flash");
  assert.equal(airouter.displayName(undefined), "DeepSeek V4.1 Flash", "a fallback to AI Router uses DeepSeek");
});



test("a long reply keeps streaming past the start timeout", async () => {
  const originalFetch = global.fetch;
  const saved = config.airouterApiKey;
  config.airouterApiKey = "test-key";
  let signal;
  global.fetch = async (url, init) => {
    signal = init.signal;
    return new Response("data: [DONE]\n\n", { status: 200 });
  };
  try {
    const stream = await airouter.generateStream([{ role: "user", content: "hi" }]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(signal.aborted, false, "the start timer is cleared once AI Router responds");
    assert.match(await new Response(stream).text(), /DONE/);
  } finally {
    global.fetch = originalFetch;
    config.airouterApiKey = saved;
  }
});

test("no reasoning_effort is sent (airouter.in stalled on it)", withFetch([OK], async (calls) => {
  await airouter.generateStream([{ role: "user", content: "hi" }], { effort: "max" });
  assert.equal(calls[0].body.reasoning_effort, undefined);
}));

test("Ling falls back to the closest listed Ling 3.0 Flash variant", () => {
  assert.equal(airouter.matchModel("inclusionai/ling-3.0-flash", ["inclusionai/ling-3.0-flash-sante", "zai/glm-4.7-flash"]), "inclusionai/ling-3.0-flash-sante");
  assert.equal(airouter.modelFor("Kling 2"), null, "only Ling itself");
});

test("AI Router's models get 180s to start and 180s of mid-stream silence, unless configured", () => {
  const saved = { start: config.airouterStartTimeoutMs, idle: config.airouterIdleTimeoutMs };
  try {
    config.airouterStartTimeoutMs = undefined;
    config.airouterIdleTimeoutMs = undefined;
    assert.equal(airouter.startTimeoutMs(), 180000);
    assert.equal(airouter.idleTimeoutMs(), 180000);
    config.airouterStartTimeoutMs = 120000;
    config.airouterIdleTimeoutMs = 60000;
    assert.equal(airouter.startTimeoutMs(), 120000);
    assert.equal(airouter.idleTimeoutMs(), 60000);
  } finally {
    config.airouterStartTimeoutMs = saved.start;
    config.airouterIdleTimeoutMs = saved.idle;
  }
});

test("a reply that starts after 30s is still waited for", withFetch([OK], async (calls) => {
  // The request's own start timer is the configured one, not the old 30s.
  const realSetTimeout = global.setTimeout;
  const delays = [];
  global.setTimeout = (fn, ms, ...rest) => { delays.push(ms); return realSetTimeout(fn, ms, ...rest); };
  try {
    await airouter.generateStream([{ role: "user", content: "hi" }]);
  } finally {
    global.setTimeout = realSetTimeout;
  }
  assert.ok(delays.includes(airouter.startTimeoutMs()), `start timer was ${delays.join(", ")}`);
  assert.ok(!delays.includes(30000));
  assert.equal(calls.length, 1);
}));

test("Grok 4.20 Non-Reasoning is sent to AI Router", withFetch([OK], async (calls) => {
  assert.equal(airouter.modelFor("Grok 4.20 Non-Reasoning"), "spacexai/grok-4.20-non-reasoning");
  await airouter.generateStream([{ role: "user", content: "hi" }], { airouterModel: airouter.modelFor("Grok 4.20 Non-Reasoning") });
  assert.equal(calls[0].body.model, "spacexai/grok-4.20-non-reasoning");
  assert.equal(airouter.displayName(airouter.GROK_MODEL), "Grok 4.20 Non-Reasoning");
  // The other AI Router models are unchanged.
  assert.equal(airouter.modelFor("Ling 3.0 Flash"), airouter.LING_MODEL);
  assert.equal(airouter.modelFor("VetroAI"), airouter.QWEN_MODEL);
  assert.equal(airouter.modelFor("DeepSeek V4.1 Flash"), airouter.MODEL);
}));

test("Claude Haiku 5.5 is sent to AI Router", withFetch([OK], async (calls) => {
  assert.equal(airouter.modelFor("Claude Haiku 5.5"), "anthropic/claude-haiku-5.5");
  assert.equal(airouter.modelFor("Claude Fable 5"), null, "other Claude models are not AI Router's");
  await airouter.generateStream([{ role: "user", content: "hi" }], { airouterModel: airouter.modelFor("Claude Haiku 5.5") });
  assert.equal(calls[0].body.model, "anthropic/claude-haiku-5.5");
  assert.equal(airouter.displayName(airouter.HAIKU_MODEL), "Claude Haiku 5.5");
}));

test("a fast model is not treated as always-thinking; GPT-OSS still is", () => {
  assert.equal(airouter.reasoningAlwaysOn("google/gemini-2.5-flash-lite"), false);
  assert.equal(airouter.reasoningAlwaysOn("anthropic/claude-haiku-5.5"), false);
  assert.equal(airouter.reasoningAlwaysOn("openai/gpt-oss-20b"), true);
  assert.equal(airouter.reasoningAlwaysOn(), true);
});

test("Claude Sonnet 5.6 is sent to AI Router and keeps its name", withFetch([OK], async (calls) => {
  assert.equal(airouter.modelFor("Claude Sonnet 5.6"), "anthropic/claude-sonnet-5.6");
  assert.equal(airouter.modelFor("Claude Fable 5"), null);
  await airouter.generateStream([{ role: "user", content: "hi" }], { airouterModel: airouter.modelFor("Claude Sonnet 5.6") });
  assert.equal(calls[0].body.model, "anthropic/claude-sonnet-5.6");
  assert.equal(airouter.displayName(airouter.SONNET_MODEL), "Claude Sonnet 5.6");
}));

test("Gemini 2.5 Flash Lite reads an attached page instead of switching to Haiku", withFetch([OK], async (calls) => {
  assert.equal(airouter.modelFor("Gemini 2.5 Flash Lite"), "google/gemini-2.5-flash-lite");
  assert.equal(airouter.modelFor("Claude Fable 5"), null);
  assert.equal(airouter.displayName(airouter.DOC_MODEL), "Gemini 2.5 Flash Lite");
  await airouter.generateStream([
    { role: "user", content: "Who won?", images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
  ], { airouterModel: airouter.modelFor("Gemini 2.5 Flash Lite") });
  assert.equal(calls[0].body.model, "google/gemini-2.5-flash-lite");
}));

test("keepModel lets Sonnet read the picture instead of switching to Haiku", withFetch([OK], async (calls) => {
  await airouter.generateStream([
    { role: "user", content: "Who won?", images: [{ mimeType: "image/png", data: "AAAA" }] },
  ], { airouterModel: "anthropic/claude-sonnet-5.6", keepModel: true });
  assert.equal(calls[0].body.model, "anthropic/claude-sonnet-5.6");
}));

test("a turn with a picture goes to Claude Haiku 5.5 as image_url parts", withFetch([OK], async (calls) => {
  await airouter.generateStream([
    { role: "system", content: "Be brief." },
    { role: "user", content: "What does this say?", images: [{ mimeType: "image/png", data: "AAAA" }] },
  ], { airouterModel: "deepseek/deepseek-v4.1-flash" });
  const body = calls[0].body;
  assert.equal(body.model, "anthropic/claude-haiku-5.5", "a text-only model never gets the picture");
  assert.equal(body.messages[0].content, "Be brief.");
  assert.deepEqual(body.messages[1].content, [
    { type: "text", text: "What does this say?" },
    { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
  ]);
  assert.ok(body.messages.every((m) => !("images" in m)), "the custom images key stays on the server");
}));

test("a text turn keeps the picked model and sends no images key", withFetch([OK], async (calls) => {
  await airouter.generateStream([{ role: "user", content: "hi", images: [] }], { airouterModel: "inclusionai/ling-3.0-flash" });
  assert.equal(calls[0].body.model, "inclusionai/ling-3.0-flash");
  assert.ok(!("images" in calls[0].body.messages[0]));
}));

test("without its own key, Mistral Small goes through AI Router and reads the picture itself", withFetch([OK], async (calls) => {
  const mistral = require("../src/providers/mistralAdapter");
  const savedKey = config.mistralApiKey;
  config.mistralApiKey = "";
  try {
    await mistral.generateStream([{ role: "user", content: "What is this?", images: [{ mimeType: "image/png", data: "AAAA" }] }]);
  } finally {
    config.mistralApiKey = savedKey;
  }
  assert.equal(calls[0].url, "https://api.airouter.in/v1/chat/completions");
  assert.equal(calls[0].body.model, "mistral/mistral-small", "not swapped for the Haiku vision model");
  assert.deepEqual(calls[0].body.messages[0].content[1], { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } });
}));

const PICTURE = [{ role: "user", content: "what is this?", images: [{ mimeType: "image/png", data: "AAAA" }] }];

test("a picture goes to the backup model when the usual one is rate limited, and stays there for a while", withFetch([RATE_429, OK, OK], async (calls) => {
  airouter.wakeVisionModels();
  let by = "";
  await airouter.generateStream(PICTURE, { onVisionModel: (m) => { by = m; } });
  assert.deepEqual(calls.map((c) => c.body.model), [airouter.visionModel(), "google/gemini-3.5-flash-lite"]);
  assert.equal(by, "google/gemini-3.5-flash-lite");
  assert.equal(calls[1].body.messages[0].content[1].type, "image_url", "with the picture");
  await airouter.generateStream(PICTURE);
  assert.equal(calls[2].body.model, "google/gemini-3.5-flash-lite", "not asked again at once");
  airouter.wakeVisionModels();
}));

test("a refused key is not tried on another vision model", withFetch([{ status: 401, body: "no" }], async (calls) => {
  airouter.wakeVisionModels();
  await assert.rejects(airouter.generateStream(PICTURE), /401/);
  assert.equal(calls.length, 1);
}));

const STEP = [{ role: "system", content: "rules" }, { role: "user", content: `${"r".repeat(3000)} log`, images: [{ mimeType: "image/png", data: "AAAA" }] }];
test("a screen step's unchanging part is marked for Claude, and the words stay the same", withFetch([OK, OK], async (calls) => {
  airouter.allowMarks();
  await airouter.generateStream(STEP, { steadyChars: 3000 });
  const parts = calls[0].body.messages[1].content;
  assert.deepEqual(parts.map((p) => p.type), ["text", "text", "image_url"]);
  assert.deepEqual(parts[0].cache_control, { type: "ephemeral" });
  assert.equal(parts[0].text + parts[1].text, STEP[1].content);
  await airouter.generateStream(STEP, {});
  assert.doesNotMatch(JSON.stringify(calls[1].body), /cache_control/);
}));

test("a refused mark is sent without it, and not tried again", withFetch([{ status: 400, body: "unknown field cache_control" }, OK, OK], async (calls) => {
  airouter.allowMarks();
  await airouter.generateStream(STEP, { steadyChars: 3000 });
  await airouter.generateStream(STEP, { steadyChars: 3000 });
  assert.match(JSON.stringify(calls[0].body), /cache_control/);
  assert.doesNotMatch(JSON.stringify([calls[1].body, calls[2].body]), /cache_control/);
  airouter.allowMarks();
}));

test("a plain step of a Computer task goes to the quick, cheap model, the careful ones to the usual", withFetch([OK, OK, { status: 500, body: "busy" }, OK], async (calls) => {
  await airouter.generateStream(STEP, { screenStep: "quick" });
  await airouter.generateStream(STEP, { screenStep: "own" });
  assert.match(calls[0].body.model, /flash-lite/);
  assert.match(calls[1].body.model, /haiku/);
  await airouter.generateStream(STEP, { screenStep: "quick" });
  assert.match(calls.at(-1).body.model, /haiku/, "when the quick one can't, the usual one does it");
}));
