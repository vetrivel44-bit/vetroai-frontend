const { findPhotos } = require("../services/photoSearch");
const { tavily } = require("@tavily/core");
const { search } = require("duck-duck-scrape");
const { successResponse } = require("../utils/response");
const ApiError = require("../utils/apiError");
const logger = require("../utils/logger");
const { config } = require("../config/env");
const { describeClock } = require("../services/clockService");
const { webSearchProfile } = require("../services/searchEffort");
const { searchProcedure } = require("../services/searchProcedure");
const { annotateTrust, trustNote, usableSources, isCareful, TRUSTED_DOMAINS, subjectFor, domainsFor, spreadSources, agreementNote, sourceHost } = require("../services/sourceTrust");
const { currentHolders, holdersNote } = require("../services/currentHolders");
const { officialPages, wikipedia } = require("../services/ownSite");
const { relevantPassages } = require("../services/searchPassages");
const { searchWords, otherSearches, foundLittle, isEvent, hasTheNames, searchAgain, triedNote, NOTHING_FOUND } = require("../services/searchAgain");
const { relevantResults, dropUnrelated, rankResults, resultDate, wordMatch } = require("../services/searchRelevance");
const {
  detectFreshness, asksForNow, openTopic, isAboutThePast, withThisMonth, withoutThisMonth, GOOGLE_NEWS_WHEN, DDG_TIME, BING_FRESHNESS,
} = require("../services/searchFreshness");

// The one wider window to retry with when a strict one comes back nearly
// empty. Only one retry: each Tavily call takes seconds, and stepping through
// day → week → month → year one after another made searches very slow.
const WIDER = { day: "month", week: "year", month: null, year: null };

// Tavily refuses a query over 400 characters, so a long question got no
// Tavily results at all.
const MAX_QUERY_CHARS = 380;
function clipQuery(query) {
  const q = String(query || "").replace(/\s+/g, " ").trim();
  if (q.length <= MAX_QUERY_CHARS) return q;
  return q.slice(0, MAX_QUERY_CHARS).replace(/\s+\S*$/, "");
}

/**
 * One search that respects how recent the query needs its results.
 * A time-sensitive query is searched inside its window (and as news when it
 * reads like news); if that finds fewer than three results that are really
 * about the question, it is searched once more with a wider window and both
 * are used, all within one time budget. Results about something else are
 * left out (searchRelevance.js), so `results` can be empty.
 * `search(query, options)` runs the provider.
 */
async function searchInWindows(search, query, baseOptions, timeoutMs) {
  const q = clipQuery(query);
  const freshness = detectFreshness(q);
  const deadline = Date.now() + timeoutMs;
  const keep = baseOptions.maxResults || 8;
  // Every question, not one topic: the sites that keep that subject are
  // searched first, then more sources, until several different sites are in.
  // Two newspapers repeating one story are not enough.
  const subject = subjectFor(q);
  const openRange = freshness.timeRange || null;
  const wider = freshness.timeRange ? WIDER[freshness.timeRange] : null;
  // Subject sites first, then the open web. Later passes run until six different sites are in.
  const windows = [];
  if (subject) windows.push("subject-sites");
  windows.push(openRange);
  if (wider) windows.push(wider);
  windows.push("trusted-domains");

  let last = null;
  let found = [];
  for (const window of windows) {
    const always = window === "subject-sites" || window === openRange;
    const hosts = new Set(found.map((r) => sourceHost(r))).size;
    if (!always && (hosts >= 6 || found.length >= Math.min(keep, 6))) break;
    // The reference sites on a street in a small town are pages about
    // something else: they are only asked when the open web had next to nothing.
    if (window === "trusted-domains" && found.length >= 3 && !isCareful(q)) break;
    const asked = window === "subject-sites"
      ? clipQuery(`${q} (${domainsFor(q).slice(0, 5).map((domain) => `site:${domain}`).join(" OR ")})`)
      : q;
    const options = { ...baseOptions, maxResults: Math.min(15, Math.max(keep, 10)) };
    if (window === "subject-sites") {
      options.includeDomains = domainsFor(q);
      options.includeDomainsMode = "prefer";
    } else if (window === "trusted-domains") options.includeDomains = TRUSTED_DOMAINS;
    else if (window) {
      options.timeRange = window;
      if (freshness.topic === "news") options.topic = "news";
    }
    const remaining = deadline - Date.now();
    if (remaining <= 500) break;
    let timer;
    const attempt = await Promise.race([
      search(asked, options),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Tavily timeout")), remaining); }),
    ]).catch((err) => { if (!last) throw err; return null; }).finally(() => clearTimeout(timer));
    if (attempt) {
      const seen = new Set(found.map((r) => r.url));
      const about = relevantResults(attempt.results, q).filter((r) => window !== "trusted-domains" || (wordMatch(r, q) ?? 1) >= 0.5);
      const added = usableSources(about, q).filter((r) => r?.url && !seen.has(r.url));
      // The search engine's summary goes with the results it was written from.
      if (!last || (added.length && !found.length)) last = attempt;
      found = [...found, ...added];
    }
  }
  if (!last) return null;
  const results = spreadSources(rankResults(found, q, freshness.timeRange), keep);
  return { ...last, answer: results.length ? last.answer : "", results };
}

