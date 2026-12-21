const { findPhotos } = require("../services/photoSearch");
const { tavily } = require("@tavily/core");
const { search } = require("duck-duck-scrape");
const { successResponse } = require("../utils/response");
const ApiError = require("../utils/apiError");
const logger = require("../utils/logger");
const { config } = require("../config/env");
const { describeClock } = require("../services/clockService");
const { webSearchProfile } = require("../services/searchEffort");
const { relevantPassages } = require("../services/searchPassages");
const {
  detectFreshness, sortByRecency, GOOGLE_NEWS_WHEN, DDG_TIME, BING_FRESHNESS,
} = require("../services/searchFreshness");

// The one wider window to retry with when a strict one comes back nearly
// empty. Only one retry: each Tavily call takes seconds, and stepping through
// day → week → month → year one after another made searches very slow.
const WIDER = { day: "month", week: "year", month: null, year: null };

/**
 * One Tavily search that respects how recent the query needs its results.
 * A time-sensitive query is searched inside its window (and as news when it
 * reads like news); if that finds fewer than three results it is retried
 * once with a wider window, all within one time budget.
 */
async function tavilySearch(query, baseOptions, timeoutMs) {
  const apiKey = config.tavilyApiKey || process.env.TAVILY_API_KEY;
  if (!apiKey) return null;
  const client = tavily({ apiKey });
  const freshness = detectFreshness(query);
  const deadline = Date.now() + timeoutMs;

  let timeRange = freshness.timeRange;
  let last = null;
  let tried = 0;
  for (;;) {
    const options = { ...baseOptions };
    if (timeRange) {
      options.timeRange = timeRange;
      if (freshness.topic === "news") options.topic = "news";
    }
    const remaining = deadline - Date.now();
    if (remaining <= 500) break;
    const attempt = await Promise.race([
      client.search(query, options),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Tavily timeout")), remaining)),
    ]).catch((err) => { if (!last) throw err; return null; });
    // A narrower attempt that found something beats a failed wider one.
    if (attempt && ((attempt.results?.length || 0) >= (last?.results?.length || 0) || attempt.answer)) last = attempt;
    if (!timeRange || tried >= 1 || (last?.results?.length || 0) >= 3) break;
    timeRange = WIDER[timeRange];
    tried++;
  }
  if (last && freshness.recent && Array.isArray(last.results)) {
    last = { ...last, results: sortByRecency(last.results) };
  }
  return last;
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
    items.push({
      title,
      description: tag("description").slice(0, 400),
      url,
      published: Number.isNaN(date) ? null : new Date(date).toISOString(),
      source: tag("source") || null,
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
const searchGoogleNewsRss = (query, freshness = detectFreshness(query)) => {
  const when = GOOGLE_NEWS_WHEN[freshness.timeRange];
  const q = when ? `${query} when:${when}` : query;
  return fetchRss(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`, "Google News RSS");
};

// Keyless search — first non-empty provider wins. Time-sensitive queries go
// to Google News first: it is dated, sorted, and restricted to the window.
async function searchKeyless(query) {
  const freshness = detectFreshness(query);
  const order = freshness.recent
    ? [["google-news", searchGoogleNewsRss], ["duckduckgo", searchDDG], ["bing", searchBingRss]]
    : [["duckduckgo", searchDDG], ["bing", searchBingRss], ["google-news", searchGoogleNewsRss]];
  for (const [name, run] of order) {
    const results = await run(query, freshness);
    if (results.length) return { provider: name, results: freshness.recent ? sortByRecency(results) : results };
  }
  return { provider: null, results: [] };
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
// model can tell a fresh report from an old one.
function datedLabel(r) {
  const t = Date.parse(r?.published_date || r?.publishedDate || r?.published || "");
  if (Number.isNaN(t)) return "";
  return ` (published ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})`;
}

async function searchWeb(query, { clock, effort } = {}) {
  if (!query) throw new Error("Query is required");
  const profile = webSearchProfile(effort);
  const deadline = Date.now() + profile.timeoutMs;

  // The user's date, not the server's (UTC) — see clockService.
  const todayStr = describeClock(clock || {}).date;

  const snippets = [];
  snippets.push(`**Search Date**: ${todayStr} | **Query**: "${query}"`);
  if (detectFreshness(query).recent) {
    snippets.push("This question is time-sensitive: rely on the most recently published sources below.");
  }

  // ── Try Tavily first ──────────────────────────────────────────────────────
  const tavilyRes = await searchTavily(query, profile);

  if (tavilyRes) {
    // Tavily's own one-line answer is a machine summary, sometimes wrong or
    // out of date: it is shown as that, to be checked against the pages.
    if (tavilyRes.answer) {
      snippets.push(`**Search engine's short summary** (automatic; it can be wrong, so check it against the results below): ${tavilyRes.answer}`);
    }

    if (tavilyRes.results?.length) {
      const orgText = tavilyRes.results.map((r, i) =>
        `[${i + 1}] **${r.title}**${datedLabel(r)}\n${r.snippet || r.content?.slice(0, 300) || "(no snippet)"}\n${r.url}`
      ).join("\n\n");
      snippets.push(`**Web Results for "${query}"**:\n\n${orgText}`);

      // From the top pages, the passages that answer the question (not the
      // page's first few thousand characters, which are mostly its menu).
      tavilyRes.results.slice(0, profile.fullPages).forEach((r, i) => {
        const text = relevantPassages(r.rawContent || r.raw_content || r.content || "", query, profile.pageChars);
        if (text.length > 40) snippets.push(`**From result [${i + 1}] — "${r.title}"${datedLabel(r)}**:\n${text}`);
      });
    }

    // The page text stays here: only the passages above go on.
    const results = (tavilyRes.results || []).map(({ rawContent, raw_content, ...r }) => r);
    return { context: snippets.join("\n\n---\n\n"), results };
  }

  // ── Fallback: keyless search (DuckDuckGo → Bing → Google News) ───────────
  logger.info("Tavily unavailable, falling back to keyless search...");
  const { results } = await searchKeyless(query);

  if (results.length === 0) {
    snippets.push(`No live web results found. Answer based on training knowledge and note the info may not be real-time.`);
    return { context: snippets.join("\n\n"), results: [] };
  }

  const orgText = results.map((r, i) =>
    `[${i + 1}] **${r.title}**${datedLabel(r)}\n${r.description || "(no snippet)"}\n${r.url}`
  ).join("\n\n");
  snippets.push(`**Web Results for "${query}"**:\n\n${orgText}`);

  // The keyless engines give snippets only: at Deep and Max effort the top
  // pages are read too, so the answer rests on more than a line per result.
  for (const page of await readTopPages(results, profile, query, deadline - Date.now() - 500)) snippets.push(page);

  return { context: snippets.join("\n\n---\n\n"), results };
}

async function readTopPages(results, profile, query = "", timeLeftMs = 6000) {
  // Only within the search's own time: a late page is skipped, never waited for.
  const waitMs = Math.min(6000, timeLeftMs);
  if (!profile.readPages || waitMs < 1500) return [];
  const { readPage } = require("../services/pageReader");
  const top = results.slice(0, profile.readPages);
  const pages = await Promise.all(top.map((r) => Promise.race([
    readPage(r.url).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), waitMs)),
  ])));
  return pages
    .map((page, i) => (page?.status === "read" && page.text && page.text.length > 200
      ? `**From result [${i + 1}] — "${top[i].title}"**:\n${relevantPassages(page.text, query, profile.pageChars)}`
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

module.exports = { performSearch, searchWeb, searchForResearch, searchImages, tavilyImages, searchTavily, tavilySearch, searchDDG, searchBingRss, searchKeyless, parseRssItems };
