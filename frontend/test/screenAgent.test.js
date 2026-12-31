import test from "node:test";
import assert from "node:assert/strict";

import { GRID, THUMB, gridToPixels, changedPixels, UNCHANGED_AT_MOST, grayscale, isStuck, doneVerdict, finalMessage, directBrowseUrl, parseAgentAction, scriptedDesktopPlan, youtubePlayQuery, likedSong, mailComposeUrl, whatsAppJob, whatsAppSteps, appTaskNote, BLOCKER_INSTRUCTIONS, isBlank, lookPatiently, showedUp, untilSettled } from "../src/lib/screenAgent.js";

test("opening an app and writing text does not need a vision model", () => {
  const plan = scriptedDesktopPlan("Open Notepad and write my shopping list: milk, eggs, bread");
  assert.deepEqual(plan, [
    { action: "open", app: "Notepad" },
    { action: "type", text: "milk\neggs\nbread", clear: true },
    { action: "done", success: true, summary: "Opened Notepad and wrote it." },
  ]);
  assert.equal(scriptedDesktopPlan("Open Chrome and search for cats"), null);
  assert.deepEqual(scriptedDesktopPlan("Open Calculator").map(s => s.action), ["open", "done"]);
  // It opened an "app" of this name, said Done, and sent nothing.
  for (const goal of ["open whatsapp and send hi to Kumar", "open whatsapp and write hi to Kumar", "open whatsapp", "open telegram and send hi to Ravi",
    "open settings and turn on bluetooth", "open notepad then calculator", "open notepad and write hi and save it"]) assert.equal(scriptedDesktopPlan(goal), null, goal);
});

test("a click is read when the model wraps it or quotes the coordinates", () => {
  const wrapped = parseAgentAction('Sure.\n```json\n{"action":"click","x":"412","y":"87","reasoning":"the button"}\n```');
  assert.equal(wrapped.action, "click");
  assert.equal(wrapped.x, 412);
  assert.equal(wrapped.y, 87);
  const noisy = parseAgentAction('Note {not this}. {"action":"key","key":"ENTER","reasoning":"go"} trailing');
  assert.equal(noisy.action, "key");
  assert.equal(noisy.key, "ENTER");
});

test("a web search opens on the results page instead of a click in the search box", () => {
  assert.equal(directBrowseUrl("search for cats in chrome"), "https://www.google.com/search?q=cats");
  assert.equal(directBrowseUrl("open chrome and search for weather in chennai"), "https://www.google.com/search?q=weather%20in%20chennai");
  assert.equal(directBrowseUrl("go to amazon.in and find earbuds under 2000"), "https://www.amazon.in/s?k=earbuds%20under%202000");
  assert.equal(directBrowseUrl("play arijit singh songs on youtube"), "");
  assert.equal(directBrowseUrl("type hello world in notepad"), "");
  assert.equal(directBrowseUrl("research electric scooters and make a spreadsheet"), "");
  assert.equal(directBrowseUrl("send a mail to a@b.com saying hi"), "");
  assert.equal(directBrowseUrl("search ravi on whatsapp and send hi"), "");
});

test("a song left to VetroAI is a real song, not a search for those words", () => {
  const day = new Date("2026-06-15T12:00:00Z");
  const picked = likedSong(day);
  for (const q of ["a song what you like", "song what you like", "what you like", "any song", "something you like", ""]) {
    assert.equal(youtubePlayQuery(q, day), picked, q);
  }
  const tamil = youtubePlayQuery("tamil song that u like", day);
  assert.notEqual(tamil, "tamil song that u like");
  assert.ok(["Vaathi Coming", "Rowdy Baby", "Why This Kolaveri Di", "Arabic Kuthu", "Enjoy Enjaami"].includes(tamil), tamil);
  assert.equal(youtubePlayQuery("believer", day), "believer");
  assert.equal(youtubePlayQuery("the believer", day), "believer");
  assert.ok(["Shape of You Ed Sheeran", "Blinding Lights The Weeknd", "Kesariya Brahmastra", "Believer Imagine Dragons", "Apna Bana Le"].includes(picked));
});

