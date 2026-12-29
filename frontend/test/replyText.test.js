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

test("a list item that is just a number stays text, not a nested list", async () => {
  const { listNumbersAsText, plainSpaces } = await import("../src/lib/replyText.js");
  assert.equal(listNumbersAsText("1. Bones in a baby: 300\n2. 206. That is the adult count."), "1. Bones in a baby: 300\n2. 206\\. That is the adult count.");
  assert.equal(plainSpaces("- 1947. Independence"), "- 1947\\. Independence");
  assert.equal(listNumbersAsText("```\n1. 2. code\n```"), "```\n1. 2. code\n```");
  assert.equal(listNumbersAsText("1. First\n2. Second"), "1. First\n2. Second");
});