const TAVILY_REST_MS = 10 * 60 * 1000;
const TAVILY_REFUSED = /\b(?:401|403|432|433)\b|unauthori[sz]ed|invalid api key|usage limit|plan'?s? (?:set )?(?:usage )?limit|credits?\b/i;
let resting = { key: "", until: 0 };

async function tavilySearch(query, baseOptions, timeoutMs) {
  const apiKey = config.tavilyApiKey || process.env.TAVILY_API_KEY;
  if (!apiKey || (resting.key === apiKey && Date.now() < resting.until)) return null;
  const client = tavily({ apiKey });
  try {
    return await searchInWindows((q, options) => client.search(q, options), query, baseOptions, timeoutMs);
  } catch (err) {
    // Out of credits or a wrong key stays so for a while: asked again for
    // every message, it only took time from the engines that do answer.
    if (TAVILY_REFUSED.test(`${err.status || ""} ${err.response?.status || ""} ${err.message}`)) {
      resting = { key: apiKey, until: Date.now() + TAVILY_REST_MS };
      logger.warn("Tavily refused, left alone for a while", { error: err.message });
    }
    throw err;
  }
}

// ── Primary: Tavily (best real-time AI search) ────────────────────────────────
// How many results and how deep come from the effort picked (searchEffort.js).
async function searchTavily(query, profile = webSearchProfile("balanced")) {
  try {
    return await tavilySearch(query, {
      searchDepth: profile.depth,
      maxResults: profile.maxResults,
      includeAnswer: profile.depth === "advanced" ? "advanced" : true,
      // Each page's text, so the passages that answer the question can be
      // picked out (searchPassages.js). Tavily charges by search depth, not
      // for this.
      includeRawContent: "text",
    }, profile.timeoutMs - 1000);
  } catch (err) {
    logger.warn("Tavily search failed", { error: err.message });
    return null;
  }
}

// ── Fallback: DuckDuckGo ──────────────────────────────────────────────────────
async function searchDDG(query, freshness = detectFreshness(query)) {
  try {
    const options = { safeSearch: 0 };
    if (freshness.timeRange) options.time = DDG_TIME[freshness.timeRange];
    const res = await Promise.race([
      search(query, options),
      new Promise((_, reject) => setTimeout(() => reject(new Error("DDG timeout")), 7000)),
    ]);
    if (!res?.results?.length) return [];
    return res.results.slice(0, 8).map(r => ({
      title: r.title,
      description: r.description || "",
      url: r.url,
    }));
  } catch (err) {
    logger.warn("DDG search failed", { error: err.message });
    return [];
  }
}

// ── Keyless fallbacks: Bing and Google News RSS ────────────────────────────
// DuckDuckGo often refuses requests from cloud hosts (Render included), so
// when Tavily is down or out of credits a search could come back empty and
// the answer went out with no live data. These two RSS feeds need no key and
// answer from datacenter IPs.
const decodeXml = (text = "") => String(text)
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  // Entities first: descriptions carry escaped HTML (&lt;b&gt;) whose tags
  // must be stripped too.
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, "\"").replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();

