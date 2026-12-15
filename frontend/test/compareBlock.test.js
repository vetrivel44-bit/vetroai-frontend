import test from "node:test";
import assert from "node:assert/strict";
import { parseCompare, parseRatings } from "../src/lib/compareBlock.js";

test("a compare block gives each thing's name, emoji, caption and photo search", () => {
  assert.deepEqual(parseCompare("Lion 🦁\nTiger 🐅\n"), [
    { name: "Lion", emoji: "🦁", search: "Lion" },
    { name: "Tiger", emoji: "🐅", search: "Tiger" },
  ]);
  assert.deepEqual(parseCompare("- **iPhone** 📱 — Small screen\n- iPad — Large screen"), [
    { name: "iPhone", emoji: "📱", search: "iPhone", note: "Small screen" },
    { name: "iPad", emoji: "", search: "iPad", note: "Large screen" },
  ]);
  assert.equal(parseCompare("Jaguar 🐆 | jaguar animal\nLeopard")[0].search, "jaguar animal");
  assert.equal(parseCompare("Wi-Fi\nBluetooth")[0].name, "Wi-Fi");
  assert.equal(parseCompare("A\nB\nC\nD\nE").length, 4);
  assert.equal(parseCompare("Lion\nlion").length, 1);
});

test("a ratings block gives the features' scores, out of 10 unless said", () => {
  const r = parseRatings("title: Feature comparison graph\nnote: Illustrative ratings out of 10\nitems: iPhone, iPad\nPortability: 10, 6\nCalling: 10, 4\n- **Studying**: 5/10, 10/10\nnot a row\nEmpty: ,");
  assert.equal(r.title, "Feature comparison graph");
  assert.deepEqual(r.items, ["iPhone", "iPad"]);
  assert.equal(r.max, 10);
  assert.deepEqual(r.rows.map((x) => x.label), ["Portability", "Calling", "Studying"]);
  assert.deepEqual(r.rows[2].scores, [5, 10]);
  assert.equal(parseRatings("Speed: 80, 95").max, 100);
  assert.deepEqual(parseRatings("Speed: 3, 4").items, ["Option 1", "Option 2"]);
});
