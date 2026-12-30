const test = require("node:test");
const assert = require("node:assert/strict");

const { relevantResults, dropUnrelated, rankResults, wordMatch } = require("../src/services/searchRelevance");
const { searchInWindows, clipQuery } = require("../src/controllers/searchController");
const { detectFreshness } = require("../src/services/searchFreshness");
const intent = require("../src/services/searchIntentService");
const { needsLiveInfo } = require("../src/services/liveInfoIntent");

const NOW = new Date("2026-12-22T12:00:00Z");

test("results about something else are left out; an empty list beats a wrong page", () => {
  const good = { title: "iPhone 17 price in India", content: "Rs 82,900", url: "a", score: 0.8 };
  const weakButOnSubject = { title: "iPhone 17 India price drop", content: "", url: "b", score: 0.12 };
  const other = { title: "Mango harvest report", content: "Farmers expect more", url: "c", score: 0.1 };
  assert.deepEqual(relevantResults([other, good, weakButOnSubject], "iphone 17 price india").map((r) => r.url), ["a", "b"]);
  assert.deepEqual(relevantResults([other], "iphone 17 price india"), []);
  // An English page can answer a Tamil question: its words aren't compared.
  assert.equal(relevantResults([other], "தங்கம் விலை").length, 1);
});

test("words match whole or from their start, not inside another word", () => {
  assert.equal(wordMatch({ title: "Multiple choices" }, "ipl"), 0);
  assert.equal(wordMatch({ title: "Best phones" }, "phone"), 1);
  assert.equal(wordMatch({ title: "x" }, "who is it"), null);
});

test("keyless results that share no word are dropped only when others do", () => {
  const a = { title: "Chennai metro opens", url: "a" };
  const b = { title: "Football transfer", url: "b" };
  assert.deepEqual(dropUnrelated([b, a], "chennai metro").map((r) => r.url), ["a"]);
  assert.equal(dropUnrelated([b], "chennai metro").length, 1);
});

test("newness decides between results that match as well, not over a better match", () => {
  const now = NOW.getTime();
  const old = { url: "old", score: 0.8, published_date: "2026-12-01" };
  const fresh = { url: "fresh", score: 0.78, published_date: "2026-12-22" };
  const freshOffTopic = { url: "off", score: 0.31, published_date: "2026-12-22" };
  assert.deepEqual(rankResults([freshOffTopic, old, fresh], "x", "day", now).map((r) => r.url), ["fresh", "old", "off"]);
});

test("a thin dated search is widened, and the sites for the subject are read too", async () => {
  const asked = [];
  const search = async (q, options) => {
    asked.push(options.includeDomains ? "sites" : (options.timeRange || "open"));
    if (options.timeRange === "week") {
      return { answer: "about mangoes", results: [{ title: "Mango harvest", url: "https://www.bbc.com/mango", score: 0.2 }] };
    }
    if (options.includeDomains?.[0] === "gsmarena.com") {
      return { answer: "", results: [{ title: "iPhone 17 price", url: "https://www.gsmarena.com/iphone_17.php", score: 0.8 }] };
    }
    return { answer: "x", results: [
      { title: "iPhone 17 price", url: "https://www.reuters.com/iphone-17-price", score: 0.9 },
      { title: "iPhone 17 price cut", url: "https://www.thehindu.com/iphone-17", score: 0.7 },
    ] };
  };
  const res = await searchInWindows(search, "iphone 17 price", { maxResults: 8 }, 5000);
  assert.deepEqual(asked.slice(0, 3), ["sites", "week", "year"]);
  const urls = res.results.map((r) => r.url);
  assert.ok(urls.includes("https://www.gsmarena.com/iphone_17.php"));
  assert.ok(urls.includes("https://www.reuters.com/iphone-17-price"));
  assert.ok(!urls.some((url) => url.includes("mango")));
});

test("nothing on the subject gives no results and no summary to repeat", async () => {
  const res = await searchInWindows(async () => ({ answer: "Mangoes are sweet", results: [{ title: "Mango", url: "m", score: 0.02 }] }), "zephyr x9 review", { maxResults: 8 }, 5000);
  assert.deepEqual(res.results, []);
  assert.equal(res.answer, "");
});

test("a failed search still throws, and a long question fits the search engine's limit", async () => {
  await assert.rejects(searchInWindows(async () => { throw new Error("401"); }, "zephyr x9", {}, 5000), /401/);
  assert.ok(clipQuery("word ".repeat(200)).length <= 380);
});

test("questions about the past aren't searched among this week's pages", () => {
  for (const q of ["when was iphone 4 released", "election results 2019", "who won ipl 2024 final score", "how long do elephants live", "what is a good credit score", "where does virat kohli live"]) {
    assert.equal(detectFreshness(q, NOW).timeRange, null, q);
  }
  for (const q of ["ipl live score", "election results", "gold rate today compared to 2024", "csk score", "ai news"]) {
    assert.notEqual(detectFreshness(q, NOW).timeRange, null, q);
  }
});

test("someone's own talk and writing requests aren't searched for a time word", async (t) => {
  intent.clearCache();
  const asked = [];
  intent.setModel(async (m) => { asked.push(m); return "NO"; });
  t.after(() => { intent.setModel(async () => { throw new Error("no model in tests"); }); intent.clearCache(); });
  const talk = ["I had a really bad day today", "write a poem about today's sunset", "translate good news today to tamil", "my exam is tomorrow", "let's play a game"];
  for (const q of talk) {
    assert.equal((await intent.decideSearch({ query: q })).search, false, q);
    assert.equal((await intent.decideSearch({ query: q, fast: true })).search, false, `voice: ${q}`);
    assert.equal(needsLiveInfo(q), false, `rules: ${q}`);
  }
  assert.equal(asked.length, talk.length, "the judge read each one");
  // Still lookups, whoever is asking.
  for (const q of ["i want to know today's gold rate", "write an article on the latest ai news", "my team csk won today?"]) assert.equal(needsLiveInfo(q), true, q);
});

test("a long first message is searched by its question; a rewrite that changes the subject is refused", async (t) => {
  const long = "hey bro can u please tell me which phone i should buy under 20000 rupees because my old one is broken and i mostly play games";
  intent.clearCache();
  t.after(() => { intent.setModel(async () => { throw new Error("no model in tests"); }); intent.clearCache(); });
  intent.setModel(async () => "best gaming phone under 20000 rupees");
  assert.deepEqual(await intent.searchQueryForTurn({ query: long }), { query: "best gaming phone under 20000 rupees", by: "model" });
  for (const wrong of ["Taj Mahal history", "best gaming phone under 45 dollars"]) {
    intent.clearCache();
    intent.setModel(async () => wrong);
    // At a quarter to: the "45" on the clock isn't a number the user said.
    const turn = await intent.searchQueryForTurn({ query: long, clock: { now: new Date("2026-12-23T20:45:00Z"), timeZone: "UTC" } });
    assert.equal(turn.reason, "off subject", wrong);
    assert.match(turn.query, /phone/);
  }
});
