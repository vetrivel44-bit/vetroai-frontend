const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const providerManager = require("../src/services/ProviderManager");
const orchestrator = require("../src/services/AIOrchestrator");

const ALL_KEYS = [
  "airouterApiKey", "chatgptApiKey", "fableRapidApiKey", "groqApiKey",
  "geminiApiKey", "mistralApiKey",
];

function configureOnly(names) {
  const keyFor = {
    airouter: "airouterApiKey", chatgpt: "chatgptApiKey", fable: "fableRapidApiKey",
    groq: "groqApiKey",
    gemini: "geminiApiKey", mistral: "mistralApiKey",
  };
  for (const k of ALL_KEYS) config[k] = "";
  for (const n of names) config[keyFor[n]] = "test-key";
  for (const p of Object.values(providerManager.providers)) {
    p.isSuspended = false;
    p.consecutiveErrors = 0;
  }
}

// An image-carrying request must never land on a text-only adapter: those
// ignore the `images` field entirely, so the model would describe a picture it
// never received. Only gemini, airouter (Claude Haiku), mistral and groq read it.
test("the vision fallback walk offers only image-capable providers", () => {
  configureOnly(["airouter", "groq", "gemini", "mistral"]);
  const attempted = new Set(["gemini"]);
  assert.equal(orchestrator.nextFallback("gemini", attempted, true), "airouter");
});

test("after gemini, AI Router (Claude Haiku) reads the image, then mistral, then groq", () => {
  configureOnly(["airouter", "groq", "gemini", "mistral"]);
  assert.equal(orchestrator.nextFallback("airouter", new Set(["gemini", "airouter"]), true), "mistral");
  assert.equal(orchestrator.nextFallback("mistral", new Set(["gemini", "airouter", "mistral"]), true), "groq");
});

test("the vision walk ends rather than handing an image to a text-only provider", () => {
  configureOnly(["airouter", "groq", "gemini", "mistral"]);
  const attempted = new Set(["gemini", "airouter", "mistral", "groq"]);
  assert.equal(orchestrator.nextFallback("groq", attempted, true), null);
});

test("mistral can carry a vision request when gemini and AI Router are unconfigured", () => {
  configureOnly(["groq", "mistral"]);
  assert.equal(orchestrator.nextFallback("groq", new Set(), true), "mistral");
});

// The non-vision walk is unchanged, including spending the last attempt on
// Mistral so a capped budget still reaches the universal fallback.
test("a text request still walks the normal chain", () => {
  configureOnly(["airouter", "groq", "gemini", "mistral"]);
  const next = orchestrator.nextFallback("airouter", new Set(["airouter"]), false);
  assert.ok(next && next !== "airouter");
});

test("the final attempt of a text request goes to mistral", () => {
  configureOnly(["airouter", "groq", "gemini", "mistral"]);
  assert.equal(
    orchestrator.nextFallback("groq", new Set(["airouter", "groq"]), false, true),
    "mistral"
  );
});

test("the last-attempt rule does not re-offer mistral once it has been tried", () => {
  configureOnly(["airouter", "groq", "mistral"]);
  const next = orchestrator.nextFallback("groq", new Set(["airouter", "groq", "mistral"]), false, true);
  assert.notEqual(next, "mistral");
});

test("Mistral gets pictures as data-URL image parts and never the images key", () => {
  const mistral = require("../src/providers/mistralAdapter");
  assert.equal(mistral.toContent({ role: "user", content: "hi" }), "hi");
  assert.deepEqual(mistral.toContent({ role: "user", content: "Read this", images: [{ mimeType: "image/jpeg", data: "QUJD" }] }), [
    { type: "text", text: "Read this" },
    { type: "image_url", image_url: "data:image/jpeg;base64,QUJD" },
  ]);
});
