import test from "node:test";
import assert from "node:assert/strict";
import { festiveThemeFor } from "../src/lib/festiveTheme.js";

test("selects New Year around year end", () => {
  assert.equal(festiveThemeFor(new Date(2026, 11, 31)).id, "new-year");
  assert.equal(festiveThemeFor(new Date(2027, 0, 2)).id, "new-year");
});

test("selects Pongal and Tamil New Year windows", () => {
  assert.equal(festiveThemeFor(new Date(2026, 0, 16)).id, "pongal");
  assert.equal(festiveThemeFor(new Date(2026, 3, 14)).id, "tamil-new-year");
});

test("uses the exact Diwali date window", () => {
  assert.equal(festiveThemeFor(new Date(2026, 10, 8)).id, "diwali");
});

test("returns no theme outside celebration windows", () => {
  assert.equal(festiveThemeFor(new Date(2026, 5, 15)), null);
});
