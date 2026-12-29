const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("stream");

const { config } = require("../src/config/env");
const tts = require("../src/services/airouterTtsService");
const sarvamTts = require("../src/services/sarvamRealtimeTtsService");

// The real fetch, kept before any test replaces global.fetch: the route tests
// still need it to talk to their own local server.
const clientFetch = global.fetch;

// A stand-in for AI Router: records what was asked and sends back `body`.
function fakeRouter(t, { body = Buffer.from("ID3audio"), status = 200, headers = { "content-type": "audio/mpeg" }, stream = false } = {}) {
  const sent = [];
  const real = global.fetch;
  global.fetch = async (url, init = {}) => {
    sent.push({ url, method: init.method, headers: init.headers, body: JSON.parse(init.body || "{}") });
    if (status !== 200) {
      return { ok: false, status, headers: { get: () => null }, text: async () => "voice unavailable" };
    }
    if (stream) {
      const chunks = [body.subarray(0, 4), body.subarray(4)];
      return { ok: true, status, headers: { get: (name) => headers[String(name).toLowerCase()] ?? null }, body: Readable.toWeb(Readable.from(chunks)) };
    }
    return {
      ok: true, status,
      headers: { get: (name) => headers[String(name).toLowerCase()] ?? null },
      body: null,
      arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
    };
  };
  t.after(() => { global.fetch = real; });
  return sent;
}

function withKey(t, key = "test-key") {
  const saved = config.airouterApiKey;
  const savedSarvam = config.sarvamApiKey;
  config.airouterApiKey = key;
  config.sarvamApiKey = "";
  t.after(() => { config.airouterApiKey = saved; config.sarvamApiKey = savedSarvam; });
}

function withSarvamKey(t, key = "test-sarvam-key") {
  const saved = config.sarvamApiKey;
  config.sarvamApiKey = key;
  t.after(() => { config.sarvamApiKey = saved; });
}

test("Sarvam TTS uses its fast streaming model and an expressive language persona", () => {
  assert.equal(sarvamTts.supportsLanguage("ta"), true);
  assert.equal(sarvamTts.supportsLanguage("ar"), false);
  assert.equal(sarvamTts.languageFor("ta"), "ta-IN");
  assert.equal(sarvamTts.expressiveSettings("Great! This is amazing.", "en").speaker, "simran_en_conversation");
  assert.ok(sarvamTts.expressiveSettings("Great! This is amazing.", "en").temperature > 0.7);
  assert.equal(sarvamTts.paceFor("+6%"), 1.06);
});

