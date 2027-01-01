import test from "node:test";
import assert from "node:assert/strict";
import { AHEAD_INSTRUCTIONS, earlyAction, findNamed, isPayPage, runAhead, samePlanned, suggestionFor } from "../src/lib/liveSteps.js";
import { MAX_CHAIN_AHEAD, actionChain } from "../src/lib/ownBrowser.js";
import { parseAgentAction } from "../src/lib/screenAgent.js";

const field = (id, name, extra = {}) => ({ id, kind: "text", name, value: "", x: 10, y: 10, ...extra });
const button = (id, name, extra = {}) => ({ id, kind: "button", name, x: 20, y: 20, ...extra });

test("a field or a button on the next page is found by its words", () => {
  const items = [field(1, "Full Name *"), field(2, "Age"), { id: 3, kind: "select", name: "Gender", value: "", options: [] }, field(4, "Mobile No."), field(5, "E-mail (optional)"), button(6, "Proceed to payment"), button(7, "Name your price")];
  const id = (action, on) => findNamed(items, { action, on })?.id;
  assert.equal(id("type", "Name"), 1);
  assert.equal(id("type", "Passenger name"), 1);
  assert.equal(id("type", "phone number"), 4);
  assert.equal(id("type", "Email"), 5);
  assert.equal(id("select", "Gender"), 3);
  assert.equal(id("click", "Proceed to payment"), 6);
  assert.equal(id("click", "Proceed"), 6);
});

test("what could be another button, another person or one of several is left to the model", () => {
  const none = (items, action, on) => assert.equal(findNamed(items, { action, on }), null, `${on} in ${items.map((i) => i.name)}`);
  none([button(1, "Continue with Google")], "click", "Continue");
  none([button(1, "Continue without insurance")], "click", "Continue");
  none([button(1, "Cancel booking")], "click", "Booking");
  none([button(1, "Select seats"), button(2, "Select seats")], "click", "Select seats");
  none([field(1, "Father's name")], "type", "Name");
  none([field(1, "First name"), field(2, "Last name")], "type", "Name");
  none([field(1, "Name"), field(2, "Name")], "type", "Name");
  none([field(1, "Card number", { secret: true })], "type", "Card number");
  none([button(1, "Search")], "type", "Search");
  // One of two is below the page: the one in sight is meant.
  assert.equal(findNamed([button(1, "Continue"), button(2, "Continue", { off: "below" })], { action: "click", on: "Continue" }).id, 1);
});

test("numbers start again on a new page, so a planned number is only used for the same thing", () => {
  const planned = [button(1, "Accept"), button(2, "Search buses")];
  assert.equal(samePlanned(2, planned, [button(1, "Home"), button(2, "Pay now")]), null);
  assert.equal(samePlanned(2, planned, [button(2, "Home"), button(5, "Search buses")]).id, 5);
  assert.equal(samePlanned(2, planned, planned).id, 2);
});

test("the suggestion that came up for what was typed", () => {
  const before = [field(1, "From"), button(9, "Chennai offers")];
  const pick = (text, ...names) => suggestionFor(text, before, [...before, ...names.map((n, i) => button(20 + i, n))]).item?.name;
  assert.equal(pick("Chennai", "Chengalpattu", "Chennai (All Locations)", "Chennai Airport"), "Chennai (All Locations)");
  assert.equal(pick("Salem", "Salem", "New Salem"), "Salem");
  assert.equal(pick("Bangalore", "Bengaluru"), undefined);
  assert.equal(suggestionFor("Chennai", before, before).item, null, "what was there before isn't a suggestion");
});

// A small website: pages with items, and what a click leads to.
function site(pages, { delay = 0 } = {}) {
  let at = Object.keys(pages)[0];
  let next = null;
  let clock = 0;
  const did = [];
  const here = () => { if (next && clock >= next.when) { at = next.to; next = null; } return pages[at]; };
  return {
    did,
    page: () => ({ url: `https://x.in/${at}`, items: here().items.map((i) => ({ ...i })) }),
    async look() { const { items } = here(); return { url: `https://x.in/${at}`, items: items.map((i) => ({ ...i })) }; },
    async act(a) {
      const item = here().items.find((i) => i.id === a.id);
      did.push(`${a.action} ${item?.name ?? a.url ?? a.key}${a.text ? `=${a.text}` : ""}${a.option ? `=${a.option}` : ""}`);
      const to = here().go?.[item?.name] ?? (a.action === "type" ? here().typed?.[item?.name] : null);
      if (to) next = { to, when: clock + delay };
      here();
    },
    sleep: async (ms) => { clock += ms; },
    now: () => clock,
  };
}
const shop = (opts) => site({
  search: { items: [field(1, "From"), field(2, "To"), button(4, "Search buses")], typed: { From: "suggest" }, go: { "Search buses": "seats" } },
  suggest: { items: [field(1, "From"), field(2, "To"), button(4, "Search buses"), button(7, "Chennai (All)")], go: { "Chennai (All)": "filled", "Search buses": "seats" } },
  filled: { items: [field(1, "From"), field(2, "To"), button(4, "Search buses")], go: { "Search buses": "seats" } },
  seats: { items: [button(1, "Seat L3"), button(4, "Delete"), button(5, "Continue")], go: { Continue: "form" } },
  form: { items: [field(1, "Full name"), field(2, "Age"), button(3, "Continue")], go: { Continue: "pay" } },
  pay: { items: [button(1, "Pay now")] },
}, opts);
const run = (s, chain, more = {}) => runAhead(chain, { ...s, page: s.page(), ...more });

