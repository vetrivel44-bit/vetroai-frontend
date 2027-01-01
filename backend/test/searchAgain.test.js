const test = require("node:test");
const assert = require("node:assert/strict");
const { config } = require("../src/config/env");
const { searchWords, joinedNames, otherSearches, foundLittle, searchAgain, NOTHING_FOUND, setAskModel } = require("../src/services/searchAgain");
const { withThisMonth, withoutThisMonth } = require("../src/services/searchFreshness");
const { judgeSource } = require("../src/services/sourceTrust");
const { searchKeyless, searchWeb } = require("../src/controllers/searchController");

const item = (title, link, source) => `<item><title>${title}</title><link>${link}</link><description>${title}</description><pubDate>Tue, 29 Dec 2026 10:00:00 GMT</pubDate>${source ? `<source url="${source}">x</source>` : ""}</item>`;
const rss = (...items) => new Response(`<rss><channel>${items.join("")}</channel></rss>`, { status: 200 });

// Engines that, like the real ones, only match the newspapers' spelling.
function engines(t, { replies }) {
  const saved = [config.tavilyApiKey, process.env.TAVILY_API_KEY, global.fetch];
  config.tavilyApiKey = ""; delete process.env.TAVILY_API_KEY;
  const before = setAskModel(async () => replies);
  const asked = [];
  t.after(() => { config.tavilyApiKey = saved[0]; if (saved[1]) process.env.TAVILY_API_KEY = saved[1]; global.fetch = saved[2]; setAskModel(before); });
  global.fetch = async (url) => {
    const u = new URL(String(url));
    const q = (u.searchParams.get("q") || "").toLowerCase();
    asked.push(`${u.hostname}${u.pathname} ${q}`);
    if (u.hostname === "news.google.com") {
      if (/ஹேமலதா/.test(q)) return rss(item("செஞ்சி சிறுமி ஹேமலதா வழக்கு - Dinamalar", "https://news.google.com/rss/articles/ta", "https://www.dinamalar.com"));
      if (/hemalatha/.test(q) && !/genji/.test(q)) return rss(item("Hemalatha missing case: no breakthrough in search - The Hindu", "https://news.google.com/rss/articles/1", "https://www.thehindu.com"));
    }
    if (u.hostname === "www.bing.com" && u.pathname === "/news/search" && /hemalatha missing case/.test(q)) {
      return rss(item("CB-CID questions neighbours in Gingee Hemalatha missing case", "https://www.newindianexpress.com/a"), item("Gingee girl Hemalatha missing case: 79 days", "https://www.dtnext.in/b"));
    }
    if (u.hostname.endsWith("wikipedia.org")) return Response.json({ query: { pages: [] } });
    return rss();
  };
  return asked;
}

test("names typed in two halves are put together", () => {
  assert.ok(joinedNames("Genji hema latha case").includes("hemalatha case"));
  assert.ok(joinedNames("Genji hema latha case").includes("genji hemalatha case"));
  assert.deepEqual(joinedNames("murder case"), []);
  assert.deepEqual(joinedNames("ஹேமலதா வழக்கு"), []);
});

test("a misspelt name is found: other spellings, then the lead's own headline", async (t) => {
  engines(t, { replies: "Gingee Hemalatha case\nசெஞ்சி ஹேமலதா வழக்கு\nHemalatha missing" });
  const { results, as } = await searchKeyless("Genji hema latha case");
  const text = results.map((r) => r.title).join(" | ");
  assert.match(text, /The Hindu/);
  assert.match(text, /ஹேமலதா/, "the Tamil edition too");
  assert.ok(as.length);
  const { context, results: found } = await searchWeb("Genji hema latha case", { effort: "quick" });
  assert.ok(found.length >= 2);
  assert.match(context, /Also searched as/);
});

test("without the AI, the joined name still finds it and follows the lead", async (t) => {
  engines(t, { replies: "" });
  const { results } = await searchKeyless("Genji hema latha case");
  const text = results.map((r) => r.url).join(" ");
  assert.match(text, /newindianexpress/);
  assert.match(text, /dtnext/);
});

test("a search that found enough isn't done twice", async () => {
  const pages = ["a", "b", "c"].map((u) => ({ url: u, title: "Hemalatha missing case in Gingee" }));
  assert.equal(foundLittle(pages, "Gingee Hemalatha case"), false);
  assert.equal(foundLittle(pages.slice(1), "Gingee Hemalatha case"), true);
  assert.equal(foundLittle(pages.map((p) => ({ ...p, title: "A court case about something" })), "Genji hema latha case"), true);
});

test("a slow engine or model never holds the answer past its time", async (t) => {
  const before = setAskModel(() => new Promise(() => {}));
  t.after(() => setAskModel(before));
  const at = Date.now();
  await searchAgain("Genji hema latha case", async () => [], { timeoutMs: 300 });
  assert.ok(Date.now() - at < 1000);
});

test("nothing found is said kindly, never as 'no trusted source'", async (t) => {
  engines(t, { replies: "zzqx qqz case" });
  const { context, results } = await searchWeb("Zzqx qqzv case", { effort: "quick" });
  assert.equal(results.length, 0);
  assert.ok(context.includes(NOTHING_FOUND));
  assert.match(NOTHING_FOUND, /ask one question/);
});

