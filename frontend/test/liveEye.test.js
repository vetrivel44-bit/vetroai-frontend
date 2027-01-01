import test from "node:test";
import assert from "node:assert/strict";
import { actWatching, pageChanged, watchWhileThinking } from "../src/lib/liveEye.js";

const button = (id, name, extra = {}) => ({ id, kind: "button", name, ...extra });
const list = (...names) => ({ url: "https://x.in/", items: names.map((n, i) => button(i + 1, n)) });
// A clock that only moves when somebody waits.
function clock() {
  let at = 0;
  const waiting = [];
  const sleep = (ms) => new Promise((resolve) => { waiting.push({ when: at + ms, resolve }); });
  const run = async (until) => {
    for (;;) {
      for (let i = 0; i < 20; i++) await null;
      waiting.sort((a, b) => a.when - b.when);
      if (!waiting.length || waiting[0].when > until) return;
      const next = waiting.shift();
      at = Math.max(at, next.when);
      next.resolve();
    }
  };
  return { sleep, now: () => at, run };
}

test("another page is a change, an offer that turns over isn't", () => {
  assert.equal(pageChanged(list("A", "B", "C"), { ...list("A", "B", "C"), url: "https://x.in/2" }), true);
  assert.equal(pageChanged(list("A", "B", "Offer 1"), list("A", "B", "Offer 2")), false);
  assert.equal(pageChanged(list("A", "B"), list("A", "B", "x", "y", "z")), true);
  assert.equal(pageChanged(null, list("A")), false);
});

test("on a page that never stands still the next action doesn't wait for it to", async () => {
  const c = clock();
  const before = { url: "u", items: [{ id: 1, kind: "text", name: "Name", value: "" }] };
  const look = async () => ({ url: "u", items: [{ id: 1, kind: "text", name: "Name", value: "Asha" }, button(9, `ad ${c.now()}`)] });
  let at = null;
  const out = actWatching({ action: "type", id: 1, text: "Asha" }, { act: () => c.sleep(2500), look, before, ...c }).then((r) => { at = c.now(); return r; });
  await c.run(5000);
  assert.equal((await out).page.items[0].value, "Asha");
  assert.ok(at < 700, `${at} ms`);
});

test("a click counts once the new page holds still, and one that shows nothing waits for the browser", async () => {
  for (const [look, most, seen] of [
    [async (now) => (now < 800 ? list("A", "B") : { url: "https://x.in/next", items: [button(1, now < 1200 ? "Loading" : "Seats")] }), 1900, true],
    [async () => list("A", "B"), 2500, false],
  ]) {
    const c = clock();
    let at = null;
    const out = actWatching({ action: "click", id: 1 }, { act: () => c.sleep(2500), look: () => look(c.now()), before: list("A", "B"), last: true, ...c }).then((r) => { at = c.now(); return r; });
    await c.run(6000);
    const { page } = await out;
    assert.equal(Boolean(page), seen);
    if (seen) assert.equal(page.items[0].name, "Seats");
    assert.ok(at <= most, `${at} ms`);
  }
});

test("taking a suggestion and closing a notice show too", async () => {
  const field = (value) => ({ id: 1, kind: "text", name: "From", value });
  for (const [before, after, id] of [
    [{ url: "u", items: [field("Chen"), button(7, "Chennai")] }, { url: "u", items: [field("Chennai")] }, 7],
    [list("No thanks", "Search"), { url: "https://x.in/", items: [button(2, "Search")] }, 1],
  ]) {
    const c = clock();
    let at = null;
    const out = actWatching({ action: "click", id }, { act: () => c.sleep(2500), look: async () => after, before, ...c }).then((r) => { at = c.now(); return r; });
    await c.run(5000);
    assert.ok((await out).page && at < 900, `${at} ms`);
  }
});

test("an action that can't be done is still told", async () => {
  await assert.rejects(actWatching({ action: "click", id: 1 }, { act: async () => { throw new Error("covered"); }, look: async () => list("A"), before: list("A") }), /covered/);
});

test("while the model thinks: a new screen is told once, when it has come to rest", async () => {
  const see = async (frames) => {
    const c = clock();
    let n = 0;
    const told = [];
    watchWhileThinking({ ...c, look: async () => ({ image: frames[Math.min(n++, frames.length - 1)] }), changed: (f) => f.image !== "a", still: (x, y) => x.image === y.image, onChange: (f) => told.push(f.image) });
    await c.run(9000);
    return told;
  };
  assert.deepEqual(await see(["a", "a", "b", "c", "c", "d"]), ["c"]);
  assert.deepEqual(await see(["a"]), []);
  assert.deepEqual(await see("bcdefghijklmnopqrstuvwxyz".split("")), [], "a video is never at rest");
  assert.deepEqual(await see(["b", "a"]), [], "it was only for a moment");
});
