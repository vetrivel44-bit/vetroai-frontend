const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const airouterTts = require("../src/services/airouterTtsService");
const airouter = require("../src/providers/airouterAdapter");
const sarvamTts = require("../src/services/sarvamTtsService");
const overview = require("../src/services/audioOverview");

const SOURCE = "Photosynthesis is how plants make food from sunlight, water and carbon dioxide. It happens in the chloroplasts and releases oxygen.";
const TALK = ["TITLE: How leaves eat light", ...Array.from({ length: 8 }, (_, i) => `${i % 2 ? "B" : "A"}: Line number ${i} of the talk.`)].join("\n");
const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(400, 1)]);

function keys(t, { airouterKey = "k", sarvamKey = "k" } = {}) {
  const saved = [config.airouterApiKey, config.sarvamApiKey];
  config.airouterApiKey = airouterKey; config.sarvamApiKey = sarvamKey;
  overview.resting.clear();
  t.after(() => { [config.airouterApiKey, config.sarvamApiKey] = saved; overview.resting.clear(); });
}

test("the script is read into two hosts' lines, without anything that shouldn't be spoken", () => {
  const { title, lines } = overview.readScript("<think>x</think>**TITLE: Leaves**\n**A [warm, amused]:** Hello [1] *there*.\nand welcome <chuckle>\nHost B: (laughs) Wait, <wink> really?\nA：வணக்கம்\nB:");
  assert.equal(title, "Leaves");
  assert.deepEqual(lines, [
    { host: "A", text: "Hello there. and welcome", said: "Hello there. and welcome <chuckle>", mood: "warm, amused" },
    { host: "B", text: "Wait, really?", said: "<laugh> Wait, really?", mood: "" },
    { host: "A", text: "வணக்கம்", said: "வணக்கம்", mood: "" },
  ]);
});

