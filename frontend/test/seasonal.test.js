import test from "node:test";
import assert from "node:assert/strict";

import { diwaliDate, easterDate, getSeasonalEvent } from "../src/lib/seasonal.js";

const localDate = (iso) => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};

test("ordinary days keep the standard home screen", () => {
  assert.equal(getSeasonalEvent(localDate("2026-06-15")), null);
  assert.equal(getSeasonalEvent(new Date("invalid")), null);
});

test("fixed celebrations greet with their own theme", () => {
  const cases = [
    ["2026-12-25", "christmas", "Merry Christmas"],
    ["2026-01-14", "pongal", "Happy Pongal"],
    ["2026-10-31", "halloween", "Happy Halloween"],
    ["2026-11-26", "thanksgiving", "Happy Thanksgiving"],
    ["2026-04-05", "easter", "Happy Easter"],
  ];
  for (const [iso, id, greeting] of cases) {
    const event = getSeasonalEvent(localDate(iso));
    assert.equal(event?.id, id, iso);
    assert.equal(event?.greeting, greeting, iso);
  }
});

test("New Year continues across the year boundary", () => {
  assert.equal(getSeasonalEvent(localDate("2026-12-31"))?.id, "new-year");
  assert.equal(getSeasonalEvent(localDate("2027-01-01"))?.id, "new-year");
  assert.equal(getSeasonalEvent(localDate("2027-01-01"))?.peak, "2027-01-01");
  assert.equal(getSeasonalEvent(localDate("2027-01-03")), null);
});

test("Diwali matches published calendar dates", () => {
  const expected = {
    2024: "2024-11-01",
    2025: "2025-10-20",
    2026: "2026-11-08",
    2027: "2027-10-29",
    2028: "2028-10-17",
    2029: "2029-11-05",
    2030: "2030-10-26",
    2031: "2031-11-14",
    2032: "2032-11-02",
    2033: "2033-10-22",
    2034: "2034-11-10",
    2035: "2035-10-30",
    2036: "2036-10-18",
  };
  for (const [year, iso] of Object.entries(expected)) {
    assert.equal(diwaliDate(Number(year)), iso);
    assert.equal(getSeasonalEvent(localDate(iso))?.id, "diwali", iso);
  }
});

test("Easter uses the Gregorian computus", () => {
  assert.equal(easterDate(2024), "2024-03-31");
  assert.equal(easterDate(2025), "2025-04-20");
  assert.equal(easterDate(2026), "2026-04-05");
  assert.equal(easterDate(2027), "2027-03-28");
});

test("overlapping celebrations choose the closest peak", () => {
  assert.equal(getSeasonalEvent(localDate("2027-10-29"))?.id, "diwali");
  assert.equal(getSeasonalEvent(localDate("2027-10-31"))?.id, "halloween");
});

test("every celebration offers five distinct contextual prompts", () => {
  const dates = ["2026-12-25", "2026-12-31", "2026-01-14", "2026-11-08", "2026-10-31", "2026-11-26", "2026-04-05"];
  for (const iso of dates) {
    const event = getSeasonalEvent(localDate(iso));
    assert.ok(event, iso);
    assert.equal(event.suggestions.length, 5, iso);
    assert.equal(new Set(event.suggestions).size, 5, iso);
  }
});
