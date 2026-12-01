import test from "node:test";
import assert from "node:assert/strict";

import { applyToSession, canContinueInBackground } from "../src/lib/backgroundReplies.js";

const chats = () => [
  { id: "a", title: "Old question", messages: [{ role: "user", content: "explain osmosis" }, { role: "assistant", content: "Osmosis is" }] },
  { id: "b", title: "New chat", messages: [{ role: "user", content: "hi" }] },
];

test("a background reply's streamed text lands in its own chat, not the open one", () => {
  const list = chats();
  const next = applyToSession(list, "a", (prev) => {
    const u = [...prev];
    u[u.length - 1] = { ...u[u.length - 1], content: "Osmosis is water moving across a membrane." };
    return u;
  });
  assert.equal(next[0].messages[1].content, "Osmosis is water moving across a membrane.");
  assert.deepEqual(next[1], list[1], "the other chat is untouched");
  assert.equal(list[0].messages[1].content, "Osmosis is", "the old list is not changed in place");
});

test("a plain value replaces the chat's messages", () => {
  const next = applyToSession(chats(), "b", [{ role: "user", content: "hello" }]);
  assert.equal(next[1].messages[0].content, "hello");
});

test("nothing changes for a missing chat or an update that returns the same messages", () => {
  const list = chats();
  assert.equal(applyToSession(list, "zzz", []), list);
  assert.equal(applyToSession(list, "a", (prev) => prev), list);
  assert.equal(applyToSession(list, null, []), list);
});

test("only a streaming reply of a saved chat goes on in the background", () => {
  const ctrl = new AbortController();
  const reply = { started: true, finished: false, canRunInBackground: true, ctrl };
  assert.equal(canContinueInBackground(reply, "a"), true);
  assert.equal(canContinueInBackground(reply, null), false, "chat not saved yet");
  assert.equal(canContinueInBackground({ ...reply, started: false }, "a"), false, "not streaming yet");
  assert.equal(canContinueInBackground({ ...reply, finished: true }, "a"), false);
  assert.equal(canContinueInBackground({ ...reply, canRunInBackground: false }, "a"), false, "incognito or voice");
  ctrl.abort();
  assert.equal(canContinueInBackground(reply, "a"), false, "stopped by the user");
  assert.equal(canContinueInBackground(null, "a"), false);
});
