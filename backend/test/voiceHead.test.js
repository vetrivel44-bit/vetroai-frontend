"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const { firstSpoken } = require("../src/utils/firstSpoken");
const { startHead, claimHead } = require("../src/services/voiceHead");
const { pickReaction, setReactionModel } = require("../src/services/voiceReaction");
const orchestrator = require("../src/services/AIOrchestrator");
const tts = require("../src/services/airouterTtsService");
const { config } = require("../src/config/env");

test("the first piece is the same one the app asks for", async () => {
  const app = await import(pathToFileURL(path.join(__dirname, "../../frontend/src/lib/voiceStream.js")).href);
  const appsFirst = (raw) => {
    const cut = app.stableCut(raw) || app.firstClauseCut(raw);
    return cut ? app.splitSentences(app.speakableText(raw.slice(0, cut)), { first: true })[0] || null : null;
  };
  const replies = [
    "Aww... that's rough. Want to talk about it?", "Hey! How about pasta tonight?", "Well… I think so. Maybe.", "Dr. Rao is at 3.5 km. Go now.",
    "So the thing about the new phone launch, honestly, is that it", "No sentence here yet", "",
    "அச்சோ, நாளைக்கு exam-ஆ? பயப்படாதீங்க, எல்லாம் நல்லபடியா வரும்.", "चाय बनाना आसान है। पानी उबालो।", "అయ్యో! ఏమైంది?", "Really?! No way... Tell me more.",
    "That's 40% off, i.e. cheap. Buy it.",
  ];
  let compared = 0;
  for (const reply of replies) {
    // As it streams in, at every point.
    for (let i = 1; i <= reply.length; i++) {
      const ours = firstSpoken(reply.slice(0, i));
      if (ours === null) continue;
      assert.equal(ours, appsFirst(reply.slice(0, i)), reply.slice(0, i));
      compared++;
    }
  }
  assert.ok(compared > 100, String(compared));
  assert.equal(firstSpoken("**Sure!** See [this](https://a.b)."), null, "left to the app when it needs cleaning");
  assert.equal(firstSpoken("So happy for you 🥳. Yay."), null);
});

// The orchestrator, standing in: writes what it's told to, when it's told to.
const real = orchestrator.processRequest;
const realPrepare = tts.prepareSpeech;
function fakeReply(t, run) {
  const calls = [];
  orchestrator.processRequest = async (id, params, res) => { calls.push(params); return run({ params, res, say: (type, data) => orchestrator.sendVetroEvent(res, type, data) }); };
  const prepared = [];
  tts.prepareSpeech = (what) => prepared.push(what);
  t.after(() => { orchestrator.processRequest = real; tts.prepareSpeech = realPrepare; });
  return { calls, prepared };
}
const HEAD = { messages: [{ role: "user", content: "Hi" }, { role: "assistant", content: "Hey!" }], systemPrompt: "Be kind.\nBe brief.", memories: ["Likes tea"], effort: "low", temperature: 0.7, clientTimeZone: "Asia/Kolkata", voice: "eve", rate: "+6%" };
const chatFor = (params, more = {}) => ({ ...params, signal: new AbortController().signal, ...more });
const client = () => { const got = []; return { got, locals: {}, writableEnded: false, write(s) { got.push(s); }, end() { this.writableEnded = true; }, text() { return got.filter((s) => s.includes('"content"')).map((s) => JSON.parse(s.slice(6)).data).join(""); } }; };
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

test("the reply is begun with the words, its first sentence voiced, and given to the chat request", async (t) => {
  let finish;
  const { calls, prepared } = fakeReply(t, async ({ res, say }) => {
    say("content", "That sounds hard. "); say("content", "Did you ");
    await new Promise((resolve) => { finish = resolve; });
    say("content", "sleep at all?"); res.locals.answeredBy = "Gemini"; res.end();
    return true;
  });
  const id = startHead("I'm tired", HEAD);
  await tick();
  assert.deepEqual(prepared, [{ text: "That sounds hard.", voice: "eve", rate: "+6%" }]);
  assert.deepEqual(calls[0].messages.at(-1), { role: "user", content: "I'm tired" });
  assert.equal(calls[0].voiceMode, true);

  // A browser sends a form's line breaks as \r\n.
  assert.match(calls[0].systemPrompt, /\n/);
  const send = await claimHead(id, chatFor(calls[0], { systemPrompt: calls[0].systemPrompt.replace(/\n/g, "\r\n") }));
  const res = client();
  const answered = send(res);
  assert.equal(res.text(), "That sounds hard. Did you ", "what was ready comes at once");
  finish();
  assert.equal(await answered, true);
  assert.equal(res.text(), "That sounds hard. Did you sleep at all?");
  assert.equal(res.locals.answeredBy, "Gemini");
  assert.equal(res.writableEnded, true);
  assert.equal(await claimHead(id, chatFor(calls[0])), null, "used once");
});

