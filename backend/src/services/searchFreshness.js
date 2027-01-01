// Decides how recent web results need to be for a query.
//
// Every provider used to be asked for "anything, any date", so a question
// like "latest iPhone" or "India vs Australia score" came back ranked purely
// on relevance — which usually means the older, more linked-to pages. This
// reads the query for signs that it is about the present and turns them into
// a time window each provider understands.

// "live" and "score" only in their live-coverage sense: "how long do elephants
// live" and "what is a good credit score" were searched among today's news.
const DAY_WORDS = /\b(today|tonight|right now|breaking|this morning|this evening|yesterday|live (?:scores?|updates?|stream(?:ing)?|match|blog|news|coverage|cricket|football|telecast|prices?|rates?|results?)|(?:match|scores?|news|rates?|prices?|cricket|football|ipl) live|(?<!(?:credit|cibil|fico|gate|cat|jee|neet|sat|gre|ielts|toefl|pte|iq|apgar|test|exam) )scores?|weather|stock price|share price|exchange rate|gold rate|silver rate|petrol price|diesel price)\b/i;
const WEEK_WORDS = /\b(latest|recent|recently|news|headlines|updates?|this week|last week|trending|newest|upcoming|announced|launched|released|election results?|standings|points table|prices?)\b/i;
const MONTH_WORDS = /\b(this month|last month|past month)\b/i;
const YEAR_WORDS = /\b(this year|last year|past year)\b/i;
const NEWS_WORDS = /\b(news|headlines|breaking|latest|today|yesterday|live|scores?|election|announced|launched|updates?)\b/i;
const NOW_WORDS = /\b(today|tonight|right now|now|latest|newest|current|currently|yesterday|this (?:week|month|year|morning|evening)|breaking|live)\b/i;
// About something that is over: "when was iPhone 4 released", "history of…".
// Searched among this week's pages, those found anything but the answer.
const PAST_QUESTION = /\b(?:when|where|why|how|who) (?:was|were|did)\b|\b(?:history|origin|origins|founder|founded|invented|invention) of\b|\bfirst (?:ever|released|launched|announced)\b/i;

/** Asks about a finished time: a past year, or a "when was…" question, with no word for now. */
function isAboutThePast(q, now) {
  if (NOW_WORDS.test(q)) return false;
  const years = (q.match(/\b(?:1[5-9]|20)\d\d\b/g) || []).map(Number);
  if (years.length) return Math.max(...years) < now.getFullYear();
  return PAST_QUESTION.test(q);
}

// What keeps changing even when nobody says "now": "rbi repo rate", "intel ceo".
const CHANGING = /\b(?:(?<!(?:heart|pulse|respiratory|breathing|birth|metabolic|flow|frame|bit|sampling|success) )rates?|prices?|fees?|salary|ceo|cfo|chairman|governor|president|prime minister|chief minister|minister|captain|coach|cm|pm|version|net worth|rankings?|standings)\b/i;

/** Does the question want what is true at this moment? */
function asksForNow(query, now = new Date()) {
  const q = String(query || "");
  if (isAboutThePast(q, now)) return false;
  return NOW_WORDS.test(q) || CHANGING.test(q) || detectFreshness(q, now).recent;
}

// "tell about the ai wedding", "what is the ai wedding", "ai wedding".
const ASKS_ABOUT = /^(?:(?:hey|hi|bro|pls|please|ok|so|can you|could you|i want to|i need to)[\s,]+)*(?:tell(?: me| us)?(?: something| more| all)?(?: about)?|explain(?: to)?(?: me)?(?: about)?|describe|what(?:'s| is| are)|what happened (?:in|at|to|with|on|during)|who(?:'s| is| are)|(?:do you )?know (?:about|of)|have you heard (?:of|about)|(?:any |some )?(?:info|information|details|news) (?:of|on|about)|about)\s+/i;
const NOT_A_TOPIC = /\b(?:how|why|when|where|which|meaning|definition|difference|between|vs|versus|formula|example|examples|best|top|cheapest|near me|i|my|me|we|our|you|your)\b/i;

