import test from "node:test";
import assert from "node:assert/strict";

import { humanStep, isFollowUp, lastGoal, threadFor, youTubeShortcut } from "../src/lib/computerRouting.js";
import { CHANGED_BY_HAND, THUMB, blamesMouse, screenMovedOn } from "../src/lib/screenAgent.js";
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

test("a follow-up reruns the last goal; a new goal stays in the same chat", () => {
  const screenTask = {
    kind: "screen", status: "failed", goal: "open yt and play a song",
    messages: [{ role: "user", content: "open yt and play a song" }, { role: "assistant", content: "…" }],
  };
  assert.equal(threadFor(screenTask, "do now"), "continue");
  assert.equal(lastGoal(screenTask), "open yt and play a song");
  assert.equal(threadFor(screenTask, "go to chrome and search about apj abdul kalam"), "same");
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

// Moving the mouse paused the run for up to a minute, twice, and the model was
// told "not done: the person used the mouse", so it sometimes gave up.
test("the person moving their mouse never holds a run up; a screen that changed is looked at again", async () => {
  const size = THUMB.width * THUMB.height;
  const planned = new Uint8Array(size);
  const same = async () => new Uint8Array(size);
  const changed = async () => { const a = new Uint8Array(size); a.fill(200, 0, CHANGED_BY_HAND + 10); return a; };
  const screenshot = async () => "data:";
  const moved = { screenshot, handsOn: async () => ({ moved: true }) }; // desktop app 1.3
  assert.equal(await screenMovedOn(moved, planned, same), false, "only the mouse moved: go on");
  assert.equal(await screenMovedOn(moved, planned, changed), true, "they opened something: look again");
  assert.equal(await screenMovedOn({ screenshot, handsOn: async () => ({ moved: false }) }, planned, changed), false);
  assert.equal(await screenMovedOn({ screenshot }, planned, same), false);
  assert.equal(await screenMovedOn({ screenshot }, planned, changed), true);
  assert.equal(await screenMovedOn({ ownMouse: true, ...moved }, planned, changed), false);
  assert.equal(await screenMovedOn({ screenshot, handsOn: async () => { throw new Error("gone"); } }, planned, changed), false);
});

test("giving up because of the mouse isn't accepted; a real reason is", () => {
  const stop = (summary, more = {}) => ({ action: "done", success: false, summary, ...more });
  assert.equal(blamesMouse(stop("The user moved the mouse, so I stopped.")), true);
  assert.equal(blamesMouse(stop("Stopped because the mouse is being used by someone.")), true);
  assert.equal(blamesMouse(stop("", { needs: "please stop moving your mouse" })), true);
  assert.equal(blamesMouse(stop("The seat map needs a sign-in.", { needs: "your phone number" })), false);
  assert.equal(blamesMouse({ action: "done", success: true, summary: "You can see the mouse settings page." }), false);
  assert.equal(blamesMouse({ action: "click", reasoning: "the user moved the mouse" }), false);
});
