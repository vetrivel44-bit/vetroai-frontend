// When a search finds little: look again in other words, before giving up.
//
// "Genji hema latha case" was answered "I couldn't find any trusted sources",
// while every newspaper was writing about it: as "Hemalatha", from "Gingee".
// People type names by ear, in two halves, or in their own language's words.
// So a thin search is done again with the names spelt other ways, and when
// one of those finds a report, that report's own headline is searched too.

const { config } = require("../config/env");
const logger = require("../utils/logger");
const airouter = require("../providers/airouterAdapter");
const { queryTerms } = require("./searchPassages");
const { wordMatch } = require("./searchRelevance");
const { isCourtCase } = require("./sourceTrust");

const ENOUGH = 3;
const MAX_OTHER = 5;
const ASK_TIMEOUT_MS = 3500;

// Words that say what kind of thing is meant, not its name.
const KIND = /^(?:best|top|good|cheap|new|old|under|over|near|free|how|make|buy|case|murder|death|missing|news|issue|scam|accident|incident|protest|arrest|verdict|police|court|girl|boy|child|woman|man|student|movie|film|song|actor|actress|serial|show|temple|hospital|school|college|company|india|indian|today|update|updates|details|latest|review|price|story|photo|video|january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)$/;

// "what happened", "tell about" and the like in Tamil and Hindi typed in
// English letters: no newspaper has them, and they were searched as names.
const SPOKEN = /^(?:enna|ennachu|ennaachu|aachu|aachi|achu|aagudhu|nadandhuchu|nadanthathu|nadandhadhu|nadakudhu|pathi|pathii|paththi|patri|sollu|solu|solunga|sollunga|solla|sollen|sollungal|iruku|irukku|irukka|irukku?dhu|ippo|ipo|ippa|ippodhu|yaaru|yaru|yaar|eppo|epo|eppa|enga|epdi|epadi|eppadi|theriyuma|therima|theriyumaa|konjam|vera|innum|kya|hua|hui|hai|hain|batao|bataiye|bataye|kaun|kab|kaise|kahan|kyun|kyu|bhai|yaar|matlab|abhi|bare|baare|bro|dude|pls|plz|please)$/i;
/** The words worth searching, when enough of them are left. */
function searchWords(query) {
  const q = String(query || "").trim();
  const kept = q.split(/\s+/).filter((w) => !SPOKEN.test(w.replace(/[^\p{L}]/gu, "")));
  return kept.length >= 2 && kept.length < q.split(/\s+/).length ? kept.join(" ").replace(/[\s,?!.]+$/, "") : q;
}

/** Names typed in two halves, put together: "Genji hema latha case" gives "genji hemalatha case", "hemalatha case". */
function joinedNames(query) {
  if (/[^\p{Script=Latin}\P{L}]/u.test(String(query))) return [];
  const words = queryTerms(query).filter((w) => !/^\d+$/.test(w));
  if (words.length < 2 || words.length > 6) return [];
  const names = words.filter((w) => !KIND.test(w));
  const kinds = words.filter((w) => KIND.test(w));
  const out = [];
  for (let i = names.length - 2; i >= 0; i--) {
    if (names[i].length + names[i + 1].length > 14 || /[^a-z]/.test(names[i] + names[i + 1])) continue;
    const joined = names[i] + names[i + 1];
    const rest = [...names.slice(0, i), joined, ...names.slice(i + 2)];
    out.push([...rest, ...kinds].join(" "));
    if (rest.length > 1) out.push([joined, ...kinds].join(" "));
  }
  return [...new Set(out)].slice(0, 4);
}

const PROMPT = (query) => `A news and web search for the words below found little or nothing. People type names by ear: a town or a person's name may be misspelt ("Genji" for the town Gingee, "Tanjore" for Thanjavur), split in two, or known by another name. Most of these people are in India.

Words: ${query}

Write 4 other searches for the same thing, one per line, the likeliest first:
- the spelling newspapers use for the place and for each person, with split names joined
- one in the script of that region's language (Tamil, Hindi, Telugu, ...), when it is a local matter
- one shorter, with only the main name and what happened
Keep the subject: never add an event, a year or a person that isn't in the words. Lines only, no numbering, nothing else.`;

/** Asks a quick model. Tests replace it. */
let askModel = async (prompt) => {
  if (!config.airouterApiKey) throw new Error("no AI Router key");
  const model = config.airouterVoiceModel || (config.airouterAutoModels || [])[0];
  return airouter.complete([{ role: "user", content: prompt }], { temperature: 0.2, maxTokens: 200, timeoutMs: ASK_TIMEOUT_MS, model });
};

