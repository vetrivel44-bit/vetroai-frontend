const test = require("node:test");
const assert = require("node:assert/strict");

const search = require("../src/controllers/searchController");
const { siteFind } = require("../src/controllers/chatController");

const call = async (name) => {
  let sent;
  const res = { status() { return this; }, json(body) { sent = body; return this; } };
  await siteFind({ body: { name } }, res);
  return sent.data;
};

test("only a name is searched, once, and the results come back short", async () => {
  const asked = [];
  const original = search.searchTavily;
  search.searchTavily = async (q) => { asked.push(q); return { results: [{ url: "https://a.gov.in/", title: "A", content: "x".repeat(900) }] }; };
  try {
    const first = await call("Attukal temple <b>9876500000</b>");
    assert.equal(first.results[0].url, "https://a.gov.in/");
    assert.equal(first.results[0].content.length, 400);
    assert.doesNotMatch(asked[0], /\d/);
    await call("Attukal temple <b>9876500000</b>");
    assert.equal(asked.length, 1, "kept");
    assert.deepEqual((await call("")).results, []);
  } finally { search.searchTavily = original; }
});
