// Response cache: a question asked before, with the same meaning, gets the
// answer already written instead of a new model call.
//
// FRESHNESS FIRST (the owner's rule: a wrong or out-of-date answer makes the
// app useless). So this cache is deliberately narrow:
//   - Only timeless questions: never one that searched the web, used live
//     plugin data, mentions time ("today", "latest", "2026", prices, news,
//     scores, weather…), or reads the clock. AIOrchestrator also skips it
//     for anything personal or in a conversation (see isEligibleRequest).
//   - Only answers that read as timeless: none with citations, "as of",
//     "currently", "latest", or a model saying its knowledge is dated.
//   - Entries expire after RESPONSE_CACHE_TTL_HOURS (72h by default).
//   - Matching is strict. Two questions match when they have the same key
//     words (stop words such as "what is", "can you explain" removed; numbers,
//     negations and every content word kept):
//       1. same key words in the same order → match (no model call), or
//       2. same key words in another order → match only if their meaning is
//          also near-identical (Gemini embeddings, cosine ≥ 0.95).
//     "capital of australia" never matches "capital of austria" (different
//     key word), "is coffee good" never matches "is coffee bad".
//
// In memory, per server process (one Render instance): a redeploy empties it.

const crypto = require("crypto");
const { config } = require("../config/env");
const logger = require("../utils/logger");

const MAX_ENTRIES = 5000;
const SIMILARITY_MIN = 0.95;
const EMBED_TIMEOUT_MS = 2500;
const MIN_QUERY_CHARS = 4;
const MAX_QUERY_CHARS = 300;
const MIN_ANSWER_CHARS = 2;
const MAX_ANSWER_CHARS = 20000;

const ttlMs = () => Math.max(1, Number(config.responseCacheTtlHours) || 72) * 3600 * 1000;

// ─── what may be cached ──────────────────────────────────────────────────────

// Anything about now, the news, money or a changing state of the world.
const TIME_SENSITIVE = /\b(?:today|tonight|tomorrow|yesterday|now|right now|currently|current|latest|recent|recently|new|newest|upcoming|this (?:week|month|year|season)|next (?:week|month|year)|last (?:week|month|year|night)|20\d\d|19\d\d|live|news|update|updates|price|prices|cost|rate|rates|stock|stocks|share price|market|crypto|bitcoin|weather|forecast|temperature|score|scores|match|result|results|election|elected|winner|won|ranking|rank|top \d+|best|cheapest|release|released|launch|launched|version|ceo|president|prime minister|minister|chief minister|governor|holder|record|trending|viral|population|salary|exchange|deadline|schedule|timing|timings|open|opening|near me|nearby|available|availability|status|still|anymore|yet)\b/i;

const CREATIVE = /\b(?:write|compose|create|generate|make|draft|invent|imagine|suggest|recommend|poem|story|joke|riddle|quote|lyrics|song|names?|ideas?|caption|slogan|tagline|random|surprise|another|different|again)\b/i;

// An answer that shows it depends on time or on sources.
const TIMEBOUND_ANSWER = /\[\d+\]|\bsources?:|\bas of\b|\bcurrently\b|\bat the moment\b|\blatest\b|\brecent(?:ly)?\b|\bthis year\b|\bmy (?:knowledge|training)\b|\bcut-?off\b|\breal-?time\b|\bup-to-date\b|\bvisual_gallery\b|```run_code/i;

/** May this question's answer be reused for someone else, later? */
function isCacheableQuestion(query) {
  const q = String(query || "").trim();
  if (q.length < MIN_QUERY_CHARS || q.length > MAX_QUERY_CHARS) return false;
  if (TIME_SENSITIVE.test(q)) return false;
  // Pasted text, code or a link is someone's own material, not a common question.
  if (/https?:\/\/|```|\n/.test(q)) return false;
  // Something to be made (a poem, a joke, a name idea) should be new each time.
  if (CREATIVE.test(q)) return false;
  return keyTerms(q).length > 0;
}

/** Does this answer read as timeless? */
function isCacheableAnswer(text) {
  const a = String(text || "").trim();
  if (a.length < MIN_ANSWER_CHARS || a.length > MAX_ANSWER_CHARS) return false;
  return !TIMEBOUND_ANSWER.test(a);
}

// ─── matching ────────────────────────────────────────────────────────────────

// Words that change how a question is asked, not what it asks. Kept OUT of
// this list on purpose, because they change the answer: negations ("not",
// "no", "never", "without"); question words ("who" vs "when" invented the
// telephone); tense ("was", "will"); amount ("more", "most", "less"); and
// style ("briefly", "simple", "detail", a language name).
const STOP = new Set(`a an the is are be been being am do does of in on at to for from by with about as and or but if then so
what whats what's
i me my we our you your u ur it its this that these those there here
can could would shall should may might must please pls plz kindly
tell explain describe define definition meaning mean means give show say
know want need like just really also some any
let lets let's help understand
question answer`.split(/\s+/));

const CONTRACTIONS = [
  [/\bwhat's\b/g, "what is"], [/\bwho's\b/g, "who is"], [/\bit's\b/g, "it is"], [/\bthat's\b/g, "that is"],
  [/\bisn't\b/g, "is not"], [/\baren't\b/g, "are not"], [/\bdoesn't\b/g, "does not"], [/\bdon't\b/g, "do not"],
  [/\bdidn't\b/g, "did not"], [/\bcan't\b/g, "can not"], [/\bwon't\b/g, "will not"], [/\bshouldn't\b/g, "should not"],
];

