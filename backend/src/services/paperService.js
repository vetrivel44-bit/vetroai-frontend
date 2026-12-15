// A research paper on a topic ("write a research paper on microplastics in
// IEEE format"), or from papers the user attached ("make a research paper
// from these 3 papers"), in a proper academic format.
//
// It is written as what it honestly is: a narrative review. Two rounds of a
// reviewer's reports shaped it:
// - The search is real and wide: a query per sub-area, in OpenAlex and
//   Europe PMC (which includes PubMed), every record accounted for
//   (paperSearch). Every eligible record is screened, and only works about
//   the topic itself are kept, strongest designs first.
// - Whole abstracts are used (never cut before their results), and the
//   open-access full text where there is one.
// - Methods, the flow diagram, Table 1 (included works), Table 2 (themes),
//   the limitations and the declarations are written by code from facts.
// - The model may cite only the numbered sources. Every figure is checked
//   against the cited source's text, copied wording and sentences about the
//   paper itself are caught (paperChecks), and a fact-checker reads each
//   section against its sources' texts for misstatements. An editor reads
//   the whole paper, with Table 1, for contradictions.
// - Citations, references, numbering (IEEE letters), spelling and spacing
//   are done by code, in the asked style.
// The app turns it into a PDF, a Word file, LaTeX, BibTeX and Markdown.

const logger = require("../utils/logger");
const providerManager = require("./ProviderManager");
const { writeWithFallback, pause, DELAYS } = require("./courseService");
const { searchWeb } = require("../controllers/searchController");
const { withTimeout } = require("../utils/withTimeout");
const { splitName, abstractFromIndex } = require("./paperNames");
const { searchLiterature, fullText, resultsPart, SCREENER, screenerPrompt, parseScreening, rankForReading, titleKey } = require("./paperSearch");
const {
  CITE, citeNumbers, numberValues, unsupported, dropPieces, authorYearToCites,
  tidyPercent, oneSpelling, spellingOf, numberSubsections, numberCaptions,
} = require("./paperChecks");

const SECTION_TOKENS = 5000;
const MAX_ATTACHED = 5;
const ATTACHED_CHARS = 24000;
// Works included at most (Groq: 14, for its per-minute budget).
const MAX_SOURCES = 24;

const STYLES = ["apa", "ieee", "mla", "harvard", "chicago", "vancouver"];
const STYLE_NAMES = { apa: "APA 7th", ieee: "IEEE", mla: "MLA 9th", harvard: "Harvard", chicago: "Chicago (author-date)", vancouver: "Vancouver" };
const NUMERIC = new Set(["ieee", "vancouver"]);

/** The citation style the request asks for; APA when it names none. */
function citationStyle(text) {
  const t = String(text || "").toLowerCase();
  for (const style of STYLES) if (new RegExp(`\\b${style}\\b`).test(t)) return style;
  return "apa";
}

