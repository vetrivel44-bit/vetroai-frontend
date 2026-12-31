import test from "node:test";
import assert from "node:assert/strict";

import { END_REFUSED, NEAREST_REFUSED, REFUSED_IN_A_ROW, REPEAT_REFUSED, SCROLL_MAX, SCROLL_REFUSED, SCROLL_WARN, WAIT_MAX, WAIT_MAX_MOVING, WAIT_WARN, loopWatch, noteBook, wantsScrolling } from "../src/lib/loopWatch.js";
import { THUMB } from "../src/lib/screenAgent.js";

const down = [{ action: "scroll", amount: 600 }];
const up = [{ action: "scroll", amount: -600 }];
const click = (id) => [{ action: "click", id }];
let n = 0;
const fresh = () => ({ page: `screen ${n++}` });

// Every scroll changes the picture, so a run scrolled on to the step limit.
test("endless scrolling is warned about, then refused, then ends the run", () => {
  const w = loopWatch("book a bus to Bangalore");
  for (let i = 0; i < SCROLL_MAX; i++) {
    assert.equal(Boolean(w.warning()), i >= SCROLL_WARN, `before scroll ${i + 1}`);
    assert.equal(w.judge(down, fresh()).ok, true);
  }
  const said = Array.from({ length: REFUSED_IN_A_ROW }, () => w.judge(down, fresh()));
  assert.ok(said.every((r) => !r.ok && r.note === SCROLL_REFUSED));
  assert.deepEqual(said.map((r) => Boolean(r.stop)), [false, false, true]);
});

test("a refused scroll followed by a real step lets the run go on", () => {
  const w = loopWatch("find shoes");
  for (let i = 0; i < SCROLL_MAX; i++) w.judge(down, fresh());
  assert.equal(w.judge(down, fresh()).ok, false);
  assert.equal(w.judge(click(4), fresh()).ok, true);
  assert.equal(w.judge(down, fresh()).ok, true, "a little more scrolling is fine again");
});

test("scroll, click, scroll, click … is not a way round it, but scrolling between fields is normal", () => {
  const long = loopWatch("find shoes");
  let refused = false;
  for (let i = 0; i < 12 && !refused; i++) refused = [down, down, down, down, click(100 + i)].some((s) => !long.judge(s, fresh()).ok);
  assert.equal(refused, true);
  const form = loopWatch("fill in the form");
  for (let i = 0; i < 25; i++) for (const s of [down, click(i)]) assert.equal(form.judge(s, fresh()).ok, true);
});

test("going round in circles is caught: down, up, down, up", () => {
  const w = loopWatch("scroll to the reviews"); // scrolling itself is allowed here
  const top = { page: "top" };
  const low = { page: "low" };
  const out = [];
  for (let i = 0; i < 5; i++) out.push(w.judge(down, top), w.judge(up, low));
  const first = out.findIndex((r) => !r.ok);
  assert.equal(first, 6, "the fourth time round");
  assert.equal(out[first].note, REPEAT_REFUSED);
});

test("the same screen is known by its picture too, whatever the clock says", () => {
  const picture = (shade, clock = 0) => { const a = new Uint8Array(THUMB.width * THUMB.height).fill(shade); a.fill(255, 0, clock); return a; };
  const w = loopWatch("open the settings");
  const at = (x) => [{ action: "click", x, y: 300 }];
  const out = [];
  for (let i = 0; i < 4; i++) out.push(w.judge(at(100), { thumb: picture(10, i * 50) }).ok, w.judge(at(800), { thumb: picture(120, i * 50) }).ok);
  assert.deepEqual(out.slice(0, 6), Array(6).fill(true));
  assert.equal(out[6], false);
});

test("pressing + five times, or answering in a chat, is not a loop", () => {
  const w = loopWatch("book for five people");
  for (let i = 0; i < 6; i++) assert.equal(w.judge(click(7), { page: `${i} people` }).ok, true);
  const same = loopWatch("book for five people"); // a count the page's list doesn't show
  for (let i = 0; i < 6; i++) assert.equal(same.judge(click(7), { page: "same" }).ok, true);
  const chat = loopWatch("chat with Kumar");
  for (let i = 0; i < 8; i++) {
    assert.equal(chat.judge([{ action: "type", text: `message ${i}`, enter: true }], { page: "chat" }).ok, true);
    assert.equal(chat.judge([{ action: "wait", seconds: 5 }], { page: "chat" }).ok, true);
  }
});

test("the end of a page, and places already measured, are not tried again", () => {
  const w = loopWatch("find shoes");
  w.judge(down, { page: "end" });
  assert.equal(w.judge(down, { page: "end", lastChanged: false }).note, END_REFUSED);
  assert.equal(w.judge(up, { page: "end", lastChanged: false }).ok, true);
  const near = [{ action: "nearest", places: ["Guindy", "Tambaram"], city: "Chennai" }];
  assert.equal(w.judge(near, fresh()).ok, true);
  assert.equal(w.judge(near, fresh()).note, NEAREST_REFUSED);
  assert.equal(w.judge([{ ...near[0], places: ["Porur"] }], fresh()).ok, true);
});

test("a long download may be waited for, but not for ever", () => {
  const w = loopWatch("install it");
  const wait = [{ action: "wait", seconds: 10 }];
  for (let i = 0; i < WAIT_MAX; i++) {
    assert.equal(Boolean(w.warning()), i >= WAIT_WARN);
    assert.equal(w.judge(wait, { page: "loading" }).ok, true);
  }
  assert.equal(w.judge(wait, { page: "loading" }).ok, false);
});

test("a task that is scrolling may scroll", () => {
  for (const goal of ["scroll through my feed", "watch instagram reels for a while"]) assert.equal(wantsScrolling(goal), true, goal);
  assert.equal(wantsScrolling("book a bus to Salem"), false);
  const w = loopWatch("scroll through my feed");
  for (let i = 0; i < 40; i++) assert.equal(w.judge(down, fresh()).ok, true);
  assert.equal(w.warning(), "");
});

// Each step sees one picture: it forgot the best shoe and scrolled back for it.
test("what it noted is given back, once each, the latest kept", () => {
  const book = noteBook();
  assert.equal(book.text(), "");
  book.add("Zoomer 101: 4.3, ₹1073,\n best so far");
  book.add("Zoomer 101: 4.3, ₹1073, best so far");
  book.add(undefined);
  book.add({ not: "text" });
  assert.equal(book.text(), "YOUR NOTES (what you saw earlier in this task):\n- Zoomer 101: 4.3, ₹1073, best so far");
  for (let i = 0; i < 30; i++) book.add(`shoe ${i}`);
  assert.equal(book.text().split("\n").length, 15);
  assert.match(book.text(), /shoe 29$/);
});

test("an update that is moving along may take longer than a screen where nothing happens", () => {
  const bar = (i) => { const a = new Uint8Array(THUMB.width * THUMB.height); a.fill(255, 0, i * 6); return a; };
  const w = loopWatch("open whatsapp");
  const wait = [{ action: "wait", seconds: 10 }];
  let i = 0;
  while (w.judge(wait, { thumb: bar(i) }).ok) { i++; assert.equal(w.warning(), ""); }
  assert.equal(i, WAIT_MAX_MOVING);
});
