// A research paper on a topic ("write a research paper on microplastics in
// IEEE format"), or from papers the user attached ("make a research paper
// from these 3 papers"), in a proper academic format.
//
// It is written as what it honestly is: a narrative review. A reviewer of
// an early paper found it claiming a PRISMA search, a meta-analysis, budget
// modelling and an expert panel that never happened, and figures its
// sources never gave. So now:
// - The literature search is real (OpenAlex, by relevance and by citations)
//   and every record is accounted for; the Methods section, the selection
//   diagram and the table of included works are written by code from those
//   facts, never by the model.
// - Each work's design, setting, approach, sample and finding are extracted
//   from its own abstract (or the supplied paper's text); off-topic works
//   are screened out.
// - The works are grouped into themes, each discussed in one place.
// - The model may cite only the numbered sources, and every figure it writes
//   is checked against the cited source's text (paperChecks): an unsupported
//   sentence is corrected, or removed.
// - An editor reads the whole paper for contradictions and overclaiming.
// - Citations, references, numbering, spelling and declarations are done by
//   code, in the asked style.
// The app turns it into a PDF, a Word file, LaTeX, BibTeX and Markdown.

const logger = require("../utils/logger");
const providerManager = require("./ProviderManager");
const { writeWithFallback, pause, DELAYS } = require("./courseService");
const { searchWeb } = require("../controllers/searchController");
const { withTimeout } = require("../utils/withTimeout");
const {
  CITE, citeNumbers, numberValues, claimedNumbers, unsupported, dropPieces, authorYearToCites,
  tidyPercent, oneSpelling, spellingOf, numberSubsections, numberCaptions, cleanIssue,
} = require("./paperChecks");

const SECTION_TOKENS = 5000;
const MAX_ATTACHED = 5;
const ATTACHED_CHARS = 24000;
// Works read in full (Groq: 12, for its per-minute budget).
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

// ── Sources ──────────────────────────────────────────────────────────────

/** "Alice B. Smith" -> { given: "Alice B.", family: "Smith" }. */

// ── Sources ──────────────────────────────────────────────────────────────

/** "Alice B. Smith" -> { given: "Alice B.", family: "Smith" }. */
function splitName(name) {
  const clean = String(name || "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (clean.includes(",")) {
    const [family, given] = clean.split(",").map((s) => s.trim());
    return { given: given || "", family: family || clean };
  }
  const parts = clean.split(" ");
  if (parts.length === 1) return { given: "", family: parts[0] };
  // "van der Berg", "de la Cruz": the particle stays with the family name.
  let i = parts.length - 1;
  while (i > 1 && /^(van|von|der|den|de|del|della|da|di|la|le|du|bin|al)$/i.test(parts[i - 1])) i--;
  return { given: parts.slice(0, i).join(" "), family: parts.slice(i).join(" ") };
}

/** OpenAlex keeps abstracts as word -> positions; this puts them back in order. */
function abstractFromIndex(index) {
  if (!index || typeof index !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const p of Array.isArray(positions) ? positions : []) if (Number.isInteger(p) && p < 5000) words[p] = word;
  }
  return words.filter(Boolean).join(" ");
}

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

// ── Search and screening ─────────────────────────────────────────────────
// Every record is accounted for, so the Methods section and the selection
// diagram can state exactly what happened to it.

// Work types a review can draw evidence from. Editorials, letters, errata,
// datasets, front matter and the like are excluded.
const USABLE_TYPES = new Set(["article", "review", "book-chapter", "preprint", "proceedings-article", "report", "dissertation", "book", "", undefined]);
// Primary studies first, then reviews and chapters; unreviewed preprints last.
const TYPE_RANK = { article: 0, "proceedings-article": 1, review: 2, "book-chapter": 3, book: 3, report: 4, dissertation: 4, preprint: 5 };

