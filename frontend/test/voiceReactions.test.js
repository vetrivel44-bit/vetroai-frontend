import test from "node:test";
import assert from "node:assert/strict";
import { createReactions, reactionLines } from "../src/lib/voiceReactions.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
// A clock, and clips that last until told to end.
function setup() {
  const at = { ms: 0 };
  const said = [];
  let end;
  const reactions = createReactions({
    fetchClip: async (text) => text,
    playClip: (text) => { said.push(text); let finish; const done = new Promise((r) => { finish = r; }); end = finish; return { done, stop: finish }; },
    now: () => at.ms, pick: () => 0,
  });
  return { at, said, reactions, endClip: async () => { end(); await tick(); await tick(); } };
}

test("a hum at once, then the reaction that fits, in the language just spoken", async () => {
  const { said, reactions, endClip, at } = setup();
  await Promise.all([reactions.load("en"), reactions.load("ta")]);
  const turn = reactions.begin({ language: "en", kind: Promise.resolve("sympathy"), heard: Promise.resolve({ text: "பயமா இருக்கு", language: "ta" }) });
  assert.deepEqual(said, ["Hmm..."]);
  await tick();
  assert.equal(said.length, 1, "one at a time");
  at.ms = 900;
  await endClip();
  await turn;
  assert.deepEqual(said, ["Hmm...", "அச்சோ..."]);
  await endClip();
  reactions.begin({ language: "en", kind: null, heard: null });
  assert.equal(said.at(-1), "Mm...", "not the same one twice running");
});

test("no reaction to noise, when none fits, too late, or once the reply is ready or they go on talking", async () => {
  const cases = [
    ["noise", { heard: { text: "" } }], ["none fits", { kind: null }], ["asking failed", { kind: () => Promise.reject(new Error("x")) }],
    ["too late", { ms: 3000 }], ["reply ready", { then: "settle" }], ["talking again", { then: "stop" }],
  ];
  for (const [why, { kind = "delight", heard = { text: "I got the job", language: "en" }, ms = 800, then }] of cases) {
    const { said, reactions, endClip, at } = setup();
    await reactions.load("en");
    const turn = reactions.begin({ language: "en", kind: typeof kind === "function" ? kind() : kind, heard });
    if (then) reactions[then]();
    at.ms = ms;
    await endClip();
    await turn;
    assert.deepEqual(said, ["Hmm..."], why);
  }
});

test("a clip that isn't there is not said; the reply waits only for one being said", async () => {
  const { said, reactions, endClip } = setup();
  await reactions.begin({ language: "en", kind: "thinking", heard: { text: "" } });
  assert.deepEqual(said, []);
  await reactions.quiet();
  // A language spoken for the first time: that one line is fetched there and then.
  await reactions.begin({ language: "en", kind: "thinking", heard: { text: "എവിടെ?", language: "ml" } });
  assert.deepEqual(said, ["ശരി, പറയാം..."]);
  await endClip();
  await reactions.load("en");
  reactions.begin({ language: "en" });
  let quiet = false;
  reactions.quiet().then(() => { quiet = true; });
  await tick();
  assert.equal(quiet, false);
  await endClip();
  assert.equal(quiet, true);
});

test("its own sound back from the speaker isn't taken for the person", async () => {
  const { reactions, at } = setup();
  await reactions.load("en");
  assert.equal(reactions.isOwn("Hmm."), false, "nothing was said yet");
  reactions.begin({ language: "en" });
  assert.equal(reactions.isOwn("Hmm."), true);
  assert.equal(reactions.isOwn("ம்ம்..."), true);
  assert.equal(reactions.isOwn("What about tomorrow?"), false);
  at.ms = 6000;
  assert.equal(reactions.isOwn("Hmm."), false);
});

test("every language has its own lines; others only hum", () => {
  for (const code of ["en", "ta", "hi", "te", "kn", "ml", "bn", "mr", "gu", "pa", "ur"]) {
    for (const kind of ["hum", "sympathy", "delight", "thinking"]) assert.ok(reactionLines(code)[kind].length, `${code} ${kind}`);
  }
  assert.deepEqual(reactionLines("fr"), { hum: ["Hmm..."] });
  assert.equal(reactionLines("en-IN"), reactionLines("en"));
});
