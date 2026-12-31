import test from "node:test";
import assert from "node:assert/strict";

import { DISPATCH_KEEP, describeDispatch, dispatchTask, toDispatchUpdate } from "../src/lib/dispatchCore.js";

const fresh = () => ({ id: "new", title: "New task", messages: [], steps: [], status: "ready" });

// Each task from the phone used to open a chat of its own.
test("every task from the phone runs in one chat", () => {
  const first = dispatchTask([{ id: "other", messages: [] }], "d1", fresh);
  assert.equal(first.id, "new");
  assert.equal(first.title, "Dispatch");
  const ended = { ...first, status: "completed", steps: [{ status: "done" }], messages: [{ role: "user", content: "a" }, { role: "assistant", content: "old answer" }] };
  const second = dispatchTask([{ id: "other", messages: [] }, ended], "d2", () => assert.fail("a second chat"));
  assert.equal(second.id, "new");
  assert.equal(second.dispatchId, "d2");
  assert.equal(second.messages.length, 2);
});

test("the last task's answer is never sent as the next one's", () => {
  const ended = { id: "x", dispatchThread: true, status: "completed", steps: [{ status: "done" }], messages: [{ role: "assistant", content: "old answer" }] };
  assert.equal(toDispatchUpdate(dispatchTask([ended], "d2", fresh)), null);
});

test("a long-used chat stays small", () => {
  const messages = Array.from({ length: 200 }, (_, i) => ({ role: "user", content: String(i) }));
  const task = dispatchTask([{ id: "x", dispatchThread: true, messages }], "d", fresh);
  assert.equal(task.messages.length, DISPATCH_KEEP);
  assert.equal(task.messages.at(-1).content, "199");
});

test("the phone says when the computer needs something from the person", () => {
  const update = toDispatchUpdate({ status: "failed", steps: [], messages: [{ role: "assistant", content: "x", screenRun: { outcome: "failed", needs: "your age" } }] });
  assert.equal(update.needs, "your age");
  assert.match(describeDispatch({ status: "failed", needs: "your age" }), /reply here and it carries on/);
  assert.match(describeDispatch({ status: "failed" }), /Couldn't finish/);
});