/** OpenAlex results screened: the usable sources, and why the rest were dropped. */
function screenOpenAlex(results = []) {
  const counts = { retrieved: results.length, duplicates: 0, retracted: 0, type: 0, incomplete: 0, noAbstract: 0 };
  const seen = new Set();
  const sources = [];
  for (const w of results) {
    const title = String(w?.title || w?.display_name || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    const key = title.toLowerCase().replace(/[^a-z0-9]/g, "") || String(w?.id || Math.random());
    if (seen.has(key)) { counts.duplicates++; continue; }
    seen.add(key);
    if (w?.is_retracted) { counts.retracted++; continue; }
    if (!USABLE_TYPES.has(w?.type)) { counts.type++; continue; }
    const year = Number(w?.publication_year) || null;
    const authors = (Array.isArray(w?.authorships) ? w.authorships : []).map((a) => splitName(a?.author?.display_name)).filter(Boolean).slice(0, 30);
    if (!title || !authors.length || !year) { counts.incomplete++; continue; }
    const abstract = abstractFromIndex(w?.abstract_inverted_index).slice(0, 2000);
    // Without an abstract nothing the paper says about a work can be checked.
    if (abstract.length < 200) { counts.noAbstract++; continue; }
    const location = w?.primary_location || {};
    const biblio = w?.biblio || {};
    const doi = String(w?.doi || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    sources.push({
      kind: "paper",
      type: w?.type || "article",
      title,
      authors,
      year,
      venue: String(location?.source?.display_name || "").trim(),
      volume: biblio.volume ? String(biblio.volume).trim() : "",
      issue: cleanIssue(biblio.issue),
      pages: biblio.first_page ? `${biblio.first_page}${biblio.last_page && biblio.last_page !== biblio.first_page ? `–${biblio.last_page}` : ""}` : "",
      doi,
      url: doi ? `https://doi.org/${doi}` : String(location?.landing_page_url || w?.id || ""),
      citedBy: Number(w?.cited_by_count) || 0,
      abstract,
    });
  }
  return { sources, counts };
}

/** The usable sources alone (kept for callers that only want those). */
const parseOpenAlex = (data) => screenOpenAlex(Array.isArray(data?.results) ? data.results : []).sources;

const OPENALEX_FIELDS = "id,doi,title,display_name,publication_year,type,authorships,primary_location,biblio,abstract_inverted_index,cited_by_count,is_retracted";

async function openAlexResults(query, { sort, perPage, signal, fetchImpl = globalThis.fetch }) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${perPage}${sort ? `&sort=${sort}` : ""}&select=${OPENALEX_FIELDS}`;
  const timeout = AbortSignal.timeout(20000);
  const res = await fetchImpl(url, { headers: { "User-Agent": "VetroAI research-paper writer" }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  const data = await res.json();
  return Array.isArray(data?.results) ? data.results : [];
}

/**
 * The literature search: the query by relevance, and the same query by
 * citations (the landmark studies a reviewer expects to see). Returns the
 * records and what was done to them.
 */
async function searchLiterature(query, { signal, fetchImpl } = {}) {
  const [byRelevance, byCitations] = await Promise.all([
    openAlexResults(query, { perPage: 50, signal, fetchImpl }),
    openAlexResults(query, { sort: "cited_by_count:desc", perPage: 25, signal, fetchImpl }).catch(() => []),
  ]);
  const { sources, counts } = screenOpenAlex([...byRelevance, ...byCitations]);
  return { sources, counts, query, database: "OpenAlex", date: new Date().toISOString().slice(0, 10) };
}

/**
 * The works to read in full: primary studies before reviews, chapters and
 * preprints; among equals the more relevant (earlier) and the more cited.
 */
function pickSources(found, limit) {
  return found
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const rank = (x) => TYPE_RANK[x.s.type] ?? 2;
      const score = (x) => rank(x) * 12 + x.i / 4 - Math.log10(1 + (x.s.citedBy || 0)) * 2;
      return score(a) - score(b);
    })
    .slice(0, limit)
    .map(({ s }) => s);
}

// ── Data extraction (and screening for relevance) ────────────────────────

const EXTRACTOR = `You extract data from research abstracts for a literature review table. Use ONLY the text given for each work; never add knowledge of your own. Reply with ONLY this JSON:
{"rows": [{"id": <id>, "relevant": true, "design": "...", "population": "...", "approach": "...", "sample": "...", "finding": "..."}]}
- relevant: false when the work is not actually about the review topic (only its words overlap).
- design: the kind of work, e.g. "Randomized controlled trial", "Prospective cohort", "Retrospective diagnostic accuracy study", "Systematic review and meta-analysis", "Narrative review", "Modelling study", "Conference paper", "Book chapter", "Editorial".
- population: the condition, setting or population studied.
- approach: the method, model, tool or intervention.
- sample: the data or sample size exactly as written, or "Not reported".
- finding: the main result in at most 30 words, with figures copied exactly as written.
Write "Not reported" for anything the text doesn't state.`;

function extractorPrompt(subject, batch, provider) {
  const chars = provider === "groq" ? 700 : 1800;
  return `Review topic: ${subject}\n\n${batch.map(({ id, s }) => `--- WORK ${id} ---\nTitle: ${s.title}\nType: ${s.kind === "attached" ? "paper supplied by the author" : s.type || "article"}\n${s.kind === "attached" ? "Notes" : "Abstract"}: ${String(s.abstract || "").slice(0, chars)}`).join("\n\n")}`;
}

/** The extractor's rows by id; figures it gives that the text doesn't have are refused. */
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
    const source = `${item.s.title} ${item.s.abstract} ${item.s.checkText || ""}`;
    const clean = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max) || "Not reported";
    const checked = (v, max) => {
      const value = clean(v, max);
      return unsupported(value, [{ abstract: source }]).length && claimedNumbers(value).length ? "" : value;
    };
    byId.set(item.id, {
      relevant: row.relevant !== false,
      design: clean(row.design, 60),
      population: clean(row.population, 90),
      approach: clean(row.approach, 90),
      sample: checked(row.sample, 80) || "Not reported",
      finding: checked(row.finding, 260) || firstSentence(item.s.abstract),
    });
  }
  return byId;
}

