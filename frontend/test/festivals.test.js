import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FESTIVALS, festivalFor, festivalFromUrl, msToMidnight, untilNewYear } from "../src/lib/festivals.js";

const on = (y, m, d, h = 12) => festivalFor(new Date(y, m - 1, d, h))?.id || null;

test("each festival comes on by itself and goes away after it", () => {
  const spans = [
    ["christmas", [2027, 12, 23], [2027, 12, 24], [2027, 12, 26], [2027, 12, 27]],
    ["pongal", [2027, 1, 13], [2027, 1, 14], [2027, 1, 17], [2027, 1, 18]],
    ["tamil-new-year", [2027, 4, 13], [2027, 4, 14], [2027, 4, 14], [2027, 4, 15]],
    ["holi", [2027, 3, 20], [2027, 3, 21], [2027, 3, 23], [2027, 3, 24]],
    ["diwali", [2027, 10, 27], [2027, 10, 28], [2027, 10, 30], [2027, 10, 31]],
  ];
  for (const [id, before, first, last, after] of spans) {
    assert.equal(on(...before), null, `${id}: the day before`);
    assert.equal(on(...first, 0), id, `${id}: first day`);
    assert.equal(on(...last, 23), id, `${id}: last day`);
    assert.equal(on(...after, 0), null, `${id}: the day after`);
  }
});

test("New Year's Eve turns into New Year at midnight, then back to normal", () => {
  assert.equal(on(2026, 12, 30), null);
  assert.equal(on(2026, 12, 31, 0), "new-year-eve");
  assert.equal(festivalFor(new Date(2026, 11, 31, 23, 59, 59)).id, "new-year-eve");
  assert.equal(festivalFor(new Date(2027, 0, 1, 0, 0, 0)).id, "new-year");
  assert.equal(on(2027, 1, 2), "new-year");
  assert.equal(on(2027, 1, 3), null);
});

test("Holi near the start of March begins in February, leap year or not", () => {
  assert.equal(on(2029, 2, 28), "holi");
  assert.equal(on(2048, 2, 29), "holi");
  assert.equal(on(2048, 2, 28), null);
});

test("every year to 2050 has all seven, never two on one day, and mostly the normal look", () => {
  for (let year = 2027; year <= 2050; year++) {
    const seen = new Map();
    for (let d = new Date(year, 0, 1, 12); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
      const matching = FESTIVALS.filter((f) => {
        const md = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const [a, b] = f.days(year);
        return md >= a && md <= b;
      });
      assert.ok(matching.length <= 1, `${d.toDateString()}: ${matching.map((f) => f.id)}`);
      if (matching[0]) seen.set(matching[0].id, (seen.get(matching[0].id) || 0) + 1);
    }
    assert.deepEqual([...seen.keys()].sort(), FESTIVALS.map((f) => f.id).sort(), String(year));
    assert.equal([...seen.values()].reduce((a, b) => a + b), 17, String(year));
  }
});

test("a look can be previewed from the address, and nothing else is accepted", () => {
  assert.equal(festivalFromUrl("?festival=diwali").id, "diwali");
  assert.equal(festivalFromUrl("?festival=nope"), null);
  assert.equal(festivalFromUrl(""), null);
});

test("the countdown and the midnight check", () => {
  assert.deepEqual(untilNewYear(new Date(2026, 11, 31, 18, 29, 30)), { hours: 5, minutes: 30, seconds: 30, year: 2027 });
  assert.equal(msToMidnight(new Date(2026, 11, 31, 23, 59, 59)), 1000);
});

test("every festival has its three paintings", () => {
  for (const { id } of FESTIVALS) {
    for (const shape of ["wide", "square", "tall"]) {
      assert.ok(existsSync(new URL(`../src/assets/festivals/${id}-${shape}.webp`, import.meta.url)), `${id}-${shape}`);
    }
  }
});

test("the page can't be slid sideways, message box and all", () => {
  const css = readFileSync(new URL("../src/components/FestivalHome.css", import.meta.url), "utf8");
  assert.match(css, /main\.is-festive \.fest-content \{[^}]*overflow-x: hidden/);
  // The glow behind the greeting stays within the page's 16px margin.
  const reach = css.match(/\.fest-greeting::before \{[^}]*inset: -\d+px -(\d+)px/);
  assert.ok(Number(reach[1]) < 16);
});
