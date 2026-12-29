import test from "node:test";
import assert from "node:assert/strict";
import { encodeShare, decodeShare, shareDataIn, looksEncoded, shareUrl } from "../src/lib/shareLink.js";

const long = "### Answer key\n\n#### Section A\n1. Paris\n2. 206.\n\n| Q | A |\n|---|---|\n| 1 | x = 12 |\n" + "Long text with ünïcödé தமிழ் 😄 ".repeat(200);
const chat = [
  { role: "user", content: "Make an answer key" },
  { role: "assistant", content: long },
  { role: "system", content: "hidden" },
];

test("a link carries the whole chat, compressed, and reads back exactly", async () => {
  const code = await encodeShare(chat);
  assert.match(code, /^share=z\./);
  const back = await decodeShare(code.slice("share=".length));
  assert.deepEqual(back, [chat[0], chat[1]], "no cut at 400/500 characters, system messages left out");
});

test("links made before still open", async () => {
  const lines = "U|hi there\nA|hello⏎second line";
  const oldLink = encodeURIComponent(btoa(unescape(encodeURIComponent(lines))));
  assert.deepEqual(await decodeShare(oldLink), [{ role: "user", content: "hi there" }, { role: "assistant", content: "hello\nsecond line" }]);
  const json = JSON.stringify([{ r: "u", c: "Q" }, { r: "a", c: "**A**" }]);
  const expect = [{ role: "user", content: "Q" }, { role: "assistant", content: "**A**" }];
  assert.deepEqual(await decodeShare(encodeURIComponent(json)), expect, "URL-encoded JSON");
  assert.deepEqual(await decodeShare(btoa(json)), expect, "base64 JSON");
  assert.deepEqual(await decodeShare(encodeURIComponent(btoa(encodeURIComponent(json)))), expect, "base64 of URL-encoded JSON");
});

test("unreadable data gives nothing, never a bubble of encoded text", async () => {
  assert.equal(await decodeShare("B%7B%22r%22%3A%22u"), null);
  assert.equal(await decodeShare("not a share link"), null);
});

test("the link is read from the # part or the old ?share=", async () => {
  assert.equal(shareDataIn({ hash: "#share=z.abc", search: "" }), "z.abc");
  assert.equal(shareDataIn({ hash: "", search: "?share=xyz" }), "xyz");
  const url = await shareUrl(chat, { origin: "https://vetroai-frontend.pages.dev" });
  assert.match(url, /^https:\/\/vetroai-frontend\.pages\.dev\/#share=z\./);
});

test("encoded Recents titles are recognised", () => {
  assert.equal(looksEncoded("B%7B%22r%22%3A%22u%22%2C…"), true);
  assert.equal(looksEncoded("VSUlNmQlMjBhbiUyMGFuc3dlcg…"), true);
  assert.equal(looksEncoded("Make an answer key…"), false);
});
