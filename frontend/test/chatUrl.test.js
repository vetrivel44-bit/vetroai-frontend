import test from "node:test";
import assert from "node:assert/strict";
import { chatIdFromPath, chatPath, isChatPath } from "../src/lib/chatUrl.js";

test("a chat's address holds its id, and reads back", () => {
  assert.equal(chatPath("1797828209000_ab12"), "/c/1797828209000_ab12");
  assert.equal(chatIdFromPath("/c/1797828209000_ab12"), "1797828209000_ab12");
  assert.equal(chatIdFromPath("/c/1797828209000_ab12/"), "1797828209000_ab12");
  assert.equal(chatIdFromPath(chatPath("odd id/é")), "odd id/é");
  assert.equal(chatPath(null), "/");
});

test("only the home page and chat pages are chat addresses", () => {
  assert.equal(chatIdFromPath("/"), null);
  assert.equal(chatIdFromPath("/chess"), null);
  assert.equal(chatIdFromPath("/c/"), null);
  assert.equal(chatIdFromPath("/c/%E0%A4%A"), null);
  assert.equal(isChatPath("/"), true);
  assert.equal(isChatPath("/c/abc"), true);
  assert.equal(isChatPath("/chess"), false);
  assert.equal(isChatPath("/login/"), false);
});
