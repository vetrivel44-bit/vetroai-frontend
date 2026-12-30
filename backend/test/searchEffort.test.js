const test = require("node:test");
const assert = require("node:assert/strict");
const { webSearchProfile, researchProfile, normalizeEffort } = require("../src/services/searchEffort");

test("search effort: unknown effort is balanced", () => {
  assert.equal(normalizeEffort("bogus"), "balanced");
  assert.equal(webSearchProfile(undefined).effort, "balanced");
});

test("search effort: higher effort searches wider and deeper", () => {
  const order = ["quick", "balanced", "deep", "max"].map(webSearchProfile);
  for (let i = 1; i < order.length; i += 1) {
    assert.ok(order[i].maxResults > order[i - 1].maxResults, `${order[i].effort} results`);
    assert.ok(order[i].fullPages > order[i - 1].fullPages, `${order[i].effort} pages`);
  }
  assert.equal(webSearchProfile("quick").depth, "basic");
  assert.equal(webSearchProfile("max").depth, "advanced");
});

test("search effort: DeepSearch does more research at higher effort", () => {
  const quick = researchProfile("quick");
  const max = researchProfile("max");
  assert.ok(quick.maxQueries < max.maxQueries);
  assert.ok(quick.maxRounds < max.maxRounds);
  assert.ok(quick.readPages < max.readPages);
  assert.equal(researchProfile("balanced").maxQueries, undefined, "balanced keeps the service defaults");
});

test("search effort: searchWeb asks Tavily for the effort's depth and page text", async () => {
  const { config } = require("../src/config/env");
  const tavilyPath = require.resolve("@tavily/core");
  require(tavilyPath);
  const realExports = require.cache[tavilyPath].exports;
  const calls = [];
  const content = "x".repeat(6000);
  require.cache[tavilyPath].exports = { tavily: () => ({ search: async (_q, opts) => { calls.push(opts); return { results: Array.from({ length: opts.maxResults }, (_, i) => ({ title: `Capital of France ${i}`, url: `https://en.wikipedia.org/wiki/Paris_${i}`, content })) }; } }) };
  const prevKey = config.tavilyApiKey;
  config.tavilyApiKey = "test";
  try {
    // searchController holds its own reference to tavily(); reload it.
    delete require.cache[require.resolve("../src/controllers/searchController")];
    const fresh = require("../src/controllers/searchController");
    // (Not an open topic, which would look at the news too: newsTopic.test.js.)
    const quick = await fresh.searchWeb("which city is the capital of france", { effort: "quick" });
    const max = await fresh.searchWeb("which city is the capital of france", { effort: "max" });
    assert.equal(calls[0].searchDepth, "basic");
    assert.equal(calls[0].maxResults, 10);
    assert.equal(calls[1].searchDepth, "advanced");
    assert.equal(calls[1].maxResults, 15);
    assert.equal((quick.context.match(/From result \[/g) || []).length, 6);
    assert.equal((max.context.match(/From result \[/g) || []).length, 12);
    assert.equal(calls[0].includeRawContent, "text", "page text is asked for");
    assert.ok(max.context.length > quick.context.length);
  } finally {
    require.cache[tavilyPath].exports = realExports;
    config.tavilyApiKey = prevKey;
    delete require.cache[require.resolve("../src/controllers/searchController")];
  }
});

test("search: the passage that answers the question goes to the model, not the page's menu", async () => {
  const { config } = require("../src/config/env");
  const tavilyPath = require.resolve("@tavily/core");
  require(tavilyPath);
  const realExports = require.cache[tavilyPath].exports;
  const filler = Array.from({ length: 60 }, (_, i) => `Menu item and unrelated story number ${i} about traffic, weather and local events this season.`).join("\n\n");
  const rawContent = `${filler}\n\nThe chief minister of Tamil Nadu was sworn in on 10 May 2026 in Chennai.\n\n${filler}`;
  require.cache[tavilyPath].exports = { tavily: () => ({ search: async () => ({
    answer: "Someone else is CM.",
    results: [{ title: "TN CM", url: "https://www.thehindu.com/news/cm", content: "short snippet", rawContent, published_date: "2026-05-10" }],
  }) }) };
  const prevKey = config.tavilyApiKey;
  config.tavilyApiKey = "test";
  try {
    delete require.cache[require.resolve("../src/controllers/searchController")];
    const fresh = require("../src/controllers/searchController");
    const res = await fresh.searchWeb("who is the CM of Tamil Nadu", { effort: "balanced" });
    assert.match(res.context, /sworn in on 10 May 2026/);
    assert.match(res.context, /short summary for "[^"]+"\*\* \(automatic; it can be wrong/);
    assert.equal(res.results[0].rawContent, undefined, "page text isn't passed on with the results");
  } finally {
    require.cache[tavilyPath].exports = realExports;
    config.tavilyApiKey = prevKey;
    delete require.cache[require.resolve("../src/controllers/searchController")];
  }
});