test("a mail opens Gmail compose for that account, recipient and words", () => {
  const switched = new URL(mailComposeUrl("switch mail id to me@gmail.com and send a mail to you@yahoo.com saying I will come tomorrow"));
  assert.equal(switched.origin + switched.pathname, "https://mail.google.com/mail/");
  assert.equal(switched.searchParams.get("authuser"), "me@gmail.com");
  assert.equal(switched.searchParams.get("to"), "you@yahoo.com");
  assert.equal(switched.searchParams.get("body"), "I will come tomorrow");
  assert.equal(switched.searchParams.get("view"), "cm");
  const plain = new URL(mailComposeUrl("send a mail to ravi@gmail.com saying hello how are you"));
  assert.equal(plain.searchParams.get("authuser"), null);
  assert.equal(plain.searchParams.get("to"), "ravi@gmail.com");
  assert.equal(plain.searchParams.get("body"), "hello how are you");
  const named = new URL(mailComposeUrl("send mail to mom saying I'll be late"));
  assert.equal(named.searchParams.get("to"), "mom");
  assert.equal(named.searchParams.get("body"), "I'll be late");
  assert.equal(mailComposeUrl("write an email to my boss asking for leave"), "");
  assert.equal(mailComposeUrl("check my gmail"), "");
});

test("WhatsApp searches the person and sends the words they gave", () => {
  assert.deepEqual(whatsAppJob("open whatsapp and search ravi and send I'll be late"), { contact: "ravi", message: "I'll be late" });
  assert.deepEqual(whatsAppJob("send hi to mom on whatsapp"), { contact: "mom", message: "hi" });
  assert.deepEqual(whatsAppJob("on whatsapp message priya saying the meeting is at 5"), { contact: "priya", message: "the meeting is at 5" });
  assert.equal(whatsAppJob("search ravi on whatsapp and send the message I told").message, "");
  assert.equal(whatsAppJob("play believer on youtube"), null);
  const note = appTaskNote("open whatsapp and search ravi and send I'll be late");
  assert.match(note, /"ravi"/);
  assert.match(note, /"I'll be late"/);
  assert.match(note, /never the message/i);
  assert.deepEqual(whatsAppJob("send a message to ravi on whatsapp saying hi"), { contact: "ravi", message: "hi" });
  assert.deepEqual(whatsAppJob("search contact ravi in whatsapp and message him saying hello"), { contact: "ravi", message: "hello" });
  const steps = whatsAppSteps(whatsAppJob("search ravi on whatsapp and send I'll be late"));
  assert.equal(steps.find(s => s.action === "type").text, "ravi");
  assert.equal(steps.filter(s => s.action === "type")[1].text, "I'll be late");
  assert.deepEqual(steps.filter(s => s.action === "key").map(s => s.key), ["F", "DOWN", "ENTER", "ENTER"]);
  assert.equal(whatsAppSteps(whatsAppJob("open whatsapp")), null);
  assert.match(appTaskNote("switch mail id and send a mail to a@b.com saying hi"), /round profile photo/);
  assert.match(appTaskNote("switch mail id and send a mail to a@b.com saying hi"), /Click Send/);
});

test("grid points become pixels of the image the model saw", () => {
  assert.deepEqual(gridToPixels({ action: "click", x: 500, y: 500 }, 1281, 721), { action: "click", x: 640, y: 360 });
  assert.deepEqual(gridToPixels({ action: "click", x: 0, y: GRID }, 1280, 720), { action: "click", x: 0, y: 719 });
  assert.deepEqual(gridToPixels({ action: "drag", fromX: 100, fromY: 200, toX: 900, toY: 800 }, 1001, 501), { action: "drag", fromX: 100, fromY: 100, toX: 900, toY: 400 });
  // Below zero is the edge, and actions without a point pass through.
  assert.deepEqual(gridToPixels({ action: "click", x: -20, y: 30 }, 1280, 720), { action: "click", x: 0, y: 22 });
  assert.deepEqual(gridToPixels({ action: "type", text: "hi" }, 1280, 720), { action: "type", text: "hi" });
});

test("a position past the grid is taken as pixels, as a model ignoring the grid meant it", () => {
  assert.deepEqual(gridToPixels({ action: "click", x: 1150, y: 300 }, 1280, 720), { action: "click", x: 1150, y: 300 });
  assert.deepEqual(gridToPixels({ action: "click", x: 1500, y: 900 }, 1280, 720), { action: "click", x: 1279, y: 719 });
});

