// Which part of a web page goes to the model.
//
// A search used to hand over the first few thousand characters of each page.
// On most pages that is the menu, cookie notice and headline list, and the
// paragraph that answers the question sits further down, so the model saw
// little evidence and filled the gap from memory. This keeps the passages
// that mention what was asked (in the page's own order), within the same
// size, so the prompt grows no larger.

const STOPWORDS = new Set([
  "the", "and", "for", "are", "was", "were", "you", "your", "this", "that", "these", "those", "with",
  "from", "into", "about", "what", "when", "where", "which", "who", "whom", "why", "how", "can",
  "could", "should", "would", "will", "does", "did", "has", "have", "had", "its", "not", "but",
  "any", "all", "some", "more", "most", "than", "then", "there", "their", "they", "tell", "give",
  "show", "list", "please", "now", "current", "currently", "latest", "today", "much", "many",
  "is", "of", "in", "on", "at", "to", "a", "an", "or", "be", "it", "me", "my", "do",
]);

// Two-letter words that carry the meaning, however they are typed: without
// "ai", "ai wedding" matched every page about a wedding.
const SHORT_TERMS = new Set(["ai", "ev", "tv", "pc", "ar", "vr"]);

// Lines that are page furniture, not content.
const FURNITURE = /^(home|menu|search|share|subscribe|sign in|log ?in|sign up|register|advertisement|cookie|accept|privacy|terms|skip to|follow us|related|read more|trending|newsletter)\b/i;

/** The words of a query worth matching: lower-case, 3+ letters or any number. */
function queryTerms(query) {
  const words = String(query || "").normalize("NFKC").match(/[\p{L}\p{N}][\p{L}\p{N}.'-]*/gu) || [];
  const terms = new Set();
  for (const raw of words) {
    const trimmed = raw.replace(/^[.'-]+|[.'-]+$/g, "").replace(/'s$/i, "");
    const w = trimmed.toLowerCase();
    if (!w || STOPWORDS.has(w)) continue;
    // "CM", "PM", "UK": a short word in capitals is a name, not filler.
    if (/^\d/.test(w) || w.length >= 3 || SHORT_TERMS.has(w) || /^[A-Z]{2}$/.test(trimmed)) terms.add(w);
  }
  return [...terms];
}

/** The page cut into passages of at most ~500 characters. */
function passagesOf(text) {
  const out = [];
  const blocks = String(text || "").replace(/\r/g, "").split(/\n\s*\n|\n(?=\s*[-*•#])/);
  for (const block of blocks) {
    const clean = block.replace(/\s+/g, " ").trim();
    if (clean.length < 30 || FURNITURE.test(clean)) continue;
    if (clean.length <= 500) { out.push(clean); continue; }
    // Long paragraphs: sentence groups of about 400 characters.
    let chunk = "";
    for (const sentence of clean.match(/[^.!?]+(?:[.!?]+["')\]]*\s*|$)/g) || [clean]) {
      if (chunk && chunk.length + sentence.length > 450) { out.push(chunk.trim()); chunk = ""; }
      chunk += sentence;
    }
    if (chunk.trim().length >= 30) out.push(chunk.trim());
  }
  return out;
}

function score(passage, terms) {
  const p = passage.toLowerCase();
  let distinct = 0;
  let hits = 0;
  for (const t of terms) {
    const n = p.split(t).length - 1;
    if (n > 0) { distinct++; hits += Math.min(n, 4); }
  }
  if (!distinct) return 0;
  // Facts are mostly numbers and dates: a passage with them is preferred.
  return distinct * 3 + hits + (/\d/.test(passage) ? 1 : 0);
}

/**
 * Up to `maxChars` of `text`: the passages that best match `query`, in the
 * page's order, joined with " … ". With no match at all, the page's start.
 */
function relevantPassages(text, query, maxChars = 3000) {
  const body = String(text || "");
  if (body.length <= maxChars) return body.trim();
  const terms = queryTerms(query);
  const passages = passagesOf(body);
  if (!terms.length || !passages.length) return body.slice(0, maxChars).trim();

  const ranked = passages
    .map((text, index) => ({ text, index, score: score(text, terms) }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  if (!ranked.length) return body.slice(0, maxChars).trim();

  const chosen = [];
  let used = 0;
  for (const p of ranked) {
    if (used + p.text.length + 3 > maxChars) continue;
    chosen.push(p);
    used += p.text.length + 3;
    if (used >= maxChars * 0.95) break;
  }
  // Few matches: the paragraphs around them give the context they need.
  const picked = new Set(chosen.map((p) => p.index));
  for (const p of [...chosen]) {
    for (const index of [p.index - 1, p.index + 1]) {
      const text = passages[index];
      if (!text || picked.has(index) || used + text.length + 3 > maxChars) continue;
      chosen.push({ text, index });
      picked.add(index);
      used += text.length + 3;
    }
  }
  // Passages next to each other in the page are joined as one.
  const ordered = chosen.sort((a, b) => a.index - b.index);
  return ordered.map((p, i) => (i && ordered[i - 1].index !== p.index - 1 ? " … " : i ? " " : "") + p.text).join("");
}

module.exports = { relevantPassages, queryTerms, passagesOf };
