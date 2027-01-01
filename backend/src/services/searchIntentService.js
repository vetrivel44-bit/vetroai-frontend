// Should this message be searched on the web before it is answered?
//
// Primary: Perplexity's pplx-decider-v1.3 on AI Router — a model built for
// fast classification. It reads the message with today's date and the last few
// turns, and answers SEARCH or NO.
//
// Fallback 1: Groq's SEARCH_PLANNER_MODEL (llama-3.1-8b-instant), used when
// AI Router is unavailable.
//
// Fallback 2: the word list (liveInfoIntent), used when both models fail or
// are slow, and always used alone in the modes made for code and writing.

const Groq = require("groq-sdk");
const { config } = require("../config/env");
const logger = require("../utils/logger");
const { withGroqModel, quietReasoning } = require("../utils/groqModel");
const { clockLine, describeClock } = require("./clockService");
const { searchQueryFor } = require("./searchGrounding");
const { knownIn } = require("./ownSite");
const { comparedThings, needsLiveInfo, TIMELESS_MODES, LIVE_INFO_PATTERNS, CHAT_REFERENCE_PATTERNS, normalizeChatSpeak, plainReading, isAboutSelf, isSmallTalk, isFollowUpRequest, isPersonalOrCreative, isOwnTalk } = require("./liveInfoIntent");
const { queryTerms } = require("./searchPassages");
const decider = require("./deciderService");
const { HOLDER_ROLE } = require("./answerCheck");
const { holdersAsked } = require("./currentHolders");
const { withThisMonth } = require("./searchFreshness");

// Waiting longer than this for a yes/no would hold up every reply.
const DECIDE_TIMEOUT_MS = 2500;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;

const INSTRUCTIONS = `You decide whether an AI assistant must search the web before replying to the user's latest message. The assistant's own knowledge is out of date: it stops about two years before today.

Answer SEARCH when a good reply depends on facts that may have changed or that the assistant may not know: news and events; prices, rates, fees and salaries; who currently holds a job, office or title; sports results and schedules; weather; phones, gadgets, apps, AI models and other products or releases; specific companies, people, places, shows or films named in the message; laws, exams, admissions and government schemes; rankings, statistics and "best"/"top" lists; local businesses, addresses and timings. A phrase that may name a recent event, meme, trend or incident ("the ai wedding", "what is the X incident") is SEARCH, even when its words also have an ordinary meaning.

Answer NO when the reply needs no outside facts: questions to the assistant about itself (its name, who made it, what model it is, what it can do) — it already knows those; greetings, thanks, feelings and small talk ("I am happy", "I'm bored", "good night"); jokes, stories, poems and other writing; translating, summarising or rewriting text; code, maths and logic; explaining well-established concepts (what DBMS is, how photosynthesis works); opinions, advice and plans that don't depend on current facts; questions about this conversation or an attached file. A time word alone is no reason to search: "I had a bad day today" and "write a poem about tonight's moon" are NO.

People often type in text-speak: "u" is "you", "ur" is "your", "r" is "are" — so "Ur name" asks the assistant its name, and is not about the ancient city of Ur.

Reply with exactly one word: SEARCH or NO.`;

let client = null;
let clientKey = null;
function groqClient() {
  if (!config.groqApiKey) return null;
  if (!client || clientKey !== config.groqApiKey) {
    client = new Groq({ apiKey: config.groqApiKey });
    clientKey = config.groqApiKey;
  }
  return client;
}

/** Asks the model; resolves to the raw reply text. Tests replace it. */
let askModel = async (messages, { maxTokens = 16 } = {}) => {
  const groq = groqClient();
  if (!groq) throw new Error("no Groq key");
  const completion = await withGroqModel(groq, config.searchPlannerModel, (model) => groq.chat.completions.create({
    model,
    messages,
    temperature: 0,
    max_tokens: maxTokens,
    ...quietReasoning(model),
  }));
  return completion?.choices?.[0]?.message?.content || "";
};

