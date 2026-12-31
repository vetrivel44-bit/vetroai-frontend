const test = require("node:test");
const assert = require("node:assert/strict");
const { comparedThings, isAboutSelf, needsLiveInfo } = require("../src/services/liveInfoIntent");
const { decideSearch, searchQueryForTurn } = require("../src/services/searchIntentService");
const { officialPages, thingsAsked, sameThing, setIo, clearCache } = require("../src/services/ownSite");
const { versusNote, emptyRows, withoutEmptyRows } = require("../src/services/comparison");
const { judgeSource, subjectFor } = require("../src/services/sourceTrust");

test("VetroAI beside another product is a comparison, not a question about itself", async () => {
  for (const [q, other] of [
    ["compare VetroAI and ChatGPT Astra", "ChatGPT Astra"], ["diff b/w vetroai n claude in table", "claude"], ["are you better than chatgpt", "chatgpt"],
    ["how are you different from Gemini", "Gemini"], ["why should i use vetroai instead of chatgpt", "chatgpt"], ["VetroAI or ChatGPT?", "ChatGPT"],
    ["give me a comparison table of you and chatgpt astra features", "chatgpt astra"],
  ]) {
    assert.deepEqual(comparedThings(q), { self: true, names: [other] }, q);
    assert.equal(isAboutSelf(q), false, q);
    assert.equal((await decideSearch({ query: q })).search, true, q);
  }
  assert.deepEqual(comparedThings("compare vetroai with other ai").names, ["ChatGPT", "Claude", "Gemini"]);
  assert.deepEqual(comparedThings("can you compare iphone 17 and pixel 10"), { self: false, names: ["iphone 17", "pixel 10"] });
  for (const q of ["are you chatgpt", "is vetroai made by openai", "compare your plans", "what is vetroai", "who made vetroai"]) assert.equal(isAboutSelf(q), true, q);
  for (const q of ["should i go to ooty or kodaikanal", "tea or coffee"]) assert.deepEqual(comparedThings(q).names, [], q);
});

test("calling VetroAI by name doesn't turn a question into one about VetroAI", () => {
  for (const q of ["hey vetroai what is the weather in chennai", "VetroAI, who is the cm of tamil nadu", "what is the gold rate today vetroai"]) {
    assert.equal(isAboutSelf(q), false, q);
    assert.equal(needsLiveInfo(q), true, q);
  }
  for (const q of ["vetroai who is the ceo", "vetroai what can you do", "tell me about vetroai", "vetroai features"]) assert.equal(isAboutSelf(q), true, q);
});

test("each side of a comparison is searched by its own name", async () => {
  const self = await searchQueryForTurn({ query: "compare VetroAI and ChatGPT Astra" });
  assert.deepEqual(self.queries, ["ChatGPT Astra", "ChatGPT Astra features and pricing"]);
  const two = await searchQueryForTurn({ query: "compare chatgpt and claude" });
  assert.deepEqual(two.queries, ["chatgpt vs claude", "chatgpt features and pricing", "claude features and pricing"]);
});

test("a product's own website is opened, and Wikidata says which one it is", async () => {
  clearCache();
  const read = [];
  const back = setIo({
    page: async (url) => { read.push(url); return { status: "read", url, title: "Page", text: `text of ${url} `.repeat(20) }; },
    json: async (url) => (/wikidata/.test(url)
      ? { claims: { P856: [{ rank: "normal", mainsnak: { datavalue: { value: "https://www.notion.com/" } } }] } }
      : { query: { pages: [{ index: 1, title: /Notion/i.test(url) ? "Notion (productivity software)" : "ChatGPT", extract: "An article.", fullurl: "https://en.wikipedia.org/wiki/X", pageprops: { wikibase_item: "Q1" } }] } }),
  });
  try {
    const own = await officialPages("compare VetroAI and ChatGPT Astra");
    assert.ok(own.some((p) => p.url === "https://chatgpt.com/pricing/" && p.official));
    assert.equal(judgeSource(own[0]).role, "primary");
    read.length = 0;
    const notion = await officialPages("notion pricing");
    assert.deepEqual(read, ["https://www.notion.com/", "https://www.notion.com/pricing"]);
    assert.ok(notion.some((p) => /wikipedia/.test(p.url)));
    assert.deepEqual(await officialPages("who is the cm of tamil nadu"), []);
  } finally { back(); clearCache(); }
});

test("a site that doesn't answer never holds up or breaks the search", async () => {
  clearCache();
  const back = setIo({ page: () => new Promise(() => {}), json: async () => { throw new Error("down"); } });
  try {
    const started = Date.now();
    assert.deepEqual(await officialPages("chatgpt features", { timeoutMs: 80 }), []);
    assert.ok(Date.now() - started < 1500);
  } finally { back(); }
});

test("knows which thing is asked about", () => {
  assert.deepEqual(thingsAsked("what is ChatGPT Astra"), ["ChatGPT Astra"]);
  assert.deepEqual(thingsAsked("what are the features of canva"), ["canva"]);
  assert.deepEqual(thingsAsked("gemini horoscope today"), []);
  assert.equal(sameThing("Notion (productivity software)", "notion"), true);
  assert.equal(sameThing("History of Rome", "notion"), false);
  assert.deepEqual(subjectFor("what is chatgpt astra").primary, ["openai.com", "chatgpt.com"]);
  assert.equal(subjectFor("best laptop under 60000").id, "gadgets");
  assert.equal(subjectFor("openai share price").id, "markets");
});

test("a table row that only says Unknown is taken out", () => {
  const table = "Intro\n\n| Feature | VetroAI | ChatGPT Astra |\n|---|---|---|\n| Search | Yes | Yes |\n| Voice Cover | Yes | Unknown |\n| Plans | Free, Pro | Free, Plus [1] |\n| Founder | Vetrivel | *Not confirmed* from live sources |\n\nEnd";
  assert.equal(emptyRows(table), 2);
  const kept = withoutEmptyRows(table);
  assert.doesNotMatch(kept, /Unknown|Not confirmed/);
  assert.match(kept, /\| Plans \| Free, Pro \| Free, Plus \[1\] \|/);
  const bare = "| A | B |\n|---|---|\n| x | Unknown |\n| y | 2 |";
  assert.equal(withoutEmptyRows(bare), bare, "too little would be left");
  assert.match(versusNote(["ChatGPT Astra"]), /Never write "Unknown"/);
});
