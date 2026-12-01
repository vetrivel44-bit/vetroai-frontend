// How long the user wants the answer: "keep it short", "medium length",
// "explain in detail", "in 200 words", "2 pages". Claude follows a length
// the user asks for and otherwise sizes the answer to the question; VetroAI's
// models wrote the same length whatever was asked (and a document request
// was always written at full length). The wish found here goes with the
// request as an instruction the model has to follow.

const SHORT = /\b(in short|in brief|briefly|be brief|keep (?:it|this|the (?:answers?|content|notes?|reply|document|explanation)) (?:short|brief|crisp|concise|small)|(?:make|write) (?:it|them|the (?:answers?|content|notes?)) (?:short|brief|concise)|(?:should|must) be (?:short|brief|concise|small)|short (?:and (?:simple|sweet|crisp)|answers?|reply|version|explanation|summary|content|ones?)|brief (?:answers?|explanation|summary|overview|version)|concise(?:ly)?|quick (?:answer|summary|overview|recap)|tl;?dr|one[- ]liners?|just the (?:answer|gist|key points)|not (?:too )?(?:long|lengthy|detailed)|don'?t (?:make it|be) (?:too )?(?:long|lengthy))\b/i;
const MEDIUM = /\b(?:medium|moderate)(?:\s*-\s*|\s+)(?:length|sized?|long|level|detail(?:ed)?|answers?|content|notes?|version)\b|\b(?:be|keep (?:it|the \w+)|should be|make it|in|of|at) (?:a )?(?:medium|moderate)(?: length| size| detail)?\b|\bnot too (?:long|short),? (?:and |or )?not too (?:long|short)\b|\bneither too (?:long|short) nor too (?:long|short)\b|\b(?:reasonable|average|normal|balanced) (?:length|size|detail)\b/i;
const LONG = /\b(in detail|in[- ]depth|detailed|elaborate(?:ly)?|elaborated|comprehensive(?:ly)?|thorough(?:ly)?|exhaustive(?:ly)?|lengthy|long (?:answers?|essay|explanation|version|notes?|content|reply)|(?:make|keep|write) (?:it|them) (?:long|longer|detailed)|(?:should|must) be (?:long|detailed|elaborate)|explain (?:fully|completely|everything)|full (?:answers?|explanation|details?)|as (?:long|detailed) as possible|(?:with|in) (?:full|complete) (?:detail|depth))\b/i;
// "in 200 words", "within 2 pages", "5 points", "10 lines" (never an exam's "(5 marks)").
const COUNT = /\b(?:in|within|about|around|approx(?:imately)?\.?|exactly|max(?:imum)?|at most|under|up to|of|only|just)?\s*(\d{1,4})\s*(?:-|to)?\s*(\d{1,4})?\s*(words?|lines?|sentences?|points?|bullet points?|bullets?|paragraphs?|pages?)\b/i;

/**
 * The length asked for: { level: "short" | "medium" | "long" } and, when a
 * number was given, { count, unit } (e.g. 200 "words"). Null when the user
 * didn't say, and the answer is sized to the question.
 */
export function lengthWish(text = "") {
  const value = String(text || "").replace(/\(\s*\d+\s*marks?\s*\)/gi, " ");
  const count = value.match(COUNT);
  const wish = {};
  if (count) {
    const low = Number(count[1]);
    const high = count[2] ? Number(count[2]) : low;
    const unit = count[3].toLowerCase().replace(/^bullet points?$|^bullets?$/, "points").replace(/s?$/, "s");
    wish.count = high > low ? `${low}–${high}` : String(low);
    wish.unit = unit;
    const n = high;
    wish.level = unit === "pages" ? (n <= 1 ? "short" : n <= 4 ? "medium" : "long")
      : unit === "words" ? (n <= 150 ? "short" : n <= 600 ? "medium" : "long")
        : n <= 5 ? "short" : n <= 12 ? "medium" : "long";
  }
  // The most specific word wins: "not too long, not too short" is medium,
  // "short but detailed" leans short.
  if (MEDIUM.test(value)) wish.level = wish.level || "medium";
  else if (SHORT.test(value)) wish.level = wish.level || "short";
  else if (LONG.test(value)) wish.level = wish.level || "long";
  return wish.level ? wish : null;
}

const CHAT = {
  short: "SHORT: answer in a few sentences — about 40 to 120 words, at most a short list of 3 to 5 points. The direct answer first, then only what is essential. No headings, no introduction, no summary, no 'let me know if…'.",
  medium: "MEDIUM: a complete but compact answer — about 200 to 400 words: a few short paragraphs, or a short list with a sentence each, and one example if it helps. A heading only if there are clearly separate parts. Cover the main points; leave out side topics and long background.",
  long: "LONG / DETAILED: a thorough answer — usually 700 words or more: ## sections, the reasoning behind each point, worked examples, edge cases, and a figure or table where it helps. Complete, not padded: no repetition and no filler.",
};

const DOCUMENT = {
  short: "SHORT DOCUMENT: keep it concise — every question still answered, but each in its essentials: a precise definition or statement, the key formula and result, or 3 to 5 points; numericals with only the necessary steps. Usually 1 to 3 pages in all. Keep only the figures a question explicitly asks for, and keep the cover and index brief.",
  medium: "MEDIUM DOCUMENT: each answer about half a page — the main explanation, the key formula or derivation steps, one example, and the figures a question asks for or clearly needs. Moderate overall length; no long background or side topics.",
  long: "LONG / DETAILED DOCUMENT: full answers — sub-headings, complete derivations, worked examples, the figures and tables that help, and the reasoning behind each step. Thorough, but never padded.",
};

/**
 * The instruction for the asked length, or "" when none was asked. In a
 * document the asked length overrides the marks-based depth, but every
 * question is still answered.
 */
export function lengthInstruction(wish, { document = false } = {}) {
  if (!wish?.level) return "";
  const exact = wish.count
    ? ` The user asked for ${wish.count} ${wish.unit}${document && wish.unit !== "pages" ? " per answer, unless they clearly meant the whole document" : ""}: keep to that${wish.unit === "words" ? " (within about 10%)" : " exactly"}; it overrides the guide below.`
    : "";
  return [
    "[ANSWER LENGTH — THE USER ASKED FOR THIS; FOLLOW IT]",
    `${(document ? DOCUMENT : CHAT)[wish.level]}${exact}`,
    document
      ? "This length overrides the depth you would otherwise give by marks or by default, but never drop a question to save space."
      : "This overrides any default length or format guidance. Keep the same accuracy at any length.",
  ].join("\n");
}
