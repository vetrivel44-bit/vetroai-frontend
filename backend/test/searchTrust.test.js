const test = require("node:test");
const assert = require("node:assert/strict");
const { judgeSource, trustNote, onlyTrusted } = require("../src/services/sourceTrust");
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

test("a news wrapper is judged by the publisher, not by the wrapper", () => {
  assert.equal(judgeSource({ url: "https://news.google.com/rss/articles/abc", sourceUrl: "https://www.reuters.com/world/x" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://news.google.com/rss/articles/abc", source: "The Hindu" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://news.google.com/rss/articles/abc" }).tier, "unverified");
});

test("primary references are trusted, and only those pages are kept", () => {
  assert.equal(judgeSource({ url: "https://developer.mozilla.org/en-US/docs/Web" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://arxiv.org/abs/1234" }).tier, "trusted");
  assert.equal(judgeSource({ url: "https://www.iitb.ac.in/page" }).tier, "trusted");
  const kept = onlyTrusted([
    { url: "https://www.bbc.com/a" },
    { url: "https://example.com/a" },
    { url: "https://twitter.com/a" },
    { url: "https://www.iitb.ac.in/a" },
  ]);
  assert.deepEqual(kept.map((r) => new URL(r.url).hostname.replace(/^www\./, "")), ["bbc.com", "iitb.ac.in"]);
});
