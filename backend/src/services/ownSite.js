// What a product, app or company says about itself, read from its own website.
//
// Asked to compare VetroAI with ChatGPT, the answer said it had "no live data"
// and filled the other side with "Unknown", while ChatGPT's own pricing and
// release notes pages stand open for anyone to read. A search is only as good
// as the search engine that day; a thing's own website, and its Wikipedia
// article, can simply be opened. They are read beside the search:
// - the assistants people ask about most have their pages listed here;
// - for anything else Wikipedia gives the article, and Wikidata the official
//   website on record (the same record siteCheck.js trusts), so a lookalike
//   is never taken for the real one.

const logger = require("../utils/logger");
const { comparedThings, normalizeChatSpeak } = require("./liveInfoIntent");

const USER_AGENT = "VetroAI-Search/1.0";
const CACHE_MAX = 300;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map();

// Checked by opening each from the server (Dec 2026).
const KNOWN = [
  { name: "ChatGPT", test: /\b(?:chat\s?-?gpt|open\s?ai|gpt[\s-]?\d[\w.]*|sora|codex)\b/i, sites: ["openai.com", "chatgpt.com"], pages: ["https://chatgpt.com/pricing/", "https://help.openai.com/en/articles/6825453-chatgpt-release-notes"], wiki: "ChatGPT" },
  { name: "Claude", test: /\b(?:claude|anthropic)\b/i, sites: ["claude.com", "anthropic.com"], pages: ["https://claude.com/pricing", "https://support.claude.com/en/articles/12138966-release-notes"], wiki: "Claude (language model)" },
  { name: "Gemini", test: /\b(?:gemini|google ai|notebook\s?lm)\b/i, sites: ["gemini.google", "blog.google", "deepmind.google"], pages: ["https://gemini.google/subscriptions/", "https://gemini.google/release-notes/"], wiki: "Google Gemini" },
  { name: "Grok", test: /\b(?:grok|xai)\b/i, sites: ["x.ai", "grok.com"], pages: ["https://docs.x.ai/docs/release-notes"], wiki: "Grok (chatbot)" },
  { name: "DeepSeek", test: /\bdeep\s?seek\b/i, sites: ["deepseek.com"], pages: ["https://api-docs.deepseek.com/updates"], wiki: "DeepSeek (chatbot)" },
  { name: "Perplexity", test: /\bperplexity\b/i, sites: ["perplexity.ai"], pages: [], wiki: "Perplexity AI" },
  { name: "Microsoft Copilot", test: /\b(?:(?:microsoft|github|ms|windows)\s+co-?pilot|copilot\s+(?:ai|pro|app|chat)|co-?pilot)\b/i, sites: ["microsoft.com", "github.com"], pages: [], wiki: "Microsoft Copilot" },
  { name: "Meta AI", test: /\bmeta\s?ai\b/i, sites: ["meta.com", "meta.ai"], pages: [], wiki: "Meta AI" },
  { name: "Mistral", test: /\b(?:mistral ai|le chat)\b/i, sites: ["mistral.ai"], pages: [], wiki: "Mistral AI" },
  { name: "Midjourney", test: /\bmidjourney\b/i, sites: ["midjourney.com"], pages: [], wiki: "Midjourney" },
];
// "Gemini horoscope", "Claude Monet" and "OpenAI share price" are something else.
const NOT_AI = /\b(?:horoscope|zodiac|rashi|rasi|astrolog\w*|constellation|star sign|compatib\w*|monet|debussy|project gemini|gemini (?:season|man|movie|circus|ganesan|studios?)|shares?\b|stock|ipo)\b/i;

/** The known assistants a text names. */
function knownIn(text) {
  const q = String(text || "");
  return NOT_AI.test(q) ? [] : KNOWN.filter((k) => k.test.test(q));
}

// Asked about a product, as a rule: what it does, what it costs, what's new.
const PRODUCT_ASK = /\b(?:features?|pricing|plans?|subscription|premium|free (?:plan|tier|version)|paid (?:plan|version)|release notes|changelog|new in|updates?|versions?|alternatives? to|apps?|software|platform)\b/i;
const ASK_WORDS = /^(?:(?:please|pls|can you|could you|tell(?: me| us)?|show(?: me)?|give(?: me)?|explain|describe|list|what(?:'s| is| are| does)?|how much (?:is|does|for)|who(?: is|'s)?|which|do you know|about|all|the|a|an|of|is|are|does|in|on|for|latest|new|newest|current|official|main|best|top|key|(?:features?|pricing|prices?|plans?|costs?|versions?|updates?)(?=\s+(?:of|for|in|on)\b))\s+)+/i;
const TAIL_WORDS = /\s+(?:features?|pricing|prices?|plans?|subscriptions?|premium|costs?|release notes|changelog|updates?|versions?|apps?|software|platform|website|free|paid|in india|per month|monthly|yearly|and|or|of|for|offers?|includes?|now|today|latest|20\d\d)\b.*$/i;

/**
 * The products, apps or companies a question is about, by name (four at
 * most), or [] when it isn't that kind of question.
 */
