import test from "node:test";
import assert from "node:assert/strict";
import { waitForBackend } from "../src/lib/wakeBackend.js";

const blocked = () => { throw new TypeError("Failed to fetch"); };

test("keeps asking while the server starts, then says it's up", async () => {
  let calls = 0;
  let waits = 0;
  const up = await waitForBackend("https://x/api", {
    gaps: [1], onWaiting: () => { waits++; },
    fetchImpl: async (url) => { calls++; assert.equal(url, "https://x/api/health"); if (calls < 3) blocked(); return calls === 3 ? { ok: false, status: 429 } : { ok: true }; },
  });
  assert.equal(up, true);
  assert.equal(calls, 4);
  assert.equal(waits, 3);
});

test("a server that is up answers at once; one that never starts gives false", async () => {
  assert.equal(await waitForBackend("", { fetchImpl: async () => ({ ok: true }), onWaiting: () => assert.fail("no wait") }), true);
  assert.equal(await waitForBackend("", { gaps: [5], maxWaitMs: 30, fetchImpl: async () => blocked() }), false);
});

test("pressing stop ends the wait, during a request or between two", async () => {
  const between = new AbortController();
  setTimeout(() => between.abort(), 10);
  await assert.rejects(waitForBackend("", { signal: between.signal, gaps: [5000], fetchImpl: async () => blocked() }), { name: "AbortError" });
  const during = new AbortController();
  setTimeout(() => during.abort(), 10);
  await assert.rejects(waitForBackend("", {
    signal: during.signal,
    fetchImpl: (_, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
  }), { name: "AbortError" });
});