test("the talk is written from the source, in the language and length asked for; a bad one is tried again", async () => {
  const asked = [];
  const result = await overview.writeScript({ source: SOURCE, title: "Photosynthesis", language: "ta", length: "short", ask: async (messages, { try: n }) => { asked.push(messages); return n ? TALK : "Sorry"; } });
  assert.equal(asked.length, 2);
  assert.match(asked[0][0].content, /Written in Tamil/);
  assert.match(asked[0][0].content, /12 to 16 lines/);
  assert.match(asked[0][0].content, /Never add one from memory/);
  assert.match(asked[0][1].content, /chloroplasts/);
  assert.equal(result.title, "How leaves eat light");
  assert.equal(result.lines.length, 8);
  await assert.rejects(overview.writeScript({ source: "hi", ask: async () => TALK }), /isn't enough/);
  await assert.rejects(overview.writeScript({ source: SOURCE, language: "xx", ask: async () => TALK }), /language isn't available/);
  await assert.rejects(overview.writeScript({ source: SOURCE, ask: async () => "A: only one host" }), /couldn't be written/);
});

function speech(t, answer = () => ({ ok: true, status: 200, headers: { get: () => "audio/mpeg" }, arrayBuffer: async () => MP3.buffer.slice(MP3.byteOffset, MP3.byteOffset + MP3.length) })) {
  const sent = [];
  const real = global.fetch;
  const realSarvam = sarvamTts.setRequester(async (body) => { sent.push(body); return { audios: [MP3.toString("base64")] }; });
  global.fetch = async (url, init) => { sent.push({ url: String(url), headers: init.headers, ...JSON.parse(init.body) }); return answer(sent.at(-1)); };
  t.after(() => { global.fetch = real; sarvamTts.setRequester(realSarvam); });
  return sent;
}
const TURNS = [{ host: "A", text: "Leaves eat light. <chuckle>", mood: "playful" }, { host: "B", text: "Wait, what?", mood: "amazed" }];

test("English is acted out by Fish Audio: moods and laughs in brackets, a woman's and a man's voice", async (t) => {
  keys(t);
  const sent = speech(t);
  const audio = await overview.speakTurns({ turns: TURNS, language: "en" });
  assert.equal(audio.engine, "fish");
  assert.equal(audio.contentType, "audio/mpeg");
  assert.equal(audio.buffer.length, MP3.length * 2, "joined into one clip");
  assert.deepEqual(sent.map((b) => b.input), ["[playful] Leaves eat light. [chuckle]", "[amazed] Wait, what?"]);
  assert.ok(sent.every((b) => b.model === "fish-audio/s2.1-pro" && b.response_format === "mp3"));
  assert.notEqual(sent[0].voice, sent[1].voice);
});

test("Tamil is spoken by Voxtral's native voices, whose variant follows the mood; only tags it knows are sent", async (t) => {
  keys(t);
  const sent = speech(t);
  const audio = await overview.speakTurns({ turns: [
    { host: "A", text: "வணக்கம் <laugh> <gasp> |uh-huh|", mood: "warm" }, { host: "B", text: "என்னது! <long pause> ஆமா", mood: "amazed" },
    { host: "A", text: "எப்படி?", mood: "curious, leaning in" }, { host: "B", text: "சரி", mood: "calm" },
  ], language: "ta" });
  assert.equal(audio.engine, "voxtral");
  assert.deepEqual(sent.map((b) => b.voice), ["gb_jane_neutral", "gb_oliver_excited", "gb_jane_curious", "gb_oliver_neutral"]);
  assert.deepEqual(sent.map((b) => b.input), ["வணக்கம் [laughs]", "என்னது! ... ஆமா", "எப்படி?", "சரி"]);
  assert.equal(sent[0].model, "mistral/voxtral-mini-tts-3");
});

test("other Indian languages use Sarvam first; the rest of the world Voxtral", async (t) => {
  keys(t);
  assert.deepEqual(overview.enginesFor("ml"), ["sarvam", "voxtral", "tts-1"]);
  assert.deepEqual(overview.enginesFor("fr"), ["voxtral", "tts-1"]);
  const sent = speech(t);
  const audio = await overview.speakTurns({ turns: [{ host: "A", text: "നമസ്കാരം <laugh>" }, { host: "B", text: "ശരി" }], language: "ml" });
  assert.equal(audio.engine, "sarvam");
  assert.equal(sent[0].language_code, "ml-IN");
  assert.equal(sent[0].text, "നമസ്കാരം", "tags are never read out");
  assert.notEqual(sent[0].speaker, sent[1].speaker);
});

test("busy voices are waited for once, so the hosts don't change half way; ones that refuse are left alone", async (t) => {
  keys(t);
  let status = 429;
  const sent = speech(t, (b) => (/fish/.test(b.model) ? { ok: false, status, headers: { get: () => null }, text: async () => "no" }
    : { ok: true, status: 200, headers: { get: () => "audio/mpeg" }, arrayBuffer: async () => MP3.buffer.slice(MP3.byteOffset, MP3.byteOffset + MP3.length) }));
  let pauses = 0;
  const say = (engine) => overview.speakTurns({ turns: TURNS.slice(0, 1), language: "en", engine }, { pause: async () => { pauses++; } });
  assert.equal((await say("fish")).engine, "voxtral");
  assert.equal(pauses, 1);
  assert.equal(sent.filter((b) => /fish/.test(b.model)).length, 2);
  status = 404;
  await say("");
  sent.length = 0;
  await say("");
  assert.deepEqual(sent.map((b) => b.model), ["mistral/voxtral-mini-tts-3"], "Fish isn't asked again for a while");
  keys(t, { airouterKey: "", sarvamKey: "" });
  await assert.rejects(say(""), /aren't set up/);
});

test("the endpoints: a topic is looked up first, and the talk and its sound come back", async (t) => {
  keys(t);
  const searchController = require("../src/controllers/searchController");
  const real = [searchController.searchWeb, airouter.complete, airouterTts.synthesize];
  let source = "";
  searchController.searchWeb = async () => ({ context: SOURCE, results: [{ title: "Plants", url: "https://example.com/p", content: "x" }] });
  airouter.complete = async (messages) => { source = messages[1].content; return TALK; };
  airouterTts.synthesize = async () => ({ buffer: MP3, contentType: "audio/mpeg" });
  t.after(() => { [searchController.searchWeb, airouter.complete, airouterTts.synthesize] = real; });
  const server = require("../src/app").listen(0, "127.0.0.1");
  t.after(() => new Promise((r) => server.close(r)));
  await new Promise((r) => server.once("listening", r));
  const post = (path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/audio-overview${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const events = (await (await post("", { topic: "photosynthesis", language: "en", length: "short" })).text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
  assert.deepEqual(events.map((e) => e.type), ["status", "status", "script"]);
  assert.match(source, /chloroplasts/);
  assert.deepEqual(events[2].data.sources, [{ title: "Plants", url: "https://example.com/p" }]);
  assert.equal(events[2].data.lines.length, 8);
  const speech = await post("/speech", { turns: [{ host: "A", text: "Hello" }], language: "en" });
  assert.equal(speech.headers.get("x-overview-engine"), "fish");
  assert.equal(speech.headers.get("content-type"), "audio/mpeg");
  assert.equal((await speech.arrayBuffer()).byteLength, MP3.length);
  assert.equal((await post("", {})).status, 400);
});