function firstSentence(text) {
  const words = String(text || "").split(/(?<=[.!?])\s+/).find((x) => x.length > 40) || String(text || "");
  return words.split(/\s+/).slice(0, 30).join(" ").replace(/[,;:]?$/, words.split(/\s+/).length > 30 ? "…" : "");
}

// ── Plan ─────────────────────────────────────────────────────────────────

const PLANNER = "You plan academic narrative reviews. Reply with JSON only.";

function planPrompt(topic, sources) {
  return `Plan a narrative review article for this request: ${topic}

The included works (use their numbers):
${sources.map((s, i) => `[${i + 1}] ${s.title} (${s.year || "n.d."}). ${s.row?.design || ""}; ${s.row?.population || ""}; ${s.row?.approach || ""}`).join("\n")}

Reply with ONLY this JSON, nothing before or after it:
{"title": "<a precise academic title for a narrative review>", "keywords": ["<5-6 keywords>"], "themes": [{"heading": "<theme>", "points": ["<what it covers>"], "sources": [<numbers>]}]}
Group the works into 3-4 themes that organise the evidence (for example by application, method, outcome or setting). Every work belongs to exactly one theme, the one where it matters most, so no study is discussed in several places. Each theme heading names its subject plainly (no "Results and Analysis", no "Literature Review"). The title must describe what the review really covers.`;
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
    .filter((t) => t.heading && !/^(abstract|introduction|methods?|methodology|discussion|conclusions?|references?|results( and analysis)?|literature review)$/i.test(t.heading))
    .slice(0, 5)
    .map(({ wanted, ...t }) => ({ ...t, sources: wanted.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= count && !used.has(n) && used.add(n)) }));
  // Works the plan left out join the theme they fit least badly: the last one.
  const left = Array.from({ length: count }, (_, i) => i + 1).filter((n) => !used.has(n));
  const usable = themes.length >= 2;
  const finalThemes = usable ? themes : [{ heading: "Current Evidence", points: ["what the included works report, compared and contrasted"], sources: [] }];
  finalThemes[finalThemes.length - 1].sources.push(...(usable ? left : Array.from({ length: count }, (_, i) => i + 1)));
  for (const t of finalThemes) if (!t.points.length) t.points = [t.heading];
  const title = String(data?.title || "").trim().slice(0, 220);
  return {
    title: title || (paperSubject(topic) ? `${paperSubject(topic)[0].toUpperCase()}${paperSubject(topic).slice(1)}: A Narrative Review` : "A Narrative Review"),
    keywords: (Array.isArray(data?.keywords) ? data.keywords : []).map((k) => String(k).trim()).filter(Boolean).slice(0, 7),
    themes: finalThemes,
  };
}

/** The paper's sections: Introduction, Methods (built by code), themes, Discussion, Conclusion. */
function sectionsFor(plan) {
  return [
    { key: "intro", heading: "Introduction", words: 650, points: ["the problem and why it matters, with figures only where a source gives them", "what is known and the gap this review addresses", "the aim and the questions of this review, stated once", "how the article is organized"] },
    { key: "methods", heading: "Methods", code: true },
    ...plan.themes.map((t, i) => ({ key: `theme${i}`, heading: t.heading, words: Math.min(1300, 450 + 150 * t.sources.length), points: t.points, sources: t.sources })),
    { key: "discussion", heading: "Discussion", words: 1000, points: ["the main findings across the themes, interpreted rather than repeated", "how strong the evidence is: designs, retrospective versus prospective data, sample sizes, consistency", "harms and biases that apply to this topic (for example false positives, overdiagnosis, lead-time and length bias, dataset bias, generalisability)", "implications for practice and for research"] },
    { key: "conclusion", heading: "Conclusion", words: 300, points: ["what the evidence does and does not show, in proportion to its strength", "the most important next steps"] },
  ];
}

// ── Writing ──────────────────────────────────────────────────────────────

const BUZZWORDS = "pivotal, underscores, ecosystem, holistic, transformative, paradigm shift, revolutionize, game-changer, delve, landscape, tapestry, seamless, cutting-edge, unprecedented, harness, unlock, robust (unless statistical), crucial, vital, groundbreaking, catalyst";

