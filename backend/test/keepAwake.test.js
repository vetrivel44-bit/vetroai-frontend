const test = require("node:test");
const assert = require("node:assert/strict");
const { startKeepAwake } = require("../src/utils/keepAwake");

test("the server pings its own public address, and a failed ping is harmless", async () => {
  const seen = [];
  const timer = startKeepAwake({ url: "https://x.onrender.com/", setting: "", everyMs: 5, fetchImpl: async (u) => { seen.push(u); throw new Error("down"); } });
  // Up to five seconds: a busy machine can hold a 5 ms timer back.
  for (let i = 0; i < 500 && seen.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
  clearInterval(timer);
  assert.ok(seen.length >= 2);
  assert.equal(seen[0], "https://x.onrender.com/api/health");
});

test("off Render, or turned off, it does nothing", () => {
  assert.equal(startKeepAwake({ url: "" }), null);
  assert.equal(startKeepAwake({ url: "https://x.onrender.com", setting: "off" }), null);
});
