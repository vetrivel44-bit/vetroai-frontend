const test = require("node:test");
const assert = require("node:assert/strict");

const reader = require("../src/services/videoReader");
const { config } = require("../src/config/env");
const airouter = require("../src/providers/airouterAdapter");
const orchestrator = require("../src/services/AIOrchestrator");
const providerManager = require("../src/services/ProviderManager");
const intent = require("../src/services/searchIntentService");
const searchController = require("../src/controllers/searchController");

const ID = "aiImZMLL9h8";
const LINK = `Https://youtu.be/${ID}?si=dw3XCJtA1OaPkDZm`;
const NOTES = `Title: AI wedding. Speaker: Madan Gowri. Language: Tamil. [2:14] He says the agents wrote poetry. ${"More notes. ".repeat(20)}`;

function withKey(t, key = "k") {
  const saved = config.airouterApiKey;
  config.airouterApiKey = key;
  t.after(() => { config.airouterApiKey = saved; });
}

test("a YouTube link is found however it is written, and only a video's", () => {
  for (const text of [`${LINK} what are they Telling in this`, `see https://www.youtube.com/watch?v=${ID}&t=5s.`, `m.youtube.com/watch?app=desktop&v=${ID}`, `(https://youtube.com/shorts/${ID})`, `youtu.be/${ID}`]) assert.equal(reader.videoIn(text), ID, text);
  for (const text of ["https://www.youtube.com/@MadanGowri", "I love youtube", "https://example.com/watch?v=aiImZMLL9h8", ""]) assert.equal(reader.videoIn(text), null, text);
  assert.equal(reader.questionWithoutLink(`${LINK} what are they Telling in this`), "what are they Telling in this");
  assert.equal(reader.questionWithoutLink(LINK), "");
});

test("the free ways come first; the video is watched only when they give no words, and only once", async (t) => {
  withKey(t);
  let watched = 0;
  const captions = { ok: async () => ({ status: "read", text: "caption words", video: { title: "T", channel: "C", hasTranscript: true } }), wall: async () => ({ status: "partial", text: "", video: { title: "AI wedding", channel: "Madan Gowri" } }) };
  const watch = async () => { watched++; return NOTES; };
  reader.setReaders({ watch, captions: captions.ok });
  assert.equal((await reader.readVideo(ID, { given: { videoId: ID, title: "T", transcript: "word ".repeat(200) } })).how, "transcript");
  reader.setReaders({ watch, captions: captions.ok });
  assert.equal((await reader.readVideo(ID)).how, "captions");
  assert.equal(watched, 0);
  reader.setReaders({ watch, captions: captions.wall });
  const [a, b] = await Promise.all([reader.readVideo(ID, { given: { videoId: "other", transcript: "word ".repeat(200) } }), reader.readVideo(ID)]);
  assert.equal(a.how, "watched");
  assert.equal(a, b, "two people asking at once share one watch");
  assert.equal((await reader.readVideo(ID)).title, "AI wedding · Madan Gowri");
  assert.equal(watched, 1);
});

test("the model is given the video itself, and an answer made without seeing it isn't used", async (t) => {
  withKey(t);
  delete require.cache[require.resolve("../src/services/videoReader")];
  const fresh = require("../src/services/videoReader");
  t.after(() => { require.cache[require.resolve("../src/services/videoReader")].exports = reader; });
  const real = airouter.completeWithUsage;
  t.after(() => { airouter.completeWithUsage = real; });
  let sent = null;
  let tokens = 72000;
  airouter.completeWithUsage = async (messages, options) => { sent = { messages, options }; return { text: NOTES, promptTokens: tokens }; };
  fresh.setReaders({ captions: async () => null });
  assert.equal((await fresh.readVideo(ID)).how, "watched");
  assert.deepEqual(sent.messages[0].content[1], { type: "file", file: { file_data: `https://www.youtube.com/watch?v=${ID}`, media_type: "video/mp4" } });
  assert.match(sent.options.model, /^google\/gemini/);
  tokens = 150;
  fresh.setReaders({ captions: async () => null });
  assert.equal((await fresh.readVideo(ID)).how, "none", "only the link was read: made up");
  config.airouterApiKey = "";
  assert.equal((await fresh.readVideo(ID)).how, "none");
});