function writerRules(spelling) {
  return `You are VetroAI, writing one section of a narrative review article for an academic journal. Write in Markdown only: no chat, no preamble, no heading for the section itself (it is added for you); use ### for sub-headings, without numbers (they are numbered for you).

What this paper is: a narrative review of the numbered SOURCES. It is not a systematic review or meta-analysis. Never claim or describe a search protocol, PRISMA, registration, pooled or meta-analytic estimates, risk-of-bias tools, subgroup or sensitivity analyses, economic or budget modelling, simulations, an expert panel, surveys, interviews, participants, or any experiment or data collection by the authors. The Methods section is written separately; don't describe methods.

Evidence (most important):
- Every claim about a study is supported by its source number in square brackets, [n] or [n, m], right after the claim. Use only the numbers in SOURCES. Never cite by author name and year.
- A figure (percentage, AUC, sensitivity, sample size, cost, count) may only be written if the cited source's text below contains that exact figure. Copy it exactly. If you are not sure, describe the finding without the number.
- General background (disease burden, guidelines, regulations, named datasets or programmes) needs a source from SOURCES; if none supports it, state it in general terms without figures or names.
- Report what each source actually is: a review summarises others' results, a chapter or editorial gives views, a preprint is not peer reviewed. Say "reported", "suggested" or "found in a retrospective dataset" as the design warrants.
- Be proportionate: no claims of superiority, of survival or mortality benefit, or of "new standards" unless a cited trial shows it. Note when evidence is retrospective, small or single-centre.

Style:
- Formal, precise, third person. Paragraphs of 4-7 sentences that each develop one idea. Compare and contrast studies instead of listing them one by one.
- ${spelling === "uk" ? "British" : "American"} English spelling throughout. Write percentages as 15% (no space).
- Use one term for one concept throughout. Avoid these words: ${BUZZWORDS}.
- A table only where it compares several studies on the same attributes; put its caption on the line above it as "**Table:** <caption>". Refer to it as "the table below".
- Formulas in LaTeX ($...$) only when essential.`;
}

function sourceDetail(s, n, { chars }) {
  const who = s.authors?.length ? `${s.authors[0].family}${s.authors.length > 2 ? " et al." : s.authors.length === 2 ? ` and ${s.authors[1].family}` : ""}` : "Unknown";
  const r = s.row || {};
  return `[${n}] ${who} (${s.year || "n.d."}). ${s.title}.${s.venue ? ` ${s.venue}.` : ""} Type: ${r.design || s.type || "article"}${s.kind === "attached" ? " (supplied by the author)" : s.type === "preprint" ? " (preprint, not peer reviewed)" : ""}.
${s.kind === "attached" ? "Notes" : "Abstract"}: ${String(s.abstract || "").slice(0, chars)}`;
}

const sourceBrief = (s, n) => `[${n}] ${s.title} (${s.year || "n.d."}) — ${s.row?.design || s.type || "article"}; ${s.row?.finding || ""}`;

function sectionPrompt(paper, index, sources, provider) {
  const section = paper.sections[index];
  const groq = provider === "groq";
  const outline = paper.sections.map((s, i) => `${i + 1}. ${s.heading}${i === index ? "   <- write this one" : s.sources?.length ? ` (covers sources ${s.sources.join(", ")})` : ""}`).join("\n");
  // A theme reads its own works in full; other sections see every work in brief.
  const own = section.sources?.length ? section.sources : [];
  const detailed = own.map((n) => sourceDetail(sources[n - 1], n, { chars: groq ? 500 : 1800 })).join("\n\n");
  const brief = sources.map((s, i) => (own.includes(i + 1) ? null : sourceBrief(s, i + 1))).filter(Boolean).join("\n");
  const others = section.key === "intro" || section.key === "discussion" || section.key === "conclusion"
    ? sources.map((s, i) => sourceDetail(s, i + 1, { chars: groq ? 220 : 700 })).join("\n\n")
    : "";
  return `Review title: ${paper.title}
Request: ${paper.topic}
${paper.search ? `This review draws on ${sources.length} works (Methods: ${paper.search}).\n` : ""}
Sections of the review:
${outline}

Write section ${index + 1}, "${section.heading}", covering: ${section.points.join("; ")}.
About ${section.words} words. Don't repeat what other sections cover: their works are discussed there. Finish the section completely.
${section.key === "conclusion" ? "No citations are needed in the conclusion unless a sentence names a specific finding.\n" : ""}
SOURCES:
${detailed || others}${detailed && brief ? `\n\nOther works in the review (cite only if needed for comparison):\n${brief}` : ""}`;
}

/**
 * A section as the model wrote it, made safe to place: its own heading, any
 * references list it added anyway, and stray chat lines are removed, and
 * headings inside it become sub-headings.
 */
