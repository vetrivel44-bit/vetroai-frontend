const test = require("node:test");
const assert = require("node:assert/strict");
const { judgeSource, trustNote } = require("../src/services/sourceTrust");
const { rankResults } = require("../src/services/searchRelevance");
const { searchProcedure } = require("../src/services/searchProcedure");

test("each effort has its own search procedure, and a higher effort does more", () => {
  const quick = searchProcedure("quick");
  const max = searchProcedure("max");
  assert.deepEqual(quick.map((s) => s.id), ["aim", "search", "read", "answer"]);
  assert.ok(max.length > quick.length);
  assert.ok(max.some((s) => s.id === "verify"));
  assert.equal(searchProcedure("nope")[0].id, "aim");
});

test("official and established sites are trusted, clickbait and social posts are not", () => {
  assert.equal(judgeSource({ url: "https://www.reuters.com/world/story" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://pib.gov.in/PressRelease" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://www.thehindu.com/news/story" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://en.wikipedia.org/wiki/Chennai" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://twitter.com/someone/status/1" }).tier, "weak");
  assert.equal(judgeSource({ url: "https://www.infowars.com/post" }).tier, "weak");
  assert.equal(judgeSource({ url: "https://www.theonion.com/story" }).tier, "weak");
  assert.equal(judgeSource({ url: "https://www.snopes.com/fact-check/story" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://example.com/post", title: "You won't believe this miracle cure" }).tier, "weak");
  assert.equal(judgeSource({ url: "https://example.com/notes" }).tier, "unverified");
});

test("a trusted source outranks an equally relevant unverified page", () => {
  const blog = { url: "https://example.com/a", score: 0.62, title: "The rate" };
  const wire = { url: "https://www.reuters.com/a", score: 0.62, title: "The rate" };
  assert.deepEqual(rankResults([blog, wire], "rate").map((r) => r.url), [wire.url, blog.url]);
});

test("the model is told which sources are safe to treat as fact", () => {
  const note = trustNote([
    { url: "https://www.bbc.com/news/story" },
    { url: "https://random-blog.example/hot-take" },
  ]);
  assert.match(note, /bbc\.com — trusted/);
  assert.match(note, /not a fact/);
});