test("a chat request that differs in any way is answered as usual, and the head start stopped", async (t) => {
  for (const more of [{ messages: [{ role: "user", content: "Something else" }] }, { systemPrompt: "Another" }, { mode: "web_search" }, { activePlugins: ["quiz"] }, { effort: "max" }]) {
    let stopped = false;
    const { calls } = fakeReply(t, ({ params, say }) => { say("content", "Hi."); params.signal.addEventListener("abort", () => { stopped = true; }); return new Promise(() => {}); });
    const id = startHead("Hello", HEAD);
    await tick();
    assert.equal(await claimHead(id, chatFor(calls[0], more)), null, JSON.stringify(more));
    assert.equal(stopped, true);
  }
  assert.equal(await claimHead("made-up", {}), null);
  assert.equal(await claimHead(undefined, {}), null);
});

test("a head start that failed, or searched for small talk, is left out; hanging up stops it", async (t) => {
  const failed = fakeReply(t, async ({ res, say }) => { say("error", "down"); res.end(); return false; });
  assert.equal(await claimHead(startHead("Hello", HEAD), chatFor(failed.calls[0] || {})), null);
  let id = startHead("Hello", HEAD); await tick();
  assert.equal(await claimHead(id, chatFor(failed.calls.at(-1))), null, "nothing came");

  const searched = fakeReply(t, async ({ res, say }) => { say("status", "Searching the web…"); say("content", "It's 30."); res.end(); return true; });
  id = startHead("Weather?", HEAD); await tick();
  assert.equal(await claimHead(id, chatFor(searched.calls[0], { webSearch: false })), null);
  id = startHead("Weather?", HEAD); await tick();
  assert.equal(typeof await claimHead(id, chatFor(searched.calls[1], { webSearch: true })), "function");

  let stopped = false;
  const slow = fakeReply(t, ({ params, say }) => { say("content", "Hi."); params.signal.addEventListener("abort", () => { stopped = true; }); return new Promise(() => {}); });
  id = startHead("Hello", HEAD); await tick();
  const hangUp = new AbortController();
  assert.ok(await claimHead(id, chatFor(slow.calls[0], { signal: hangUp.signal })));
  hangUp.abort();
  assert.equal(stopped, true);
});

test("a clip being made ahead is the one the app gets: made once", async (t) => {
  const saved = { key: config.airouterApiKey, fetch: global.fetch };
  config.airouterApiKey = "test-key";
  let made = 0;
  const audio = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(500, 4)]);
  global.fetch = async () => { made++; await tick(30); return new Response(audio, { headers: { "content-type": "audio/mpeg" } }); };
  t.after(() => { config.airouterApiKey = saved.key; global.fetch = saved.fetch; });
  const line = "This first sentence is longer than the ones that are kept for next time, on purpose.";
  tts.prepareSpeech({ text: line, voice: "eve", rate: "+6%" });
  const headers = {};
  let body;
  await tts.streamSpeech({ text: line, voice: "eve", rate: "+6%" }, { status() {}, setHeader(k, v) { headers[k] = v; }, end(b) { body = b; } });
  assert.equal(made, 1);
  assert.deepEqual(body, audio);
  assert.equal(headers["Content-Type"], "audio/mpeg");
});

test("the quick reaction is one of three, or none", async (t) => {
  const saved = config.airouterApiKey;
  config.airouterApiKey = "test-key";
  let reply;
  const restore = setReactionModel(async (messages) => {
    assert.match(messages[0].content[0].file.file_data, /^data:audio\/ogg;base64,/);
    if (reply instanceof Error) throw reply;
    return reply;
  });
  t.after(() => { restore(); config.airouterApiKey = saved; });
  const hear = (answer, mimetype = "audio/ogg") => { reply = answer; return pickReaction({ buffer: Buffer.from("OggS"), mimetype }); };
  assert.equal(await hear("A"), "sympathy");
  assert.equal(await hear(" B."), "delight");
  assert.equal(await hear("C"), "thinking");
  for (const none of ["D", "", "All good!", new Error("busy")]) assert.equal(await hear(none), null);
  assert.equal(await hear("A", "text/plain"), null);
});
