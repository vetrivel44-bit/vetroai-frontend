const test = require("node:test");
const assert = require("node:assert/strict");
const { config } = require("../src/config/env");
const { fetchMedicalAnswer } = require("../src/services/medicalService");

test("without its key the medical lookup answers 'no data', not an error", async (t) => {
  const saved = config.chatgptApiKey;
  config.chatgptApiKey = "";
  t.after(() => { config.chatgptApiKey = saved; });
  const realFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; throw new Error("should not be called"); };
  t.after(() => { global.fetch = realFetch; });
  assert.equal(await fetchMedicalAnswer("I have a headache"), null);
  assert.equal(called, false);
});