const cache = new Map();

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no decision within ${ms}ms`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

const turnText = (m) => (typeof m?.content === "string" ? m.content : "").replace(/\s+/g, " ").trim();

// The message in plain words when it was typed in text-speak, so the judge
// reads "wat is d weather 2day" as "what is d weather today".
function plainWords(q) {
  const plain = plainReading(q);
  return plain.toLowerCase() !== q.replace(/\s+/g, " ").trim().toLowerCase() ? `\n(In plain words: ${plain.slice(0, 1500)})` : "";
}

/**
 * Whether to search the web for `query` before answering it.
 * `history` is the conversation before it ({ role, content }), `mode` the chat
 * mode, `clock` the user's clock (for "today").
 * Resolves to { search, by }: by is "model" when the model decided, "rules"
 * when the word list did.
 */
// A plain request to write or change code ("write a deepClone in JS",
// "Now JavaScript only: …") is answered from what the model knows; only a
// clearly current one ("latest version of React") searches, via the rules.
const LANGS = "javascript|typescript|js|ts|python|java|c\\+\\+|c#|golang|rust|ruby|php|kotlin|swift|sql|bash|html|css|react|node(?:\\.js)?";
const CODE_TASK_RE = new RegExp(String.raw`\b(write|implement|create|build|make|code|fix|debug|refactor|rewrite|convert|optimi[sz]e|add)\b[\s\S]{0,80}\b(function|method|class|script|program|code|snippet|component|hook|regex|query|algorithm|api|endpoint|test|tests|loop|module|cli)\b`, "i");
// "now in Python", "JavaScript only: …", "use TypeScript instead"
const LANG_FOLLOW_UP_RE = new RegExp(String.raw`^(?:now\s+|ok\s+|okay\s+)?(?:(?:in|use|using)\s+(?:${LANGS})\b|(?:${LANGS})(?:\s+only|\s+version|\s+instead)?\s*:|(?:${LANGS})\s+(?:only|version|instead)\b)`, "i");
// What makes a code question need the web: a version or release.
const CODE_NEEDS_WEB_RE = /\b(latest|newest|current|recent|release[sd]?|changelog|deprecated|new in|this year|20\d\d)\b/i;

function isCodeRequest(q) {
  const s = String(q || "").trim();
  return CODE_TASK_RE.test(s.slice(0, 400)) || LANG_FOLLOW_UP_RE.test(s) || /```/.test(s);
}

