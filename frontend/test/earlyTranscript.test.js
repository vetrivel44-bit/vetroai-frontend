import test from "node:test";
import assert from "node:assert/strict";

import { createEarlyTranscript } from "../src/lib/earlyTranscript.js";
import { createVoiceListener } from "../src/lib/voiceListener.js";

test("the early try's text is used when they were finished", async () => {
  const calls = [];
  const early = createEarlyTranscript(async (wav) => { calls.push(wav); return { text: wav }; });
  early.start("first");
  assert.deepEqual(await early.take("whole", true), { text: "first" });
  assert.deepEqual(calls, ["first"], "written down once");
});

test("an early try that was dropped or failed is replaced by the whole recording", async () => {
  const signals = [];
  const early = createEarlyTranscript(async (wav, signal) => { signals.push(signal); if (wav === "bad") throw new Error("busy"); return { text: wav }; });
  early.start("half");
  early.drop();
  assert.equal(signals[0].aborted, true);
  assert.deepEqual(await early.take("whole", false), { text: "whole" });
  early.start("bad");
  assert.deepEqual(await early.take("whole", true), { text: "whole" });
  early.start("stale");
  assert.deepEqual(await early.take("whole", false), { text: "whole" }, "a recording that no longer stands is never used");
});

test("a dropped connection is tried once more; a busy server isn't", async () => {
  let calls = 0;
  const failing = (err) => createEarlyTranscript(async () => { calls++; throw Object.assign(new Error("x"), err); });
  await assert.rejects(failing({ code: "network" }).take("wav", false));
  assert.equal(calls, 2);
  calls = 0;
  const busy = failing({ code: "ASR_BUSY", status: 429 });
  busy.start("wav");
  await assert.rejects(busy.take("wav", true));
  assert.equal(calls, 1);
});

// The listener with a pretend microphone: feed() plays loudness for a while.
async function listenerWith(t, handlers) {
  const saved = { window: globalThis.window, nav: Object.getOwnPropertyDescriptor(globalThis, "navigator") };
  let processor;
  const node = () => ({ connect() {}, disconnect() {}, gain: {} });
  globalThis.window = { AudioContext: class {
    sampleRate = 16000; state = "running"; destination = {};
    createMediaStreamSource() { return node(); }
    createGain() { return node(); }
    createScriptProcessor() { processor = node(); return processor; }
    close() { return Promise.resolve(); }
  } };
  const media = { getTracks: () => [{ stop() {} }], getAudioTracks: () => [{ addEventListener() {} }] };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaDevices: { getUserMedia: async () => media } } });
  t.after(() => { globalThis.window = saved.window; if (saved.nav) Object.defineProperty(globalThis, "navigator", saved.nav); });
  const listener = createVoiceListener(handlers);
  await listener.start();
  const feed = (level, ms) => {
    for (let at = 0; at < ms; at += 40) processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(640).fill(level) } });
  };
  return { listener, feed };
}
const recorder = () => {
  const events = [];
  return { events, handlers: {
    onEarlyPause: () => events.push("early"), onEarlyDropped: () => events.push("dropped"),
    onUtterance: (_wav, info) => events.push(info.early ? "said (early)" : "said"),
  } };
};

test("a pause gives a head start, kept when they were finished", async (t) => {
  const { events, handlers } = recorder();
  const { feed } = await listenerWith(t, handlers);
  feed(0.0003, 1000); feed(0.2, 1500); feed(0.0003, 400);
  assert.deepEqual(events, ["early"], "sent before the turn is over");
  feed(0.0003, 400);
  assert.deepEqual(events, ["early", "said (early)"]);
});

test("going on after a pause drops the head start, and nothing said is lost", async (t) => {
  const { events, handlers } = recorder();
  const { feed } = await listenerWith(t, handlers);
  feed(0.0003, 1000);
  for (let i = 0; i < 3; i++) { feed(0.2, 1200); feed(0.0003, 400); }
  feed(0.2, 1200); feed(0.0003, 900);
  assert.deepEqual(events, ["early", "dropped", "early", "dropped", "said"], "at most two tries, then the whole of it");
});

test("muting or closing drops the head start; VetroAI talking never starts one", async (t) => {
  const { events, handlers } = recorder();
  const { listener, feed } = await listenerWith(t, handlers);
  feed(0.0003, 1000); feed(0.2, 1500); feed(0.0003, 400);
  listener.pause();
  assert.deepEqual(events, ["early", "dropped"]);
  const second = recorder();
  const over = await listenerWith(t, { ...second.handlers, isAssistantSpeaking: () => true });
  over.feed(0.0003, 1000); over.feed(0.2, 1500); over.feed(0.0003, 900);
  assert.deepEqual(second.events, ["said"]);
});
