// How a turn's web search is aimed and how its results are used.
//
// "who is the cm of tn" then "then cm of tn in 2025 ?" went wrong twice:
//   - the follow-up was searched on its own, without the question it follows;
//   - the results were all about the May 2026 swearing-in, and the model,
//     told to answer from them, said the sources "do not name" the 2025 CM
//     instead of saying what it knows.
// It also copied the picture gallery the app had added to an earlier reply,
// filling it with web-page links that showed up as blank pictures.
//
// frontend/src/lib/searchGrounding.js carries the same rules for browser
// models; keep the two in step.

const GROUNDING_RULE = "Answer exactly what was asked, first. Give one accurate, complete, confident answer, cross-checked with what you reliably know. Leave out results about a different person, place or event. For settled facts (history, science, definitions), where a result contradicts the established record, use the correct facts and never repeat its mistakes. For anything that changes (an office, a price, a score, a ranking or a release), your memory is out of date: what most sources say wins, and the answer says when ('as of <date>'). When the results are thin or partial, complete the answer from your own knowledge with settled facts only (past lists; reference data such as climate averages and history). Never guess a current figure, date, name, price or quote the results don't give. Give what is known, then name the detail you couldn't confirm; never reply only that the sources don't say. If the exact thing isn't there, give the closest useful thing that is. A published estimate (a net worth) is given as an estimate, not refused. Never write about \"the search results\": just answer. Cite a source only for what it says. Prefer an official site or established outlet over a blog. No notes on source quality and no telling the user to verify elsewhere. Never write image galleries or visual_gallery blocks yourself: the app adds real pictures on its own.";

// How an answer from search results is laid out: by what was asked, the way
// the other assistants do (owner's request). "Prose only" packed eight pairs of
// earbuds with their prices into paragraphs; before that, news came as a
// "Phase 1 / Phase 2" timeline card and metric tiles around a few lines.
const SEARCH_ANSWER_STYLE = "Lay the answer out to fit what was asked, so it can be read at a glance. Open with the direct answer in one or two sentences: no \"Okay\", \"Oh\" or \"Honestly\", no slang, and no talk about looking things up. Then the shape that fits: (1) One fact: that sentence, and the one detail that helps. (2) Best, top, recommended, places, options, codes: a list of 4 to 8, each with its **name** first, then why in one line with the price, area or rating when known; products with prices or specs go in a table instead (name, price, good for). Then one line saying which to pick and for whom. (3) A person, place, company or thing: a short paragraph on who or what it is, then the key facts as bullets with **bold labels**. (4) How to: numbered steps, one action each, the likeliest fix first. (5) News and events: short paragraphs on what happened, when and why it matters; a ## heading only for separate stories or a long answer with distinct parts. (6) Reviews: what people like, what they don't, and your verdict. Mix them when the question has several parts. Keep paragraphs to two or three sentences and never put a list inside a sentence. Cite each claim inline with its number only, like [1]. Use no JSON visual blocks (no timeline, metrics, comparison cards or collapsible) and no chart, unless the user asked for a timeline, chart or comparison, or the results give several real numbers that a chart makes clearly easier to read. Never label events \"Phase 1\", \"Phase 2\". End when the answer is complete: no summary heading and no closing offer.";
// The same, in a line, for Groq's tight prompt (its request cap leaves room
// for little more).
const SEARCH_ANSWER_STYLE_SHORT = "Direct answer first, cited inline. Options: a list, **name** first; priced products: a table; how to: steps; news: prose, no timeline or metric cards.";

// Said with every set of search results: a follow-up is read in the
// conversation, and results about something else are left out.
const FOLLOW_UP_NOTE = "This message continues the conversation above: read it in that context — \"it\", \"this movie\", \"he\", \"total\" and the like refer to what was just being discussed. If these results are about a different subject (another film, person or product with a similar name), ignore them and answer about the subject of the conversation from the earlier replies and what you know, saying that live results weren't found for it.";

// Short messages that lean on the one before: "then in 2025?", "what about
// him", "and the price?", "is the reviews good for this movie", "Total".
// "Ramayana collection till now" → "Total" → "Is the reviews good for this
// movie" was searched on its own and answered with reviews of another film:
// "this movie" wasn't on the list, and the message before it ("Total") was a
// follow-up too, so adding just that one didn't name the film either.
const FOLLOW_UP_START = /^\s*(then|and|also|so|but|or|what about|how about|same (for|in|with)|(in|for|before|after) \d{4}|(is|was|are|were|does|did|do|has|have|can|will) (it|this|that|they|these|those|he|she)\b)/i;
const LEANS_ON_CONTEXT = /\b(he|she|they|him|her|them|his|hers|its|it|their|theirs|this|that|these|those|there|the same|then|that one|this one|same one)\b/i;
// How many earlier questions to look back through for the one that names the topic.
const ANCHOR_LOOKBACK = 4;

/** Does `question` lean on an earlier message for its subject? */
function leansOnContext(question) {
  const q = String(question || "").trim();
  const words = q.split(/\s+/).filter(Boolean);
  if (!q || words.length > 12) return false;
  // One bare word ("Total", "cast?", "reviews") only makes sense in context.
  if (words.length === 1 && !/\d/.test(q)) return true;
  return FOLLOW_UP_START.test(q) || LEANS_ON_CONTEXT.test(q);
}

/** The query to search for `question`, with the earlier question that names its topic when it is a follow-up. */
function searchQueryFor(question, history = []) {
  const q = String(question || "").trim();
  if (!leansOnContext(q)) return q;
  const asked = [...(Array.isArray(history) ? history : [])].reverse().filter((m) =>
    m && m.role === "user" && typeof m.content === "string" && m.content.trim() && m.content.trim() !== q);
  if (!asked.length) return q;
  // Back past earlier follow-ups ("Total") to the question that named the topic.
  const anchor = asked.slice(0, ANCHOR_LOOKBACK).find((m) => !leansOnContext(m.content)) || asked[0];
  return `${anchor.content.trim().replace(/\s+/g, " ").slice(0, 200)} — ${q}`;
}

// Local words a search engine "corrects" into something else: "biggest mahal
// in Salem" came back as the biggest mall. In India a mahal is usually a
// marriage hall (Kalyana Mahal), so the search says so, unless the message
// is plainly about a palace.
const MAHAL = /\bmahals?\b/i;
const PALACE = /\b(taj|palace|palaces|fort|king|queen|maharaja|nawab|mughal|history|historic|heritage|built|architecture|monument)\b/i;
function withLocalTerms(query) {
  const q = String(query || "");
  if (!MAHAL.test(q) || PALACE.test(q) || /marriage|wedding|kalyana|function hall/i.test(q)) return q;
  return `${q} marriage hall (kalyana mahal)`;
}

// The ```json {"type": "visual_gallery", …} ``` blocks the app appends to replies.
const GALLERY_BLOCK = /```json[^\n]*\n(?:(?!```)[\s\S])*?"type"\s*:\s*"visual_gallery"(?:(?!```)[\s\S])*```\n?/g;

/** `text` without its picture galleries, so a model never sees one to copy. */
function stripGalleryBlocks(text) {
  return typeof text === "string" ? text.replace(GALLERY_BLOCK, "").trim() : text;
}

module.exports = { withLocalTerms, GROUNDING_RULE, SEARCH_ANSWER_STYLE, SEARCH_ANSWER_STYLE_SHORT, FOLLOW_UP_NOTE, leansOnContext, searchQueryFor, stripGalleryBlocks };