test("a long transcript is covered from beginning to end", () => {
  const text = Array.from({ length: 5000 }, (_, i) => `w${i}`).join(" ");
  const cut = reader.throughout(text, 3000);
  assert.ok(cut.length <= 3000);
  assert.match(cut, /^w0 /);
  assert.match(cut, /w4999$/);
  assert.match(cut, /w2[0-9]{3}/);
  assert.equal(reader.throughout("short", 3000), "short");
});

async function chat(t, messages, extra = {}) {
  const undo = [];
  const patch = (target, name, value) => { const was = target[name]; undo.push(() => { target[name] = was; }); target[name] = value; };
  const prompts = [];
  let searches = 0;
  patch(searchController, "searchWeb", async () => { searches++; return { context: "", results: [] }; });
  patch(providerManager, "isConfigured", (name) => name === "airouter");
  patch(providerManager, "getAdapter", () => ({ reasonsNatively: () => true, generateStream: async (m) => { prompts.push(m.map((x) => x.content).join("\n")); return (async function* () { yield 'data: {"choices":[{"delta":{"content":"He talks about AI agents [2:14]."}}]}\n'; yield "data: [DONE]\n"; })(); } }));
  patch(providerManager, "updateMetrics", () => {});
  intent.clearCache();
  intent.setModel(async () => "SEARCH");
  const written = [];
  const locals = {};
  try {
    await orchestrator.processRequest("t", { messages, mode: "normal", provider: "Auto", webSearch: "true", clock: { now: new Date(), timeZone: "Asia/Kolkata", known: true }, options: {}, ...extra }, { write: (c) => written.push(c), end() {}, writableEnded: false, locals });
  } finally { undo.reverse().forEach((f) => f()); intent.setModel(async () => { throw new Error("no model in tests"); }); intent.clearCache(); }
  return { prompt: prompts.at(-1), searches, events: written.join(""), locals };
}

test("\"what are they telling in this <link>\" is answered from the video, and so is the next question", async (t) => {
  withKey(t);
  let watched = 0;
  reader.setReaders({ watch: async () => { watched++; return NOTES; }, captions: async () => null });
  const asked = { role: "user", content: `${LINK} what are they Telling in this` };
  const first = await chat(t, [asked], { videoGiven: { videoId: ID, title: "AI wedding", author: "Madan Gowri", transcript: "" } });
  assert.match(first.prompt, /\[VIDEO THE USER SHARED\][\s\S]*never say you can't watch[\s\S]*agents wrote poetry/);
  assert.match(first.events, /Watching the video/);
  assert.equal(first.searches, 0, "the link isn't searched on the web");
  const second = await chat(t, [asked, { role: "assistant", content: "He talks about AI agents." }, { role: "user", content: "what did he say about poetry" }]);
  assert.match(second.prompt, /agents wrote poetry/);
  assert.equal(second.searches, 0);
  // Asked in English about a Tamil video, the live answer came in Tamil.
  assert.match(first.prompt, /\[END OF VIDEO\]\nThe video's language is not the reply's language\. The user wrote: "what are they Telling in this"\./);
  assert.equal(watched, 1, "watched once");
  assert.deepEqual([first.locals.watchedVideo, second.locals.watchedVideo], [true, undefined], "and counted once");
  assert.equal(require("../src/config/usageLimits").tierFor("YouTube video").tier, "premium");
});

test("a video that can't be read is said so, without a guess", async (t) => {
  withKey(t);
  reader.setReaders({ watch: async () => { throw new Error("no credits"); }, captions: async () => null });
  const { prompt } = await chat(t, [{ role: "user", content: LINK }]);
  assert.match(prompt, /couldn't be read just now[\s\S]*don't guess what it says/);
});
