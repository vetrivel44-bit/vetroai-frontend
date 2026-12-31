import test from "node:test";
import { tabsNote } from "../src/lib/ownBrowser.js";
import { busyWait } from "../src/lib/screenAgent.js";
import assert from "node:assert/strict";
import {
  actionChain, asksHere, batchInstructions, carriedOnGoal, chatContext, earlierNote, isOwnBrowserJob, itemList, personNote, roundPlace, startPage, wantsPlace, withItem,
} from "../src/lib/ownBrowser.js";
import { describeAgentAction, finalMessage, isStuck, parseAgentAction, performDesktopAction, prepareTypeAction, situationNotes } from "../src/lib/screenAgent.js";

test("a job on a website goes to VetroAI's own browser", () => {
  for (const goal of [
    "book a bus ticket from Chennai to Madurai tomorrow night, choose the nearest boarding point",
    "find the cheapest flight to Delhi on Friday", "search for running shoes on amazon", "open redbus.in and check buses to Salem",
    "book two movie tickets for Saturday evening",
    "book a bus to Salem and use asha@gmail.com for the ticket",
  ]) assert.equal(isOwnBrowserJob(goal), true, goal);
});

test("the person's own apps, accounts and browser stay on their screen", () => {
  for (const goal of [
    "open notepad and write my shopping list", "send a whatsapp message to Ravi saying hi", "send a mail to Priya saying I'm late", "open gmail",
    "in chrome, search for weather in chennai", "play Naatu Naatu on youtube", "open calculator",
  ]) assert.equal(isOwnBrowserJob(goal), false, goal);
});

test("it starts on the right site", () => {
  assert.equal(startPage("book a bus ticket from Chennai to Madurai"), "https://www.redbus.in/");
  assert.equal(startPage("book a bus on abhibus to Salem"), "https://www.abhibus.com/");
  assert.equal(startPage("open redbus.in, and look for buses"), "https://redbus.in");
  assert.match(startPage("search for running shoes on amazon"), /amazon\.in\/s\?k=/);
  assert.equal(startPage("tell me a story"), "");
});

test("details given later decide nothing about where the work is or what to open", () => {
  const goal = 'book a bus to Salem\n(They have since said: "my gmail is asha@gmail.com, open notepad". Carry on from where it stopped.)';
  assert.equal(isOwnBrowserJob(goal), true);
  assert.equal(startPage(goal), "https://www.redbus.in/");
});

test("several actions in one reply, only as far as they are safe to do blind", () => {
  const action = parseAgentAction('{"action":"type","id":3,"text":"Asha","then":[{"action":"type","id":4,"text":"28"},{"action":"click","id":6,"then":[{"action":"click","id":7}]},{"action":"done","success":true},{"action":"click","id":9}],"expect":"x"}');
  const chain = actionChain(action);
  assert.deepEqual(chain.map((a) => [a.action, a.id]), [["type", 3], ["type", 4], ["click", 6]]);
  assert.ok(chain.every((a) => !("then" in a)));
  assert.equal(actionChain({ action: "open", url: "https://a.in", then: [{ action: "click", id: 1 }] }).length, 1);
  assert.equal(actionChain({ action: "click", id: 1, then: Array(20).fill({ action: "click", id: 2 }) }).length, 9);
  assert.equal(actionChain({ action: "click", id: 1, then: "nonsense" }).length, 1);
  assert.deepEqual(actionChain(null), []);
});

test("a reply still arriving is never read as one of its later steps", () => {
  const whole = '{"action": "type", "id": 1, "text": "Chennai", "then": [{"action": "type", "id": 2, "text": "Madurai"}, {"action": "click", "id": 3}], "expect": "x"}';
  for (let n = 1; n < whole.length; n++) assert.equal(parseAgentAction(whole.slice(0, n)), null, whole.slice(0, n));
  assert.equal(parseAgentAction(whole).text, "Chennai");
  assert.equal(parseAgentAction(`Next {I think} I'll type. ${whole}`).id, 1);
});