/** The subject alone: "write a research paper on X in IEEE format" -> "X". */
function paperSubject(text) {
  return String(text || "")
    .replace(/\b(please|can you|could you|kindly|i want|i need|i'd like|help me|for me)\b/gi, " ")
    .replace(/\b(using|from|based on|with|use)\s+(these|those|the|my|this|attached|uploaded|given|above)(\s+(attached|uploaded|given|\d+|two|three|four|five))*\s+(research\s+)?(papers?|pdfs?|files?|documents?|articles?|studies)\b/gi, " ")
    .replace(/\b(write|make|create|prepare|draft|generate|do|compose|produce|give|build|craft)\s+(me\s+)?(a|an|the)?\s*/gi, " ")
    .replace(/\b(complete|full|proper|detailed|good|professional|publishable|formal|new|original|short|long)\b/gi, " ")
    .replace(/\b(research|review|survey|academic|scientific|journal|conference|term|white|literature[- ]review)\s+(paper|article)s?\b/gi, " ")
    .replace(/\bpaper\b/gi, " ")
    .replace(/\b(in|with|using|following)\s+(the\s+)?(ieee|apa|mla|harvard|chicago|vancouver)(\s+(\d+(st|nd|rd|th)?\s+(edition|ed\.?)))?(\s+(format|style|referencing|citations?))?\b/gi, " ")
    .replace(/\b(ieee|apa|mla|harvard|chicago|vancouver)\s+(format|style)\b/gi, " ")
    .replace(/\b(in|as)\s+(a\s+)?(pdf|word|docx|latex|doc)(\s+(and|or|,)\s+(pdf|word|docx|latex|doc))*(\s+(format|file))?\b/gi, " ")
    .replace(/[^\p{L}\p{N}+#.,'&\-() ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(on|about|regarding|titled|for|of|to|that)\s+/i, "")
    .replace(/[\s,.]+$/, "")
    .trim();
}

// ── Attached papers and web sources ─────────────────────────────────────

/** Web results as sources, when no scholarly index answers. */
function webSources(results = []) {
  const accessed = new Date().toISOString().slice(0, 10);
  return results
    .filter((r) => r?.title && r?.url)
    .slice(0, 8)
    .map((r) => {
      let site = "";
      try { site = new URL(r.url).hostname.replace(/^www\./, ""); } catch { /* keep empty */ }
      const year = Number(String(r.published_date || r.date || "").slice(0, 4)) || null;
      return {
        kind: "web",
        title: String(r.title).trim(),
        authors: [{ given: "", family: site || "Website", organisation: true }],
        year,
        venue: site,
        url: r.url,
        accessed,
        abstract: String(r.content || r.snippet || "").replace(/\s+/g, " ").slice(0, 1200),
      };
    });
}

// ── Reading attached papers ──────────────────────────────────────────────

const READER = `You are a careful research assistant reading one academic paper so that a new paper can be written from it. Reply with ONLY this JSON:
{"title": "<the paper's exact title>", "authors": ["<full name as printed>", "..."], "year": <year or null>, "venue": "<journal or conference, or empty>", "doi": "<DOI or empty>", "notes": "<250-450 words: aim, method and data, the key findings with their exact numbers, limitations, and what it suggests next>"}
Take title, authors, year, venue and DOI only from the paper's text; leave a field empty when the text doesn't show it. Never guess.`;

function parseReading(text, fallbackTitle) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  let data = null;
  if (start >= 0 && end > start) {
    try { data = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")); } catch { data = null; }
  }
  if (!data) return { title: fallbackTitle, authors: [], year: null, venue: "", doi: "", notes: raw.replace(/\s+/g, " ").trim().slice(0, 3000) };
  return {
    title: String(data.title || "").trim().slice(0, 300) || fallbackTitle,
    authors: (Array.isArray(data.authors) ? data.authors : []).map(splitName).filter(Boolean).slice(0, 20),
    year: Number(data.year) || null,
    venue: String(data.venue || "").trim().slice(0, 200),
    doi: String(data.doi || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").trim().slice(0, 120),
    notes: String(data.notes || "").trim().slice(0, 3500),
  };
}

async function readAttached(state, file, { modelLabel, signal }) {
  const fallbackTitle = String(file.name || "Attached paper").replace(/\.(pdf|docx?|txt|md)$/i, "").replace(/^\[PDF:\s*|\]$/g, "").trim();
  const text = String(file.text || "");
  const prompt = (provider) => `--- PAPER (${fallbackTitle}) ---\n${text.slice(0, provider === "groq" ? 11000 : ATTACHED_CHARS)}`;
  try {
    const { text: reply } = await writeWithFallback(state, prompt, { maxTokens: 1800, modelLabel, signal, system: READER, continues: 0, logName: "paper.readFailed" });
    const reading = parseReading(reply, fallbackTitle);
    return {
      kind: "attached",
      title: reading.title,
      authors: reading.authors.length ? reading.authors : [{ given: "", family: "Anonymous" }],
      year: reading.year,
      venue: reading.venue,
      doi: reading.doi,
      url: reading.doi ? `https://doi.org/${reading.doi}` : "",
      abstract: reading.notes,
      // The full text, so a figure from the paper's body can be checked too.
      checkText: text.slice(0, 60000),
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    logger.warn("paper.attachedUnread", { error: err.message });
    // The paper still counts: its opening text stands in for notes.
    return { kind: "attached", title: fallbackTitle, authors: [{ given: "", family: "Anonymous" }], year: null, venue: "", doi: "", url: "", abstract: text.slice(0, 2500), checkText: text.slice(0, 60000) };
  }
}

// ── Search planning ──────────────────────────────────────────────────────

const QUERY_PLANNER = `You plan the literature search for a review. Reply with ONLY this JSON: {"queries": ["...", "..."]}
Write 4-6 short database queries (3-8 words each, no quotes or operators) that together cover the topic's main sub-areas, so that no major area is missed. For a clinical or applied topic, include one query aimed at randomized or prospective trials and one at the most common setting. Use the field's standard terms.`;

function parseQueries(text, subject) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  let list = [];
  if (start >= 0 && end > start) {
    try { list = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")).queries || []; } catch { list = []; }
  }
  const queries = (Array.isArray(list) ? list : []).map((q) => String(q).replace(/["()]/g, " ").replace(/\s+/g, " ").trim()).filter((q) => q.length >= 4 && q.length <= 120);
  return [...new Set([subject, ...queries])].slice(0, 7);
}

// ── Data extraction ──────────────────────────────────────────────────────

const EXTRACTOR = `You extract data for a literature review table. Use ONLY the text given for each work (its abstract, and its Results where given); never add knowledge of your own. Reply with ONLY this JSON:
{"rows": [{"id": <id>, "design": "...", "population": "...", "approach": "...", "sample": "...", "finding": "...", "background": "..."}]}
- design: e.g. "Randomized controlled trial", "Prospective cohort", "Retrospective diagnostic accuracy study", "Systematic review and meta-analysis", "Narrative review", "Budget impact analysis", "Cost-effectiveness analysis".
- population: the condition, setting and country, in full words (at most 15 words).
- approach: the method, model, tool or intervention (at most 15 words).
- sample: the data or sample size exactly as written, or "Not reported".
- finding: the work's OWN main results, with their figures copied exactly (at most 45 words). For a review, what it concludes. Read the whole text: results usually come at the end of an abstract.
- background: any figure the text gives only as background (for example from its introduction), or "".
Write "Not reported" only when the text truly doesn't say.`;

function extractorPrompt(subject, batch, provider) {
  const groq = provider === "groq";
  return `Review topic: ${subject}\n\n${batch.map(({ id, s }) => {
    const results = s.fullText ? resultsPart(s.fullText, groq ? 1500 : 5000) : "";
    return `--- WORK ${id} ---\nTitle: ${s.title}\nType: ${s.kind === "attached" ? "paper supplied by the author" : s.screen?.design || s.type || "article"}\n${s.kind === "attached" ? "Notes" : "Abstract"}: ${groq ? s.abstract.slice(0, 1500) : s.abstract}${results ? `\nResults (from the full text): ${results}` : ""}`;
  }).join("\n\n")}`;
}

/** A field cut at a word, never in the middle of one. */
function words(value, max) {
  const t = String(value || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).replace(/[,;:\s]+$/, "")}…`;
}

/** The extractor's rows by id; a figure the work's text doesn't give is refused. */
function parseExtraction(text, batch) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  let rows = [];
  if (start >= 0 && end > start) {
    try { rows = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")).rows || []; } catch { rows = []; }
  }
  const byId = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const item = batch.find((b) => String(b.id) === String(row?.id));
    if (!item) continue;
    const source = { title: item.s.title, abstract: item.s.abstract, checkText: item.s.checkText || item.s.fullText || "" };
    const field = (v, max) => words(v, max) || "Not reported";
    const checked = (v, max) => {
      const value = field(v, max);
      return unsupported(value, [source]).some((f) => f.reasons.some((r) => r.startsWith("states"))) ? "" : value;
    };
    byId.set(item.id, {
      design: field(row.design, 70),
      population: field(row.population, 120),
      approach: field(row.approach, 120),
      sample: checked(row.sample, 100) || "Not reported",
      finding: checked(row.finding, 340),
      background: checked(row.background, 200).replace(/^Not reported$/i, ""),
    });
  }
  return byId;
}

// ── Plan ─────────────────────────────────────────────────────────────────

const PLANNER = "You plan academic narrative reviews. Reply with JSON only.";

function planPrompt(topic, sources) {
  return `Plan a narrative review article for this request: ${topic}

The included works (use their numbers):
${sources.map((s, i) => `[${i + 1}] ${s.title} (${s.year || "n.d."}). ${s.row?.design || ""}; ${s.row?.population || ""}; ${s.row?.approach || ""}`).join("\n")}

Reply with ONLY this JSON, nothing before or after it:
{"title": "<a precise title that names exactly what the included works cover>", "keywords": ["<5-6 keywords>"], "themes": [{"heading": "<theme>", "points": ["<what it covers>"], "sources": [<numbers>]}]}
Group the works into 3-5 themes that organise the evidence (for example by setting, application or outcome). Every work belongs to exactly one theme, so no study is discussed in several places. Each heading names its subject plainly. The title must not promise more than the works cover (if they cover three cancer types, name them or say "selected").`;
}

/** The plan read leniently; a single theme with every source when it can't be read. */
function parsePlan(text, topic, count = 0) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  let data = null;
  if (start >= 0 && end > start) {
    try { data = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")); } catch { data = null; }
  }
  const used = new Set();
  const themes = (Array.isArray(data?.themes) ? data.themes : [])
    .map((t) => ({
      heading: String(typeof t === "string" ? t : t?.heading || t?.title || "").replace(/^\s*(\d+[.)]?|[IVX]+\.)\s*/, "").trim().slice(0, 120),
      points: (Array.isArray(t?.points) ? t.points : []).map((p) => String(p).trim()).filter(Boolean).slice(0, 6),
      wanted: Array.isArray(t?.sources) ? t.sources : [],
    }))
    .filter((t) => t.heading && !/^(abstract|introduction|methods?|methodology|discussion|conclusions?|references?|results( and analysis)?|literature review|background)$/i.test(t.heading))
    .slice(0, 5)
    .map(({ wanted, ...t }) => ({ ...t, sources: wanted.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= count && !used.has(n) && used.add(n)) }))
    .filter((t) => t.sources.length);
  const left = Array.from({ length: count }, (_, i) => i + 1).filter((n) => !used.has(n));
  const usable = themes.length >= 2;
  const finalThemes = usable ? themes : [{ heading: "Current Evidence", points: ["what the included works report, compared and contrasted"], sources: [] }];
  finalThemes[finalThemes.length - 1].sources.push(...(usable ? left : Array.from({ length: count }, (_, i) => i + 1)));
  for (const t of finalThemes) if (!t.points.length) t.points = [t.heading];
  const title = String(data?.title || "").trim().slice(0, 220);
  const subject = paperSubject(topic);
  return {
    title: title || (subject ? `${subject[0].toUpperCase()}${subject.slice(1)}: A Narrative Review` : "A Narrative Review"),
    keywords: (Array.isArray(data?.keywords) ? data.keywords : []).map((k) => String(k).trim()).filter(Boolean).slice(0, 7),
    themes: finalThemes,
  };
}

/** Introduction, Methods (by code), one section per theme, Discussion, Conclusion. */
function sectionsFor(plan) {
  return [
    { key: "intro", heading: "Introduction", words: 600, points: ["the problem and why it matters", "what is known and the gap this review addresses", "the aim of this review, stated once", "the structure of the article, in one sentence"] },
    { key: "methods", heading: "Methods", code: true },
    ...plan.themes.map((t, i) => ({ key: `theme${i}`, heading: t.heading, words: Math.min(1400, 350 + 180 * t.sources.length), points: t.points, sources: t.sources })),
    { key: "discussion", heading: "Discussion", words: 900, points: ["the main findings across the themes, interpreted rather than repeated", "the strength of the evidence: designs, retrospective versus prospective data, sample sizes, consistency, and which works are reviews rather than studies", "harms and biases that apply to this topic (for example false positives, overdiagnosis, lead-time and length bias, dataset bias, generalizability)", "implications for practice and research, and the gaps in the evidence"] },
    { key: "conclusion", heading: "Conclusion", words: 250, points: ["what the evidence does and does not show, in proportion to its strength", "the most important next steps"] },
  ];
}

// ── Writing ──────────────────────────────────────────────────────────────

const BUZZWORDS = "pivotal, underscores, ecosystem, holistic, transformative, paradigm shift, revolutionize, game-changer, delve, landscape, tapestry, seamless, cutting-edge, unprecedented, harness, unlock, crucial, vital, groundbreaking, catalyst, robust (unless statistical), myriad, plethora, realm";

function writerRules(spelling) {
  return `You are VetroAI, writing one section of a narrative review article for an academic journal. Write in Markdown only: no chat, no preamble, no heading for the section itself (it is added for you); use ### for sub-headings, without numbers or letters (they are added for you).

What this paper is: a narrative review of the numbered SOURCES. It is not a systematic review or meta-analysis. Never claim or describe a protocol, PRISMA, registration, pooling, risk-of-bias tools, subgroup or sensitivity analyses, economic modelling, simulations, an expert panel, surveys, interviews, participants, or any data collection by the authors. The Methods section is written separately; don't describe methods.

Evidence (most important):
- Read each source's whole text below, including its results, before writing about it. Report its own main result: for every primary study you discuss, state what it found, with its figures as written.
- Every claim about a study is followed by its source number in square brackets, [n] or [n, m]. Use only the numbers in SOURCES; never cite by author name and year.
- A figure may only be written if the cited source's text contains it exactly. A figure a source gives only as background (from its introduction) is background: present it as such ("survival is reported to be…"), never as that study's finding.
- Never say a study found "no significant change", "no effect" or that it "does not report" something unless its text says exactly that.
- General statements about the evidence ("studies show") need a citation. If no source supports a statement, leave it out.
- Weigh evidence by design: a randomized or prospective study outweighs a retrospective one; a narrative review or conceptual paper has no data of its own, so never compare it with a study as if it were equal evidence. Name budget-impact, cost-effectiveness and accuracy results correctly (budget impact is not cost-effectiveness).
- Be proportionate: no claims of superiority, of survival or mortality benefit, or of reduced false negatives unless a cited study shows it.

Style:
- Formal, precise, third person. Paragraphs of 4-7 sentences that each develop one idea. Compare and contrast studies instead of summarizing them one by one.
- Write in your own words: never copy a phrase of more than six words from a source.
- Never write about the paper itself ("this section", "the current section does not address…"); write about the topic.
- ${spelling === "uk" ? "British" : "American"} English spelling throughout. Percentages as 15% (no space). Always put a space between a number and a word (10 million), and after every full stop.
- One term for one concept, and each named guideline or tool spelled exactly the same way every time. Avoid these words: ${BUZZWORDS}.
- No tables: the included works are already listed in Table 1, which you may refer to as "Table 1".
- Formulas in LaTeX ($...$) only when essential.`;
}

/** A source as the writer sees it: its whole abstract, its extracted row, and its full-text results where read. */
function sourceDetail(s, n, { chars = Infinity, results = 0 } = {}) {
  const who = s.authors?.length ? `${s.authors[0].family}${s.authors.length > 2 ? " et al." : s.authors.length === 2 ? ` and ${s.authors[1].family}` : ""}` : "Unknown";
  const r = s.row || {};
  const kind = s.kind === "attached" ? " (supplied by the author)" : s.type === "preprint" ? " (preprint, not peer reviewed)" : "";
  const full = results && s.fullText ? resultsPart(s.fullText, results) : "";
  return [
    `[${n}] ${who} (${s.year || "n.d."}). ${s.title}.${s.venue ? ` ${s.venue}.` : ""} Type: ${r.design || s.type || "article"}${kind}.`,
    `${s.kind === "attached" ? "Notes" : "Abstract"}: ${String(s.abstract || "").slice(0, chars)}`,
    r.finding ? `Its own main finding: ${r.finding}` : "",
    r.background ? `Background figures it quotes (not its findings): ${r.background}` : "",
    full ? `Results (full text): ${full}` : "",
  ].filter(Boolean).join("\n");
}

const sourceBrief = (s, n) => `[${n}] ${s.title} (${s.year || "n.d."}) — ${s.row?.design || s.type || "article"}. Finding: ${s.row?.finding || "see abstract"}`;

function sectionPrompt(paper, index, sources, provider) {
  const section = paper.sections[index];
  const groq = provider === "groq";
  const outline = paper.sections.map((s, i) => `${i + 1}. ${s.heading}${i === index ? "   <- write this one" : s.sources?.length ? ` (covers sources ${s.sources.join(", ")})` : ""}`).join("\n");
  const own = section.sources?.length ? section.sources : [];
  const block = own.length
    ? [
        own.map((n) => sourceDetail(sources[n - 1], n, { chars: groq ? 900 : Infinity, results: groq ? 0 : 3500 })).join("\n\n"),
        sources.map((s, i) => (own.includes(i + 1) ? null : sourceBrief(s, i + 1))).filter(Boolean).join("\n"),
      ]
    : [sources.map((s, i) => (groq ? sourceBrief(s, i + 1) : sourceDetail(s, i + 1, { chars: 1500 }))).join("\n\n"), ""];
  return `Review title: ${paper.title}
Request: ${paper.topic}
This review includes ${sources.length} works (Methods: ${paper.search}).

Sections of the review:
${outline}

Write section ${index + 1}, "${section.heading}", covering: ${section.points.join("; ")}.
About ${section.words} words. Don't repeat what other sections cover: their works are discussed there. Finish the section completely.
${section.key === "conclusion" ? "Cite a source only where a sentence names a specific finding.\n" : ""}${section.key === "intro" ? "Give background only from sources that report it; don't summarize the included studies here.\n" : ""}
SOURCES:
${block[0]}${block[1] ? `\n\nOther works in the review (cite only for comparison):\n${block[1]}` : ""}`;
}

/**
 * A section as the model wrote it, made safe to place: its own heading, any
 * references list or table it added anyway, and stray chat lines go, and
 * headings inside it become sub-headings.
 */
function cleanSection(text, heading) {
  let t = String(text || "").replace(/\r/g, "").trim();
  t = t.replace(/^\s*(sure|certainly|here is|here's)[^\n]*\n+/i, "");
  const keyWords = heading.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  t = t.replace(/^#{1,6}[^\n]*\n+/, (line) => (keyWords.some((w) => line.toLowerCase().includes(w)) || /section/i.test(line) ? "" : line));
  const refs = t.search(/^\s*(#{1,6}\s*|\*\*)?(references|bibliography|works cited)\b[*:\s]*$/im);
  if (refs > 0) t = t.slice(0, refs);
  // Tables are made by code (Table 1, Table 2); one written anyway, and its
  // caption, would come out broken or unchecked.
  t = t.split("\n").filter((line) => !/^\s*\|.*\|\s*$/.test(line) && !/^\s*\*{0,2}Table\b[^\n]{0,8}[:.]\*{0,2}/i.test(line)).join("\n");
  return t.replace(/^#{1,2}(?!#)\s*/gm, "### ").replace(/^#{5,}\s*/gm, "#### ").replace(/\n{3,}/g, "\n\n").trim();
}

// ── Checking ─────────────────────────────────────────────────────────────

const FIXER = `You correct sentences in an academic review so that every statement is supported by its sources. Reply with ONLY this JSON: {"fixes": [{"find": "<the sentence exactly as given>", "replace": "<the corrected sentence>"}]}
For each sentence: keep its point, but use only figures and facts that the given source text states, cite with [n] numbers only, say it in your own words, never claim methods the review did not use, and never write about the paper itself. Keep the sentence's final full stop. If a sentence can't be saved, replace it with an empty string.`;

/** Keeps a correction from losing its full stop (which ran sentences together). */
function keepStop(find, replace) {
  const r = String(replace).trim();
  if (!r) return "";
  return /[.!?]["')\]]*$/.test(find.trim()) && !/[.!?]["')\]]*$/.test(r) ? `${r}.` : r;
}

function applyFixList(text, fixes, allowed) {
  let current = text;
  let applied = 0;
  for (const fix of fixes) {
    if (allowed && !allowed.has(fix.find)) continue;
    const at = current.indexOf(fix.find);
    if (at < 0 || current.indexOf(fix.find, at + 1) >= 0) continue;
    current = current.slice(0, at) + keepStop(fix.find, fix.replace) + current.slice(at + fix.find.length);
    applied++;
  }
  return { text: current.replace(/[ \t]{2,}/g, " "), applied };
}

/**
 * The section with every flagged sentence corrected, or taken out when the
 * correction still fails the checks.
 */
async function checkSection(state, text, sources, { extraValues, modelLabel, signal }) {
  let current = authorYearToCites(text, sources);
  const opts = { extraValues, checkCopying: true };
  let flagged = unsupported(current, sources, opts);
  if (!flagged.length) return { text: current, fixed: 0, dropped: 0 };
  const cited = [...new Set(flagged.flatMap((f) => f.cited))].slice(0, 8);
  const prompt = (provider) => `SENTENCES TO CORRECT:\n${flagged.slice(0, 30).map((f, i) => `${i + 1}. ${f.text}\n   Problem: ${f.reasons.join("; ")}`).join("\n")}\n\nSOURCE TEXT:\n${cited.map((n) => sourceDetail(sources[n - 1], n, { chars: provider === "groq" ? 800 : Infinity, results: provider === "groq" ? 0 : 3000 })).join("\n\n") || "(no source supports these statements)"}`;
  let fixed = 0;
  try {
    const { text: reply } = await writeWithFallback(state, prompt, { maxTokens: 3500, modelLabel, signal, system: FIXER, continues: 0, logName: "paper.fixFailed" });
    ({ text: current, applied: fixed } = applyFixList(current, parseFixes(reply), new Set(flagged.map((f) => f.text))));
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  current = authorYearToCites(current, sources);
  flagged = unsupported(current, sources, opts);
  return { text: dropPieces(current, flagged), fixed, dropped: flagged.length };
}

function parseFixes(text) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  try {
    const data = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1"));
    return (Array.isArray(data?.fixes) ? data.fixes : []).filter((f) => f && typeof f.find === "string" && typeof f.replace === "string" && f.find.trim() && f.find !== f.replace).slice(0, 40);
  } catch {
    return [];
  }
}

// The verifier reads each section against the full text of every source it
// cites: the check for what figures can't show (a result described as "no
// change", one study's finding credited to another, background presented as
// a result, a budget-impact study called cost-effective).
const VERIFIER = `You are a meticulous fact-checker for an academic journal. For every sentence of the SECTION that says something about a cited source [n], compare it with that source's text below. Report a sentence when it:
- misstates or contradicts the source (wrong direction, "no significant change" when there was one, a result the source doesn't report, details the source doesn't contain);
- credits one source with another's finding, or cites the wrong number;
- presents background the source merely quotes as the source's own finding;
- calls a study something it is not (a review as a study, budget impact as cost-effectiveness, the wrong countries or setting);
- claims more than the source shows (a benefit, a reduction, superiority).
Reply with ONLY this JSON: {"fixes": [{"find": "<the sentence exactly as in the section>", "replace": "<the corrected sentence, using only what the source says, keeping its [n] citation and full stop; or an empty string to delete it>", "why": "<a few words>"}]}
If every sentence is accurate, reply {"fixes": []}.`;

async function verifySection(state, section, sources, { extraValues, modelLabel, signal }) {
  const cited = [...new Set([...section.markdown.matchAll(CITE)].flatMap((m) => citeNumbers(m[1])).filter((n) => sources[n - 1]))];
  if (!cited.length) return 0;
  const prompt = (provider) => `SECTION ("${section.heading}"):\n${section.markdown}\n\nSOURCE TEXTS:\n${cited.map((n) => sourceDetail(sources[n - 1], n, { chars: provider === "groq" ? 700 : Infinity, results: provider === "groq" ? 0 : 6000 })).join("\n\n")}`;
  try {
    const { text } = await writeWithFallback(state, prompt, { maxTokens: 4000, modelLabel, signal, system: VERIFIER, continues: 0, logName: "paper.verifyFailed" });
    // A correction may not bring in a figure the sources don't give.
    const fixes = parseFixes(text).filter((f) => !f.replace.trim() || !unsupported(f.replace, sources, { extraValues }).some((x) => x.reasons.some((r) => r.startsWith("states"))));
    const { text: fixedText, applied } = applyFixList(section.markdown, fixes);
    section.markdown = fixedText.replace(/\n{3,}/g, "\n\n");
    return applied;
  } catch (err) {
    if (signal?.aborted) throw err;
    return 0;
  }
}

const EDITOR = (spelling) => `You are the handling editor of an academic journal, checking a whole narrative review before publication, with its Table 1 of included works. Find real problems only:
- contradictions: the same result given differently in two places, or the text contradicting Table 1 (for example "sample size not reported" when Table 1 gives it);
- claims stronger than the evidence ("outperforms", "establishes", survival or mortality benefits, reduced false negatives) where the cited works don't show it;
- one study's findings repeated in several sections (shorten the later mention);
- sentences about the paper itself ("this section…");
- missing spaces between words or after full stops, and run-together sentences;
- different spellings or names for the same thing (pick the standard one, e.g. a guideline's official name);
- spelling that is not ${spelling === "uk" ? "British" : "American"} English; these words: ${BUZZWORDS};
- a relative change written as if it were absolute.
Never add figures that are not already in the text. Reply with ONLY this JSON: {"fixes": [{"find": "<exact text, long enough to be unique>", "replace": "<corrected text>"}]}. At most 40 fixes. If nothing needs fixing, reply {"fixes": []}.`;

// ── Methods, tables, declarations (written by code: always true) ─────────

const cell = (v) => String(v || "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const shortAuthors = (s) => (s.authors?.length ? `${s.authors[0].family}${s.authors.length > 2 ? " et al." : s.authors.length === 2 ? ` and ${s.authors[1].family}` : ""}` : "Anonymous");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function selectionFigure(sel) {
  const lines = ["```mermaid", "flowchart TD"];
  if (sel.databases?.length) {
    const byDb = Object.entries(sel.byDatabase || {}).filter(([, n]) => n).map(([db, n]) => `${db} ${n}`).join(", ");
    lines.push(`  A["Records identified (n = ${sel.retrieved}): ${byDb}"] --> B["Duplicates removed (n = ${sel.duplicates})"]`);
    lines.push(`  B --> C["Records checked for eligibility (n = ${sel.retrieved - sel.duplicates})"]`);
    lines.push(`  C --> D["Ineligible (n = ${sel.autoExcluded}): no abstract ${sel.noAbstract}, incomplete record ${sel.incomplete}, editorial or other ineligible type ${sel.type}, retracted ${sel.retracted}"]`);
    lines.push(`  C --> E["Titles and abstracts screened (n = ${sel.screened})"]`);
    lines.push(`  E --> F["Excluded (n = ${sel.offTopic + sel.background}): off the topic ${sel.offTopic}, background only ${sel.background}"]`);
    lines.push(`  E --> G["Relevant to the topic (n = ${sel.relevant})"]`);
    if (sel.notRead) lines.push(`  G --> H["Not included: beyond the ${sel.limit} strongest (n = ${sel.notRead})"]`);
    lines.push(`  G --> I["Works included in the review (n = ${sel.included - sel.attached})"]`);
  } else {
    lines.push(`  I["Works included in the review (n = ${sel.included - sel.attached})"]`);
  }
  if (sel.attached) lines.push(`  J["Papers supplied by the author (n = ${sel.attached})"] --> K["Total included (n = ${sel.included})"]`, `  I --> K`);
  lines.push("```");
  return lines.join("\n");
}

/** The Methods section: what was actually done, with real dates, queries and counts. */
function methodsSection(sel, sources, spelling) {
  const parts = [];
  parts.push("### Design");
  parts.push("This article is a narrative review. It was not designed or conducted as a systematic review or meta-analysis: no protocol was registered, no pooled estimates were calculated, and no formal risk-of-bias assessment was performed. These limits are discussed in the Discussion.");
  parts.push("### Search");
  if (sel.databases?.length) {
    const dbs = sel.databases.length > 1 ? `${sel.databases.slice(0, -1).join(", ")} and ${sel.databases[sel.databases.length - 1]}` : sel.databases[0];
    parts.push(`${dbs} ${sel.databases.length > 1 ? "were" : "was"} searched on ${sel.date}${sel.databases.includes("Europe PMC") ? " (Europe PMC includes all PubMed records)" : ""}. ${sel.queries.length > 1 ? `In total, ${sel.queries.length} queries were run, one for the topic as a whole and one for each of its main sub-areas` : "One query was run"}: ${sel.queries.map((q) => `"${q}"`).join("; ")}. Each query retrieved up to 25 records per database, ranked by relevance, and the topic query was also run in OpenAlex ranked by citation count, so that widely cited studies were found.${sel.attached ? ` ${sel.attached === 1 ? "One paper" : `${sel.attached} papers`} supplied by the author ${sel.attached > 1 ? "were" : "was"} added directly.` : ""}`);
  } else if (sel.web) {
    parts.push(`No records could be retrieved from a scholarly database, so a general web search was used on ${sel.date} with the query "${sel.queries[0]}". Web sources are not peer reviewed, which is a major limitation of this review.${sel.attached ? ` ${sel.attached === 1 ? "One paper" : `${sel.attached} papers`} supplied by the author ${sel.attached > 1 ? "were" : "was"} also included.` : ""}`);
  } else {
    parts.push(`This review is based on ${plural(sel.attached, "paper")} supplied by the author; no database search was performed.`);
  }
  parts.push("### Eligibility and Selection");
  if (sel.databases?.length) {
    parts.push(`Journal articles, reviews, conference papers, book chapters, reports and theses with a title, authors, a publication year and an abstract were eligible; retracted works, editorials, letters, comments and errata were excluded. The titles and abstracts of all ${sel.screened} eligible records were screened, and a work was included only if the topic was its own subject; works that were related only as background (such as general disease-burden studies or general reporting guidelines) were excluded. Relevant works were ranked by the strength of their design (randomized and prospective studies first, then retrospective studies and syntheses, then narrative reviews, with preprints last) and by citations, and the ${sel.limit} strongest were included. Screening and data extraction were assisted by a language model. The flow of records is shown in Figure @flow.`);
  } else {
    parts.push("The supplied works were screened by title and abstract for relevance to the topic. Screening and data extraction were assisted by a language model.");
  }
  parts.push(selectionFigure(sel));
  parts.push("*Figure:flow* Identification, screening and inclusion of works.");
  parts.push("### Data Extraction and Synthesis");
  parts.push(`For each included work, the design, the population or setting, the approach studied, the data or sample and the main finding were extracted into Table @works. ${sel.fullTexts ? `The open-access full text was read for ${plural(sel.fullTexts, "work")}; for the others, findings were taken from the abstract. ` : "Findings were taken from the abstracts. "}Figures are reported as the sources state them. The works were grouped into themes (Table @themes) and ${spelling === "uk" ? "synthesised" : "synthesized"} narratively, comparing designs and findings; no statistical pooling was attempted.`);
  parts.push("**Table:works** Characteristics of the included works");
  const rows = sources.map((src, i) => `| ${cell(`${shortAuthors(src)} (${src.year || "n.d."}) [${i + 1}]`)} | ${cell(src.row?.design)} | ${cell(src.row?.population)} | ${cell(src.row?.approach)} | ${cell(src.row?.sample)} | ${cell(src.row?.finding || "Not reported")} |`);
  parts.push(["| Study | Design | Population / setting | Approach | Data / sample | Main finding |", "|---|---|---|---|---|---|", ...rows].join("\n"));
  return parts.join("\n\n");
}

/** Table 2: the themes, their works and designs (placed at the start of the first theme). */
function themesTable(plan, sources) {
  const rows = plan.themes.map((t) => {
    const designs = {};
    for (const n of t.sources) {
      const d = String(sources[n - 1]?.row?.design || "Other").replace(/\s*\(.*\)$/, "");
      designs[d] = (designs[d] || 0) + 1;
    }
    return `| ${cell(t.heading)} | ${t.sources.map((n) => `[${n}]`).join(", ")} | ${cell(Object.entries(designs).map(([d, k]) => `${d} (${k})`).join("; "))} |`;
  });
  return ["**Table:themes** Themes of the review and the works in each", "", "| Theme | Works | Designs (number of works) |", "|---|---|---|", ...rows].join("\n");
}

/** Limitations of this review itself: facts about how it was made. */
function reviewLimitations(sel) {
  const items = [
    `It is a narrative review rather than a systematic review: ${sel.databases?.length > 1 ? `${sel.databases.length} databases were searched` : "a single source was searched"} once, no protocol was registered, and no formal risk-of-bias or certainty-of-evidence assessment (such as QUADAS-2 or GRADE) was performed.`,
    sel.notRead ? `Only the ${sel.limit} strongest of ${sel.relevant} relevant works were included, ranked by design and citations, so relevant studies may have been left out.` : "",
    sel.fullTexts < sel.included ? `For ${plural(sel.included - sel.fullTexts, "work")}, findings were taken from the abstract only, which may omit details, subgroup results and harms.` : "",
    "Screening and extraction were assisted by a language model and were not duplicated by an independent second reviewer.",
    "No statistical pooling was possible, so the review gives no overall estimates of effect or accuracy, and publication bias could not be assessed.",
    sel.web ? "Part of the evidence comes from web pages that are not peer reviewed." : "",
    sel.preprints ? `${sel.preprints === 1 ? "One included work is a preprint" : `${sel.preprints} included works are preprints`} that had not been peer reviewed.` : "",
  ].filter(Boolean);
  return `### Limitations of This Review\n\n${items.map((t) => `- ${t}`).join("\n")}`;
}

function declarations(spelling) {
  return [
    "### Funding",
    "This work received no specific funding.",
    "### Conflicts of Interest",
    "The author declares no conflicts of interest.",
    "### Data Availability",
    `No new data were generated or ${spelling === "uk" ? "analysed" : "analyzed"} in this review. All works reviewed are listed in the References.`,
    "### Author Contributions",
    "The author conceived the review and is responsible for the final text.",
    "### Use of Generative AI",
    "A generative AI tool (VetroAI) was used to search the literature, assist with screening and data extraction, and draft the text. The author reviewed and edited the content and takes full responsibility for it.",
    "### Registration",
    "This narrative review was not registered.",
  ].join("\n\n");
}

// ── Citations and references ─────────────────────────────────────────────

const initials = (given) => String(given || "").split(/[\s-]+/).filter(Boolean).map((g) => `${g[0].toUpperCase()}.`).join(" ");

function inText(s, style) {
  const a = s.authors || [];
  const fam = (x) => x?.family || "Anonymous";
  const year = s.year || "n.d.";
  const amp = style === "apa" ? "&" : "and";
  const names = a.length >= 3 ? `${fam(a[0])} et al.` : a.length === 2 ? `${fam(a[0])} ${amp} ${fam(a[1])}` : fam(a[0]);
  if (style === "mla") return names;
  if (style === "apa") return `${names}, ${year}`;
  return `${names} ${year}`; // Harvard, Chicago author-date
}

const italic = (t) => (t ? `*${t}*` : "");
const doiOrUrl = (s) => (s.doi ? `https://doi.org/${s.doi}` : s.url || "");

/** One reference in the style, as Markdown. */
function formatReference(s, style, n) {
  const a = s.authors || [];
  const org = a[0]?.organisation;
  const year = s.year || "n.d.";
  const link = doiOrUrl(s);
  const issue = [s.volume && `${s.volume}`, s.issue && `(${s.issue})`].filter(Boolean).join("");
  const accessed = s.kind === "web" && s.accessed ? s.accessed : "";
  switch (style) {
    case "ieee":
    case "vancouver": {
      const name = (x) => (x.organisation ? x.family : `${initials(x.given)} ${x.family}`.trim());
      const list = a.length > 6 ? `${name(a[0])} et al.` : a.length > 1 ? `${a.slice(0, -1).map(name).join(", ")}${a.length > 2 ? "," : ""} and ${name(a[a.length - 1])}` : name(a[0] || { family: "Anonymous" });
      const parts = [`[${n}] ${list}, "${s.title},"`];
      if (s.kind === "web") parts.push(`${s.venue || "Online"}. [Online]. Available: ${link}${accessed ? ` (accessed ${accessed})` : ""}.`);
      else parts.push(`${s.venue ? `${italic(s.venue)}, ` : ""}${s.volume ? `vol. ${s.volume}, ` : ""}${s.issue ? `no. ${s.issue}, ` : ""}${s.pages ? `pp. ${s.pages}, ` : ""}${year}${s.doi ? `, doi: ${s.doi}` : link ? `. [Online]. Available: ${link}` : ""}.`);
      return parts.join(" ");
    }
    case "mla": {
      const first = a[0] ? (a[0].organisation ? a[0].family : `${a[0].family}${a[0].given ? `, ${a[0].given}` : ""}`) : "Anonymous";
      const names = a.length >= 3 ? `${first}, et al.` : a.length === 2 ? `${first}, and ${a[1].given} ${a[1].family}`.trim() : first;
      const container = [italic(s.venue), s.volume && `vol. ${s.volume}`, s.issue && `no. ${s.issue}`, String(year), s.pages && `pp. ${s.pages}`].filter(Boolean).join(", ");
      return `${names}. "${s.title}." ${container}${link ? `, ${link}` : ""}.${accessed ? ` Accessed ${accessed}.` : ""}`;
    }
    case "chicago": {
      const full = (x, i) => (x.organisation ? x.family : i === 0 ? `${x.family}${x.given ? `, ${x.given}` : ""}` : `${x.given} ${x.family}`.trim());
      const names = a.length > 10 ? `${full(a[0], 0)} et al.` : a.length > 1 ? `${a.slice(0, -1).map(full).join(", ")}, and ${full(a[a.length - 1], 1)}` : full(a[0] || { family: "Anonymous" }, 0);
      return `${names}. ${year}. "${s.title}." ${s.venue ? `${italic(s.venue)}` : ""}${issue ? ` ${issue}` : ""}${s.pages ? `: ${s.pages}` : ""}.${link ? ` ${link}.` : ""}`.replace(/\s+\./g, ".");
    }
    case "harvard": {
      const name = (x) => (x.organisation ? x.family : `${x.family}, ${initials(x.given)}`.replace(/,\s*$/, ""));
      const names = a.length > 3 ? `${name(a[0])} et al.` : a.length > 1 ? `${a.slice(0, -1).map(name).join(", ")} and ${name(a[a.length - 1])}` : name(a[0] || { family: "Anonymous" });
      if (s.kind === "web") return `${names} (${year}) ${italic(s.title)}. Available at: ${link}${accessed ? ` (Accessed: ${accessed})` : ""}.`;
      return `${names} (${year}) '${s.title}', ${italic(s.venue) || ""}${issue ? `, ${issue}` : ""}${s.pages ? `, pp. ${s.pages}` : ""}.${link ? ` ${s.doi ? `doi: ${s.doi}` : `Available at: ${link}`}.` : ""}`.replace(/,\s*\./g, ".");
    }
    default: { // APA 7
      const name = (x) => (x.organisation ? x.family : `${x.family}${x.given ? `, ${initials(x.given)}` : ""}`);
      const list = a.length > 20 ? `${a.slice(0, 19).map(name).join(", ")}, … ${name(a[a.length - 1])}` : a.length > 1 ? `${a.slice(0, -1).map(name).join(", ")}, & ${name(a[a.length - 1])}` : name(a[0] || { family: "Anonymous" });
      if (s.kind === "web") return `${list}. (${year}). ${italic(s.title)}. ${s.venue ? `${s.venue}. ` : ""}${link}`.trim();
      const venue = s.venue ? ` ${italic(s.venue)}${s.volume ? `, ${italic(s.volume)}` : ""}${s.issue ? `(${s.issue})` : ""}${s.pages ? `, ${s.pages}` : ""}.` : "";
      return `${list} (${year}). ${s.title}.${venue}${link ? ` ${link}` : ""}`.trim();
    }
  }
}

/**
 * The paper's citations made final, in the asked style, with the list of
 * references they point to. Numbers that match no source are dropped. In
 * IEEE/Vancouver sources are numbered in the order first cited; in the
 * author-date styles [n] becomes (Author, Year) and the list is alphabetical.
 * Only cited sources are listed (all of them if the text cites none).
 */
function citeAndList(texts, sources, style) {
  const order = [];
  for (const text of texts) {
    for (const m of String(text).matchAll(CITE)) {
      for (const n of citeNumbers(m[1])) if (sources[n - 1] && !order.includes(n)) order.push(n);
    }
  }
  const numeric = NUMERIC.has(style);
  const newNumber = new Map(order.map((n, i) => [n, i + 1]));
  const replace = (text) => String(text).replace(new RegExp(`\\s?${CITE.source}`, "g"), (whole, inner, offset, all) => {
    const lead = whole.startsWith(" ") ? " " : "";
    const ns = [...new Set(citeNumbers(inner).filter((n) => newNumber.has(n)))];
    if (!ns.length) return "";
    if (numeric) return `${lead}${ns.map((n) => newNumber.get(n)).sort((x, y) => x - y).map((n) => `[${n}]`).join(", ")}`;
    // "Li et al. [7] found": the name is already in the sentence, so only
    // the year follows it, as author-date styles write a narrative citation.
    const before = all.slice(Math.max(0, offset - 60), offset);
    const s = sources[ns[0] - 1];
    const named = ns.length === 1 && s.authors?.[0] && new RegExp(`\\b${s.authors[0].family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s+et al\\.?|\\s+(and|&)\\s+\\S+)?\\s*$`).test(before);
    if (named) return style === "mla" ? "" : ` (${s.year || "n.d."})`;
    return `${lead}(${ns.map((n) => inText(sources[n - 1], style)).join("; ")})`;
  });
  const listed = order.length ? order.map((n) => sources[n - 1]) : sources.slice();
  let references;
  if (numeric) {
    references = listed.map((s, i) => ({ ...s, n: i + 1, text: formatReference(s, style, i + 1) }));
  } else {
    references = listed
      .map((s) => ({ ...s, text: formatReference(s, style) }))
      .sort((x, y) => x.text.localeCompare(y.text));
    references.forEach((r, i) => { r.n = i + 1; });
  }
  return { texts: texts.map(replace), references };
}

/** The finished paper as one Markdown document. */
function paperMarkdown({ title, author, abstract, keywords, sections, declarationsText, references, style }) {
  const parts = [`# ${title}`, `*${author || "Author Name · Department, Institution · email@example.com"}*`];
  if (abstract) parts.push(`**Abstract** — ${abstract}`);
  if (keywords?.length) parts.push(`**Keywords:** ${keywords.join(", ")}`);
  let number = 0;
  for (const s of sections) {
    if (!s.markdown) continue;
    number++;
    parts.push(`## ${number}. ${s.heading}`, numberSubsections(s.markdown, number, { letters: style === "ieee" }));
  }
  if (declarationsText) parts.push("## Declarations", declarationsText);
  parts.push(style === "mla" ? "## Works Cited" : "## References");
  references.forEach((r) => parts.push(r.text));
  return numberCaptions(parts.join("\n\n"));
}

const ABSTRACT_WRITER = (spelling) => `You write three parts of a structured abstract for a narrative review (the Methods part is written separately). Reply with ONLY this JSON:
{"background": "<2-3 sentences: the problem and the aim of the review>", "results": "<4-6 sentences: the main findings by theme, naming the themes, with figures only as they appear in the text you are given, and the strength of the evidence>", "conclusions": "<2 sentences, in proportion to the evidence>", "keywords": ["<5-6 keywords>"]}
No citations. ${spelling === "uk" ? "British" : "American"} spelling. Together the three parts should be about 180 words.`;

function abstractPrompt(paper, digests) {
  return `Title: ${paper.title}\n\nThe paper's sections, in brief:\n${digests}`;
}

/** The Methods part of the abstract, from the facts. */
function abstractMethods(sel) {
  const dbs = sel.databases?.length ? sel.databases.join(" and ") : sel.web ? "a web search" : "";
  const searched = dbs ? `${dbs} ${sel.databases?.length > 1 ? "were" : "was"} searched on ${sel.date} with ${plural(sel.queries.length, "query", "queries")}` : "";
  const supplied = sel.attached ? `${plural(sel.attached, "paper")} supplied by the author ${sel.attached > 1 ? "were" : "was"} ${searched ? "added" : "reviewed"}` : "";
  const screened = sel.databases?.length ? `; ${sel.screened} records were screened and ${sel.included} works included` : `; ${sel.included} works were included`;
  return `${[searched, supplied].filter(Boolean).join(", and ")}${screened}. Findings were extracted into a structured table and synthesized narratively by theme, without pooling.`.replace(/^./, (c) => c.toUpperCase());
}

/** The structured abstract from the writer's JSON; unsupported sentences dropped. */
function structuredAbstract(text, sel, allowedValues) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  let data = {};
  if (start >= 0 && end > start) {
    try { data = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")); } catch { data = {}; }
  }
  const clean = (v) => {
    const t = String(v || "").replace(/\s+/g, " ").replace(new RegExp(`\\s*${CITE.source}`, "g"), "").trim();
    return dropPieces(t, unsupported(t, [{ abstract: [...allowedValues].join(" ") }], { extraValues: allowedValues }));
  };
  const parts = [
    ["Background", clean(data.background)],
    ["Methods", abstractMethods(sel)],
    ["Results", clean(data.results)],
    ["Conclusions", clean(data.conclusions)],
  ].filter(([, v]) => v);
  const keywords = (Array.isArray(data.keywords) ? data.keywords : []).map((k) => String(k).replace(/[*.\n]/g, "").trim()).filter(Boolean).slice(0, 7);
  return { abstract: parts.length > 1 ? parts.map(([k, v]) => `**${k}:** ${v}`).join(" ") : "", keywords };
}

/** The abstract and keywords from a plain reply (kept for older callers). */
function parseAbstract(text) {
  const t = String(text || "").replace(/^\s*(#+\s*)?\**abstract\**[:.\s—*-]*/i, "").trim();
  const at = t.search(/\n\s*\**(keywords|key words|index terms)\**\s*[:—-]/i);
  const body = (at >= 0 ? t.slice(0, at) : t).replace(/\s+/g, " ").replace(new RegExp(`\\s*${CITE.source}`, "g"), "").trim();
  const keywords = at >= 0
    ? t.slice(at).replace(/^\s*\**(keywords|key words|index terms)\**\s*[:—-]\s*\**/i, "").split(/[,;]/).map((k) => k.replace(/[*.\n]/g, "").trim()).filter(Boolean).slice(0, 7)
    : [];
  return { abstract: body, keywords };
}

/** Values the paper may state of itself: its search counts and dates. */
function ownValues(sel) {
  const flat = [];
  for (const v of Object.values(sel)) {
    if (typeof v === "number" || typeof v === "string") flat.push(v);
    else if (v && typeof v === "object" && !Array.isArray(v)) flat.push(...Object.values(v));
  }
  return numberValues(flat.join(" "));
}

/**
 * The text in its final house style: one spelling, "15%", spaces where a
 * model ran words together ("10million", "etal.", "stageI").
 */
function finish(text, spelling) {
  return tidyPercent(oneSpelling(text, spelling))
    .replace(/\bet ?al\b\.?/g, "et al.")
    .replace(/(\d)(million|billion|thousand|percent|years?|months?|days?|patients|cases|studies)\b/gi, "$1 $2")
    .replace(/\b(stage|Stage|grade|Grade|phase|Phase|type|Type)(I{1,3}V?|IV|\d)\b/g, "$1 $2")
    .replace(/([a-z])\.([A-Z][a-z])/g, "$1. $2")
    .replace(/[ \t]{2,}/g, " ");
}

/** Runs one worker per slot over `count` jobs; returns the ones that failed. */
async function inParallel(count, slots, job, signal) {
  let next = 0;
  const failed = [];
  const worker = async () => {
    while (next < count) {
      if (signal?.aborted) return;
      const index = next++;
      try { await job(index); } catch (err) {
        if (signal?.aborted) return;
        logger.warn("paper.jobFailed", { index, error: err.message });
        failed.push(index);
        await pause(DELAYS.afterFailure, signal);
      }
    }
  };
  await Promise.all(Array.from({ length: slots }, worker));
  return failed;
}

/**
 * Builds the paper, reporting through `send(type, data)`:
 *   status   one-line progress
 *   sources  { count, attached, list: [{ title, year, kind }] }
 *   plan     { title, style, sections: [{ heading }] }
 *   section  { n, heading } / section_failed { n, heading }
 *   done     { title, style, styleName, markdown, references, keywords, abstract, written, failed, selection }
 * `papers`: attached papers, [{ name, text }]. Returns the sections written.
 */
async function buildPaper(topic, { papers = [], preferredProvider, modelLabel, send, signal, fetchImpl }) {
  const state = { provider: providerManager.getBestProvider("normal", preferredProvider) };
  if (!state.provider) throw new Error("No AI model is available right now.");
  const style = citationStyle(topic);
  const spelling = spellingOf(topic);
  const groq = state.provider === "groq";
  const limit = groq ? 14 : MAX_SOURCES;
  const slots = groq ? 1 : 3;

  // 1. The attached papers, read into notes (title, authors, findings).
  const attached = [];
  const toRead = papers.filter((p) => String(p?.text || "").trim().length > 200).slice(0, MAX_ATTACHED);
  for (let i = 0; i < toRead.length; i++) {
    if (signal?.aborted) throw new Error("cancelled");
    send("status", `Reading paper ${i + 1} of ${toRead.length}…`);
    attached.push(await readAttached(state, toRead[i], { modelLabel, signal }));
  }

  // 2. The search: a query per sub-area, in two databases.
  const subject = paperSubject(topic) || attached.map((a) => a.title).join("; ").slice(0, 200);
  const sel = { date: new Date().toISOString().slice(0, 10), queries: [subject], attached: attached.length, limit, retrieved: 0, byDatabase: {}, duplicates: 0, retracted: 0, type: 0, incomplete: 0, noAbstract: 0, screened: 0, offTopic: 0, background: 0, relevant: 0, notRead: 0, fullTexts: 0 };
  let eligible = [];
  if (subject) {
    send("status", "Planning the literature search…");
    try {
      const { text } = await writeWithFallback(state, `Review topic: ${subject}\nRequest: ${topic}`, { maxTokens: 800, modelLabel, signal, system: QUERY_PLANNER, continues: 0, logName: "paper.queriesFailed" });
      sel.queries = parseQueries(text, subject);
    } catch (err) {
      if (signal?.aborted) throw err;
    }
    send("status", `Searching OpenAlex and Europe PMC (${plural(sel.queries.length, "query", "queries")})…`);
    try {
      const search = await searchLiterature(sel.queries, { signal, fetchImpl, mainQuery: subject });
      Object.assign(sel, search.counts);
      sel.databases = search.databases;
      eligible = search.eligible;
    } catch (err) {
      if (signal?.aborted) throw err;
      logger.warn("paper.searchFailed", { error: err.message });
    }
    if (!eligible.length && !attached.length) {
      try {
        const res = await withTimeout(searchWeb(`${subject} research study findings`), 15000, "Search timeout");
        eligible = webSources(res?.results);
        if (eligible.length) { sel.web = true; sel.databases = []; }
      } catch (err) {
        logger.warn("paper.webFailed", { error: err.message });
      }
    }
  }
  const attachedKeys = new Set(attached.map((a) => titleKey(a.title)));
  eligible = eligible.filter((s) => !attachedKeys.has(titleKey(s.title))).slice(0, groq ? 60 : 160);
  sel.autoExcluded = sel.noAbstract + sel.incomplete + sel.type + sel.retracted;

  // 3. Screening every eligible record: only works about the topic itself.
  sel.screened = eligible.length;
  if (eligible.length) {
    send("status", `Screening ${eligible.length} records by title and abstract…`);
    const size = groq ? 8 : 20;
    const batches = [];
    for (let i = 0; i < eligible.length; i += size) batches.push(eligible.slice(i, i + size).map((s, j) => ({ id: i + j + 1, s })));
    const verdicts = new Map();
    const failed = await inParallel(batches.length, slots, async (b) => {
      const { text } = await writeWithFallback(state, screenerPrompt(subject, batches[b]), { maxTokens: 3000, modelLabel, signal, system: SCREENER, continues: 0, logName: "paper.screenFailed" });
      for (const [id, v] of parseScreening(text, batches[b])) verdicts.set(id, v);
    }, signal);
    if (failed.length === batches.length) throw new Error("The records couldn't be screened right now. Please try again in a minute.");
    eligible.forEach((s, i) => { s.screen = verdicts.get(i + 1) || { relevance: "background", design: "other" }; });
  }
  const relevant = eligible.filter((s) => s.screen?.relevance === "core");
  sel.offTopic = eligible.filter((s) => s.screen?.relevance === "off").length;
  sel.background = eligible.length - relevant.length - sel.offTopic;
  sel.relevant = relevant.length;
  const chosen = rankForReading(relevant, Math.max(0, limit - attached.length));
  sel.notRead = relevant.length - chosen.length;

  // 4. Full texts, where open access.
  const openAccess = chosen.filter((s) => s.pmcid && (s.openAccess || s.database === "Europe PMC"));
  if (openAccess.length) {
    send("status", `Reading full texts (${openAccess.length} open access)…`);
    await inParallel(openAccess.length, 4, async (k) => {
      const text = await fullText(openAccess[k].pmcid, { signal, fetchImpl });
      if (text.length > 2000) { openAccess[k].fullText = text; openAccess[k].checkText = text; }
    }, signal);
  }

  // 5. Data extraction, from each work's whole abstract and results.
  const candidates = [...attached, ...chosen];
  sel.fullTexts = candidates.filter((s) => s.fullText || s.kind === "attached").length;
  send("status", `Extracting the findings of ${candidates.length} works…`);
  const batchSize = groq ? 3 : 6;
  const batches = [];
  for (let i = 0; i < candidates.length; i += batchSize) batches.push(candidates.slice(i, i + batchSize).map((s, j) => ({ id: i + j + 1, s })));
  const rows = new Map();
  const extract = async (batch) => {
    const { text } = await writeWithFallback(state, (provider) => extractorPrompt(subject, batch, provider), { maxTokens: 4000, modelLabel, signal, system: EXTRACTOR, continues: 0, logName: "paper.extractFailed" });
    for (const [id, row] of parseExtraction(text, batch)) rows.set(id, row);
  };
  await inParallel(batches.length, slots, (b) => extract(batches[b]), signal);
  // A work the extractor missed (or gave no finding for) is tried on its own.
  const missing = batches.flat().filter((b) => !rows.get(b.id)?.finding);
  await inParallel(missing.length, slots, (k) => extract([missing[k]]), signal);
  const sources = candidates.map((s, i) => {
    const row = rows.get(i + 1) || {};
    return {
      ...s,
      row: {
        design: row.design || (s.kind === "attached" ? "Paper supplied by the author" : s.screen?.design || "Not reported"),
        population: row.population || "Not reported",
        approach: row.approach || "Not reported",
        sample: row.sample || "Not reported",
        finding: row.finding || "",
        background: row.background || "",
      },
    };
  });
  sel.included = sources.length;
  sel.preprints = sources.filter((s) => s.type === "preprint").length;
  if (sources.length < 3 && !attached.length) throw new Error("Too few published works on this exact topic could be found to write a review. Try a broader topic, or attach the papers you want to use.");
  send("sources", { count: sources.length, attached: attached.length, list: sources.map((s) => ({ title: s.title, year: s.year, kind: s.kind })) });

  // 6. The plan: themes, each with its own works.
  send("status", "Planning the review…");
  let plan;
  try {
    const { text } = await writeWithFallback(state, planPrompt(topic, sources), { maxTokens: 2500, modelLabel, signal, continues: 0, system: PLANNER, logName: "paper.planFailed" });
    plan = parsePlan(text, topic, sources.length);
  } catch (err) {
    if (signal?.aborted) throw err;
    plan = parsePlan("", topic, sources.length);
  }
  const paper = {
    topic,
    title: plan.title,
    keywords: plan.keywords,
    sections: sectionsFor(plan),
    search: sel.databases?.length ? `${sel.databases.join(" and ")}, searched ${sel.date}` : sel.web ? "web search" : "papers supplied by the author",
  };
  send("plan", { title: paper.title, style: STYLE_NAMES[style], sections: paper.sections.map((s) => ({ heading: s.heading })) });

  // 7. The sections: Methods from the facts; the rest written, checked
  //    sentence by sentence, then verified against the sources' texts.
  const extraValues = ownValues(sel);
  const methodsIndex = paper.sections.findIndex((s) => s.code);
  paper.sections[methodsIndex].markdown = methodsSection(sel, sources, spelling);
  send("section", { n: methodsIndex + 1, heading: "Methods" });
  const toWrite = paper.sections.map((s, i) => i).filter((i) => !paper.sections[i].code);
  let written = 1;
  const system = writerRules(spelling);
  const firstTheme = paper.sections.find((s) => s.key === "theme0");
  const writeSection = async (index) => {
    const section = paper.sections[index];
    send("status", `Writing ${section.heading}…`);
    const { text } = await writeWithFallback(state, (provider) => sectionPrompt(paper, index, sources, provider), { maxTokens: SECTION_TOKENS, modelLabel, signal, system, logName: "paper.sectionFailed" });
    send("status", `Checking ${section.heading} against its sources…`);
    const checked = await checkSection(state, cleanSection(text, section.heading), sources, { extraValues, modelLabel, signal });
    section.markdown = checked.text;
    const verified = await verifySection(state, section, sources, { extraValues, modelLabel, signal });
    // A verifier's correction is checked like the rest.
    section.markdown = dropPieces(section.markdown, unsupported(section.markdown, sources, { extraValues }));
    logger.info("paper.sectionChecked", { section: section.key, fixed: checked.fixed, dropped: checked.dropped, verified });
    if (section === firstTheme) section.markdown = `${themesTable(plan, sources)}\n\n${section.markdown}`;
    if (section.key === "discussion") section.markdown = `${section.markdown}\n\n${reviewLimitations(sel)}`;
    written++;
    send("section", { n: index + 1, heading: section.heading });
  };
  const retry = await inParallel(toWrite.length, slots, (k) => writeSection(toWrite[k]), signal);
  let failed = 0;
  for (const k of retry.sort((a, b) => a - b)) {
    if (signal?.aborted) break;
    await pause(DELAYS.secondPass, signal);
    const index = toWrite[k];
    try { await writeSection(index); } catch {
      if (signal?.aborted) break;
      failed++;
      send("section_failed", { n: index + 1, heading: paper.sections[index].heading });
    }
  }
  if (signal?.aborted) throw new Error("cancelled");
  if (written < Math.ceil(paper.sections.length / 2)) throw new Error("Too few sections could be written right now. Please try again in a minute.");

  // 8. The editor reads the whole paper, with Table 1, for contradictions.
  const body = () => paper.sections.filter((s) => s.markdown && !s.code).map((s) => `## ${s.heading}\n\n${s.markdown}`).join("\n\n");
  send("status", "Editing the whole paper for consistency…");
  try {
    const table = sources.map((s, i) => `[${i + 1}] ${shortAuthors(s)} (${s.year}): ${s.row.design}; sample ${s.row.sample}; finding: ${s.row.finding || "Not reported"}`).join("\n");
    const { text } = await writeWithFallback(state, `TITLE: ${paper.title}\n\nTABLE 1 (included works):\n${table}\n\n${body()}`, { maxTokens: 4000, modelLabel, signal, system: EDITOR(spelling), continues: 0, logName: "paper.editFailed" });
    let applied = 0;
    for (const fix of parseFixes(text)) {
      if (fix.find.trim().length < 8) continue;
      if (fix.replace.trim() && unsupported(fix.replace, sources, { extraValues }).some((f) => f.reasons.some((r) => r.startsWith("states")))) continue;
      const section = paper.sections.find((s) => s.markdown && !s.code && s.markdown.split(fix.find).length === 2);
      if (!section) continue;
      section.markdown = section.markdown.replace(fix.find, keepStop(fix.find, fix.replace));
      applied++;
    }
    logger.info("paper.edited", { applied });
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // 9. The structured abstract: Methods from the facts, the rest from what
  //    was written, with only figures the paper states.
  send("status", "Writing the abstract…");
  const digests = paper.sections
    .filter((s) => s.markdown && !s.code)
    .map((s) => `## ${s.heading}\n${s.markdown.replace(CITE, "").replace(/\|[^\n]*\|/g, "").replace(/\s+/g, " ").slice(0, 1100)}`)
    .join("\n\n");
  let abstract = "";
  let keywords = paper.keywords;
  try {
    const { text } = await writeWithFallback(state, abstractPrompt(paper, digests), { maxTokens: 1500, modelLabel, signal, system: ABSTRACT_WRITER(spelling), continues: 0, logName: "paper.abstractFailed" });
    const allowed = numberValues(body());
    extraValues.forEach((v) => allowed.add(v));
    const parsed = structuredAbstract(text, sel, allowed);
    abstract = parsed.abstract;
    if (parsed.keywords.length) keywords = parsed.keywords;
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  if (!abstract) abstract = `**Methods:** ${abstractMethods(sel)}`;

  // 10. Citations and references, built from the real sources only.
  const live = paper.sections.filter((s) => s.markdown);
  const { texts, references } = citeAndList(live.map((s) => s.markdown), sources, style);
  live.forEach((s, i) => { s.markdown = finish(texts[i], spelling); });
  const markdown = paperMarkdown({
    title: finish(paper.title, spelling),
    abstract: finish(abstract, spelling),
    keywords,
    sections: paper.sections,
    declarationsText: declarations(spelling),
    references,
    style,
  });
  send("done", {
    title: paper.title,
    style,
    styleName: STYLE_NAMES[style],
    markdown,
    abstract,
    keywords,
    references: references.map(({ n, kind, type, title, authors, year, venue, volume, issue, pages, doi, url, accessed, text }) => ({ n, kind, type, title, authors, year, venue, volume, issue, pages, doi, url, accessed, text })),
    selection: { ...sel },
    written,
    failed,
  });
  return written;
}

module.exports = {
  buildPaper,
  citationStyle,
  paperSubject,
  splitName,
  abstractFromIndex,
  webSources,
  parseReading,
  parseQueries,
  parseExtraction,
  parsePlan,
  sectionsFor,
  cleanSection,
  citeAndList,
  formatReference,
  parseAbstract,
  structuredAbstract,
  abstractMethods,
  paperMarkdown,
  methodsSection,
  themesTable,
  selectionFigure,
  sectionPrompt,
  planPrompt,
  writerRules,
  finish,
  keepStop,
  applyFixList,
};