test("one reply goes through several pages", async () => {
  const s = shop({ delay: 900 });
  const out = await run(s, [
    { action: "type", id: 1, text: "Chennai", pick: "Chennai" }, { action: "click", id: 4 }, { action: "click", on: "Seat L3" }, { action: "click", on: "Continue" },
    { action: "type", on: "Name", text: "Asha" }, { action: "type", on: "Age", text: "28" }, { action: "click", on: "Continue" },
  ]);
  assert.equal(out.note, "");
  assert.equal(out.stopped, false);
  assert.deepEqual(out.picked, ["Chennai (All)"]);
  assert.deepEqual(s.did, ["type From=Chennai", "click Chennai (All)", "click Search buses", "click Seat L3", "click Continue", "type Full name=Asha", "type Age=28", "click Continue"]);
});

test("a planned number never presses something else on the next page", async () => {
  const s = shop();
  const out = await run(s, [{ action: "click", id: 4 }, { action: "click", id: 4 }]);
  assert.equal(out.done, 1);
  assert.match(out.note, /no longer there/);
  assert.deepEqual(s.did, ["click Search buses"], "number 4 is Delete there");
});

test("Continue twice waits for the page in between, and isn't pressed twice on one", async () => {
  const s = site({ a: { items: [button(1, "Continue")], go: {} } });
  const out = await run(s, [{ action: "click", on: "Continue" }, { action: "click", on: "Continue" }]);
  assert.equal(out.done, 1);
  assert.equal(s.did.length, 1);
});

test("the rules hold for what is really on the page, and a website that can't be trusted ends it", async () => {
  const s = shop();
  const out = await run(s, [{ action: "click", id: 4 }, { action: "click", on: "Seat L3" }], { judge: (a) => (/L3/.test(a.item) ? "not that seat" : "") });
  assert.deepEqual([out.done, out.note], [1, "not that seat"]);
  const t = shop();
  const left = await run(t, [{ action: "click", id: 4 }, { action: "click", on: "Seat L3" }], { landed: async (url) => !/seats/.test(url) });
  assert.match(left.note, /another website/);
  assert.equal(t.did.length, 1);
});

test("no suggestion that fits: the model is shown what came up", async () => {
  const s = site({ a: { items: [field(1, "From")], typed: { From: "b" } }, b: { items: [field(1, "From"), button(2, "Bengaluru"), button(3, "Bengaluru Airport")] } });
  const out = await run(s, [{ action: "type", id: 1, text: "Bangalore", pick: "Bangalore" }, { action: "click", on: "Search" }]);
  assert.match(out.note, /Bengaluru \| Bengaluru Airport/);
  // A plain field that suggests nothing isn't a reason to stop.
  const plain = site({ a: { items: [field(1, "From"), button(2, "Search")] } });
  const went = await run(plain, [{ action: "type", id: 1, text: "Chennai", pick: "Chennai" }, { action: "click", on: "Search" }]);
  assert.equal(went.done, 2);
});

test("an error says which step it was", async () => {
  const s = shop();
  await assert.rejects(run(s, [{ action: "click", id: 4 }, { action: "click", on: "Seat L3" }], { act: async (a) => { if (a.item === "Seat L3") throw new Error("covered"); return s.act(a); } }), (e) => e.at === 1);
});

test("a reply is acted on before its last words are written", () => {
  const early = (text) => earlyAction(text, parseAgentAction);
  const reply = '{"action": "click", "id": 2, "note": "a, \\"expect\\": b", "then": [{"action": "click", "on": "Continue", "expect": "x"}], "expect": "the ';
  assert.deepEqual(early(reply), { action: "click", id: 2, note: 'a, "expect": b', then: [{ action: "click", on: "Continue", expect: "x" }] });
  assert.equal(early(reply.slice(0, -14)), null);
  assert.equal(early('{"action": "done", "success": true, "expect": "x'), null);
  assert.equal(early('{"action": "nearest", "places": ["a"], "expect": "x'), null);
  assert.equal(early("looking at"), null);
});

test("naming the next page's things is only for its own browser", () => {
  const reply = { action: "open", url: "https://a.in", then: [{ action: "click", on: "Login", id: 4, x: 3, y: 4 }] };
  assert.equal(actionChain(reply).length, 1);
  assert.deepEqual(actionChain(reply, { ahead: true })[1], { action: "click", on: "Login" });
  assert.equal(actionChain({ action: "open", url: "https://a.in", then: [{ action: "click", id: 4 }] }, { ahead: true }).length, 1);
  assert.equal(actionChain({ action: "click", id: 1, then: Array(30).fill({ action: "click", id: 2 }) }, { ahead: true }).length, MAX_CHAIN_AHEAD);
  for (const [example] of AHEAD_INSTRUCTIONS.matchAll(/\{"action": "(?:type|click)", "id"[^\n]*"expect": "[^"]*"\}/g)) assert.ok(actionChain(parseAgentAction(example), { ahead: true }).length >= 4);
});

test("a list written one inside the other is still the whole list", () => {
  const nested = { action: "click", id: 1, then: [{ action: "type", id: 2, text: "a", then: [{ action: "type", id: 3, text: "b" }, { action: "click", on: "Search" }] }] };
  assert.deepEqual(actionChain(nested, { ahead: true }).map((a) => a.id ?? a.on), [1, 2, 3, "Search"]);
  assert.equal(actionChain(nested, { ahead: true }).some((a) => "then" in a), false);
});

test("the page where they pay is known", () => {
  assert.equal(isPayPage({ title: "Payment", url: "https://x.in/p", items: [button(1, "Pay ₹890")] }), true);
  assert.equal(isPayPage({ title: "Checkout", url: "https://x.in/c", items: [field(1, "Card number", { secret: true })] }), true);
  assert.equal(isPayPage({ title: "Buses", url: "https://x.in/", items: [button(1, "Select seats")] }), false);
  assert.equal(isPayPage(null), false);
});