function thingsAsked(question) {
  const q = normalizeChatSpeak(question).replace(/[?.!\s]+$/, "");
  const { names } = comparedThings(q);
  if (names.length) return names;
  const known = knownIn(q);
  if (known.length) return [q.length <= 60 ? q.replace(ASK_WORDS, "").replace(TAIL_WORDS, "").trim() || known[0].name : known[0].name];
  if (!PRODUCT_ASK.test(q) || q.length > 100) return [];
  const name = q.replace(ASK_WORDS, "").replace(TAIL_WORDS, "").trim();
  return name && name.split(/\s+/).length <= 3 && !PRODUCT_ASK.test(name) ? [name] : [];
}

const getJson = async (url, signal) => {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal });
  if (!res.ok) throw new Error(`${new URL(url).hostname} ${res.status}`);
  return res.json();
};
const plain = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/\([^)]*\)/g, " ").match(/[\p{L}\p{N}]+/gu) || [];

/** Is the article about the thing named, not only near it? "Notion (productivity software)" for "notion". */
function sameThing(title, name) {
  const t = plain(title);
  const n = plain(name);
  if (!t.length || !n.length) return false;
  return t.every((w) => n.includes(w)) || n.every((w) => t.includes(w));
}

// Tests replace these.
let io = {
  json: getJson,
  page: (url, options) => require("./pageReader").readPage(url, options),
};

/** { title, url, text, item } of the Wikipedia article on `name`, or null. */
async function wikipedia(name, signal, product = false) {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", redirects: "1", generator: "search", gsrlimit: "4",
    gsrsearch: product ? `${name} software OR app OR company OR product` : name,
    prop: "extracts|pageprops|info", exintro: "1", explaintext: "1", exlimit: "4", ppprop: "wikibase_item|disambiguation", inprop: "url",
  });
  const pages = ((await io.json(url.href, signal))?.query?.pages || []).sort((a, b) => a.index - b.index);
  const page = pages.find((p) => p.extract && p.pageprops?.disambiguation === undefined && sameThing(p.title, name));
  return page ? { title: page.title, url: page.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title)}`, text: page.extract, item: page.pageprops?.wikibase_item || "" } : null;
}

/** The official website Wikidata records for an item, or "". */
async function officialSite(item, signal) {
  if (!/^Q\d+$/.test(item)) return "";
  const claims = (await io.json(`https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&property=P856&entity=${item}`, signal))?.claims?.P856 || [];
  const live = claims.filter((c) => c.rank !== "deprecated" && !c.qualifiers?.P582);
  const site = (live.find((c) => c.rank === "preferred") || live[0])?.mainsnak?.datavalue?.value || "";
  return /^https?:\/\//i.test(site) ? site.replace(/^http:/i, "https:") : "";
}

async function readOwn(url, name, signal) {
  const page = await io.page(url, { signal }).catch(() => null);
  if (page?.status !== "read" || !page.text) return null;
  return { url: page.url || url, title: page.title || `${name}: official website`, content: page.text.replace(/\s+/g, " ").slice(0, 400), rawContent: page.text, official: true, of: name };
}

async function pagesOf(name, { signal, cost }) {
  const known = knownIn(name)[0];
  const article = wikipedia(known?.wiki || name, signal, !known).catch(() => null);
  const asResult = (a) => (a ? { url: a.url, title: `${a.title} - Wikipedia`, content: a.text.slice(0, 500), rawContent: a.text, of: name } : null);
  if (known?.pages.length) return Promise.all([...known.pages.map((p) => readOwn(p, known.name, signal)), article.then(asResult)]);
  const site = known ? `https://${known.sites[0]}/` : await article.then((a) => officialSite(a?.item || "", signal)).catch(() => "");
  if (!site) return [asResult(await article)];
  let pricing = "";
  if (cost) try { pricing = new URL("/pricing", site).href; } catch { /* no address */ }
  const own = Promise.all([readOwn(site, name, signal), pricing ? readOwn(pricing, name, signal) : null]);
  return [...await own, asResult(await article)];
}

/**
 * The own pages (and Wikipedia articles) of what a question is about, as
 * search results with their text. Never throws, and gives what is ready
 * after `timeoutMs`; [] when the question isn't about a product or company.
 */
async function officialPages(question, { timeoutMs = 7000, signal } = {}) {
  const names = thingsAsked(question);
  if (!names.length) return [];
  const comparing = names.length > 1 || comparedThings(question).self;
  const cost = comparing || /\b(?:pric|plan|cost|subscri|free|paid|much|fee)/i.test(question);
  const stop = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]);
  const lists = await Promise.all(names.map(async (name) => {
    const key = `${name.toLowerCase()}|${cost}`;
    const kept = cache.get(key);
    if (kept && Date.now() - kept.at < CACHE_TTL_MS) return kept.pages;
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve([]), timeoutMs); });
    const pages = (await Promise.race([pagesOf(name, { signal: stop, cost }).catch(() => []), late]).finally(() => clearTimeout(timer))).filter(Boolean);
    if (pages.some((p) => p.official)) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(key, { at: Date.now(), pages });
    }
    return pages;
  }));
  // One of each in turn, so that no side of a comparison is left out.
  const out = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const list of lists) if (list[i] && !out.some((p) => p.url === list[i].url)) out.push(list[i]);
  logger.info("ownSite.pages", { things: names.length, pages: out.length, official: out.filter((p) => p.official).length });
  return out;
}

module.exports = { officialPages, thingsAsked, knownIn, sameThing, wikipedia, setIo: (next) => { const before = io; io = { ...io, ...next }; return () => { io = before; }; }, clearCache: () => cache.clear() };