test("the examples in the prompt are actions that can be read", () => {
  for (const own of [true, false]) {
    const chain = actionChain(parseAgentAction(batchInstructions(own)));
    assert.ok(chain.length > 1);
  }
});

test("items are listed by number, with what they hold", () => {
  const items = [{ id: 1, kind: "field", name: "Name", value: "Asha", x: 10, y: 20 }, { id: 2, kind: "list", name: "Gender", options: ["Male", "Female"], x: 1, y: 2 }, { id: 3, kind: "radio", name: "Guindy 21:30", on: true, off: "below", x: 1, y: 2 }, { id: 4, kind: "field", name: "CVV", secret: true, x: 1, y: 1 }];
  assert.equal(itemList(items), '[1] field "Name" = "Asha"\n[2] list "Gender" choices: Male | Female\n[3] radio "Guindy 21:30" (chosen) (below)\n[4] field "CVV" (the person fills this in, not you)');
  assert.deepEqual(withItem({ action: "click", id: "1" }, items), { action: "click", id: 1, item: "Name", itemX: 10, itemY: 20 });
  assert.equal(withItem({ action: "click", id: 3 }, items).itemX, undefined);
  assert.equal(describeAgentAction(withItem({ action: "click", id: 3 }, items)), 'Click [3] "Guindy 21:30"');
});

test("in its own browser an action goes to the page, not to the mouse", async () => {
  const seen = [];
  const hands = { ownBrowser: true, act: async (a) => { seen.push(a); return {}; }, click: () => assert.fail("the real mouse") };
  await performDesktopAction(hands, { action: "click", id: 4 });
  await assert.rejects(performDesktopAction(hands, { action: "open", app: "Notepad" }), /only websites/);
  assert.deepEqual(seen, [{ action: "click", id: 4 }]);
});

test("on the screen, typing at a place clicks into it first and can press ENTER", async () => {
  const seen = [];
  const desktop = { version: "1.5.0", click: async (...a) => seen.push(["click", ...a]), typeText: async (t) => seen.push(["type", t]), pressKey: async (k, m) => seen.push(["key", k, ...m]) };
  await performDesktopAction(desktop, { action: "type", x: 5, y: 6, text: "hi", clear: true, enter: true }, { sleep: async () => {} });
  assert.deepEqual(seen, [["click", "left", false, 5, 6], ["key", "A", "CTRL"], ["type", "hi"], ["key", "ENTER"]]);
});

test("two different items, or a different form each time, isn't being stuck", () => {
  const h = (id) => ({ action: { action: "click", id }, chain: [{ action: "click", id }], changed: false });
  assert.equal(isStuck([h(1), h(2), h(3)]), false);
  assert.equal(isStuck([h(1), h(1), h(1)]), true);
  const chain = (id) => ({ action: { action: "click", id: 1 }, chain: [{ action: "click", id: 1 }, { action: "click", id }], changed: false });
  assert.equal(isStuck([chain(2), chain(3), chain(4)]), false);
});

const run = (screenRun, extra = {}) => ({ role: "assistant", content: "log", screenRun, finishedAt: 1000, ...extra });
const task = (screenRun) => ({ kind: "screen", goal: "book a bus to Salem", messages: [{ role: "user", content: "book a bus to Salem" }, run(screenRun)] });

test("the answer to what a run asked for carries that run on", () => {
  const asked = task({ outcome: "failed", needs: "your mobile number and age", summary: "" });
  assert.match(carriedOnGoal(asked, "9876500000, 21", 2000), /^book a bus to Salem\n.*9876500000, 21/s);
  assert.equal(carriedOnGoal(asked, "done, go on", 2000).startsWith("book a bus to Salem"), true);
  assert.equal(carriedOnGoal(asked, "open notepad and write hello", 2000), "");
  assert.equal(carriedOnGoal(asked, "what is the capital of France?", 2000), "");
  assert.equal(carriedOnGoal(asked, "9876500000", 9e9), "");
});

