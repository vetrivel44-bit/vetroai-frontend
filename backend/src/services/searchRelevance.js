// Which search results are really about the question.
//
// Every result a search returned used to go to the model and onto the source
// cards, and a time-sensitive question sorted them purely by date: a fresh
// page about something else came above the page with the answer, and the
// model answered from it. Results that don't match are now left out, and
// newness only decides between results that match about as well.

const { queryTerms } = require("./searchPassages");
const { datesIn } = require("./answerCheck");
const { judgeSource } = require("./sourceTrust");

// Tavily scores each result 0-1. It publishes no fixed cut-off; below this a
// result is kept only if its own words match the question.
const MIN_SCORE = 0.3;
const MIN_WORD_MATCH = 0.5;
// How fast a dated result's advantage halves, by the window asked for.
const HALF_LIFE_DAYS = { day: 2, week: 10, month: 40, year: 200 };
const RECENCY_WEIGHT = 0.3;

const textOf = (r) => `${r?.title || ""} ${r?.content || r?.snippet || r?.description || ""}`;
const wordsOf = (text) => String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/** Share (0-1) of the query's words found in a result; null when the query has none to match. */
function wordMatch(result, query) {
  const terms = [...new Set(queryTerms(query).flatMap(wordsOf))];
  if (!terms.length) return null;
  // Whole words or their start ("phone" in "phones"): "ipl" isn't in "multiple".
  const words = [...new Set(wordsOf(textOf(result)))];
  const found = terms.filter((t) => words.some((w) => w === t || (t.length >= 3 && w.startsWith(t)) || (w.length >= 4 && t.startsWith(w))));
  return found.length / terms.length;
}

// A question in another script (Tamil, Hindi) is often answered by English
// pages, so its words can't be compared with them.
const comparable = (query) => !/[^\p{Script=Latin}\P{L}]/u.test(String(query || ""));

/** The results that are about the query. May be empty: nothing found is better than a wrong page. */
function relevantResults(results, query) {
  const canCompare = comparable(query);
  return (results || []).filter((r) => {
    if (typeof r?.score !== "number" || r.score >= MIN_SCORE) return true;
    if (!canCompare) return true;
    const match = wordMatch(r, query);
    return match === null || match >= MIN_WORD_MATCH;
  });
}

/**
 * For the keyless engines, which give no score: results sharing no word with
 * the query are dropped, as long as others do share some.
 */
function dropUnrelated(results, query) {
  if (!comparable(query)) return results || [];
  const matching = (results || []).filter((r) => wordMatch(r, query) !== 0);
  return matching.length ? matching : results || [];
}

const DAY_MS = 86400000;

/**
 * When a result is from: its published date, or the newest past day it
 * mentions (most results carry no date, and an August page saying "the
 * current rate is…" looked as good as this month's). Resolves to
 * { at (ms), published } or null.
 */
function resultDate(r, now = Date.now()) {
  const published = Date.parse(r?.published_date || r?.publishedDate || r?.published || "");
  if (!Number.isNaN(published)) return { at: published, published: true };
  const newest = (text) => Math.max(0, ...datesIn(text).filter((d) => d.year).map((d) => Date.UTC(d.year, d.month, d.day)).filter((t) => t <= now + DAY_MS));
  // What the search picked out first: a page's full text can have today's
  // date in its header whatever its age.
  const at = newest(textOf(r)) || newest(String(r?.rawContent || r?.raw_content || "").slice(0, 20000));
  return at ? { at, published: false } : null;
}

/** Best first: how well each matches, plus an advantage for being new when `timeRange` asks for it. */
function rankResults(results, query, timeRange, now = Date.now()) {
  const halfLife = HALF_LIFE_DAYS[timeRange];
  const rated = (results || []).map((r, index) => {
    const match = typeof r?.score === "number" ? r.score : wordMatch(r, query) ?? 0;
    const date = halfLife ? resultDate(r, now) : null;
    const ageDays = date ? Math.max(0, (now - date.at) / DAY_MS) : null;
    const fresh = halfLife && ageDays !== null ? RECENCY_WEIGHT * 0.5 ** (ageDays / halfLife) : 0;
    // A small nudge, not a takeover: a clearly better page still wins, but a
    // trusted outlet beats an equally relevant blog, and clickbait sinks.
    const trust = judgeSource(r, query).boost;
    return { r, index, rate: match + fresh + trust };
  });
  return rated.sort((a, b) => b.rate - a.rate || a.index - b.index).map((x) => x.r);
}

module.exports = { relevantResults, dropUnrelated, rankResults, resultDate, wordMatch, MIN_SCORE };