test("/api/tts prefers Sarvam HTTP streaming for supported languages", async (t) => {
  withSarvamKey(t);
  const audio = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(900, 7)]);
  const sent = [];
  const real = global.fetch;
  global.fetch = async (url, init = {}) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body || "{}") });
    return {
      ok: true,
      status: 200,
      headers: { get: (name) => name.toLowerCase() === "content-type" ? "audio/mpeg" : null },
      body: Readable.toWeb(Readable.from([audio.subarray(0, 4), audio.subarray(4)])),
    };
  };
  t.after(() => { global.fetch = real; });
  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const res = await clientFetch(`http://127.0.0.1:${server.address().port}/api/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "That is wonderful news!", lang: "en" }),
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-tts-provider"), "sarvam");
  assert.equal(res.headers.get("x-tts-model"), "bulbul:v4-flash");
  assert.equal(res.headers.get("x-tts-honors-rate"), "true");
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), audio);
  assert.equal(sent[0].url, "https://api.sarvam.ai/text-to-speech/stream");
  assert.equal(sent[0].headers["api-subscription-key"], "test-sarvam-key");
  assert.equal(sent[0].body.model, "bulbul:v4-flash");
  assert.equal(sent[0].body.language_code, "en-IN");
  assert.equal(sent[0].body.enable_preprocessing, true);
  assert.ok(sent[0].body.pace > 1);
});

const apiBase = () => String(config.airouterBaseUrl || "https://api.airouter.in/v1").replace(/\/+$/, "");

const withModel = (t, model) => {
  const saved = config.airouterTtsModel;
  config.airouterTtsModel = model;
  t.after(() => { config.airouterTtsModel = saved; });
};

test("VetroAI speaks with Grok's Eve: the picked voice and speed, as mp3", async (t) => {
  withKey(t);
  const sent = fakeRouter(t, { body: Buffer.concat([Buffer.from("ID3"), Buffer.alloc(400, 1)]) });
  const audio = await tts.synthesize({ text: "Hello there.", rate: "+6%" });
  assert.equal(sent[0].url, `${apiBase()}/audio/speech`);
  assert.equal(sent[0].body.model, "spacexai/grok-tts");
  assert.equal(sent[0].body.voice, "eve");
  assert.equal(sent[0].body.speed, 1.06);
  assert.equal(sent[0].body.response_format, "mp3", "Grok makes only mp3 and wav");
  assert.equal(audio.contentType, "audio/mpeg");
  assert.equal(audio.honorsRate, true);
});

test("Voxtral still works when it's set: no voice, no speed, opus format", async (t) => {
  withKey(t);
  withModel(t, "mistral/voxtral-mini-tts-3");
  const sent = fakeRouter(t, { body: Buffer.concat([Buffer.from("OggS"), Buffer.alloc(400, 1)]), headers: { "content-type": "audio/ogg" } });
  const audio = await tts.synthesize({ text: "Hello there.", voice: "nova", rate: "+6%" });
  assert.equal(sent[0].body.voice, undefined, "Voxtral rejects voice");
  assert.equal(sent[0].body.speed, undefined, "Voxtral rejects speed");
  assert.equal(sent[0].body.response_format, "opus");
  assert.equal(audio.contentType, "audio/ogg");
  assert.equal(audio.honorsRate, false, "frontend must apply playback speed");
});

test("the text goes out as full UTF-8: Indian languages are not stripped or transliterated", async (t) => {
  withKey(t);
  const sent = fakeRouter(t, { body: Buffer.concat([Buffer.from("ID3"), Buffer.alloc(400, 1)]) });
  const text = "வணக்கம்! नमस्ते, ధన్యవాదాలు, ಧನ್ಯವಾದಗಳು, നന്ദി. That's all five.";
  await tts.synthesize({ text, voice: "shimmer" });
  assert.equal(sent[0].body.input, text);
});

test("old saved voices move to the closest Grok voice", () => {
  for (const [saved, now] of [["eve", "eve"], ["rex", "rex"], ["nova", "eve"], ["onyx", "rex"], ["en-US-AvaMultilingualNeural", "eve"], ["google-en-IN", "eve"],
    ["en-US-JennyNeural", "ara"], ["sarvam-dev", "rex"], ["", "eve"], ["<script>", "eve"]]) assert.equal(tts.voiceFor(saved), now, saved);
  assert.equal(tts.voiceFor("eve", "openai/tts-1"), "nova", "and back, on a server set to tts-1");
  assert.equal(tts.voiceFor("onyx", "openai/tts-1"), "onyx");
});

test("a speaking speed becomes tts-1's speed, within its own range", () => {
  assert.equal(tts.speedFor("+6%"), 1.06);
  assert.equal(tts.speedFor("-10%"), 0.9);
  assert.equal(tts.speedFor(undefined), 1);
  assert.equal(tts.speedFor("+300%"), 4);
  assert.equal(tts.speedFor("fast"), 1);
  assert.equal(tts.speedFor("+50%", 1.5), 2.25, "the listener's speed multiplies");
});

test("/api/tts streams the audio back as it arrives", async (t) => {
  withKey(t);
  withModel(t, "mistral/voxtral-mini-tts-3");
  const app = require("../src/app");
  const audio = Buffer.concat([Buffer.from("OggS"), Buffer.alloc(900, 7)]);
  const sent = fakeRouter(t, { body: audio, stream: true, headers: { "content-type": "audio/ogg" } });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const res = await clientFetch(`http://127.0.0.1:${server.address().port}/api/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Vanakkam, எப்படி இருக்கீங்க?", voice: "nova", rate: "+6%", lang: "ta" }),
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "audio/ogg");
  assert.equal(res.headers.get("x-tts-provider"), "airouter");
  assert.equal(res.headers.get("x-tts-voice"), "mistral/voxtral-mini-tts-3/voxtral");
  assert.equal(res.headers.get("x-tts-honors-rate"), "false", "Voxtral ignores speed");
  assert.equal(res.headers.get("cache-control"), "no-store");
  const back = Buffer.from(await res.arrayBuffer());
  assert.deepEqual(back, audio, "every byte of the audio reached the browser");
  assert.equal(sent[0].body.input, "Vanakkam, எப்படி இருக்கீங்க?", "the script is sent as it is");
  assert.equal(sent[0].body.speed, undefined, "Voxtral rejects speed");
});

