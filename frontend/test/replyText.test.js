import test from "node:test";
import assert from "node:assert/strict";
import { plainSpaces } from "../src/lib/replyText.js";

test("no-break spaces and hyphens become ordinary ones, so tables wrap on a phone", () => {
  assert.equal(plainSpaces("| 12602 MGR Chennai Mail |"), "| 12602 MGR Chennai Mail |");
  assert.equal(plainSpaces("Salem‑to‑Chennai"), "Salem-to-Chennai");
  assert.equal(plainSpaces("a⁠b"), "ab");
  assert.equal(plainSpaces("plain text"), "plain text");
  assert.equal(plainSpaces(undefined), undefined);
});