// Asking plainly for what is true now. The small judge model said "no
// search" to "What is the latest version of Node.js right now?" (it read it
// as a coding question) and the answer was a year out of date: these never
// go to the judge.
const CLEARLY_CURRENT = [
  /\b(latest|newest|right now|as of (now|today)|at the moment|today'?s?|tonight|yesterday|this (week|month)|breaking|headlines|live (score|updates?|stream))\b/i,
  /\b(currently|the current|current (version|release|price|rate|status|score|ceo|president|prime minister|chief minister|leader|captain|champion|holder|record|ranking|standings|news|situation|weather|government))\b/i,
  /\b(just (announced|released|launched)|recently (announced|released|launched))\b/i,
];

function isClearlyCurrent(q, now = new Date()) {
  const s = String(q || "");
  if (CHAT_REFERENCE_PATTERNS.some((p) => p.test(s))) return false;
  if (CLEARLY_CURRENT.some((p) => p.test(s))) return true;
  // Naming this year or next: "IPL 2026 winner", "budget 2027".
  const year = now.getFullYear();
  return new RegExp(`\\b(${year}|${year + 1})\\b`).test(s);
}

// Asking for real places, products or contact details: no model knows today's.
// The judge now and then said no, and "good pg for boys in Tambaram with rent"
// was answered with three questions back.
const SURE_LOOKUP = [
  /\b(?:best|good|top|cheap(?:est)?|famous|nice|affordable|budget|popular)\b(?! (?:way|ways|habits?|practices?|time)\b).{2,60}\b(?:in|near|at|around|under|below|within)\s+\S/i,
  /\b(?:reviews? (?:of|for|on)|worth (?:buying|it)|should i buy|where (?:to|can i) (?:buy|get|find|stay|eat|watch)|near me|nearby|near by|timings?|opening hours|phone number|contact number|customer care|helpline|entry fee|ticket price|net worth|(?:redeem|promo|coupon|gift|working|active) codes?)\b/i,
];
// Who holds a post is never answered from memory: it has the one before.
const WHO_HOLDS = /\b(?:who(?:'s|\s+is|\s+are)|name(?:\s+of)?)\s+(?:the\s+)?(?:\w+\s+){0,3}?(?:cm|pm|chief minister|prime minister|president|governor|ceo|mayor|captain|head coach|chief justice|(?:\w+ )?minister)s?\s+(?:of|for)\b(?!.{0,60}\b(?:first|19\d\d|20[01]\d)\b)/i;
const isSureLookup = (q) => (SURE_LOOKUP.some((p) => p.test(q)) || WHO_HOLDS.test(q) || Boolean(holdersAsked(q))) && !CHAT_REFERENCE_PATTERNS.some((p) => p.test(q));

/** Is VetroAI compared with something else here? */
const isVersusSelf = (q) => { const { self, names } = comparedThings(q); return self && names.length > 0; };

async function decideSearch({ query, history = [], mode, clock, fast = false } = {}) {
  const q = String(query || "").trim();
  const rules = (reason) => ({ search: needsLiveInfo(q, { mode }), by: "rules", reason });
  // Voice Mode: the word rules alone, at once (the model judge took ~1s
  // before every spoken reply), and only for what is clearly live: weather,
  // news, scores, prices, "current", "latest". The general rule searched
  // nearly every question about the world ("capital of France"), and a spoken
  // reply waited a second or more for the search before it could start.
  if (fast) {
    if (!q || isAboutSelf(q) || isSmallTalk(q) || isFollowUpRequest(q)) return { search: false, by: "rules" };
    const plain = normalizeChatSpeak(q);
    return { search: isVersusSelf(q) || (!isOwnTalk(q) && LIVE_INFO_PATTERNS.some((p) => p.test(plain))), by: "rules", reason: "voice" };
  }
  // Asking the assistant about itself ("Ur name", "who r u"), small talk
  // ("how r u", "thank u") and asking for the last answer another way ("in
  // tamil", "in short", "give eg") are never searched, and need no model.
  if (!q || isAboutSelf(q) || isSmallTalk(q) || isFollowUpRequest(q)) return { search: false, by: "rules" };
  // VetroAI beside another product, or any AI product: those change every
  // month, and the other side can't come from memory.
  if (isVersusSelf(q) || (!isPersonalOrCreative(q) && !isCodeRequest(q) && knownIn(q).length)) return { search: true, by: "rules", reason: "product" };
  // Coding, writing and similar modes: only clearly-current questions search,
  // which the word list knows well enough.
  if (TIMELESS_MODES.has(String(mode || "").toLowerCase())) return rules("mode");
  if (isCodeRequest(q)) return { search: CODE_NEEDS_WEB_RE.test(q), by: "rules", reason: "code" };
  // Someone's own talk and requests to write go to the judge, whatever time
  // words they have.
  if (!isPersonalOrCreative(q) && isSureLookup(normalizeChatSpeak(q))) return { search: true, by: "rules", reason: "lookup" };
  if (!isPersonalOrCreative(q) && isClearlyCurrent(normalizeChatSpeak(q))) return { search: true, by: "rules", reason: "current" };

  const recent = (Array.isArray(history) ? history : [])
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && turnText(m))
    .slice(-4)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${turnText(m).slice(0, 300)}`);
  const key = `${mode || ""}\n${recent.slice(-2).join("\n")}\n${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { search: hit.search, by: "model", cached: true };

  // ── Try Perplexity Decider first (AI Router) ──────────────────────────────
  try {
    const clockStr = clockLine(clock || {});
    const result = await withTimeout(decider.decideSearchIntent(q, recent, clockStr), DECIDE_TIMEOUT_MS);
    if (result !== null) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(key, { search: result, at: Date.now() });
      logger.info("searchIntent.decider", { search: result });
      return { search: result, by: "decider" };
    }
    // null = unclear reply, fall through to Groq
  } catch (err) {
    logger.warn("searchIntent.deciderFailed", { error: err.message });
  }

  // ── Fallback: Groq model ─────────────────────────────────────────────────
  const messages = [
    { role: "system", content: `${INSTRUCTIONS}\n\n${clockLine(clock || {})}` },
    {
      role: "user",
      content: `${recent.length ? `Conversation so far:\n${recent.join("\n")}\n\n` : ""}Latest message: ${q.slice(0, 1500)}${plainWords(q)}`,
    },
  ];
  try {
    const reply = String(await withTimeout(askModel(messages), DECIDE_TIMEOUT_MS)).toUpperCase();
    const search = /\bSEARCH\b/.test(reply) ? true : /\bNO\b/.test(reply) ? false : null;
    if (search === null) return rules("unclear reply");
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, { search, at: Date.now() });
    return { search, by: "model" };
  } catch (err) {
    logger.warn("searchIntent.fallbackToRules", { error: err.message });
    return rules(err.message);
  }
}

// A follow-up ("Is the reviews good for this movie", "and his wife?") searched
// on its own words finds pages about something else. The same small model
// rewrites it into a search that names the subject, from the conversation.
const REWRITE_TIMEOUT_MS = 2500;
// Searches one message may need. The same limit is in searchController.
const MAX_QUERIES = 4;

const REWRITE_INSTRUCTIONS = `Rewrite the user's latest message as self-contained web search queries, using the conversation to fill in what it refers to: "it", "this movie", "he", "the price", "total", "reviews" and the like become the actual name being discussed (the film, person, team, product or place).

- If the latest message is already a clear search, or starts a new subject, don't mix in the earlier one.
- Leave out greetings, filler and the story around the question, but keep every condition that matters (budget, place, date, purpose).
- Never change or "correct" a name you don't recognise, and never add a name, number or year that nobody mentioned.
- Keep names, numbers, years and the user's language; fix text-speak ("2day" → "today").
- Turn relative times into real ones from today's date: "a year ago" is that month and year.
- Short and specific, like something typed into a search engine. No answer, no explanation, no quotes, no numbering.

Usually that is ONE query. Only when the message asks for different facts that one page wouldn't have, write one query for each, on its own line, the main one first, four at most. Leave no part out: "and who is the governor?" needs its own line. Example: "how much is a barrel of oil now, what was it a year ago and who leads OPEC", asked in May 2025, is
crude oil price May 2025
crude oil price May 2024
OPEC secretary general May 2025

Reply with the query lines only.`;
const rewriteCache = new Map();

/** The queries in a reply, one per line, four at most. */
function cleanQueries(reply) {
  const lines = String(reply || "").replace(/<think>[\s\S]*?<\/think>/g, "").split(/\r?\n/)
    .map((l) => l.trim().replace(/^(?:[-*•]|\d[.)])\s+/, "").replace(/^(search\s*)?quer(?:y|ies)\s*\d*\s*:\s*/i, "").replace(/^["'`“”]+|["'`“”]+$/g, "").trim())
    .filter((q) => q.length >= 2 && q.length <= 200);
  return [...new Set(lines)].slice(0, MAX_QUERIES);
}

// Who holds a post changes, and a model's memory of it is old: asked in the
// same breath as a rate ("... and who is the RBI governor?") it was left out
// of the searches, and the answer named the governor before.
const HOLDER_ASKED = /\bwho(?:'s|\s+is|\s+are)\s+(?:the\s+)?(?:current\s+|present\s+|new\s+|now\s+)?([^?.,;!\n]{3,60}?)(?=\s+(?:right\s+now|now|currently|today|and|as\s+of)\b|[?.,;!\n]|$)/gi;
const REFERS_BACK = /\b(?:its?|his|her|their|this|that|these|those|he|she|they)\b/i;
/** The searches, with one for a post asked about that none of them covers. */
function withHolders(queries, question, clock) {
  const out = [...queries];
  for (const m of String(question || "").matchAll(HOLDER_ASKED)) {
    const role = m[1].trim();
    const post = role.match(HOLDER_ROLE)?.[0].toLowerCase();
    if (!post || REFERS_BACK.test(role) || out.some((q) => q.toLowerCase().includes(post))) continue;
    if (out.length >= MAX_QUERIES) out.pop();
    out.push(withThisMonth(role, clock?.now || new Date(), clock?.timeZone));
  }
  return out;
}

// A first message typed as a chat, not as a search: long, or opening with
// filler. Searched word for word, "bro can u tell me which phone i should buy…"
// matched pages on the chat around the question.
const CHATTY_START = /^(?:hey|hi|hello|bro|dude|sir|please|pls|plz|can (?:you|u)|could (?:you|u)|i (?:want|need|am|have|was)|i'm|im|my|so|actually|do (?:you|u) know)\b/i;
const wordsIn = (q) => q.split(/\s+/).filter(Boolean).length;
// Several questions in one: "what is the repo rate and who is the governor?"
const QUESTION_WORDS = /\b(?:what|when|who|whom|which|where|why|how)\b/gi;
const asksSeveralThings = (q) => wordsIn(q) >= 8 && ((q.match(/\?/g) || []).length > 1 || (q.match(QUESTION_WORDS) || []).length > 1);
const readsAsChat = (q) => asksSeveralThings(q) || wordsIn(q) > 12 || (wordsIn(q) > 6 && CHATTY_START.test(q));

const MONTH_NAME = /^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/;

/**
 * Does the rewritten query stay with what was said? A small model sometimes
 * swaps the subject or adds a number nobody mentioned, and the search is then
 * about something else. `said` is the message and the turns it was given.
 */
function staysOnSubject(rewritten, said, now = new Date()) {
  const text = said.toLowerCase();
  const year = now.getFullYear();
  const numbers = rewritten.match(/\d{2,}/g) || [];
  if (numbers.some((n) => !text.replace(/(\d),(?=\d)/g, "$1").includes(n) && ![year - 1, year, year + 1].includes(Number(n)) && !/^\d+000$/.test(n))) return false;
  // Another script can't be compared by its words.
  if (/[^\p{Script=Latin}\P{L}]/u.test(rewritten + said)) return true;
  // The month and year are in every message's date: they don't make a subject.
  const terms = queryTerms(rewritten).filter((t) => !/^\d+$/.test(t) && !MONTH_NAME.test(t));
  return !terms.length || terms.some((t) => text.includes(t.slice(0, 4)));
}

// Without the rewriter, a long message is searched by its main words.
const mainWords = (q) => (wordsIn(q) > 25 ? queryTerms(q).slice(0, 18).join(" ") || q : q);

/**
 * The web search to run for `query`: a follow-up rewritten (by the model, or
 * the word rules when it is unavailable) to name what it is about. A first
 * message is searched as it is, unless it reads as chat (readsAsChat): then
 * the question in it is what gets searched.
 * Resolves to { query, by }: by is "model", "rules" or "as-is". A message
 * that needs several searches also has them all in `queries`.
 */
async function searchQueryForTurn({ query, history = [], clock } = {}) {
  const q = String(query || "").trim();
  const turns = (Array.isArray(history) ? history : []).filter((m) => (m?.role === "user" || m?.role === "assistant") && turnText(m));
  // A comparison is searched one thing at a time: a page that has both is
  // rare, and one with VetroAI in it finds nothing on the other side.
  const sides = comparedThings(q);
  if (sides.names.length && (sides.self || sides.names.length > 1)) {
    const each = sides.names.slice(0, sides.self ? 2 : 3).flatMap((n, _i, all) => (sides.self && all.length === 1 ? [n, `${n} features and pricing`] : [`${n} features and pricing`]));
    const queries = sides.self ? each : [sides.names.join(" vs "), ...(knownIn(q).length ? each : [])];
    return { query: queries[0], ...(queries.length > 1 ? { queries } : {}), by: "sides" };
  }
  const rules = mainWords(searchQueryFor(q, turns));
  if (!q || (!turns.some((m) => m.role === "user") && !readsAsChat(q))) return { query: rules, by: rules === q ? "as-is" : "rules" };

  const recent = turns.slice(-6).map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${turnText(m).slice(0, m.role === "user" ? 300 : 200)}`);
  const key = `${recent.join("\n")}\n${q.toLowerCase()}`;
  const hit = rewriteCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { ...hit.turn, by: "model", cached: true };

  // ── Try Perplexity Decider first ─────────────────────────────────────────
  try {
    const clockStr = clockLine(clock || {});
    const rewritten = await withTimeout(decider.rewriteQuery(q, recent, clockStr), REWRITE_TIMEOUT_MS);
    if (rewritten) {
      if (rewriteCache.size >= CACHE_MAX) rewriteCache.delete(rewriteCache.keys().next().value);
      rewriteCache.set(key, { turn: { query: rewritten }, at: Date.now() });
      logger.info("searchIntent.deciderRewrite", { original: q.slice(0, 80), rewritten: rewritten.slice(0, 80) });
      return { query: rewritten, by: "decider" };
    }
  } catch (err) {
    logger.warn("searchIntent.deciderRewriteFailed", { error: err.message });
  }

  // ── Fallback: Groq model ─────────────────────────────────────────────────
  try {
    const reply = await withTimeout(askModel([
      { role: "system", content: `${REWRITE_INSTRUCTIONS}\n\n${clockLine(clock || {})}` },
      { role: "user", content: `${recent.length ? `Conversation so far:\n${recent.join("\n")}\n\n` : ""}Latest message: ${q.slice(0, 1500)}${plainWords(q)}` },
    ], { maxTokens: 120 }), REWRITE_TIMEOUT_MS);
    const written = cleanQueries(reply);
    if (!written.length) return { query: rules, by: "rules", reason: "unclear reply" };
    // Today's date (not the time) is known too: "RBI repo rate 22 December 2026" was refused
    // for its "22", and with it the searches for the question's other parts.
    const said = `${recent.join("\n")}\n${q}\n${plainReading(q)}\n${describeClock(clock || {}).date}`;
    const kept = written.filter((one) => staysOnSubject(one, said, clock?.now));
    const queries = kept.length ? withHolders(kept, q, clock) : kept;
    const rewritten = queries[0];
    if (!rewritten) {
      logger.info("searchIntent.rewriteOffSubject", { original: q.slice(0, 80), rewritten: written.join(" | ").slice(0, 200) });
      return { query: rules, by: "rules", reason: "off subject" };
    }
    if (rewriteCache.size >= CACHE_MAX) rewriteCache.delete(rewriteCache.keys().next().value);
    const turn = { query: rewritten, ...(queries.length > 1 ? { queries } : {}) };
    rewriteCache.set(key, { turn, at: Date.now() });
    return { ...turn, by: "model" };
  } catch (err) {
    logger.warn("searchIntent.rewriteFallbackToRules", { error: err.message });
    return { query: rules, by: "rules", reason: err.message };
  }
}

module.exports = {
  decideSearch,
  isCodeRequest,
  isClearlyCurrent,
  searchQueryForTurn,
  DECIDE_TIMEOUT_MS,
  // Tests stand in for the model, and start from an empty cache.
  setModel: (fn) => { askModel = fn; },
  clearCache: () => { cache.clear(); rewriteCache.clear(); },
};