test("screen change: only the same screen counts as unchanged; a ticked box or one typed letter is a change", () => {
  const { width, height } = THUMB;
  const blank = new Uint8Array(width * height).fill(240);
  const at = (img, x, y, v) => { img[y * width + x] = v; };
  assert.equal(changedPixels(blank, blank.slice()), 0);
  assert.ok(changedPixels(blank, blank.slice()) <= UNCHANGED_AT_MOST);
  // A faint shimmer below the tolerance is no change.
  const shimmer = blank.map((v, i) => (i % 7 ? v : v - 6));
  assert.ok(changedPixels(blank, shimmer) <= UNCHANGED_AT_MOST);
  // A check mark in a 16 px box on a 1920 px screen: a handful of pixels at a third of the size.
  const ticked = blank.slice();
  for (const [x, y] of [[300, 200], [301, 201], [302, 202], [303, 201], [304, 200], [305, 199], [306, 198]]) at(ticked, x, y, 40);
  assert.ok(changedPixels(blank, ticked) > UNCHANGED_AT_MOST);
  // One typed letter, about 3 x 5 pixels here.
  const letter = blank.slice();
  for (let y = 100; y < 105; y++) for (let x = 50; x < 53; x++) if ((x + y) % 2) at(letter, x, y, 60);
  assert.ok(changedPixels(blank, letter) > UNCHANGED_AT_MOST);
  // A new window.
  const dialog = blank.slice();
  for (let y = 100; y < 260; y++) for (let x = 200; x < 440; x++) at(dialog, x, y, 30);
  assert.ok(changedPixels(blank, dialog) > 30000);
  assert.equal(changedPixels(blank, new Uint8Array(10)), Infinity, "copies that can't be compared count as changed");
  assert.equal(changedPixels(null, blank), Infinity);
  assert.deepEqual([...grayscale(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))], [255, 0]);
});

test("stuck: the same click three times with nothing changing; not when the screen moved or the target did", () => {
  const click = { action: "click", x: 510, y: 300 };
  const near = { action: "click", x: 518, y: 306 };
  assert.equal(isStuck([{ action: click, changed: false }, { action: near, changed: false }, { action: click, changed: false }]), true);
  assert.equal(isStuck([{ action: click, changed: false }, { action: click, changed: true }, { action: click, changed: false }]), false);
  assert.equal(isStuck([{ action: click, changed: false }, { action: { action: "click", x: 700, y: 300 }, changed: false }, { action: click, changed: false }]), false);
  assert.equal(isStuck([{ action: click, changed: false }, { action: click, changed: false }]), false);
  const typing = { action: "type", text: "notepad" };
  assert.equal(isStuck([{ action: typing, changed: false }, { action: typing, changed: false }, { action: typing, changed: false }]), true);
});

test("done means success only when the model doesn't say it failed", () => {
  assert.equal(doneVerdict({ action: "done", success: true, summary: "Notepad is open" }), "success");
  assert.equal(doneVerdict({ action: "done", success: false, summary: "A sign-in screen is in the way" }), "failure");
  assert.equal(doneVerdict({ action: "done", success: "false" }), "failure");
  assert.equal(doneVerdict({ action: "done", summary: "older reply" }), "success");
});

