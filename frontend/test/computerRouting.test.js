import test from "node:test";
import assert from "node:assert/strict";

import { humanStep, isFollowUp, lastGoal, threadFor, youTubeShortcut } from "../src/lib/computerRouting.js";
import { CHANGED_BY_HAND, THUMB, screenMovedOn, waitForHandsOff } from "../src/lib/screenAgent.js";
import { wantsScreenControl } from "../src/lib/screenIntent.js";

const YT = /(?:\b(?:open|go to)\s+(?:youtube|yt)\b[\s\S]*?\bplay\s+(.+)|\bplay\s+(.+?)\s+(?:on|in)\s+(?:youtube|yt)\b|\b(?:youtube|yt)\s+(?:play|search)\s+(.+))/i;

// "do now" was researched and answered with an essay on a teaching technique.
test("short go-aheads carry on the task; real asks don't", () => {
  for (const t of ["do now", "Do it now", "go ahead", "yes", "ok do it", "try again", "continue", "please do", "okay, go ahead!", "now do it"]) {
    assert.equal(isFollowUp(t), true, t);
  }
  for (const t of ["do my homework", "yes I want a poem about rain", "what is now", "continue the essay about rain please", ""]) {
    assert.equal(isFollowUp(t), false, t);
  }
});

test("a follow-up reruns the last goal; a new goal after a screen run gets its own task", () => {
  const screenTask = {
    kind: "screen", status: "failed", goal: "open yt and play a song",
    messages: [{ role: "user", content: "open yt and play a song" }, { role: "assistant", content: "…" }],
  };
  assert.equal(threadFor(screenTask, "do now"), "continue");
  assert.equal(lastGoal(screenTask), "open yt and play a song");
  assert.equal(threadFor(screenTask, "go to chrome and search about apj abdul kalam"), "new");
  assert.equal(threadFor({ ...screenTask, status: "running" }, "something else"), "same");
  const chat = { kind: "chat", messages: [{ role: "user", content: "write a poem" }, { role: "user", content: "go ahead" }] };
  assert.equal(threadFor(chat, "make it shorter"), "same");
  assert.equal(lastGoal(chat), "write a poem");
  assert.equal(threadFor(null, "do now"), "same");
});

// The one-step YouTube shortcut took a whole multi-step ask and did only the video.
test("only a plain YouTube ask takes the shortcut; more steps go to the screen agent", () => {
  assert.equal(youTubeShortcut("play believer on youtube", YT), true);
  assert.equal(youTubeShortcut("open yt and play a song", YT), true);
  const multi = "go to chrome and seach about ajp abdul kalam and then go to yt and play a video about ajp";
  assert.equal(youTubeShortcut(multi, YT), false);
  assert.equal(wantsScreenControl(multi), true);
  for (const q of ["go to chrome", "go to yt", "seach cats in chrome", "head to spotify"]) assert.equal(wantsScreenControl(q), true, q);
  for (const q of ["how do I use excel", "go to sleep early tips"]) assert.equal(wantsScreenControl(q), false, q);
});

test("steps are told in plain words, not grid positions", () => {
  assert.equal(humanStep({ action: "click", x: 500, y: 300, expect: "The video starts playing." }), "Clicked — to see the video starts playing");
  assert.equal(humanStep({ action: "click", x: 1, y: 2 }), "Clicked on the screen");
  assert.equal(humanStep({ action: "key", key: "ENTER" }), "Pressed Enter");
  assert.equal(humanStep({ action: "key", key: "L", modifiers: ["CTRL"] }), "Pressed Ctrl+L");
  assert.equal(humanStep({ action: "open", app: "Google Chrome" }), "Opened Google Chrome");
  assert.equal(humanStep({ action: "open", youtube: "apj abdul kalam speech" }), "Played “apj abdul kalam speech” on YouTube");
  assert.equal(humanStep({ action: "type", text: "weather" }), "Typed “weather”");
});

// A step planned before the person moved the mouse was carried out anyway.
test("its own pointer is not disturbed by the person's mouse", async () => {
  assert.equal(await screenMovedOn({ ownMouse: true, handsOn: async () => ({ moved: true }) }), false);
  assert.equal(await screenMovedOn({ handsOn: async () => ({ moved: true }) }), true);
});

// A step planned before the person moved the mouse was carried out anyway.
test("a step isn't carried out after the person used the mouse", async () => {
  assert.equal(await screenMovedOn({ handsOn: async () => ({ moved: true }) }), true);
  assert.equal(await screenMovedOn({ handsOn: async () => ({ moved: false }) }), false);
  // An older desktop app: the screen itself is compared.
  const size = THUMB.width * THUMB.height;
  const planned = new Uint8Array(size);
  const same = async () => new Uint8Array(size);
  const changed = async () => { const a = new Uint8Array(size); a.fill(200, 0, CHANGED_BY_HAND + 10); return a; };
  const old = { screenshot: async () => "data:" };
  assert.equal(await screenMovedOn(old, planned, same), false);
  assert.equal(await screenMovedOn(old, planned, changed), true);
  assert.equal(await screenMovedOn({ handsOn: async () => { throw new Error("gone"); } }), false);
});

test("it waits until the mouse is left alone", async () => {
  const answers = [true, true, false];
  let asked = 0;
  await waitForHandsOff({ handsOn: async () => ({ moved: answers[asked++] }) }, { sleep: async () => {} });
  assert.equal(asked, 3);
});
