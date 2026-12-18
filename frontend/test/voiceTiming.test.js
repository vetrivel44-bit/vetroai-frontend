import test from "node:test";
import assert from "node:assert/strict";
import { startVoiceTurn, voiceMark, voiceTimingSummary, formatVoiceTiming } from "../src/lib/voiceTiming.js";
import { createVad } from "../src/lib/voiceListener.js";

test("times are counted from when they stopped talking", () => {
  startVoiceTurn({ silenceMs: 600, at: 1000 });
  voiceMark("stt", 1500);
  voiceMark("firstToken", 2200);
  voiceMark("firstToken", 9999); // only the first time counts
  assert.deepEqual(voiceTimingSummary(), { silence: 600, stt: 1100, firstToken: 1800 });
});

test("the console line reads in seconds", () => {
  assert.equal(formatVoiceTiming({ silence: 620, stt: 1400, firstAudio: 2350 }), "[voice timing] heard 0.62s · text 1.40s · first sound 2.35s");
});

test("the speech detector says how long a pause it waited for", () => {
  const vad = createVad();
  for (let i = 0; i < 10; i++) vad.feed(-70, { frameMs: 43 });   // the room
  for (let i = 0; i < 40; i++) vad.feed(-20, { frameMs: 43 });   // talking ~1.7s
  let result = null;
  for (let i = 0; i < 60 && result !== "end"; i++) result = vad.feed(-70, { frameMs: 43 });
  assert.equal(result, "end");
  assert.ok(vad.lastPauseMs > 0 && vad.lastPauseMs < 1200, String(vad.lastPauseMs));
});