function parseRssItems(xml, limit = 8) {
  const items = [];
  for (const block of String(xml || "").match(/<item\b[\s\S]*?<\/item>/gi) || []) {
    const tag = (name) => decodeXml((block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\/${name}>`, "i")) || [])[1] || "");
    const url = tag("link");
    const title = tag("title");
    if (!/^https?:\/\//i.test(url) || !title) continue;
    const date = Date.parse(tag("pubDate"));
    const sourceTag = block.match(/<source\b([^>]*)>([\s\S]*?)<\/source>/i);
    const sourceUrl = (sourceTag?.[1].match(/\burl=["']([^"']+)/i) || [])[1] || "";
    items.push({
      title,
      description: tag("description").slice(0, 400),
      url,
      published: Number.isNaN(date) ? null : new Date(date).toISOString(),
      source: sourceTag ? decodeXml(sourceTag[2]) || null : null,
      sourceUrl,
    });
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchRss(url, label) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; VetroAI-Search/1.0)", Accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseRssItems(await res.text());
  } catch (err) {
    logger.warn(`${label} search failed`, { error: err.message });
    return [];
  }
}

const searchBingRss = (query, freshness = detectFreshness(query)) => {
  const filter = BING_FRESHNESS[freshness.timeRange];
  return fetchRss(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}${filter ? `&filters=${encodeURIComponent(filter)}` : ""}`, "Bing RSS");
};
const NEWS_EDITIONS = [
  [/\p{Script=Tamil}/u, "ta"], [/\p{Script=Telugu}/u, "te"], [/\p{Script=Malayalam}/u, "ml"], [/\p{Script=Kannada}/u, "kn"],
  [/\p{Script=Bengali}/u, "bn"], [/\p{Script=Gujarati}/u, "gu"], [/\p{Script=Devanagari}/u, "hi"],
];
const searchGoogleNewsRss = (query, freshness = detectFreshness(query)) => {
  const when = GOOGLE_NEWS_WHEN[freshness.timeRange];
  const q = when ? `${query} when:${when}` : query;
  // Each language has its own edition, with its own newspapers.
  const lang = (NEWS_EDITIONS.find(([script]) => script.test(query)) || [null, "en"])[1];
  return fetchRss(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${lang === "en" ? "en-IN" : lang}&gl=IN&ceid=IN:${lang}`, "Google News RSS");
};

// Bing News links go through a redirect that carries the real address, and,
// unlike Google News, come with a few lines of the report.
const searchBingNews = async (query) => (await fetchRss(`https://www.bing.com/news/search?format=rss&q=${encodeURIComponent(query)}`, "Bing News RSS")).map((r) => {
  let url = r.url;
  try { url = new URL(r.url).searchParams.get("url") || r.url; } catch { /* as it is */ }
  return { ...r, url };
}).filter((r) => /^https?:\/\//i.test(r.url) && !/(?:^|\.)bing\.com$/i.test(new URL(r.url).hostname));

const searchWikipedia = async (query) => {
  const page = await wikipedia(query, AbortSignal.timeout(5000)).catch(() => null);
  return page ? [{ title: `${page.title} - Wikipedia`, url: page.url, description: page.text.slice(0, 500), rawContent: page.text }] : [];
};

const DATE_WORDS = /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)\b/gi;
/**
 * The keyless engines give no score, and from a cloud address they sometimes
 * answer with pages on anything ("best laptop under 60000" gave the dictionary
 * page for "best"). A page has to have half of what was asked, or a third of
 * a long question. The month added to a search isn't part of what was asked.
 */
function aboutTheQuestion(results, query) {
  if (/[^\p{Script=Latin}\P{L}]/u.test(query)) return dropUnrelated(results, query);
  const asked = query.replace(DATE_WORDS, " ").replace(/\s+/g, " ").trim();
  const need = asked.split(" ").length > 6 ? 0.34 : 0.5;
  return results.filter((r) => { const match = wordMatch(r, asked || query); return match === null || match >= need; });
}

// All of them, as each is ready: `enough` results after `softMs` is enough,
// and a slow engine never holds up the answer.
async function gather(searches, { enough = 5, softMs = 3500, hardMs = 5000 } = {}) {
  const lists = searches.map(() => []);
  let count = 0;
  const started = Date.now();
  await new Promise((resolve) => {
    let left = searches.length;
    const soft = setTimeout(() => { if (count >= enough) resolve(); }, softMs);
    // (DuckDuckGo often never answers a cloud server, and held up the second look.)
    const hard = setTimeout(resolve, hardMs);
    searches.forEach((search, i) => Promise.resolve(search).catch(() => []).then((found) => {
      lists[i] = found || [];
      count += lists[i].length;
      if (--left === 0 || (count >= enough && Date.now() - started >= softMs)) { clearTimeout(soft); clearTimeout(hard); resolve(); }
    }));
  });
  return lists;
}

// Keyless search: every engine at once, together. The first one that answered
// used to be the only one, which was often a single headline. Time-sensitive
// queries put the news first: it is dated and restricted to the window.
async function keylessOnce(question, pace) {
  const query = clipQuery(question);
  const freshness = detectFreshness(query);
  const sites = domainsFor(query).slice(0, 4);
  const web = [["duckduckgo", searchDDG], ["bing", searchBingRss]];
  if (sites.length) web.unshift(["bing", (q, f) => searchBingRss(`${q} (${sites.map((d) => `site:${d}`).join(" OR ")})`, f)]);
  // News engines look for "January 2027" as words, and few reports say it: they get the time window instead.
  const undated = withoutThisMonth(query) || query;
  const news = [["google-news", (_q, f) => searchGoogleNewsRss(undated, f)], ["bing", (_q, f) => searchBingNews(undated, f)]];
  const order = freshness.recent ? [...news, ...web, ["wikipedia", searchWikipedia]] : [...web, ["wikipedia", searchWikipedia], ...news];
  const lists = await gather(order.map(([, run]) => run(query, freshness).then((found) => usableSources(aboutTheQuestion(found, query), query))), pace);
  const seen = new Set();
  // The same report under two addresses is one: its title says so.
  const keyOf = (r) => String(r.title || "").toLowerCase().replace(/\s+[-|–]\s+[^-|–]*$/, "").replace(/\W+/g, " ").trim() || r.url;
  const results = lists.flat().filter((r) => !seen.has(r.url) && !seen.has(keyOf(r)) && seen.add(r.url) && seen.add(keyOf(r)));
  if (!results.length) return { provider: null, results: [] };
  return { provider: order[lists.findIndex((l) => l.length)][0], results: spreadSources(rankResults(results, query, freshness.recent ? freshness.timeRange : null), 12) };
}

/**
 * The same, looked up again in other words when it finds little
 * (searchAgain.js). `as` is the other searches that found something.
 */
async function searchKeyless(question, { until = Infinity } = {}) {
  question = searchWords(question);
  const asked = withoutThisMonth(question) || question;
  // The other spellings are asked for while a slow first search still runs.
  let others = null;
  const early = setTimeout(() => { others = otherSearches(asked); }, 1500);
  const first = await keylessOnce(question).finally(() => clearTimeout(early));
  const timeoutMs = Math.min(8000, until - Date.now());
  if (timeoutMs < 1500 || !foundLittle(first.results, asked)) return first;
  const runs = [];
  const again = await searchAgain(asked, (q) => keylessOnce(q, { enough: 1, softMs: 2200, hardMs: 3500 }).then((r) => { runs.push(r.provider); return r.results; }), { others, timeoutMs });
  const seen = new Set(first.results.map((r) => r.url));
  const more = spreadSources(again.results.filter((r) => !seen.has(r.url)), 10);
  if (!more.length) return first;
  return { provider: first.provider || runs.find(Boolean) || null, results: [...first.results, ...more].slice(0, 12), as: again.as };
}

/**
 * Every page a search gives, as it is: not only the news and reference sites
 * an answer may be written from. For finding an address, where the caller
 * decides which one is certain (POST /api/site-find).
 */
async function findPages(query) {
  const apiKey = config.tavilyApiKey || process.env.TAVILY_API_KEY;
  const inTime = (work) => Promise.race([work, new Promise((resolve) => { setTimeout(() => resolve([]), 6000).unref?.(); })]).catch(() => []);
  const lists = await Promise.all([
    apiKey ? inTime(Promise.resolve().then(() => tavily({ apiKey }).search(query, { maxResults: 10 })).then((r) => r?.results || [])) : [],
    inTime(searchBingRss(query, {})),
    inTime(searchDDG(query, {})),
  ]);
  const seen = new Set();
  return lists.flat().filter((r) => r?.url && !seen.has(r.url) && seen.add(r.url));
}

// ── Image search ─────────────────────────────────────────────────────────────
// Tavily's images for a search, when it has a key. The chat's gallery asks
// Tavily and the keyless photo sources at once (services/photoSearch.js).
async function tavilyImages(query, limit = 4) {
  const apiKey = config.tavilyApiKey || process.env.TAVILY_API_KEY;
  if (!apiKey || !query) return [];

  try {
    const client = tavily({ apiKey });
    const res = await Promise.race([
      client.search(query, {
        searchDepth: "basic",
        maxResults: 1,
        includeImages: true,
        includeImageDescriptions: true,
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Tavily image search timeout")), 8000)),
    ]);

    return (res?.images || [])
      .slice(0, limit)
      .map((img) => ({ url: img.url, caption: img.description || query }));
  } catch (err) {
    logger.warn("Tavily image search failed", { error: err.message });
    return [];
  }
}

/** Photos for the chat's gallery, from Tavily and the other photo sources. */
function searchImages(query, limit = 4) {
  return findPhotos(query, { limit, tavilyImages: (subject) => tavilyImages(subject, limit) });
}

// " (published 23 Sep 2026)" when a result carries a date, so the answering
// model can tell a fresh report from an old one; without one, the newest day
// the page mentions.
function datedLabel(r) {
  const date = resultDate(r);
  if (!date) return "";
  const day = new Date(date.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return date.published ? ` (published ${day})` : ` (newest date on the page: ${day})`;
}

// Searches of one question: at most this many, so it stays quick and cheap.
const MAX_QUERIES = 4;
// Sources given to the model and shown; the numbers are the same in both.
const MAX_SOURCES = 16;

// Words that say what is wanted, not which thing: "Love Bite collection" is
// the film people are talking about now, not a manga that also uses the name.
const WANTED = /\b(?:box[\s-]*office|collections?|collect(?:ed|ion)?|gross|reviews?|ratings?|cast|runtime|trailers?|ott|trending|viral)\b/i;

function nameOnly(topic) {
  const name = String(topic || "").replace(new RegExp(WANTED.source, "gi"), " ").replace(/\s+/g, " ").trim();
  const words = name.split(" ").filter(Boolean);
  if (!name || words.length > 6) return "";
  return name;
}

function trendName(query, now) {
  const open = nameOnly(openTopic(query, now));
  if (open) return open;
  const q = String(query || "");
  if (!WANTED.test(q) || isAboutThePast(q, now)) return "";
  return nameOnly(q.replace(/^(?:(?:how (?:much|many)|what(?:'s| is)|whats)\s+)?(?:did|does|has|have|is|are|was|were)\s+(?:the\s+)?/i, ""));
}

/**
 * For an open question ("tell about the ai wedding"): what the news has on
 * the same words, or null. Only reports that have all of them, and at least
 * two, so a topic that isn't in the news stays an ordinary topic.
 * "collection" and "review" are left out of the name, so a current film is
 * not dropped for missing the word the user used.
 */
async function newsOnTopic(query, now, find) {
  const topic = trendName(query, now);
  if (!topic) return null;
  const q = `${topic} news`;
  const res = await Promise.resolve(find(q)).catch(() => null);
  const results = (res?.results || []).filter((r) => (wordMatch(r, topic) ?? 0) === 1);
  return results.length >= 2 ? { topic, q, res: { ...res, results } } : null;
}

const newsNote = (topic, numbers) => `**"${topic}" is in the news** (${numbers.map((n) => `[${n}]`).join(", ")}). If these reports are about one particular event or thing that the user's words name, that is what they are asking about: explain it (what happened, who, when, what came of it, why people talk about it), and give the general meaning of the words in one line at most, at the end. That current thing is the answer. An older book, manga, film or song that only shares the name is not, unless the user asked for that older one. If the words name something well known by itself (a place, a person, a concept), answer about that, and use these reports only for something important; leave out small news, videos and social posts.`;

/** The first of each list, then the second of each…, one per page. */
function takeTurns(lists, limit) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) {
    for (const list of lists) {
      const item = list[i];
      if (!item || seen.has(item.r.url)) continue;
      seen.add(item.r.url);
      out.push(item);
    }
  }
  return out.slice(0, limit);
}

/**
 * Searches the web for a question. `queries` are the searches it needs when
 * it asks for several things (searchIntentService), `question` the message as
 * typed, which says whether it wants what is true now. `numberFor(result, i)`
 * gives a source its citation number, when several searches share one list
 * (agentTeam.js).
 */
async function searchWeb(query, { clock, effort, queries = [], question = "", numberFor = (_r, i) => i + 1, onStep } = {}) {
  if (!query) throw new Error("Query is required");
  const profile = webSearchProfile(effort);
  const steps = searchProcedure(profile.effort);
  const has = (id) => steps.some((step) => step.id === id);
  const move = (id) => { if (has(id)) onStep?.(id); };
  const deadline = Date.now() + profile.timeoutMs;
  move(has("plan") ? "plan" : "aim");

  // The user's date, not the server's (UTC) — see clockService.
  const todayStr = describeClock(clock || {}).date;
  const today = clock?.now || new Date();
  const wantsNow = asksForNow(question || query, today);
  const searches = [...new Set((queries.length ? queries : [query]).map((q) => (
    wantsNow && asksForNow(q, today) ? withThisMonth(q, today, clock?.timeZone) : q)))].slice(0, MAX_QUERIES);

  const snippets = [];
  snippets.push(`**Search Date**: ${todayStr} | **Searched**: ${searches.map((q) => `"${q}"`).join(", ")}`);
  if (wantsNow) {
    snippets.push("This question is about what is true now: use the figure most of the sources agree on, and prefer the newer pages when the dates differ. One newer page does not override several others.");
  }

  // "All the chief ministers": one page has everybody who holds the post today.
  const posts = await currentHolders(question || query, { india: !clock?.timeZone || /Kolkata|Calcutta/.test(clock.timeZone) });
  if (posts) {
    const results = annotateTrust([{ title: posts.title, url: posts.url, description: "Everyone who holds the post today", content: posts.text.slice(0, 600) }], question || query);
    snippets.push(`[${numberFor(results[0], 0)}] ${holdersNote(posts)}\n\n${posts.url}`);
    move("read");
    move(has("verify") ? "verify" : has("weigh") ? "weigh" : "check");
    return { context: snippets.join("\n\n---\n\n"), results };
  }

  // ── Try Tavily first ──────────────────────────────────────────────────────
  move("search");
  // The own website of the product or company asked about is opened beside it.
  const ownPages = officialPages(question || query, { timeoutMs: Math.min(7000, profile.timeoutMs - 3000) });
  const tavilyAsked = Promise.all(searches.map(async (q) => ({ q, res: await searchTavily(q, profile) })));
  // Tavily has nothing: the free engines start at once, not after the other lookups.
  const keylessAsked = tavilyAsked.then((all) => (all.some(({ res }) => res?.results?.length) ? null
    : Promise.all(searches.map((q) => searchKeyless(q, { until: deadline - 2000 }).catch(() => ({ results: [] }))))));
  const [plain, news, own] = await Promise.all([
    tavilyAsked,
    // Always a light search, whatever the effort: it only has to find the event.
    queries.length ? null : newsOnTopic(query, today, (q) => searchTavily(q, { ...profile, depth: "basic", maxResults: 5 })),
    ownPages,
  ]);
  let searched = [...(news ? [news] : []), ...plain].filter(({ res }) => res?.results?.length);
  // Found, but little: the names may be spelt another way in the reports.
  let as = [];
  const askedPlain = searchWords(withoutThisMonth(searches[0]) || searches[0]);
  if (searched.length && !own.length && searches.length === 1 && foundLittle(searched.flatMap(({ res }) => res.results), askedPlain) && deadline - Date.now() > 4000) {
    const light = { ...profile, depth: "basic", maxResults: 5 };
    const again = await searchAgain(askedPlain, async (q) => (await searchTavily(q, light))?.results || [], { timeoutMs: Math.min(6000, deadline - Date.now() - 1500) });
    as = again.as;
    if (again.results.length) {
      // Found under the right names: pages about namesakes only confuse the answer.
      if (isEvent(askedPlain) && again.results.length >= 2) searched = searched.map(({ q, res }) => ({ q, res: { ...res, answer: "", results: res.results.filter((r) => hasTheNames(r, askedPlain)) } }));
      searched.push({ q: as[0] || askedPlain, res: { results: again.results } });
    }
  }
  const found = [...(searched.length && own.length ? [{ q: question || query, res: { results: own } }] : []), ...searched].filter(({ res }) => res?.results?.length);

  if (found.length) {
    // Tavily's own one-line answer is a machine summary, sometimes wrong or
    // out of date: it is shown as that, to be checked against the pages.
    for (const { q, res } of found) {
      if (res.answer) snippets.push(`**Search engine's short summary for "${q}"** (automatic; it can be wrong, so check it against the results below; never cite or mention it): ${res.answer}`);
    }

    const picked = takeTurns(found.map(({ q, res }) => res.results.map((r) => ({ r, q }))), found.length > 1 ? MAX_SOURCES : profile.maxResults);
    const number = picked.map(({ r }, i) => numberFor(r, i));
    // (What a product is comes from its own page, not from today's headline on it.)
    if (news && !own.length) snippets.push(newsNote(news.topic, number.filter((_n, i) => news.res.results.some((r) => r.url === picked[i].r.url))));
    const orgText = picked.map(({ r }, i) =>
      `[${number[i]}] **${r.title}**${datedLabel(r)}\n${r.snippet || r.content?.slice(0, 300) || "(no snippet)"}\n${r.url}`
    ).join("\n\n");
    snippets.push("**Same name**: if a film and a book or manga share the name, answer the one in the news now. Collection, box office, gross, cast, runtime or review means that current film or show. An older work is not the answer unless the user asked for it.");
    if (as.length) snippets.push(triedNote(as));
  snippets.push("**Many sources**: these pages were all read. The answer is what most of the different sites say. Several pages from one site count as one.");
    snippets.push(`**Web Results**:\n\n${orgText}`);

    // From the top pages, the passages that answer the question (not the
    // page's first few thousand characters, which are mostly its menu). Every
    // search gets two pages, within the same total size.
    move("read");
    const pages = Math.max(profile.fullPages, found.length > 1 ? found.length * 2 : 0);
    const pageChars = Math.floor((profile.fullPages * profile.pageChars) / pages);
    picked.slice(0, pages).forEach(({ r, q }, i) => {
      const text = relevantPassages(r.rawContent || r.raw_content || r.content || "", q, Math.max(1200, pageChars));
      if (text.length > 40) snippets.push(`**From result [${number[i]}] — "${r.title}"${datedLabel(r)}**:\n${text}`);
    });

    // The page text stays here: only the passages above go on.
    const results = annotateTrust(picked.map(({ r: { rawContent, raw_content, ...r } }) => r), question || query);
    const note = trustNote(results, number, question || query);
    const agreement = agreementNote(results);
    if (agreement) snippets.push(agreement);
    if (note) snippets.push(note);
    move(has("verify") ? "verify" : has("weigh") ? "weigh" : "check");
    return { context: snippets.join("\n\n---\n\n"), results };
  }

  // ── Fallback: keyless search (DuckDuckGo → Bing → Google News) ───────────
  logger.info("Tavily unavailable or found nothing on the subject, falling back to keyless search...");
  // Every part of the question, as with Tavily: only the first was searched.
  const lists = (await keylessAsked || []).map((r) => {
    as.push(...(r.as || []));
    return r.results.map((one) => ({ r: one }));
  });
  const results = takeTurns([own.map((r) => ({ r })), ...lists], Math.max(profile.maxResults, own.length)).map(({ r }) => r);

  if (results.length === 0) {
    snippets.push(NOTHING_FOUND);
    return { context: snippets.join("\n\n"), results: [] };
  }

  const trusted = annotateTrust(results.map(({ rawContent, ...r }) => r), question || query);
  const texts = new Map(results.filter((r) => r.rawContent).map((r) => [r.url, r.rawContent]));
  const number = trusted.map((r, i) => numberFor(r, i));
  const orgText = trusted.map((r, i) =>
    `[${number[i]}] **${r.title}**${datedLabel(r)}\n${r.description || r.content || "(no snippet)"}\n${r.url}`
  ).join("\n\n");
  snippets.push("**Same name**: if a film and a book or manga share the name, answer the one in the news now. Collection, box office, gross, cast, runtime or review means that current film or show. An older work is not the answer unless the user asked for it.");
  if (as.length) snippets.push(triedNote(as));
  snippets.push("**Many sources**: these pages were all read. The answer is what most of the different sites say. Several pages from one site count as one.");
  snippets.push(`**Web Results for ${searches.map((q) => `"${q}"`).join(", ")}**:\n\n${orgText}`);
  const agreement = agreementNote(trusted);
  if (agreement) snippets.push(agreement);
  const note = trustNote(trusted, number, question || query);
  if (note) snippets.push(note);

  // The keyless engines give snippets only: at Deep and Max effort the top
  // pages are read too, so the answer rests on more than a line per result.
  move("read");
  for (const page of await readTopPages(trusted, profile, question || query, deadline - Date.now() - 500, number, texts)) snippets.push(page);
  move(has("verify") ? "verify" : has("weigh") ? "weigh" : "check");

  return { context: snippets.join("\n\n---\n\n"), results: trusted };
}

async function readTopPages(results, profile, query = "", timeLeftMs = 6000, number = results.map((_r, i) => i + 1), texts = new Map()) {
  // Only within the search's own time: a late page is skipped, never waited for.
  const waitMs = Math.min(6000, timeLeftMs);
  if (!profile.readPages) return [];
  const { readPage } = require("../services/pageReader");
  // Google News links open only in a browser: their places go to pages that can be read.
  const top = results.map((r, i) => ({ ...r, n: number[i] })).filter((r) => !/^https:\/\/news\.google\.com\//i.test(r.url)).slice(0, profile.readPages);
  const pages = await Promise.all(top.map((r) => (texts.has(r.url) ? { status: "read", text: texts.get(r.url) } : waitMs < 1500 ? null : Promise.race([
    readPage(r.url).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), waitMs)),
  ]))));
  return pages
    .map((page, i) => (page?.status === "read" && page.text && page.text.length > 200
      ? `**From result [${top[i].n}] — "${top[i].title}"**:\n${relevantPassages(page.text, query, profile.pageChars)}`
      : null))
    .filter(Boolean);
}

// DeepSearch's search: structured results with each page's full text where
// the provider has it, instead of a prompt-ready context string. Tavily
// returns page text at no extra credit cost; the keyless fallbacks give
// snippets only, and DeepSearch fetches those pages itself (pageReader.js).
async function searchForResearch(query, { depth = "basic", maxResults = 6 } = {}) {
  if (!query) return [];
  try {
    const res = await tavilySearch(query, {
      searchDepth: depth,
      maxResults,
      includeAnswer: false,
      includeRawContent: "text",
    }, 12000);
    if (res?.results?.length) {
      return res.results.map((r) => ({
        url: r.url,
        title: r.title || "",
        snippet: r.content || "",
        text: r.rawContent || r.raw_content || "",
        published: r.publishedDate || r.published_date || null,
      }));
    }
  } catch (err) {
    logger.warn("research.tavily.failed", { error: err.message });
  }
  const { results } = await searchKeyless(query);
  return results.map((r) => ({
    url: r.url,
    title: r.title || "",
    snippet: r.description || "",
    text: "",
    published: r.published || null,
  }));
}

async function performSearch(req, res) {
  const query = req.body?.query;
  if (!query) throw new ApiError(400, "Query is required");
  const effort = req.body?.effort;
  try {
    const { context } = await Promise.race([
      searchWeb(query, { effort }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Search timed out")), webSearchProfile(effort).timeoutMs + 2000)),
    ]);
    return successResponse(res, "Search successful", { context });
  } catch (error) {
    logger.error("searchController.error", { message: error.message });
    throw new ApiError(500, "Web search failed");
  }
}

module.exports = { findPages, performSearch, searchWeb, searchForResearch, searchImages, tavilyImages, searchTavily, tavilySearch, searchInWindows, clipQuery, takeTurns, newsOnTopic, newsNote, searchDDG, searchBingRss, searchKeyless, parseRssItems };