test("/api/tts accepts a long read-aloud burst without running out of requests", async (t) => {
  withKey(t);
  const app = require("../src/app");
  fakeRouter(t, { body: Buffer.concat([Buffer.from("ID3"), Buffer.alloc(400, 1)]) });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/tts`;
  const statuses = [];
  for (let i = 0; i < 45; i++) {
    const res = await clientFetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: `Sentence ${i}.` }) });
    statuses.push(res.status);
    await res.arrayBuffer();
  }
  assert.ok(statuses.every((s) => s === 200), `statuses: ${[...new Set(statuses)].join(", ")}`);
});

test("without an AI Router key /api/tts says so instead of failing silently", async (t) => {
  withKey(t, "");
  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const res = await clientFetch(`http://127.0.0.1:${server.address().port}/api/tts`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Hello" }),
  });
  assert.equal(res.status, 503);
  assert.match((await res.json()).message, /AIROUTER_API_KEY/);
});

test("a rate that isn't a speaking speed is ignored, and so is junk text", async (t) => {
  withKey(t);
  const app = require("../src/app");
  const sent = fakeRouter(t, { body: Buffer.concat([Buffer.from("ID3"), Buffer.alloc(400, 1)]) });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/tts`;
  const say = (body) => clientFetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await say({ text: "hi", rate: "fast\"><evil/>" })).status, 200);
  assert.equal(sent[0].body.speed, undefined);
  assert.equal((await say({ text: "   " })).status, 400);
});

test("gpt-4o-mini-tts is told to speak with feeling; tts-1 and Voxtral are not", async (t) => {
  withKey(t);
  const saved = config.airouterTtsModel;
  t.after(() => { config.airouterTtsModel = saved; });
  const sent = fakeRouter(t, { body: Buffer.alloc(400, 1) });
  for (const model of ["openai/gpt-4o-mini-tts", "openai/tts-1", "mistral/voxtral-mini-tts-3"]) {
    config.airouterTtsModel = model;
    await tts.synthesize({ text: "Oh wow, that's amazing!", voice: "nova" });
  }
  assert.match(sent[0].body.instructions, /feeling/);
  assert.equal(sent[0].body.voice, "nova", "the picked voice is kept");
  assert.equal(sent[1].body.instructions, undefined);
  assert.equal(sent[2].body.instructions, undefined);
});

test("a short line said again plays at once from the kept clip; a different voice or a broken clip doesn't", async (t) => {
  withKey(t);
  const saved = config.airouterTtsModel;
  config.airouterTtsModel = "openai/tts-1";
  t.after(() => { config.airouterTtsModel = saved; });
  const app = require("../src/app");
  const audio = Buffer.concat([Buffer.from("OggS"), Buffer.alloc(900, 9)]);
  const sent = fakeRouter(t, { body: audio, stream: true, headers: { "content-type": "audio/ogg" } });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  // Sent the way the app sends it: a plain form.
  const say = async (fields) => {
    const res = await clientFetch(`http://127.0.0.1:${server.address().port}/api/tts`, { method: "POST", body: new URLSearchParams(fields) });
    return { type: res.headers.get("content-type"), voice: res.headers.get("x-tts-voice"), bytes: Buffer.from(await res.arrayBuffer()) };
  };
  const first = await say({ text: "Oh nice, kept!", voice: "nova", rate: "+6%" });
  const again = await say({ text: "Oh nice, kept!", voice: "nova", rate: "+6%" });
  assert.equal(sent.length, 1, "made once");
  assert.equal(sent[0].body.speed, 1.06, "the + in the rate survives the form");
  assert.deepEqual(again, first);
  assert.deepEqual(again.bytes, audio);
  await say({ text: "Oh nice, kept!", voice: "onyx", rate: "+6%" });
  await say({ text: "Oh nice, kept!", voice: "nova" });
  assert.equal(sent.length, 3, "another voice or speed is its own clip");
  const long = "This is a much longer sentence that nobody is likely to say again word for word.";
  await say({ text: long, voice: "nova" });
  await say({ text: long, voice: "nova" });
  assert.equal(sent.length, 5, "long lines aren't kept");

  global.fetch = async () => ({ ok: true, status: 200, headers: { get: () => "audio/ogg" }, body: new ReadableStream({ start(c) { c.enqueue(Buffer.alloc(400, 1)); setTimeout(() => c.error(new Error("cut")), 20); } }) });
  await say({ text: "Cut short!", voice: "nova" }).catch(() => {});
  const whole = fakeRouter(t, { body: audio, stream: true, headers: { "content-type": "audio/ogg" } });
  assert.deepEqual((await say({ text: "Cut short!", voice: "nova" })).bytes, audio);
  assert.equal(whole.length, 1, "half a clip is never kept");
});