test("the other searches never repeat what was asked", async (t) => {
  const before = setAskModel(async () => "1. Genji Hema Latha case\n- \"Gingee Hemalatha case\"\nHere are some searches:");
  t.after(() => setAskModel(before));
  const got = await otherSearches("genji hema latha case");
  assert.equal(got[0], "Gingee Hemalatha case");
  assert.ok(!got.some((q) => /^genji hema latha case$/i.test(q) || /:$/.test(q)));
});

test("a month that has only begun isn't added to a search", () => {
  const first = new Date("2026-12-31T20:00:00Z"); // 1 January in India
  assert.equal(withThisMonth("hemalatha case latest", first, "Asia/Kolkata"), "hemalatha case latest");
  assert.equal(withThisMonth("gold rate today", first, "Asia/Kolkata"), "gold rate today January 2027");
  assert.equal(withThisMonth("RBI repo rate", new Date("2027-01-20T10:00:00Z"), "Asia/Kolkata"), "RBI repo rate January 2027");
  assert.equal(withoutThisMonth("hemalatha case January 2027", first), "hemalatha case");
  assert.equal(withoutThisMonth("budget February 2024", first), "budget February 2024");
});

test("regional newspapers count, blogs still don't", () => {
  for (const url of ["https://www.dinamalar.com/x", "https://www.dtnext.in/x", "https://tamil.news18.com/x", "https://www.aninews.in/x"]) assert.equal(judgeSource({ url }).tier, "trusted", url);
  for (const url of ["https://hemalatha.blogspot.com/x", "https://www.facebook.com/x", "https://some-news-site.xyz/x"]) assert.notEqual(judgeSource({ url }).tier, "trusted", url);
});

test("a site that hangs doesn't cost the second look its time", async (t) => {
  const asked = engines(t, { replies: "Gingee Hemalatha case\nHemalatha missing" });
  const quiet = global.fetch;
  // Wikipedia and Wikidata hang, as from a busy cloud address.
  global.fetch = (url, o) => (/wikipedia|wikidata/.test(String(url)) ? new Promise((_r, reject) => o?.signal?.addEventListener("abort", () => reject(new Error("late")))) : quiet(url, o));
  const at = Date.now();
  const { results } = await searchWeb("Genji hema latha case", { effort: "quick" });
  assert.ok(results.length >= 2, `found in time: ${JSON.stringify(results.map((r) => r.title))} ${Date.now() - at}`);
  assert.ok(Date.now() - at < 16000);
  assert.ok(asked.length > 3);
});

test("Tavily isn't asked again right after it refused", async (t) => {
  const path = require.resolve("@tavily/core");
  require(path);
  const real = require.cache[path].exports;
  const own = require.resolve("../src/controllers/searchController");
  const savedKey = config.tavilyApiKey;
  let calls = 0;
  require.cache[path].exports = { tavily: () => ({ search: async () => { calls += 1; throw new Error("432: this request exceeds your plan's set usage limit"); } }) };
  config.tavilyApiKey = "used-up";
  delete require.cache[own];
  t.after(() => { require.cache[path].exports = real; config.tavilyApiKey = savedKey; delete require.cache[own]; });
  const fresh = require("../src/controllers/searchController");
  assert.equal(await fresh.searchTavily("gold rate"), null);
  const after = calls;
  assert.equal(await fresh.searchTavily("gold rate"), null);
  assert.equal(calls, after);
  config.tavilyApiKey = "a-new-key";
  await fresh.searchTavily("gold rate");
  assert.ok(calls > after, "a new key is tried at once");
});

test("a search in Tamil doesn't bring in home pages about nothing", async () => {
  const { results } = await searchAgain("genji case", async () => [
    { url: "https://www.channelnewsasia.com/", title: "CNA: breaking news" },
    { url: "https://www.dinamalar.com/a", title: "செஞ்சியில் மாயமான சிறுமி ஹேமலதா வழக்கு" },
  ], { others: Promise.resolve(["செஞ்சி ஹேமலதா வழக்கு"]), timeoutMs: 500 });
  assert.deepEqual(results.map((r) => r.url), ["https://www.dinamalar.com/a"]);
});

test("spoken Tamil and Hindi words aren't searched as names", () => {
  assert.equal(searchWords("genji hema latha case enna aachu?"), "genji hema latha case");
  assert.equal(searchWords("gingee case pathi sollu"), "gingee case");
  assert.equal(searchWords("delhi blast mein kya hua"), "delhi blast mein");
  for (const q of ["la liga table", "da vinci paintings", "Hemalatha case", "enna aachu", "bro movie"]) assert.equal(searchWords(q), q);
});

test("a case is looked for under other spellings when every page is about a namesake", async () => {
  const { isEvent } = require("../src/services/searchAgain");
  const namesakes = ["Hema Latha, bankruptcy case, New Jersey", "Hema Latha vs Damodaran case, Kerala", "B. Hema Latha, researcher", "Genji Inc. lawsuit"].map((title, i) => ({ url: String(i), title }));
  assert.equal(foundLittle(namesakes, "Genji hema latha case"), true);
  assert.equal(foundLittle([...namesakes, { url: "x", title: "Hema Latha case: what happened in Genji" }], "Genji hema latha case"), false);
  for (const q of ["iphone 16 case", "best phone case under 500", "use case diagram", "in this case", "swot case study"]) assert.equal(isEvent(q), false, q);
});
