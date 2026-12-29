import test from "node:test";
import assert from "node:assert/strict";
import { activeBlock, blockFromSummary } from "../src/lib/usageGate.js";

const now = 1_000_000;
const win = (used, limit, resetsAt) => ({ used, limit, resetsAt });

test("a used-up session or weekly limit stops the next message", () => {
  assert.deepEqual(blockFromSummary({ session: win(40, 40, now + 60_000), weekly: win(41, 300, now + 9e6) }, now), { window: "session", resetsAt: now + 60_000 });
  // Both used up: the later reset is when a message can go again.
  assert.equal(blockFromSummary({ session: win(40, 40, now + 60_000), weekly: win(300, 300, now + 9e6) }, now).window, "weekly");
  assert.equal(blockFromSummary({ session: win(39, 40, now + 60_000), weekly: win(1, 300, now + 9e6) }, now), null);
  assert.equal(blockFromSummary({ session: win(40, 40, now - 1), weekly: win(1, 300, null) }, now), null, "already reset");
  assert.equal(blockFromSummary(null, now), null);
});

test("a block lifts at its reset, and the premium cap stops only its model", () => {
  const session = { window: "session", resetsAt: now + 1000 };
  assert.deepEqual(activeBlock(session, "Auto", now), session);
  assert.equal(activeBlock(session, "Auto", now + 1000), null);
  const premium = { window: "premium", resetsAt: now + 1000, model: "Claude Fable 5" };
  assert.deepEqual(activeBlock(premium, "Claude Fable 5", now), premium);
  assert.equal(activeBlock(premium, "Auto", now), null);
  assert.equal(activeBlock(null, "Auto", now), null);
});