test("a correction carries on; a new job doesn't", () => {
  const done = task({ outcome: "done", summary: "Payment page reached." });
  assert.match(carriedOnGoal(done, "change it to a sleeper seat", 2000), /sleeper/);
  assert.equal(carriedOnGoal(done, "thanks", 2000), "");
  assert.equal(carriedOnGoal(done, "find the best phones under 30000", 2000), "");
  assert.equal(carriedOnGoal({ messages: [{ role: "assistant", content: "hi" }] }, "change it", 2000), "");
  assert.equal(carriedOnGoal(null, "change it", 2000), "");
});

test("a run that needs something says so first", () => {
  assert.match(finalMessage({ outcome: "failed", needs: "your age", summary: "Seat chosen.", steps: ["Opened x"] }), /^\*\*I need this from you:\*\* your age\n\nSeat chosen\./);
});

test("the agent is told who and where the person is, and what was said", () => {
  const note = personNote({ memories: ["Lives in Tambaram", ""], place: { lat: 12.92, lng: 80.12 }, area: "Tambaram", now: new Date(2026, 11, 31, 9, 5) });
  assert.match(note, /Today is Thursday,? 31 December 2026/);
  assert.match(note, /Where they are now: Tambaram \(12\.92, 80\.12\)/);
  assert.match(note, /- Lives in Tambaram/);
  assert.equal(earlierNote([]), "");
  const earlier = earlierNote([{ role: "user", content: "my name is Asha" }, run({ outcome: "failed", needs: "age", summary: "Seat chosen." })]);
  assert.match(earlier, /They: my name is Asha\nYou: Seat chosen\. \(asked for: age\)/);
});

test("location is used only for a task that turns on it, and never exactly", () => {
  assert.equal(wantsPlace("choose the nearest boarding point"), true);
  assert.equal(wantsPlace("write a poem about rain"), false);
  assert.deepEqual(roundPlace({ lat: 12.923456, lng: 80.127891 }), { lat: 12.923, lng: 80.128 });
  assert.equal(roundPlace(null), null);
  assert.equal(roundPlace({ lat: null, lng: null }), null);
});

test("the computer asks for its location only when something near was asked for, by the person at it", () => {
  assert.equal(asksHere("book bus ticket from Musiri to Bangalore and stop at the payment page"), false, "a bus alone is no reason to ask");
  assert.equal(asksHere("book a bus, choose the nearest boarding point"), true);
  assert.equal(asksHere("book a bus, choose the nearest boarding point", { fromPhone: true }), false);
});

test("a chat reply reads what came of a screen run, not its steps", () => {
  const [a, b] = chatContext([{ role: "user", content: "book it", id: 1 }, run({ outcome: "done", summary: "Booked." })]);
  assert.deepEqual(a, { role: "user", content: "book it" });
  assert.match(b.content, /Done: Booked\./);
});

test("chat and game rules go only where they belong", () => {
  assert.equal(situationNotes("book a bus to Salem").length, 0);
  assert.equal(situationNotes("play chess and win").length, 1);
});

test("the same text in another field still replaces only that field", () => {
  assert.equal(prepareTypeAction({ action: "type", id: 5, text: "25" }, [{ action: "type", id: 4, text: "25" }]).clear, true);
});

test("tabs are offered only where the desktop app has them", () => {
  assert.equal(tabsNote(undefined), "", "1.5.1 and before");
  const note = tabsNote([{ id: 1, title: "Form", url: "https://a.example/", on: false }, { id: 3, title: "Bus times", url: "https://b.example/", on: true }]);
  assert.match(note, /1\. Form — https:\/\/a\.example\/\n3\. Bus times — https:\/\/b\.example\/ ← you are here/);
  assert.equal(describeAgentAction({ action: "tab", to: 1 }), "Go to tab 1");
});

test("a busy moment is waited out, a real limit isn't", () => {
  assert.equal(busyWait(new Error("VetroAI Fast is rate limited right now. Try again in about 30 seconds, or pick another model.")), 30000);
  assert.equal(busyWait(new TypeError("Failed to fetch")), 12000);
  assert.equal(busyWait(new Error("You've used today's messages. Upgrade your plan.")), 0);
  assert.equal(busyWait(new Error("Computer control is disabled.")), 0);
});