test("the reply leads with the outcome, then the steps", () => {
  assert.equal(finalMessage({ outcome: "done", summary: "Notepad is open with the note typed in.", steps: ["Press META", 'Type "notepad"'] }),
    '**Done:** Notepad is open with the note typed in.\n\n**Steps**\n1. Press META\n2. Type "notepad"');
  assert.match(finalMessage({ outcome: "failed", summary: "it kept clicking the same spot and nothing happened." }), /^\*\*Couldn't finish:\*\* it kept clicking/);
  assert.equal(finalMessage({ outcome: "stopped" }), "**Stopped.**");
  const many = Array.from({ length: 30 }, (_, i) => `Step ${i + 1}`);
  const text = finalMessage({ outcome: "failed", summary: "x", steps: many });
  assert.match(text, /_\(5 earlier steps not shown\)_\n6\. Step 6/);
  assert.match(text, /30\. Step 30$/);
});

// ── Actions on the desktop app ────────────────────────────────────────────
import {
  describeAgentAction, normalizeKeyAction, performDesktopAction, waitSeconds, isControlStopped, actionErrorText, retryableStatus, stepLabel,
} from "../src/lib/screenAgent.js";

function fakeDesktop(extra = {}) {
  const calls = [];
  const record = (name) => async (...args) => { calls.push([name, ...args]); return name === "readClipboard" || name === "copy" ? { ok: true, text: "copied" } : { ok: true }; };
  const desktop = { version: "1.1.0", calls };
  for (const name of ["moveMouse", "click", "typeText", "pressKey", "scroll", "drag", "readClipboard", "writeClipboard", "copy", "paste"]) desktop[name] = record(name);
  return Object.assign(desktop, extra);
}

test("a key action keeps only CTRL/SHIFT/ALT, reads \"ctrl+l\" as a combo, and presses META alone", () => {
  assert.deepEqual(normalizeKeyAction({ action: "key", key: "ctrl+l" }), { action: "key", key: "L", modifiers: ["CTRL"] });
  assert.deepEqual(normalizeKeyAction({ action: "key", key: "t", modifiers: ["control", "shift", "ctrl"] }), { action: "key", key: "T", modifiers: ["CTRL", "SHIFT"] });
  assert.deepEqual(normalizeKeyAction({ action: "key", key: "META", modifiers: ["CTRL", "SHIFT"] }), { action: "key", key: "META", modifiers: [] });
  assert.deepEqual(normalizeKeyAction({ action: "key", key: "ENTER", modifiers: ["META"] }).modifiers, []);
  assert.deepEqual(normalizeKeyAction({ action: "click", x: 1 }), { action: "click", x: 1 });
});

test("scroll goes where it is pointed; wait only waits; copy and paste use the app's own calls", async () => {
  const desktop = fakeDesktop();
  const slept = [];
  const sleep = async (ms) => { slept.push(ms); };
  await performDesktopAction(desktop, { action: "scroll", amount: 300, x: 640, y: 400 }, { sleep });
  await performDesktopAction(desktop, { action: "scroll", amount: -200 }, { sleep });
  await performDesktopAction(desktop, { action: "wait", seconds: 3 }, { sleep });
  const copied = await performDesktopAction(desktop, { action: "copy" }, { sleep });
  await performDesktopAction(desktop, { action: "paste", text: "வணக்கம்" }, { sleep });
  await performDesktopAction(desktop, { action: "click", x: 10, y: 20, double: true }, { sleep });
  assert.deepEqual(desktop.calls, [
    ["scroll", 300, 640, 400], ["scroll", -200], ["copy"], ["paste", "வணக்கம்"], ["moveMouse", 10, 20, 150], ["click", "left", true],
  ]);
  assert.deepEqual(slept, [3000]);
  assert.equal(copied.text, "copied");
});

test("an older desktop app still copies, pastes and scrolls at a point", async () => {
  const desktop = fakeDesktop({ version: "1.0.0", copy: undefined, paste: undefined });
  await performDesktopAction(desktop, { action: "scroll", amount: 300, x: 5, y: 6 }, { sleep: async () => {} });
  await performDesktopAction(desktop, { action: "copy" }, { sleep: async () => {} });
  await performDesktopAction(desktop, { action: "paste", text: "hi" }, { sleep: async () => {} });
  assert.deepEqual(desktop.calls, [
    ["moveMouse", 5, 6, 120], ["scroll", 300, 5, 6], ["pressKey", "C", ["CTRL"]], ["readClipboard"], ["writeClipboard", "hi"], ["pressKey", "V", ["CTRL"]],
  ]);
});

test("an action it doesn't know is refused, so the model is told instead of nothing happening", async () => {
  await assert.rejects(performDesktopAction(fakeDesktop(), { action: "fly" }), /"fly" isn't an action/);
});

test("waits are 0.5 to 10 seconds, 2 by default", () => {
  assert.equal(waitSeconds({ seconds: 3 }), 3);
  assert.equal(waitSeconds({ seconds: 60 }), 10);
  assert.equal(waitSeconds({ seconds: 0 }), 0.5);
  assert.equal(waitSeconds({}), 2);
  assert.equal(describeAgentAction({ action: "wait", seconds: 4 }), "Wait 4s for the screen to settle");
  assert.equal(describeAgentAction({ action: "key", key: "L", modifiers: ["CTRL"] }), "Press CTRL+L");
  assert.equal(describeAgentAction({ action: "scroll", amount: 300, x: 500, y: 600 }), "Scroll down at (500, 600)");
  assert.equal(describeAgentAction({ action: "click", x: 1, y: 2, double: true }), "Double-click left at (1, 2)");
});

// Stop on the pill or Ctrl+Shift+X made every next call fail with "Computer
// control is disabled", and the run was reported as failed with that text.
test("a stop from the desktop app is recognised; its errors read plainly", () => {
  assert.equal(isControlStopped(new Error("Error invoking remote method 'computer:screenshot': Error: Computer control is disabled.")), true);
  assert.equal(isControlStopped(new Error("Key not pressed")), false);
  assert.equal(actionErrorText(new Error("Error invoking remote method 'computer:key': Error: Key not pressed: Alt+F4 isn't allowed.")), "Key not pressed: Alt+F4 isn't allowed");
  assert.equal(retryableStatus(429), true);
  assert.equal(retryableStatus(503), true);
  assert.equal(retryableStatus(400), false);
  assert.equal(stepLabel({ reasoning: "Open the Start menu to find Notepad" }, "Press META"), "Open the Start menu to find Notepad");
  assert.equal(stepLabel({}, "Press META"), "Press META");
});

test("open launches an app or a web address in one step, and says so when the desktop app is too old", async () => {
  const opened = [];
  const desktop = fakeDesktop({ openApp: async (app, url) => { opened.push([app, url]); return { ok: true, opened: app || url }; } });
  const slept = [];
  const sleep = async (ms) => { slept.push(ms); };
  await performDesktopAction(desktop, { action: "open", app: "Google Chrome" }, { sleep });
  await performDesktopAction(desktop, { action: "open", url: "https://example.com" }, { sleep });
  assert.deepEqual(opened, [["Google Chrome", ""], ["", "https://example.com"]]);
  assert.deepEqual(slept, [400, 400], "the window gets a moment to appear");
  assert.equal(describeAgentAction({ action: "open", app: "Google Chrome" }), "Open Google Chrome");
  await assert.rejects(performDesktopAction(fakeDesktop(), { action: "open", app: "Chrome" }, { sleep }), /press META/);
});

// The agent used to go on after a click that missed or text typed nowhere.
import { checkLastAction, EXPECT_INSTRUCTIONS } from "../src/lib/screenAgent.js";
test("each action is held to what the model said the screen would show", () => {
  assert.equal(checkLastAction(null), "");
  assert.equal(checkLastAction({ action: { action: "key" }, changed: true }), "", "nothing expected and the screen changed: nothing to check");
  const worked = checkLastAction({ expect: "the address bar shows  youtube.com", changed: true });
  assert.match(worked, /You expected: "the address bar shows youtube\.com"/);
  assert.doesNotMatch(worked, /had no effect/);
  const missed = checkLastAction({ expect: "the Save dialog is open", changed: false });
  assert.match(missed, /had no effect/);
  assert.match(missed, /do not carry on as if it had/);
  assert.match(checkLastAction({ changed: false }), /had no effect/);
  assert.match(EXPECT_INSTRUCTIONS, /"expect"/);
});

test("from 1.2.0 a click is one action with its point, so a mouse moved by hand can't misplace it", async () => {
  const desktop = fakeDesktop({ version: "1.2.0" });
  await performDesktopAction(desktop, { action: "click", x: 10, y: 20, button: "right" });
  assert.deepEqual(desktop.calls, [["click", "right", false, 10, 20]]);
});

// 245 × 18 came out as 24518 in Calculator, and a retried search was typed
// into Chrome's address bar three times over.
import { prepareTypeAction, TYPE_INSTRUCTIONS } from "../src/lib/screenAgent.js";
test("a sum's × and ÷ are typed as * and /, and text typed again replaces the field", async () => {
  assert.equal(prepareTypeAction({ action: "type", text: "245×18=" }).text, "245*18=");
  assert.equal(prepareTypeAction({ action: "type", text: "245 x 18" }).text, "245*18");
  assert.equal(prepareTypeAction({ action: "type", text: "100 ÷ 4 =" }).text, "100 / 4 =");
  assert.equal(prepareTypeAction({ action: "type", text: "a 2×4 board for the box" }).text, "a 2×4 board for the box", "only a bare sum is changed");
  assert.equal(prepareTypeAction({ action: "type", text: "box" }).text, "box");

  const typed = { action: "type", text: "weather in chennai" };
  assert.equal(prepareTypeAction(typed, []).clear, undefined, "a first try adds as usual");
  assert.equal(prepareTypeAction(typed, [typed, { action: "click", x: 1, y: 2 }]).clear, true, "the same text again replaces");
  assert.equal(prepareTypeAction({ ...typed, clear: true }, []).clear, true);
  assert.equal(prepareTypeAction({ action: "click", x: 1 }, [typed]).clear, undefined, "only typing is touched");

  const desktop = fakeDesktop();
  const sleep = async () => {};
  await performDesktopAction(desktop, { action: "type", text: "hi", clear: true }, { sleep });
  assert.deepEqual(desktop.calls, [["pressKey", "A", ["CTRL"]], ["typeText", "hi"]]);
  assert.equal(describeAgentAction({ action: "type", text: "hi", clear: true }), 'Replace the text with "hi"');
  assert.match(TYPE_INSTRUCTIONS, /"clear": true/);
});

// ── Something comes up in between (an update box over WhatsApp) ─────────────
const picture = (shade, typed = 0, row = 0.5) => { const a = new Uint8Array(THUMB.width * THUMB.height).fill(shade); const at = Math.round(THUMB.height * row) * THUMB.width; a.fill(255, at, at + typed); return a; };
const now = async () => {};

test("the message is typed only after the name typed is seen on screen", () => {
  const order = whatsAppSteps(whatsAppJob("open whatsapp and send hi to Kumar")).map((s) => s.text || s.action);
  assert.equal(order[0], "settle");
  assert.ok(order.indexOf("Kumar") < order.indexOf("landed") && order.indexOf("landed") < order.indexOf("hi"));
  assert.equal(showedUp(picture(100), picture(100, 300)), true);
  assert.equal(showedUp(picture(100), picture(100, 12)), false, "a blinking cursor isn't the name");
  assert.equal(showedUp(picture(100), picture(100, 300, 0.97)), false, "nor is the clock in the taskbar");
  assert.equal(showedUp(null, picture(1)), true, "can't tell: the next look decides");
});

test("the model isn't told the message was sent when it wasn't", () => {
  const goal = "open whatsapp and send hi to Kumar";
  assert.match(appTaskNote(goal), /keys already ran/);
  const blocked = appTaskNote(goal, { keysRan: false });
  assert.doesNotMatch(blocked, /already ran/);
  assert.match(blocked, /NOT sent/);
  assert.match(blocked, /"Kumar"/);
});

test("an app is waited for until it has finished opening, not for ever", async () => {
  const looks = [picture(0), picture(90), picture(200), picture(200, 5)];
  let n = 0;
  assert.equal(await untilSettled(async () => looks[n++], { sleep: now }), looks[3]);
  n = 0;
  await untilSettled(async () => picture((n++ * 50) % 250), { tries: 5, sleep: now });
  assert.equal(n, 5);
});

test("a screen that can't be seen for a moment is looked at again; then the person is told", async () => {
  let n = 0;
  const flaky = async () => { if (n++ < 2) throw new Error("no picture"); return "shot"; };
  assert.equal(await lookPatiently(flaky, { sleep: now }), "shot");
  n = 0;
  assert.equal(await lookPatiently(async () => n++, { ready: async (shot) => shot === 3, sleep: now }), 3);
  assert.equal(isBlank(picture(0)), true);
  assert.equal(isBlank(picture(0, 40)), false);
  assert.equal(isBlank(null), false);
  await assert.rejects(lookPatiently(async () => { throw new Error("no"); }, { sleep: now }), (e) => e.cantSee === true && /locked/.test(e.message));
  let asked = 0; // Stop was pressed: no trying again
  await assert.rejects(lookPatiently(async () => { asked++; throw new Error("Computer control is disabled."); }, { sleep: now }), /disabled/);
  assert.equal(asked, 1);
});

test("whatever comes up is dealt with, without harm", () => {
  for (const said of [/update/i, /Remind me later/, /not responding/, /Microsoft Store/, /never Don't save/, /Never restart/, /Never buy/, /sent twice/, /"needs"/]) assert.match(BLOCKER_INSTRUCTIONS, said);
});
