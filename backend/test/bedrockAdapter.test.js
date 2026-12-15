const test = require("node:test");
const assert = require("node:assert/strict");
const { config } = require("../src/config/env");
const bedrock = require("../src/providers/bedrockAdapter");
const providerManager = require("../src/services/ProviderManager");

function withFetch(t, reply) {
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return reply;
  };
  t.after(() => { global.fetch = original; });
  return calls;
}
function withConfig(t, values) {
  const before = {};
  for (const [k, v] of Object.entries(values)) { before[k] = config[k]; config[k] = v; }
  t.after(() => Object.assign(config, before));
}

test("the picker's 'AWS Bedrock' goes to the Bedrock provider, only when its key is set", (t) => {
  const { resolveProviderName } = require("../src/services/ProviderManager");
  if (resolveProviderName) assert.equal(resolveProviderName("AWS Bedrock"), "bedrock");
  withConfig(t, { bedrockApiKey: "" });
  assert.equal(providerManager.isConfigured("bedrock"), false);
  config.bedrockApiKey = "k";
  assert.equal(providerManager.isConfigured("bedrock"), true);
});

test("a chat streams from Bedrock's OpenAI-compatible endpoint with the key as a Bearer token", async (t) => {
  withConfig(t, { bedrockApiKey: "test-key", bedrockBaseUrl: "", bedrockModel: "" });
  const calls = withFetch(t, { ok: true, status: 200, body: "STREAM" });
  const body = await bedrock.generateStream([{ role: "system", content: "s" }, { role: "user", content: "hi", images: [{ mimeType: "image/png", data: "AA" }] }], { maxTokens: 500 });
  assert.equal(body, "STREAM");
  assert.equal(calls[0].url, "https://bedrock-mantle.us-east-1.api.aws/v1/chat/completions");
  assert.equal(calls[0].init.headers.Authorization, "Bearer test-key");
  assert.equal(calls[0].body.model, "openai.gpt-oss-120b");
  assert.equal(calls[0].body.stream, true);
  assert.ok(calls[0].body.messages.every((m) => !("images" in m)));
});

test("the region, path and model can be set; a rejected key says so", async (t) => {
  withConfig(t, { bedrockApiKey: "k", bedrockBaseUrl: "https://bedrock-mantle.ap-south-1.api.aws/openai/v1/", bedrockModel: "openai.gpt-oss-20b" });
  const calls = withFetch(t, { ok: false, status: 403, text: async () => "AccessDenied" });
  await assert.rejects(bedrock.generateStream([{ role: "user", content: "hi" }]), /AWS Bedrock service error: 403 AccessDenied/);
  assert.equal(calls[0].url, "https://bedrock-mantle.ap-south-1.api.aws/openai/v1/chat/completions");
  assert.equal(calls[0].body.model, "openai.gpt-oss-20b");
  config.bedrockApiKey = "";
  await assert.rejects(bedrock.generateStream([{ role: "user", content: "hi" }]), /isn't connected yet — add BEDROCK_API_KEY/);
});

test("a message with 'AWS Bedrock' picked is answered by Bedrock", async (t) => {
  const orchestrator = require("../src/services/AIOrchestrator");
  const originals = [];
  const patch = (target, name, fn) => { originals.push([target, name, target[name]]); target[name] = fn; };
  const used = [];
  const streamOf = () => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hello from Bedrock"}}]}\n\n')); c.close(); } });
  const adapters = {
    bedrock: { generateStream: async () => { used.push("bedrock"); return streamOf(); } },
    airouter: { generateStream: async () => { used.push("airouter"); return streamOf(); } },
  };
  patch(providerManager, "getAdapter", (name) => adapters[name]);
  patch(providerManager, "isConfigured", (name) => name in adapters);
  patch(providerManager, "getAvailableProviders", () => Object.keys(adapters));
  patch(providerManager, "updateMetrics", () => {});
  patch(providerManager, "suspendProvider", () => {});
  t.after(() => { for (const [target, name, fn] of originals.reverse()) target[name] = fn; });
  let out = "";
  const res = { write: (s) => { out += s; }, end: () => {}, writableEnded: false };
  await orchestrator.processRequest("t_bedrock", { messages: [{ role: "user", content: "Say hello" }], mode: "normal", provider: "AWS Bedrock", options: { maxTokens: 512 } }, res);
  assert.deepEqual(used, ["bedrock"]);
  assert.match(out, /Hello from Bedrock/);
});
