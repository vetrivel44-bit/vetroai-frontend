// A research paper on a topic ("write a research paper on microplastics in
// IEEE format"), or from papers the user attached ("make a research paper
// from these 3 papers"), in a proper academic format: title, abstract,
// keywords, numbered sections and a reference list in the asked style.
//
// The references are real. They come from the attached papers themselves
// and from OpenAlex (an open index of 250M+ scholarly works), or the web
// when OpenAlex has nothing. The model is given them as numbered sources and
// may only cite those numbers; the reference list and the in-text citations
// are then built by code (citeAndList), so no reference can be invented.
//
// The paper is written like a course (courseService): planned first, then
// each section on its own, a few at a time, and the abstract last. The app
// turns it into a PDF, a Word file, LaTeX, BibTeX and Markdown (PaperCard).

const logger = require("../utils/logger");
const providerManager = require("./ProviderManager");
const { writeWithFallback, pause, DELAYS } = require("./courseService");
const { searchWeb } = require("../controllers/searchController");
const { withTimeout } = require("../utils/withTimeout");

const SECTION_TOKENS = 5000;
const MAX_ATTACHED = 5;
const ATTACHED_CHARS = 24000;
const MAX_SOURCES = 14;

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

/** OpenAlex works -> sources: only ones with a title, an author and a year. */
function parseOpenAlex(data) {
  const works = Array.isArray(data?.results) ? data.results : [];
  const seen = new Set();
  const sources = [];
  for (const w of works) {
    const title = String(w?.title || w?.display_name || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    const year = Number(w?.publication_year) || null;
    const authors = (Array.isArray(w?.authorships) ? w.authorships : [])
      .map((a) => splitName(a?.author?.display_name))
      .filter(Boolean)
      .slice(0, 20);
    if (!title || !authors.length || !year) continue;
    if (w?.is_retracted) continue;
    const key = title.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    const location = w?.primary_location || {};
    const biblio = w?.biblio || {};
    const doi = String(w?.doi || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    sources.push({
      kind: "paper",
      title,
      authors,
      year,
      venue: String(location?.source?.display_name || "").trim(),
      volume: biblio.volume ? String(biblio.volume) : "",
      issue: biblio.issue ? String(biblio.issue) : "",
      pages: biblio.first_page ? `${biblio.first_page}${biblio.last_page && biblio.last_page !== biblio.first_page ? `–${biblio.last_page}` : ""}` : "",
      doi,
      url: doi ? `https://doi.org/${doi}` : String(location?.landing_page_url || w?.id || ""),
      citedBy: Number(w?.cited_by_count) || 0,
      abstract: abstractFromIndex(w?.abstract_inverted_index).slice(0, 1600),
    });
  }
  return sources;
}

async function searchOpenAlex(query, { signal, fetchImpl = globalThis.fetch } = {}) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=25&select=id,doi,title,display_name,publication_year,authorships,primary_location,biblio,abstract_inverted_index,cited_by_count,is_retracted`;
  const timeout = AbortSignal.timeout(15000);
  const res = await fetchImpl(url, { headers: { "User-Agent": "VetroAI research-paper writer" }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  return parseOpenAlex(await res.json());
}

/**
 * The papers to build on: those with an abstract first (the model can only
 * use what it can read), then the most cited, up to `limit`.
 */
function pickSources(found, limit) {
  return found
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (Number(!!b.s.abstract) - Number(!!a.s.abstract)) || (a.i - b.i))
    .slice(0, limit)
    .map(({ s }) => s);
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
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    logger.warn("paper.attachedUnread", { error: err.message });
    // The paper still counts: its opening text stands in for notes.
    return { kind: "attached", title: fallbackTitle, authors: [{ given: "", family: "Anonymous" }], year: null, venue: "", doi: "", url: "", abstract: text.slice(0, 2500) };
  }
}

// ── Plan ─────────────────────────────────────────────────────────────────

const DEFAULT_SECTIONS = [
  { heading: "Introduction", points: ["background and why the topic matters", "the problem and the gap in current knowledge", "aim, research questions and contributions", "how the paper is organised"], words: 700 },
  { heading: "Literature Review", points: ["the main themes in the sources, compared and contrasted", "agreements, disagreements and trends", "the gap this paper addresses"], words: 1300 },
  { heading: "Methodology", points: ["the approach of this study (a structured review and synthesis of the cited literature)", "how sources were found and selected", "how they were analysed and compared", "limits of the method"], words: 600 },
  { heading: "Results and Analysis", points: ["the main findings across the sources, with their reported figures", "a comparison table where it helps", "patterns and differences explained"], words: 1100 },
  { heading: "Discussion", points: ["what the findings mean", "implications for practice and research", "limitations", "future research directions"], words: 900 },
  { heading: "Conclusion", points: ["answer to the research questions", "key contributions", "final recommendation"], words: 400 },
];

function sourceLine(s, n, { abstractChars }) {
  const who = s.authors?.length ? `${s.authors[0].family}${s.authors.length > 2 ? " et al." : s.authors.length === 2 ? ` and ${s.authors[1].family}` : ""}` : "Unknown";
  const head = `[${n}] ${who} (${s.year || "n.d."}). ${s.title}.${s.venue ? ` ${s.venue}.` : ""}${s.kind === "attached" ? " (attached by the user)" : s.kind === "web" ? " (web page)" : ""}`;
  const body = String(s.abstract || "").slice(0, abstractChars);
  return body ? `${head}\n${s.kind === "attached" ? "Notes" : "Abstract"}: ${body}` : head;
}

/** The numbered sources as the model sees them; shorter for Groq's budget. */
function sourcesBlock(sources, provider) {
  const groq = provider === "groq";
  return sources.map((s, i) => sourceLine(s, i + 1, { abstractChars: groq ? (s.kind === "attached" ? 700 : 260) : (s.kind === "attached" ? 2600 : 900) })).join("\n\n");
}

function planPrompt(topic, sources, provider) {
  return `Plan an academic research paper for this request: ${topic}

SOURCES (the only literature the paper may cite):
${sourcesBlock(sources, "groq")}

Reply with ONLY this JSON, nothing before or after it:
{"title": "<a precise academic title>", "keywords": ["<5-6 keywords>"], "sections": [{"heading": "<section heading>", "points": ["<what it covers>", "..."], "words": <target words>}]}
Use 6-8 sections in the usual order of a research paper: Introduction first; then Literature Review (or Related Work); Methodology; Results and Analysis (or Findings); Discussion; Conclusion last. Add a topic-specific section (such as Challenges and Future Directions) only when it helps. Do not plan an Abstract or References section: they are added separately. Total about 5,000-6,500 words.`;
}

/** The plan as JSON, read leniently; the standard plan when it can't be read. */
function parsePlan(text, topic) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  let data = null;
  if (start >= 0 && end > start) {
    try { data = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")); } catch { data = null; }
  }
  const sections = (Array.isArray(data?.sections) ? data.sections : [])
    .map((s) => ({
      heading: String(typeof s === "string" ? s : s?.heading || s?.title || "").replace(/^\s*(\d+[.)]?|[IVX]+\.)\s*/, "").trim().slice(0, 120),
      points: (Array.isArray(s?.points) ? s.points : []).map((p) => String(p).trim()).filter(Boolean).slice(0, 8),
      words: Math.min(1800, Math.max(300, Number(s?.words) || 800)),
    }))
    .filter((s) => s.heading && !/^(abstract|references?|bibliography|works cited|acknowledg)/i.test(s.heading))
    .slice(0, 9);
  const usable = sections.length >= 4 && /intro/i.test(sections[0].heading);
  const title = String(data?.title || "").trim().slice(0, 220);
  return {
    title: title || paperSubject(topic) || "Research Paper",
    keywords: (Array.isArray(data?.keywords) ? data.keywords : []).map((k) => String(k).trim()).filter(Boolean).slice(0, 7),
    sections: usable ? sections.map((s) => ({ ...s, points: s.points.length ? s.points : [s.heading] })) : DEFAULT_SECTIONS.map((s) => ({ ...s })),
  };
}

// ── Writing ──────────────────────────────────────────────────────────────

const PAPER_WRITER = `You are VetroAI, writing one section of a formal academic research paper. Write in Markdown only: no chat, no preamble, no "In this section" filler, no heading for the section itself (it is added for you); use ### for any sub-headings.

Scholarly writing:
- Formal, precise, third person, past tense for what studies did and present tense for what is known. Well-built paragraphs that each develop one idea, with clear transitions. Define terms when first used.
- Synthesise, don't list: compare and contrast sources, show agreement and disagreement, and explain why findings differ.

Citations and honesty (most important):
- Support claims from the literature with the numbered SOURCES, citing them as [n] or [n, m] right after the claim. Cite only numbers that exist in SOURCES, and only for what that source actually says in its abstract or notes.
- Never invent a source, an author, a statistic, a sample size, a p-value, or a result. Report figures only when a source gives them, with its citation.
- This paper is a review and analysis of the literature: never claim that the authors ran experiments, surveys, interviews or trials, collected data, or recruited participants.
- Never write a references list: it is built separately.
- Formulas in LaTeX ($...$ inline, $$...$$ on their own line); a table only where it truly compares several items on the same attributes.`;

function sectionPrompt(paper, index, sources, provider) {
  const section = paper.sections[index];
  const outline = paper.sections.map((s, i) => `${i + 1}. ${s.heading}${i === index ? "   <- write this one" : ""}`).join("\n");
  return `Paper title: ${paper.title}
Request: ${paper.topic}

Sections of the paper:
${outline}

Write section ${index + 1}, "${section.heading}", covering: ${section.points.join("; ")}.
Length: about ${section.words} words. Don't repeat what the other sections cover. Finish the section completely.

SOURCES (cite as [n]):
${sourcesBlock(sources, provider)}`;
}

function abstractPrompt(paper, digests) {
  return `Paper title: ${paper.title}

The paper's sections, in brief:
${digests}

Write the paper's abstract: one paragraph of 180-250 words, with no heading and no citations. Cover the background, the aim, the approach (a structured review and analysis of the literature), the main findings and the conclusion. Then, on a new line, write "Keywords:" followed by 5-6 keywords separated by commas.`;
}

/**
 * A section as the model wrote it, made safe to place: its own heading, any
 * references list it added anyway, and stray chat lines are removed, and
 * headings inside it become sub-headings.
 */
function cleanSection(text, heading) {
  let t = String(text || "").replace(/\r/g, "").trim();
  t = t.replace(/^\s*(sure|certainly|here is|here's)[^\n]*\n+/i, "");
  // Its own heading, if it repeated it ("## 2. Literature Review").
  const words = heading.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  t = t.replace(/^#{1,6}[^\n]*\n+/, (line) => (words.some((w) => line.toLowerCase().includes(w)) || /section/i.test(line) ? "" : line));
  // A references list written anyway is cut: the real one is built by code.
  const refs = t.search(/^\s*(#{1,6}\s*|\*\*)?(references|bibliography|works cited)\b[*:\s]*$/im);
  if (refs > 0) t = t.slice(0, refs);
  return t.replace(/^#{1,2}(?!#)\s*/gm, "### ").replace(/^#{4,}\s*/gm, "#### ").trim();
}

// ── Citations and references ─────────────────────────────────────────────

const CITE = /\[(\d{1,3}(?:\s*[-–,;]\s*\d{1,3})*)\]/g;

/** "1, 3-5" -> [1, 3, 4, 5] */
function citeNumbers(inner) {
  const out = [];
  for (const part of inner.split(/\s*[,;]\s*/)) {
    const range = part.split(/\s*[-–]\s*/).map(Number);
    if (range.length === 2 && range[1] >= range[0] && range[1] - range[0] < 30) for (let n = range[0]; n <= range[1]; n++) out.push(n);
    else if (Number.isInteger(range[0])) out.push(range[0]);
  }
  return out;
}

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
  const replace = (text) => String(text).replace(new RegExp(`\\s?${CITE.source}`, "g"), (whole, inner) => {
    const lead = whole.startsWith(" ") ? " " : "";
    const ns = [...new Set(citeNumbers(inner).filter((n) => newNumber.has(n)))];
    if (!ns.length) return "";
    if (numeric) return `${lead}${ns.map((n) => newNumber.get(n)).sort((x, y) => x - y).map((n) => `[${n}]`).join(", ")}`;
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
function paperMarkdown({ title, abstract, keywords, sections, references, style }) {
  const parts = [`# ${title}`, "*Author Name¹ · ¹Department, Institution · email@example.com*"];
  if (abstract) parts.push(`**Abstract** — ${abstract}`);
  if (keywords?.length) parts.push(`**Keywords:** ${keywords.join(", ")}`);
  sections.forEach((s, i) => {
    if (!s.markdown) return;
    parts.push(`## ${i + 1}. ${s.heading}`, s.markdown);
  });
  parts.push(NUMERIC.has(style) ? "## References" : style === "mla" ? "## Works Cited" : "## References");
  references.forEach((r) => parts.push(r.text));
  return parts.join("\n\n");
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

/**
 * Builds the paper, reporting through `send(type, data)`:
 *   status   one-line progress
 *   sources  { count, attached, list: [{ title, year, kind }] }
 *   plan     { title, style, sections: [{ heading }] }
 *   section  { n, heading } / section_failed { n, heading }
 *   done     { title, style, styleName, markdown, references, keywords, abstract, written, failed }
 * `papers`: attached papers, [{ name, text }]. Returns the sections written.
 */
async function buildPaper(topic, { papers = [], preferredProvider, modelLabel, send, signal, fetchImpl }) {
  const state = { provider: providerManager.getBestProvider("normal", preferredProvider) };
  if (!state.provider) throw new Error("No AI model is available right now.");
  const style = citationStyle(topic);

  // 1. The attached papers, read into notes (title, authors, findings).
  const attached = [];
  const toRead = papers.filter((p) => String(p?.text || "").trim().length > 200).slice(0, MAX_ATTACHED);
  for (let i = 0; i < toRead.length; i++) {
    if (signal?.aborted) throw new Error("cancelled");
    send("status", `Reading paper ${i + 1} of ${toRead.length}…`);
    attached.push(await readAttached(state, toRead[i], { modelLabel, signal }));
  }

  // 2. Real literature on the subject.
  const subject = paperSubject(topic) || attached.map((a) => a.title).join("; ").slice(0, 200);
  let found = [];
  if (subject) {
    send("status", "Finding published papers on the topic…");
    try {
      found = await searchOpenAlex(subject.slice(0, 200), { signal, fetchImpl });
      if (found.length < 4 && subject.split(" ").length > 4) {
        found = found.concat(await searchOpenAlex(subject.split(" ").slice(0, 4).join(" "), { signal, fetchImpl }));
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      logger.warn("paper.openAlexFailed", { error: err.message });
    }
    if (found.length < 3) {
      try {
        const res = await withTimeout(searchWeb(`${subject} research study findings`), 15000, "Search timeout");
        found = found.concat(webSources(res?.results));
      } catch (err) {
        logger.warn("paper.webFailed", { error: err.message });
      }
    }
  }
  const attachedKeys = new Set(attached.map((a) => a.title.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const others = pickSources(found.filter((s) => !attachedKeys.has(s.title.toLowerCase().replace(/[^a-z0-9]/g, ""))), Math.max(4, MAX_SOURCES - attached.length));
  const sources = [...attached, ...others];
  send("sources", { count: sources.length, attached: attached.length, list: sources.map((s) => ({ title: s.title, year: s.year, kind: s.kind })) });
  if (!sources.length) send("status", "No published sources were found, so the paper will have no citations.");

  // 3. The plan.
  send("status", "Planning the paper…");
  let paper;
  try {
    const { text } = await writeWithFallback(state, (provider) => planPrompt(topic, sources, provider), { maxTokens: 2500, modelLabel, signal, continues: 0, system: "You plan academic papers. Reply with JSON only.", logName: "paper.planFailed" });
    paper = parsePlan(text, topic);
  } catch (err) {
    if (signal?.aborted) throw err;
    paper = parsePlan("", topic);
  }
  paper.topic = topic;
  send("plan", { title: paper.title, style: STYLE_NAMES[style], sections: paper.sections.map((s) => ({ heading: s.heading })) });

  // 4. The sections, three at a time.
  const total = paper.sections.length;
  const parallel = state.provider === "groq" ? 1 : 3;
  let next = 0;
  let written = 0;
  const writeSection = async (index) => {
    const { heading } = paper.sections[index];
    send("status", `Writing section ${index + 1} of ${total}: ${heading}`);
    const { text } = await writeWithFallback(state, (provider) => sectionPrompt(paper, index, sources, provider), { maxTokens: SECTION_TOKENS, modelLabel, signal, system: PAPER_WRITER, logName: "paper.sectionFailed" });
    paper.sections[index].markdown = cleanSection(text, heading);
    written++;
    send("section", { n: index + 1, heading });
  };
  const retry = [];
  const worker = async () => {
    while (next < total) {
      if (signal?.aborted) return;
      const index = next++;
      try { await writeSection(index); } catch (err) {
        if (signal?.aborted) return;
        logger.warn("paper.sectionDeferred", { section: index + 1, error: err.message });
        retry.push(index);
        await pause(DELAYS.afterFailure, signal);
      }
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  let failed = 0;
  for (const index of retry.sort((a, b) => a - b)) {
    if (signal?.aborted) break;
    await pause(DELAYS.secondPass, signal);
    try { await writeSection(index); } catch (err) {
      if (signal?.aborted) break;
      failed++;
      send("section_failed", { n: index + 1, heading: paper.sections[index].heading });
    }
  }
  if (signal?.aborted) throw new Error("cancelled");
  if (written < Math.ceil(total / 2)) throw new Error("Too few sections could be written right now. Please try again in a minute.");

  // 5. The abstract, from what was written.
  send("status", "Writing the abstract…");
  const digests = paper.sections
    .filter((s) => s.markdown)
    .map((s) => `## ${s.heading}\n${s.markdown.replace(CITE, "").replace(/\s+/g, " ").slice(0, 700)}`)
    .join("\n\n");
  let abstract = "";
  let keywords = paper.keywords;
  try {
    const { text } = await writeWithFallback(state, abstractPrompt(paper, digests), { maxTokens: 1200, modelLabel, signal, system: PAPER_WRITER, continues: 0, logName: "paper.abstractFailed" });
    const parsed = parseAbstract(text);
    abstract = parsed.abstract;
    if (parsed.keywords.length) keywords = parsed.keywords;
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // 6. Citations and references, built from the real sources only.
  const live = paper.sections.filter((s) => s.markdown);
  const { texts, references } = citeAndList(live.map((s) => s.markdown), sources, style);
  live.forEach((s, i) => { s.markdown = texts[i]; });
  const markdown = paperMarkdown({ title: paper.title, abstract, keywords, sections: paper.sections, references, style });
  send("done", {
    title: paper.title,
    style,
    styleName: STYLE_NAMES[style],
    markdown,
    abstract,
    keywords,
    references: references.map(({ n, kind, title, authors, year, venue, volume, issue, pages, doi, url, accessed, text }) => ({ n, kind, title, authors, year, venue, volume, issue, pages, doi, url, accessed, text })),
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
  parseOpenAlex,
  pickSources,
  webSources,
  parseReading,
  parsePlan,
  cleanSection,
  citeNumbers,
  citeAndList,
  formatReference,
  parseAbstract,
  paperMarkdown,
  sectionPrompt,
  planPrompt,
  PAPER_WRITER,
  DEFAULT_SECTIONS,
};