function cleanSection(text, heading) {
  let t = String(text || "").replace(/\r/g, "").trim();
  t = t.replace(/^\s*(sure|certainly|here is|here's)[^\n]*\n+/i, "");
  const words = heading.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  t = t.replace(/^#{1,6}[^\n]*\n+/, (line) => (words.some((w) => line.toLowerCase().includes(w)) || /section/i.test(line) ? "" : line));
  const refs = t.search(/^\s*(#{1,6}\s*|\*\*)?(references|bibliography|works cited)\b[*:\s]*$/im);
  if (refs > 0) t = t.slice(0, refs);
  return t.replace(/^#{1,2}(?!#)\s*/gm, "### ").replace(/^#{5,}\s*/gm, "#### ").trim();
}

// ── Checking ─────────────────────────────────────────────────────────────

const FIXER = `You correct sentences in an academic review so that every statement is supported by its sources. Reply with ONLY this JSON: {"fixes": [{"find": "<the sentence exactly as given>", "replace": "<the corrected sentence>"}]}
For each sentence: keep its point, but use only figures that appear in the given source text, or describe the finding without a number; cite with [n] numbers only; never claim methods the review did not use (it is a narrative review). If a sentence can't be saved, replace it with an empty string.`;

/**
 * The section with every unsupported sentence corrected, or taken out when
 * the correction is still unsupported.
 */
async function checkSection(state, text, sources, { extraValues, modelLabel, signal }) {
  let current = authorYearToCites(text, sources);
  let flagged = unsupported(current, sources, { extraValues });
  if (!flagged.length) return { text: current, fixed: 0, dropped: 0 };
  const cited = [...new Set(flagged.flatMap((f) => f.cited))].slice(0, 8);
  const prompt = (provider) => `SENTENCES TO CORRECT:\n${flagged.slice(0, 25).map((f, i) => `${i + 1}. ${f.text}\n   Problem: ${f.reasons.join("; ")}`).join("\n")}\n\nSOURCE TEXT:\n${cited.map((n) => sourceDetail(sources[n - 1], n, { chars: provider === "groq" ? 600 : 2000 })).join("\n\n") || "(no source supports these figures)"}`;
  let fixed = 0;
  try {
    const { text: reply } = await writeWithFallback(state, prompt, { maxTokens: 3000, modelLabel, signal, system: FIXER, continues: 0, logName: "paper.fixFailed" });
    for (const fix of parseFixes(reply)) {
      const at = current.indexOf(fix.find);
      if (at < 0 || !flagged.some((f) => f.text === fix.find)) continue;
      current = current.slice(0, at) + fix.replace + current.slice(at + fix.find.length);
      fixed++;
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  current = authorYearToCites(current, sources);
  flagged = unsupported(current, sources, { extraValues });
  return { text: dropPieces(current, flagged), fixed, dropped: flagged.length };
}

/** parseFixes without the 12-character minimum (whole sentences are unique enough). */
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

const EDITOR = (spelling) => `You are the handling editor of an academic journal, checking a whole narrative review before publication. Find real problems only:
- contradictions: the same result given as different figures or described differently in two places; statements in one section that conflict with another;
- claims stronger than the evidence ("outperforms", "establishes new standards", survival or mortality benefits, "proves") where the cited studies are retrospective, small, reviews or opinion;
- one study's findings repeated in several sections (shorten the later mention);
- the abstract or title describing a scope that the body doesn't cover, or the reverse;
- different terms used for the same concept (pick one);
- spelling that is not ${spelling === "uk" ? "British" : "American"} English; these words: ${BUZZWORDS};
- a relative change written as if it were absolute (say "a relative increase of 10% (from 5% to 5.5%)").
Never add figures that are not already in the text. Reply with ONLY this JSON: {"fixes": [{"find": "<exact text, long enough to be unique>", "replace": "<corrected text>"}]}. At most 30 fixes. If nothing needs fixing, reply {"fixes": []}.`;

// ── Methods, tables, declarations (written by code: always true) ─────────

const cell = (v) => String(v || "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const shortAuthors = (s) => (s.authors?.length ? `${s.authors[0].family}${s.authors.length > 2 ? " et al." : s.authors.length === 2 ? ` and ${s.authors[1].family}` : ""}` : "Anonymous");

function selectionFigure(sel) {
  const lines = ["```mermaid", "flowchart TD"];
  if (sel.database) {
    lines.push(`  A["Records identified in ${sel.database} (n = ${sel.retrieved})"] --> B["Records after duplicates removed (n = ${sel.retrieved - sel.duplicates})"]`);
    lines.push(`  B --> C["Records excluded automatically (n = ${sel.autoExcluded}): no abstract ${sel.noAbstract}, incomplete record ${sel.incomplete}, ineligible type ${sel.type}, retracted ${sel.retracted}"]`);
    lines.push(`  B --> D["Records ranked for full reading (n = ${sel.ranked})"]`);
    lines.push(`  D --> E["Not read: lower ranked (n = ${sel.notRead})"]`);
    lines.push(`  D --> F["Screened by title and abstract (n = ${sel.screened})"]`);
    lines.push(`  F --> G["Excluded as off-topic (n = ${sel.offTopic})"]`);
    lines.push(`  F --> H["Works included in the review (n = ${sel.included})"]`);
  } else {
    lines.push(`  H["Works included in the review (n = ${sel.included})"]`);
  }
  if (sel.attached) lines.push(`  I["Papers supplied by the author (n = ${sel.attached})"] --> H`);
  lines.push("```");
  return lines.join("\n");
}

/**
 * The Methods section: what was actually done, with real dates, query and
 * counts, its selection diagram and the table of included works.
 */
function methodsSection(sel, sources, spelling) {
  const s = (uk, us) => (spelling === "uk" ? uk : us);
  const parts = [];
  parts.push("### Design");
  parts.push(`This article is a narrative review. It was not designed or conducted as a systematic review or meta-analysis: no protocol was registered, no pooled estimates were calculated, and no formal risk-of-bias assessment was performed. These limits are discussed in the Discussion.`);
  parts.push("### Search");
  if (sel.database) {
    parts.push(`The ${sel.database} index of scholarly works was searched on ${sel.date} with the query "${sel.query}". Results were retrieved twice: ranked by relevance (up to 50 records) and ranked by citation count (up to 25 records), so that both recent and widely cited work could be found.${sel.attached ? ` In addition, ${sel.attached} paper${sel.attached > 1 ? "s" : ""} supplied by the author ${sel.attached > 1 ? "were" : "was"} included directly.` : ""}`);
  } else if (sel.web) {
    parts.push(`No records could be retrieved from a scholarly index, so a general web search was used on ${sel.date} with the query "${sel.query}". Web sources are not peer reviewed, and this is a major limitation of this review.${sel.attached ? ` ${sel.attached} paper${sel.attached > 1 ? "s" : ""} supplied by the author ${sel.attached > 1 ? "were" : "was"} also included.` : ""}`);
  } else {
    parts.push(`This review is based on ${sel.attached} paper${sel.attached > 1 ? "s" : ""} supplied by the author; no database search was performed.`);
  }
  parts.push("### Eligibility and Selection");
  if (sel.database) {
    parts.push(`Records were eligible if they were journal articles, reviews, conference papers, book chapters, reports or theses with a title, authors, a publication year and an abstract, and had not been retracted. Editorials, letters, errata and records without an abstract were excluded, because the findings of a work could only be reported where its abstract states them. The eligible records were ranked, giving priority to primary studies over reviews and chapters and placing preprints last, and the ${sel.screened} highest-ranked records were screened by title and abstract for relevance to the topic. Screening and data extraction were assisted by a language model; the author should verify them against the full texts. The flow of records is shown in Figure @flow.`);
  } else {
    parts.push(`All supplied sources were screened by title and abstract for relevance to the topic. Screening and data extraction were assisted by a language model; the author should verify them against the full texts.`);
  }
  parts.push(selectionFigure(sel));
  parts.push(`*Figure:flow* Selection of the works included in this review.`);
  parts.push("### Data Extraction and Synthesis");
  parts.push(`For each included work, the design, the population or setting, the approach studied, the data or sample and the main finding were extracted from its abstract (or, for supplied papers, from the full text) into Table @works. Figures are reported only as the sources state them. The works were then grouped into themes and ${s("synthesised", "synthesized")} narratively, comparing their designs and findings; no statistical pooling was attempted.`);
  parts.push(`**Table:works** Characteristics of the included works`);
  const rows = sources.map((src, i) => `| ${cell(`${shortAuthors(src)} (${src.year || "n.d."}) [${i + 1}]`)} | ${cell(src.row?.design)} | ${cell(src.row?.population)} | ${cell(src.row?.approach)} | ${cell(src.row?.sample)} | ${cell(src.row?.finding)} |`);
  parts.push(["| Study | Design | Population / setting | Approach | Data / sample | Main finding |", "|---|---|---|---|---|---|", ...rows].join("\n"));
  return parts.join("\n\n");
}

/** Limitations of this review itself: fixed, because they are facts about how it was made. */
function reviewLimitations(sel) {
  const items = [
    "It is a narrative review rather than a systematic review: the search used a single index, no protocol was registered, and no formal risk-of-bias or certainty-of-evidence assessment (such as QUADAS-2 or GRADE) was performed.",
    "Findings were taken from abstracts, which may omit important details, subgroup results and harms; the full texts should be consulted before the conclusions are relied on.",
    "Screening and extraction were assisted by a language model and were not duplicated by a second independent reviewer.",
    "No statistical pooling was possible, so the review cannot give overall estimates of effect or accuracy, and publication bias could not be assessed.",
  ];
  if (sel.web) items.push("Part of the evidence comes from web pages that are not peer reviewed.");
  if (sel.preprints) items.push(`${sel.preprints} of the included works ${sel.preprints > 1 ? "are preprints" : "is a preprint"} that had not been peer reviewed.`);
  return `### Limitations of This Review\n\n${items.map((t) => `- ${t}`).join("\n")}`;
}

function declarations(spelling) {
  return [
    "### Funding",
    "This work received no specific funding.",
    "### Conflicts of Interest",
    "The author declares no conflicts of interest.",
    "### Data Availability",
    "No new data were generated or analyzed in this review. All works reviewed are listed in the References.".replace("analyzed", spelling === "uk" ? "analysed" : "analyzed"),
    "### Author Contributions",
    "The author conceived the review, checked the sources and approved the final text.",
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
    parts.push(`## ${number}. ${s.heading}`, numberSubsections(s.markdown, number));
  }
  if (declarationsText) parts.push("## Declarations", declarationsText);
  parts.push(style === "mla" ? "## Works Cited" : "## References");
  references.forEach((r) => parts.push(r.text));
  return numberCaptions(parts.join("\n\n"));
}

const ABSTRACT_WRITER = (spelling) => `You write the abstract of a narrative review article. One paragraph of 200-250 words, no heading, no citations, ${spelling === "uk" ? "British" : "American"} spelling. Cover: background; aim; methods (a narrative review: the database searched, the date and the number of works included, exactly as given); the main findings by theme, in proportion to the strength of the evidence; and the conclusion. Mention only figures that appear in the text you are given. The abstract must describe the scope the paper really covers. Then, on a new line, write "Keywords:" and 5-6 keywords separated by commas.`;

function abstractPrompt(paper, sel, digests) {
  return `Title: ${paper.title}
Methods facts: ${sel.database ? `${sel.database} searched on ${sel.date} with the query "${sel.query}"; ` : ""}${sel.included} works included${sel.attached ? ` (${sel.attached} supplied by the author)` : ""}; narrative synthesis, no pooling.

The paper's sections, in brief:
${digests}`;
}

/** The abstract and keywords from the writer's reply. */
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
  return numberValues(Object.values(sel).filter((v) => typeof v === "number" || typeof v === "string").join(" "));
}

/** The text in its final house style: one spelling, "15%", no double spaces. */
const finish = (text, spelling) => tidyPercent(oneSpelling(text, spelling)).replace(/[ \t]{2,}/g, " ");

/** Runs one worker per slot over `count` jobs. */
async function inParallel(count, slots, job, signal) {
  let next = 0;
  const failed = [];
  const worker = async () => {
    while (next < count) {
      if (signal?.aborted) return;
      const index = next++;
      try { await job(index); } catch (err) {
        if (signal?.aborted) return;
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
  const limit = groq ? 12 : MAX_SOURCES;

  // 1. The attached papers, read into notes (title, authors, findings).
  const attached = [];
  const toRead = papers.filter((p) => String(p?.text || "").trim().length > 200).slice(0, MAX_ATTACHED);
  for (let i = 0; i < toRead.length; i++) {
    if (signal?.aborted) throw new Error("cancelled");
    send("status", `Reading paper ${i + 1} of ${toRead.length}…`);
    attached.push(await readAttached(state, toRead[i], { modelLabel, signal }));
  }

  // 2. The literature search, every record accounted for.
  const subject = paperSubject(topic) || attached.map((a) => a.title).join("; ").slice(0, 200);
  const sel = { date: new Date().toISOString().slice(0, 10), query: subject.slice(0, 200), attached: attached.length, retrieved: 0, duplicates: 0, retracted: 0, type: 0, incomplete: 0, noAbstract: 0 };
  let found = [];
  if (subject) {
    send("status", "Searching the published literature…");
    try {
      const search = await searchLiterature(sel.query, { signal, fetchImpl });
      Object.assign(sel, search.counts, { database: search.database });
      found = search.sources;
    } catch (err) {
      if (signal?.aborted) throw err;
      logger.warn("paper.openAlexFailed", { error: err.message });
    }
    if (!found.length) {
      try {
        const res = await withTimeout(searchWeb(`${subject} research study findings`), 15000, "Search timeout");
        found = webSources(res?.results);
        if (found.length) { sel.web = true; delete sel.database; }
      } catch (err) {
        logger.warn("paper.webFailed", { error: err.message });
      }
    }
  }
  const attachedKeys = new Set(attached.map((a) => a.title.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const eligible = found.filter((s) => !attachedKeys.has(s.title.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const picked = pickSources(eligible, limit);
  sel.autoExcluded = sel.noAbstract + sel.incomplete + sel.type + sel.retracted;
  sel.ranked = eligible.length;
  sel.screened = picked.length;
  sel.notRead = Math.max(0, eligible.length - picked.length);

  // 3. Screening for relevance and data extraction, from the text of each work.
  const candidates = [...attached, ...picked];
  send("status", `Reading ${candidates.length} works and extracting their findings…`);
  const batchSize = groq ? 4 : 8;
  const batches = [];
  for (let i = 0; i < candidates.length; i += batchSize) batches.push(candidates.slice(i, i + batchSize).map((s, j) => ({ id: i + j + 1, s })));
  const rows = new Map();
  await inParallel(batches.length, groq ? 1 : 3, async (b) => {
    const { text } = await writeWithFallback(state, (provider) => extractorPrompt(subject, batches[b], provider), { maxTokens: 3500, modelLabel, signal, system: EXTRACTOR, continues: 0, logName: "paper.extractFailed" });
    for (const [id, row] of parseExtraction(text, batches[b])) rows.set(id, row);
  }, signal);
  const sources = [];
  sel.offTopic = 0;
  candidates.forEach((s, i) => {
    const row = rows.get(i + 1);
    // A supplied paper always stays; a found one goes if it is off the topic.
    if (row && !row.relevant && s.kind !== "attached") { sel.offTopic++; return; }
    sources.push({ ...s, row: row || { design: s.kind === "attached" ? "Paper supplied by the author" : s.type || "Not reported", population: "Not reported", approach: "Not reported", sample: "Not reported", finding: firstSentence(s.abstract) } });
  });
  sel.included = sources.length;
  sel.preprints = sources.filter((s) => s.type === "preprint").length;
  if (sources.length < 3 && !attached.length) throw new Error("Too few published works on this topic could be found to write a review. Try a broader topic, or attach the papers you want to use.");
  send("sources", { count: sources.length, attached: attached.length, list: sources.map((s) => ({ title: s.title, year: s.year, kind: s.kind })) });

  // 4. The plan: themes, each with its own works.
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
    search: sel.database ? `${sel.database}, searched ${sel.date}` : sel.web ? "web search" : "papers supplied by the author",
  };
  send("plan", { title: paper.title, style: STYLE_NAMES[style], sections: paper.sections.map((s) => ({ heading: s.heading })) });

  // 5. The sections: Methods from the facts, the rest written and checked.
  const extraValues = ownValues(sel);
  const methodsIndex = paper.sections.findIndex((s) => s.code);
  paper.sections[methodsIndex].markdown = methodsSection(sel, sources, spelling);
  send("section", { n: methodsIndex + 1, heading: "Methods" });
  const toWrite = paper.sections.map((s, i) => i).filter((i) => !paper.sections[i].code);
  let written = 1;
  const system = writerRules(spelling);
  const writeSection = async (index) => {
    const section = paper.sections[index];
    send("status", `Writing ${section.heading}…`);
    const { text } = await writeWithFallback(state, (provider) => sectionPrompt(paper, index, sources, provider), { maxTokens: SECTION_TOKENS, modelLabel, signal, system, logName: "paper.sectionFailed" });
    send("status", `Checking ${section.heading} against its sources…`);
    const checked = await checkSection(state, cleanSection(text, section.heading), sources, { extraValues, modelLabel, signal });
    logger.info("paper.sectionChecked", { section: section.key, fixed: checked.fixed, dropped: checked.dropped });
    section.markdown = section.key === "discussion" ? `${checked.text}\n\n${reviewLimitations(sel)}` : checked.text;
    written++;
    send("section", { n: index + 1, heading: section.heading });
  };
  const retry = await inParallel(toWrite.length, groq ? 1 : 3, (k) => writeSection(toWrite[k]), signal);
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

  // 6. The editor reads the whole paper for contradictions and overclaiming.
  const body = () => paper.sections.filter((s) => s.markdown && !s.code).map((s) => `## ${s.heading}\n\n${s.markdown}`).join("\n\n");
  if (!groq) {
    send("status", "Editing the whole paper for consistency…");
    try {
      const { text } = await writeWithFallback(state, `TITLE: ${paper.title}\n\n${body()}`, { maxTokens: 4000, modelLabel, signal, system: EDITOR(spelling), continues: 0, logName: "paper.editFailed" });
      let applied = 0;
      for (const fix of parseFixes(text)) {
        if (fix.find.trim().length < 12) continue;
        const section = paper.sections.find((s) => s.markdown && !s.code && s.markdown.split(fix.find).length === 2);
        if (!section) continue;
        // An edit may not bring in a figure the sources don't give.
        const candidate = section.markdown.replace(fix.find, fix.replace);
        if (unsupported(fix.replace, sources, { extraValues }).some((f) => f.reasons.some((r) => r.startsWith("states")))) continue;
        section.markdown = candidate;
        applied++;
      }
      logger.info("paper.edited", { applied });
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  // 7. The abstract, from what was written; only figures the paper states.
  send("status", "Writing the abstract…");
  const digests = paper.sections
    .filter((s) => s.markdown && !s.code)
    .map((s) => `## ${s.heading}\n${s.markdown.replace(CITE, "").replace(/\s+/g, " ").slice(0, 900)}`)
    .join("\n\n");
  let abstract = "";
  let keywords = paper.keywords;
  try {
    const { text } = await writeWithFallback(state, abstractPrompt(paper, sel, digests), { maxTokens: 1200, modelLabel, signal, system: ABSTRACT_WRITER(spelling), continues: 0, logName: "paper.abstractFailed" });
    const parsed = parseAbstract(text);
    const bodyValues = numberValues(body());
    extraValues.forEach((v) => bodyValues.add(v));
    abstract = dropPieces(parsed.abstract, unsupported(parsed.abstract, [{ abstract: [...bodyValues].join(" ") }], { extraValues }));
    if (parsed.keywords.length) keywords = parsed.keywords;
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // 8. Citations and references, built from the real sources only.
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
    selection: sel,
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
  screenOpenAlex,
  parseOpenAlex,
  searchLiterature,
  pickSources,
  webSources,
  parseReading,
  parseExtraction,
  parsePlan,
  sectionsFor,
  cleanSection,
  citeAndList,
  formatReference,
  parseAbstract,
  paperMarkdown,
  methodsSection,
  selectionFigure,
  sectionPrompt,
  planPrompt,
  writerRules,
};
