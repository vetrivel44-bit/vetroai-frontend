const test = require("node:test");
const assert = require("node:assert/strict");

const { openTopic } = require("../src/services/searchFreshness");
const { newsOnTopic, newsNote } = require("../src/controllers/searchController");
const NOW = new Date("2026-12-23T06:00:00Z");

// "tell about the ai wedding" was answered with AI tools for planning a
// wedding, while the news was full of OpenAI's agents holding one.
test("an open question gives the thing it is about; a specific one gives nothing", () => {
  for (const [q, topic] of [
    ["tell about the ai wedding", "ai wedding"], ["Tell me about the AI wedding?", "AI wedding"], ["the ai wedding", "ai wedding"],
    ["what is the ai wedding", "ai wedding"], ["what happened in the louvre heist", "louvre heist"], ["who is lip-bu tan", "lip-bu tan"], ["bro do you know about labubu", "labubu"],
  ]) assert.equal(openTopic(q, NOW), topic, q);
  for (const q of ["rbi repo rate news", "best phones under 20000", "how to plan a wedding with ai", "difference between tcp and udp", "when was iphone 4 released", "kubernetes",
    "history of the ottoman empire", "tell me about my homework", "gold rate today", "explain why the sky is blue at noon in summer"]) assert.equal(openTopic(q, NOW), "", q);
});

test("reports count only when they are about those words, and there is more than one", async () => {
  const asked = [];
  const find = (results) => async (q) => { asked.push(q); return { answer: "a", results }; };
  const event = [{ url: "1", title: "OpenAI AI agents hold wedding" }, { url: "2", title: "The AI ‘wedding’, explained" }, { url: "3", title: "Celebrity wedding of the year" }];
  const news = await newsOnTopic("tell about the ai wedding", NOW, find(event));
  assert.deepEqual(asked, ["ai wedding news"]);
  assert.deepEqual(news.res.results.map((r) => r.url), ["1", "2"]);
  assert.equal(await newsOnTopic("tell about the ai wedding", NOW, find(event.slice(1))), null);
  assert.equal(await newsOnTopic("best phones under 20000", NOW, find(event)), null);
  assert.equal(await newsOnTopic("the ai wedding", NOW, async () => { throw new Error("down"); }), null, "a failed news search changes nothing");
  assert.match(newsNote("ai wedding", [1, 3]), /"ai wedding" is in the news\*\* \(\[1\], \[3\]\)/);
  assert.match(newsNote("ai wedding", [1, 3]), /older book, manga, film or song that only shares the name is not/);
});

test("a title plus collection is looked up as the name that is in the news now", async () => {
  const asked = [];
  const find = async (q) => {
    asked.push(q);
    return { results: [
      { url: "manga", title: "Otaku Vampire Love Bite manga volumes" },
      { url: "day2", title: "Love Bite box office day 2" },
      { url: "trend", title: "Love Bite Tamil film trending" },
    ] };
  };
  const news = await newsOnTopic("Love Bite collection", NOW, find);
  assert.deepEqual(asked, ["Love Bite news"]);
  assert.deepEqual(news.res.results.map((r) => r.url), ["manga", "day2", "trend"]);
  assert.equal(news.topic, "Love Bite");
  const asked2 = [];
  const again = await newsOnTopic("how much did Love Bite collect", NOW, async (q) => { asked2.push(q); return { results: [] }; });
  assert.deepEqual(asked2, ["Love Bite news"]);
  assert.equal(again, null);
});