/**
 * The thing an open question is about ("ai wedding" in "tell about the ai
 * wedding"), or "". Such words may name something in the news: searched as
 * typed, "the ai wedding" found only pages on using AI to plan a wedding, and
 * the OpenAI agents' wedding everyone was talking about was missed.
 */
function openTopic(query, now = new Date()) {
  const q = String(query || "").replace(/\s+/g, " ").trim().replace(/[?.!\s]+$/, "");
  const topic = q.replace(ASKS_ABOUT, "").replace(/^(?:the|this|that|an?)\s+/i, "").trim();
  const words = topic.split(" ").filter(Boolean).length;
  if (words < 1 || words > 6 || topic.length < 3 || (words === 1 && topic === q)) return "";
  if (NOT_A_TOPIC.test(topic) || isAboutThePast(q, now) || detectFreshness(topic, now).recent || NOW_WORDS.test(topic)) return "";
  return topic;
}

const MONTH_AND_YEAR = { month: "long", year: "numeric" };
const monthOf = (date, timeZone) => {
  try { return date.toLocaleDateString("en-US", { ...MONTH_AND_YEAR, timeZone }); } catch { return date.toLocaleDateString("en-US", MONTH_AND_YEAR); }
};

/** `query` without this or last month's name and year ("X case January 2027" is "X case"). */
function withoutThisMonth(query, now = new Date()) {
  const near = [now, new Date(now.getTime() - 30 * 86400000), new Date(now.getTime() + 2 * 86400000)].map((d) => monthOf(d).replace(" ", "\\s+"));
  return String(query || "").replace(new RegExp(`\\b(?:${near.join("|")})\\b`, "gi"), " ").replace(/\s+/g, " ").trim();
}

/**
 * `query` with this month and year, when it asks for what is true now and
 * names no year. "RBI repo rate" found pages from any month saying "current
 * rate"; "RBI repo rate December 2026" finds this month's.
 */
function withThisMonth(query, now = new Date(), timeZone) {
  const q = String(query || "").trim();
  if (/\b(?:19|20)\d\d\b/.test(q)) return q;
  const month = monthOf(now, timeZone);
  // In a month's first days next to nothing has been written in it yet: on
  // 1 January "… January 2027" found no page at all. Only what is new every
  // day (a gold rate, a score, today's news) is looked for in it then.
  if (!DAY_WORDS.test(q) && monthOf(new Date(now.getTime() - 5 * 86400000), timeZone) !== month) return q;
  return `${q.replace(/[?.!\s]+$/, "")} ${month}`;
}

/**
 * @param {string} query
 * @param {Date} [now]
 * @returns {{ recent: boolean, timeRange: "day"|"week"|"month"|"year"|null, topic: "news"|"general" }}
 */
function detectFreshness(query, now = new Date()) {
  const q = String(query || "");
  if (isAboutThePast(q, now)) return { recent: false, timeRange: null, topic: "general" };
  let timeRange = null;
  if (DAY_WORDS.test(q)) timeRange = "day";
  else if (WEEK_WORDS.test(q)) timeRange = "week";
  else if (MONTH_WORDS.test(q)) timeRange = "month";
  else if (YEAR_WORDS.test(q)) timeRange = "year";

  // Naming the current (or next) year is a strong "I want current info" signal.
  const year = now.getFullYear();
  if (!timeRange && new RegExp(`\\b(${year}|${year + 1})\\b`).test(q)) timeRange = "year";

  return {
    recent: timeRange !== null,
    timeRange,
    topic: NEWS_WORDS.test(q) ? "news" : "general",
  };
}

// Google News understands `when:1d` / `when:7d` / `when:30d` / `when:1y`.
const GOOGLE_NEWS_WHEN = { day: "1d", week: "7d", month: "30d", year: "1y" };
// DuckDuckGo's time filter letters.
const DDG_TIME = { day: "d", week: "w", month: "m", year: "y" };
// Bing's freshness filter: past 24 hours, week, month.
const BING_FRESHNESS = { day: 'ex1:"ez1"', week: 'ex1:"ez2"', month: 'ex1:"ez3"' };

module.exports = { detectFreshness, asksForNow, openTopic, isAboutThePast, withThisMonth, withoutThisMonth, GOOGLE_NEWS_WHEN, DDG_TIME, BING_FRESHNESS };
