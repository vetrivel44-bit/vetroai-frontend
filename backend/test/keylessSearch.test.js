const test = require("node:test");
const assert = require("node:assert/strict");
const { config } = require("../src/config/env");
const { searchKeyless } = require("../src/controllers/searchController");

const item = (title, link, description = "") => `<item><title>${title}</title><link>${link}</link><description>${description}</description><pubDate>Tue, 29 Dec 2026 10:00:00 GMT</pubDate></item>`;
const rss = (...items) => new Response(`<rss><channel>${items.join("")}</channel></rss>`, { status: 200, headers: { "content-type": "application/rss+xml" } });

test("the backup search asks every engine, and drops pages about something else", async (t) => {
  const saved = [config.tavilyApiKey, global.fetch];
  config.tavilyApiKey = "";
  t.after(() => { [config.tavilyApiKey, global.fetch] = saved; });
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes("bing.com/news/search")) return rss(item("Best laptops under 60000 in India", "http://www.bing.com/news/apiclick.aspx?ref=x&amp;url=https%3a%2f%2fwww.gadgets360.com%2flaptops&amp;c=1", "Our picks of laptops"));
    if (u.includes("bing.com/search")) return rss(item("BEST Definition &amp; Meaning", "https://www.merriam-webster.com/dictionary/best", "the meaning of best"), item("Laptops under 60000: the best", "https://www.thehindu.com/laptops", "Tested"));
    if (u.includes("news.google.com")) return rss();
    if (u.includes("wikipedia.org")) return Response.json({ query: { pages: [] } });
    return new Response("", { status: 503 });
  };
  const { results } = await searchKeyless("best laptop under 60000");
  const urls = results.map((r) => r.url);
  assert.ok(urls.includes("https://www.gadgets360.com/laptops"), "the real address behind Bing's news link");
  assert.ok(urls.includes("https://www.thehindu.com/laptops"));
  assert.ok(!urls.some((u) => /merriam/.test(u)), "a dictionary page for \"best\" isn't about laptops");
});
