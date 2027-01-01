import test from "node:test";
import assert from "node:assert/strict";
import { QUICK_RULES, handsOver, isChoosing, needsCare } from "../src/lib/quickStep.js";
import { actionChain } from "../src/lib/ownBrowser.js";
import { parseAgentAction } from "../src/lib/screenAgent.js";

const page = (...names) => ({ url: "https://x.in/", items: names.map((name, i) => ({ id: i + 1, kind: "button", name })) });
const FORM = page("From", "To", "Date", "Search buses", "Accept cookies");
const goal = "book a bus from Chennai to Salem";

test("plain steps in its own browser are for the quick model", () => {
  assert.equal(needsCare({ own: true, goal, page: FORM }), false);
  assert.equal(needsCare({ own: true, goal, page: page("Full name", "Age", "Gender", "Mobile number", "Continue"), log: ['Click [5] "Continue"'] }), false);
});

test("choices, checks, trouble, official papers and the person's own screen are for the careful one", () => {
  const care = (more, why) => assert.equal(needsCare({ own: true, goal, page: FORM, ...more }), true, why);
  care({ page: page("Select seats KPN", "Select seats SRS") }, "results");
  care({ page: page("Shoe A ₹1,299", "Shoe B ₹999", "Shoe C Rs. 499") }, "prices");
  care({ page: page("Seat L1", "Seat L2", "Seat L3", "Seat U1") }, "seat map");
  care({ own: false }, "their screen");
  care({ page: page() }, "nothing on the page by name");
  care({ confirming: true }, "a check");
  care({ atPayment: true }, "the payment page");
  care({ asked: true }, "handed over");
  care({ goal: "apply for a passport for me" }, "official");
  care({ goal: "book a darshan ticket at Tirupati temple" }, "a temple");
  for (const line of ['Click [4] "Go" — nothing on the screen changed', 'Click [4] "x" — failed: covered', '"Confirm booking" was not clicked yet, because it makes this final.', 'Type "a" — stopped before "Continue": nothing on the page is plainly that, so look and choose', "Seat F2 was NOT chosen: they asked for F7"]) care({ log: [line] }, line);
  assert.equal(isChoosing(FORM), false);
});

test("the short rules can be followed by the app, and stay short", () => {
  const [example] = QUICK_RULES.match(/\{"action": "type", "id": 1[^\n]*?"expect": "[^"]*"\}/);
  assert.deepEqual(actionChain(parseAgentAction(example), { ahead: true }).map((a) => a.pick || a.on), ["Chennai", "Salem", "Search"]);
  assert.ok(QUICK_RULES.length < 3300, `${QUICK_RULES.length}`);
  assert.equal(handsOver(parseAgentAction('{"action": "think"}')), true);
  assert.equal(handsOver({ action: "click" }), false);
});