// Light stemming, so "planets" = "planet" and "works" = "work"; nothing that
// could merge two different words.
function stem(word) {
  if (/^\d/.test(word) || word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("es") && /(?:ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us") && !word.endsWith("is")) return word.slice(0, -1);
  return word;
}

/** The words that carry the question's meaning, in order. */
function keyTerms(query) {
  let q = String(query || "").toLowerCase().replace(/[’`]/g, "'");
  for (const [rx, to] of CONTRACTIONS) q = q.replace(rx, to);
  return q
    .replace(/[^\p{L}\p{N}\s'+#.-]/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^['.-]+|['.-]+$/g, ""))
    .filter((w) => w && !STOP.has(w))
    .map(stem);
}

const hash = (s) => crypto.createHash("sha1").update(s).digest("hex");

// ─── embeddings (Gemini) ─────────────────────────────────────────────────────

let embedder = defaultEmbedder;

async function defaultEmbedder(text) {
  const key = String(config.geminiApiKey || "").trim();
  if (!key) return null;
  // Not a streamed chat reply: a short total limit is right here, and on a
  // timeout the cache is simply skipped.
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ content: { parts: [{ text }] }, taskType: "SEMANTIC_SIMILARITY", outputDimensionality: 768 }),
    signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`embedding ${res.status}`);
  const data = await res.json();
  return Array.isArray(data?.embedding?.values) ? data.embedding.values : null;
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

async function embeddingOf(entryOrText) {
  if (typeof entryOrText !== "string") {
    if (!entryOrText.embedding) entryOrText.embedding = await embedder(entryOrText.query);
    return entryOrText.embedding;
  }
  return embedder(entryOrText);
}

// ─── the store ───────────────────────────────────────────────────────────────

// exact: "bucket|ordered key words" → entry. bySet: "bucket|sorted key words" → Set of entries.
const exact = new Map();
const bySet = new Map();
const stats = { hits: 0, semanticHits: 0, misses: 0, stores: 0 };

const keysFor = (bucket, query) => {
  const terms = keyTerms(query);
  return { exactKey: hash(`${bucket}|${terms.join(" ")}`), setKey: hash(`${bucket}|${[...terms].sort().join(" ")}`) };
};

function remove(entry) {
  exact.delete(entry.exactKey);
  const set = bySet.get(entry.setKey);
  if (set) { set.delete(entry); if (!set.size) bySet.delete(entry.setKey); }
}

const fresh = (entry) => Date.now() - entry.storedAt < ttlMs();

/**
 * The cached answer for this question, or null.
 * @param {string} query
 * @param {string} bucket  what else shapes the answer (mode, effort): only
 *   questions in the same bucket can match.
 * @returns {Promise<{ answer: string, answeredBy: string, how: "exact"|"semantic" } | null>}
 */
async function lookup(query, bucket) {
  if (!config.responseCache || !isCacheableQuestion(query)) return null;
  const { exactKey, setKey } = keysFor(bucket, query);

  const hit = exact.get(exactKey);
  if (hit && fresh(hit)) {
    // Most recently used goes to the back, so the oldest unused is evicted first.
    exact.delete(exactKey); exact.set(exactKey, hit);
    stats.hits++;
    return { answer: hit.answer, answeredBy: hit.answeredBy, how: "exact" };
  }
  if (hit) remove(hit);

  const candidates = [...(bySet.get(setKey) || [])].filter((e) => {
    if (fresh(e)) return true;
    remove(e);
    return false;
  });
  if (candidates.length) {
    try {
      const mine = await embeddingOf(query);
      if (mine) {
        for (const entry of candidates) {
          const theirs = await embeddingOf(entry);
          if (cosine(mine, theirs) >= SIMILARITY_MIN) {
            stats.hits++; stats.semanticHits++;
            return { answer: entry.answer, answeredBy: entry.answeredBy, how: "semantic" };
          }
        }
      }
    } catch (err) {
      logger.warn("responseCache.embedFailed", { error: err.message });
    }
  }
  stats.misses++;
  return null;
}

/** Keep this answer for the same question later, if it is safe to reuse. */
function store(query, bucket, answer, answeredBy) {
  if (!config.responseCache || !isCacheableQuestion(query) || !isCacheableAnswer(answer)) return false;
  const { exactKey, setKey } = keysFor(bucket, query);
  const old = exact.get(exactKey);
  if (old) remove(old);
  const entry = { query: String(query).trim(), answer: String(answer), answeredBy, storedAt: Date.now(), exactKey, setKey, embedding: null };
  exact.set(exactKey, entry);
  if (!bySet.has(setKey)) bySet.set(setKey, new Set());
  bySet.get(setKey).add(entry);
  while (exact.size > MAX_ENTRIES) remove(exact.values().next().value);
  stats.stores++;
  return true;
}

module.exports = {
  lookup,
  store,
  isCacheableQuestion,
  isCacheableAnswer,
  keyTerms,
  stats: () => ({ ...stats, entries: exact.size }),
  // Tests: empty the cache and swap the embedding model.
  clear: () => { exact.clear(); bySet.clear(); Object.keys(stats).forEach((k) => { stats[k] = 0; }); },
  setEmbedder: (fn) => { embedder = fn || defaultEmbedder; },
};