const plain = (q) => String(q).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** Other searches for the same thing, likeliest first; never `query` itself. */
async function otherSearches(query) {
  const joined = joinedNames(query);
  const written = await askModel(PROMPT(String(query).slice(0, 200))).then((reply) => String(reply || "").split(/\r?\n/)
    .map((l) => l.trim().replace(/^(?:[-*•]|\d[.)])\s*/, "").replace(/^["'`“”]+|["'`“”]+$/g, "").trim())
    .filter((l) => l.length >= 3 && l.length <= 120 && !/:$/.test(l))).catch((err) => {
    logger.warn("searchAgain.model", { error: err.message });
    return [];
  });
  const seen = new Set([plain(query)]);
  // The model's likeliest first, then the joined names, which need no model.
  return [...written.slice(0, 3), ...joined.slice(0, 2), ...written.slice(3)].filter((q) => plain(q) && !seen.has(plain(q)) && seen.add(plain(q))).slice(0, MAX_OTHER);
}

// A court case, a crime, an accident: one event, with these people in it.
const EVENT = /\b(?:murder\w*|missing|scam|accident|incident|arrest\w*|verdict|suicide|death|protest|attack)\b/i;
const isEvent = (query) => (EVENT.test(String(query || "")) || isCourtCase(query)) && !/[^\p{Script=Latin}\P{L}]/u.test(String(query));

/** Does this page have every name the question gives? */
function hasTheNames(result, query) {
  const names = queryTerms(query).filter((w) => !KIND.test(w) && !EVENT.test(w) && !/^\d+$/.test(w));
  return !names.length || wordMatch(result, names.join(" ")) === 1;
}

/** Did the search find too little: few pages, or none naming most of what was asked? */
function foundLittle(results, query) {
  if ((results || []).length < ENOUGH) return true;
  // The whole web has a dozen people called Hema Latha: twelve pages, and not
  // one of them about the case in Gingee.
  if (isEvent(query) && !results.some((r) => hasTheNames(r, query))) return true;
  const all = { title: results.map((r) => `${r.title || ""} ${r.content || r.snippet || r.description || ""}`).join(" ") };
  const match = wordMatch(all, query);
  return match !== null && match < 0.6;
}

/** A search in Tamil or Hindi also brings home pages of anything: a page has to have half of its words. */
function sameScript(query, text) {
  if (!/[^\p{Script=Latin}\P{L}]/u.test(query)) return true;
  const words = query.split(/\s+/).filter((w) => /[^\p{Script=Latin}\P{L}]/u.test(w) && w.length >= 3);
  return !words.length || words.filter((w) => text.includes(w.slice(0, 5))).length * 2 >= words.length;
}

/** A headline as a search: without its newspaper, and not too long. */
const headline = (r) => String(r?.title || "").replace(/\s+[-|–]\s+[^-|–]*$/, "").replace(/[^\p{L}\p{M}\p{N}\s'-]+/gu, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 9).join(" ");

/**
 * Searches again in other words. `run(query)` resolves to a list of results.
 * `others` may be a promise already asked for. Resolves to { results, as }:
 * `as` is the searches that found something. Never longer than `timeoutMs`.
 */
async function searchAgain(query, run, { others, timeoutMs = 6000 } = {}) {
  const until = Date.now() + timeoutMs;
  const inTime = (work, empty) => {
    let timer;
    return Promise.race([Promise.resolve(work).catch(() => empty), new Promise((resolve) => { timer = setTimeout(() => resolve(empty), Math.max(0, until - Date.now())); })]).finally(() => clearTimeout(timer));
  };
  const queries = await inTime(others || otherSearches(query), joinedNames(query));
  // A joined name has to be on the page itself: its first half alone isn't it.
  const given = new Set(queryTerms(query));
  const joined = new Set(joinedNames(query).flatMap((q) => q.split(" ")).filter((w) => !given.has(w)));
  const names = (q) => q.toLowerCase().split(/\s+/).filter((w) => joined.has(w));
  const lists = await Promise.all(queries.map(async (q) => (await inTime(run(q), []))
    .filter((r) => {
      const text = `${r.title || ""} ${r.content || r.snippet || r.description || ""}`.toLowerCase();
      return names(q).every((w) => text.includes(w)) && sameScript(q, text);
    })));
  const as = queries.filter((_q, i) => lists[i].length);
  // One report found by three of the searches is still one.
  const once = (list) => { const seen = new Set(); return list.filter((r) => r?.url && !seen.has(r.url) && seen.add(r.url)); };
  let results = once(lists.flat());
  // One or two reports are a lead: their headline names it the way the others do.
  if (results.length && results.length < ENOUGH && until - Date.now() > 1000) {
    const more = await inTime(run(headline(results[0])), []);
    results = once([...results, ...more]);
  }
  logger.info("searchAgain", { query: String(query).slice(0, 80), tried: queries.length, found: results.length });
  return { results, as };
}

const triedNote = (as) => (as?.length
  ? `**Also searched as**: ${as.map((q) => `"${q}"`).join(", ")}, because names are often spelt several ways. If these pages are about what the user most likely meant, that is the answer: tell it in full, with the spelling the reports use. Don't say that their spelling was wrong, or that little was found. Leave out pages about another person or place of the same name.`
  : "");

// Said when nothing at all was found. "I couldn't find any trusted-source
// coverage … I can't confirm" reads like a refusal and helps nobody.
const NOTHING_FOUND = "No page about this was found, also with other spellings. Write no [1]-style citation numbers. If it can be answered from general knowledge (how to do or fix something, tips, an explanation, what a well-known place, person or thing is known for), answer it fully and well from what you know, in the layout that fits, and say nothing about searching; only a current price, score, date or office is left out. If it is about a particular person, place, case or thing you don't know: don't state a number, date, price or name as a fact for it, and say in one short, friendly sentence that you didn't find it under this name. If you know anything settled about it, or about a well-known person, place or case with a very similar name, tell that first, and say it is that one. Then ask one question that would find it: the place, the full name, or roughly when it happened. Never use the words \"trusted source\", \"verified\", \"search results\", \"official or established outlet\" or \"can't confirm\", and don't list reasons why it wasn't found.";

module.exports = { searchWords, joinedNames, otherSearches, foundLittle, isEvent, hasTheNames, searchAgain, triedNote, NOTHING_FOUND, setAskModel: (fn) => { const before = askModel; askModel = fn; return before; } };
