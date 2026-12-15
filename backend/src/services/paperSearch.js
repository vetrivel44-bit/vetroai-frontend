// The literature search behind a research paper (paperService). A reviewer of
// an earlier paper found one query run once, half the "included" works off
// the topic (disease-burden and reporting-guideline papers that matched the
// words), landmark trials missing, findings taken from cut-off abstracts and
// no full texts read. So the search now:
// - runs several queries (one per sub-area, written by the planner) in two
//   databases, OpenAlex and Europe PMC (which includes PubMed);
// - keeps every record's fate (duplicate, ineligible, off-topic, not read),
//   so the Methods section and its flow diagram are exact;
// - keeps whole abstracts, and reads the open-access full text where Europe
//   PMC has one, so findings are checked against the paper itself.

const { splitName, abstractFromIndex } = require("./paperNames");
const { cleanIssue } = require("./paperChecks");

const ABSTRACT_MAX = 5000;
const FULLTEXT_MAX = 40000;

// Work types a review can draw evidence from.
const USABLE_TYPES = new Set(["article", "review", "book-chapter", "preprint", "proceedings-article", "report", "dissertation", "book", "", undefined]);
const EXCLUDED_PUBTYPES = /\b(editorial|comment|letter|erratum|published erratum|retraction|retracted publication|news|biography|interview|congress|expression of concern)\b/i;

const titleKey = (title) => String(title || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const doiKey = (doi) => String(doi || "").toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").trim();

function timeoutSignal(signal, ms) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

// ── OpenAlex ─────────────────────────────────────────────────────────────

const OPENALEX_FIELDS = "id,doi,title,display_name,publication_year,type,authorships,primary_location,biblio,abstract_inverted_index,cited_by_count,is_retracted,ids";

function fromOpenAlex(w) {
  const title = String(w?.title || w?.display_name || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const location = w?.primary_location || {};
  const biblio = w?.biblio || {};
  const doi = doiKey(w?.doi);
  return {
    kind: "paper",
    database: "OpenAlex",
    type: w?.type || "article",
    retracted: !!w?.is_retracted,
    title,
    authors: (Array.isArray(w?.authorships) ? w.authorships : []).map((a) => splitName(a?.author?.display_name)).filter(Boolean).slice(0, 30),
    year: Number(w?.publication_year) || null,
    venue: String(location?.source?.display_name || "").trim(),
    coreVenue: location?.source?.is_core === true,
    volume: biblio.volume ? String(biblio.volume).trim() : "",
    issue: cleanIssue(biblio.issue),
    pages: biblio.first_page ? `${biblio.first_page}${biblio.last_page && biblio.last_page !== biblio.first_page ? `–${biblio.last_page}` : ""}` : "",
    doi,
    pmcid: String(w?.ids?.pmcid || "").replace(/^.*\/(PMC\d+)$/i, "$1"),
    url: doi ? `https://doi.org/${doi}` : String(location?.landing_page_url || w?.id || ""),
    citedBy: Number(w?.cited_by_count) || 0,
    abstract: abstractFromIndex(w?.abstract_inverted_index).slice(0, ABSTRACT_MAX),
  };
}

async function openAlex(query, { sort, perPage = 25, signal, fetchImpl = globalThis.fetch }) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${perPage}${sort ? `&sort=${sort}` : ""}&select=${OPENALEX_FIELDS}`;
  const res = await fetchImpl(url, { headers: { "User-Agent": "VetroAI research-paper writer" }, signal: timeoutSignal(signal, 20000) });
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data?.results) ? data.results : []).map(fromOpenAlex);
}

// ── Europe PMC (includes PubMed) ─────────────────────────────────────────

function fromEuropePmc(r) {
  const authors = (r?.authorList?.author || [])
    .map((a) => (a.lastName ? { given: a.firstName || a.initials || "", family: a.lastName } : a.collectiveName ? { given: "", family: a.collectiveName, organisation: true } : splitName(a.fullName)))
    .filter(Boolean)
    .slice(0, 30);
  const pubTypes = [].concat(r?.pubTypeList?.pubType || []).join("; ");
  const journal = r?.journalInfo || {};
  const doi = doiKey(r?.doi);
  return {
    kind: "paper",
    database: "Europe PMC",
    type: /review/i.test(pubTypes) ? "review" : /preprint/i.test(pubTypes) || r?.source === "PPR" ? "preprint" : "article",
    pubTypes,
    excludedType: EXCLUDED_PUBTYPES.test(pubTypes),
    retracted: /retract/i.test(pubTypes),
    title: String(r?.title || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").replace(/\.$/, "").trim(),
    authors,
    year: Number(r?.pubYear) || null,
    venue: String(journal?.journal?.title || r?.bookOrReportDetails?.publisher || "").trim(),
    coreVenue: !!journal?.journal?.medlineAbbreviation,
    volume: String(journal?.volume || "").trim(),
    issue: cleanIssue(journal?.issue),
    pages: String(r?.pageInfo || "").replace(/-/g, "–").trim(),
    doi,
    pmid: String(r?.pmid || ""),
    pmcid: String(r?.pmcid || ""),
    openAccess: r?.isOpenAccess === "Y" && !!r?.pmcid,
    url: doi ? `https://doi.org/${doi}` : r?.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` : "",
    citedBy: Number(r?.citedByCount) || 0,
    abstract: String(r?.abstractText || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, ABSTRACT_MAX),
  };
}

async function europePmc(query, { pageSize = 25, signal, fetchImpl = globalThis.fetch }) {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&resultType=core&pageSize=${pageSize}&sort=RELEVANCE`;
  const res = await fetchImpl(url, { headers: { "User-Agent": "VetroAI research-paper writer" }, signal: timeoutSignal(signal, 20000) });
  if (!res.ok) throw new Error(`Europe PMC ${res.status}`);
  const data = await res.json();
  return (data?.resultList?.result || []).map(fromEuropePmc);
}

/** The readable text of a JATS full-text article: its body, sections kept. */
function jatsText(xml) {
  const body = (/<body[\s>][\s\S]*<\/body>/i.exec(String(xml)) || [""])[0];
  return body
    .replace(/<(table-wrap|fig|ref-list|supplementary-material|disp-formula)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<title>([\s\S]*?)<\/title>/gi, "\n\n## $1\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n\s*\n\s*(\n\s*)+/g, "\n\n")
    .trim()
    .slice(0, FULLTEXT_MAX);
}

/** The open-access full text of a PMC article, or "" when there is none. */
async function fullText(pmcid, { signal, fetchImpl = globalThis.fetch } = {}) {
  if (!/^PMC\d+$/i.test(pmcid || "")) return "";
  try {
    const res = await fetchImpl(`https://www.ebi.ac.uk/europepmc/webservices/rest/${pmcid}/fullTextXML`, { headers: { "User-Agent": "VetroAI research-paper writer" }, signal: timeoutSignal(signal, 20000) });
    if (!res.ok) return "";
    return jatsText(await res.text());
  } catch {
    return "";
  }
}

/** The Results part of a full text (and the Conclusions), for extraction. */
function resultsPart(text, max = 7000) {
  const t = String(text || "");
  const at = t.search(/\n## [^\n]*\b(results?|findings)\b/i);
  if (at < 0) return "";
  const end = t.slice(at + 4).search(/\n## [^\n]*\b(discussion|limitations?|methods?|acknowledg)/i);
  return t.slice(at, end < 0 ? at + max : at + 4 + end).slice(0, max).trim();
}

// ── The search ───────────────────────────────────────────────────────────

/**
 * Every query in both databases, merged. Returns the unique eligible
 * records and the count of what happened to the rest.
 */
async function searchLiterature(queries, { signal, fetchImpl, mainQuery } = {}) {
  const runs = [];
  for (const q of queries) {
    runs.push(openAlex(q, { perPage: 25, signal, fetchImpl }).then((r) => ({ db: "OpenAlex", r }), () => ({ db: "OpenAlex", r: [], failed: true })));
    runs.push(europePmc(q, { pageSize: 25, signal, fetchImpl }).then((r) => ({ db: "Europe PMC", r }), () => ({ db: "Europe PMC", r: [], failed: true })));
  }
  // The most cited work on the main subject: the studies a reviewer expects.
  runs.push(openAlex(mainQuery || queries[0], { sort: "cited_by_count:desc", perPage: 25, signal, fetchImpl }).then((r) => ({ db: "OpenAlex", r }), () => ({ db: "OpenAlex", r: [], failed: true })));
  const results = await Promise.all(runs);
  const counts = { retrieved: 0, byDatabase: { OpenAlex: 0, "Europe PMC": 0 }, duplicates: 0, retracted: 0, type: 0, incomplete: 0, noAbstract: 0 };
  const databases = new Set();
  const byKey = new Map();
  const records = [];
  for (const { db, r, failed } of results) {
    if (!failed) databases.add(db);
    counts.retrieved += r.length;
    counts.byDatabase[db] += r.length;
    for (const rec of r) {
      const keys = [rec.doi && `doi:${rec.doi}`, titleKey(rec.title) && `t:${titleKey(rec.title)}`].filter(Boolean);
      const seen = keys.map((k) => byKey.get(k)).find(Boolean);
      if (seen) {
        counts.duplicates++;
        // The same work from the other database fills in what this one lacks.
        if (!seen.pmcid && rec.pmcid) seen.pmcid = rec.pmcid;
        if (!seen.openAccess && rec.openAccess) seen.openAccess = true;
        if (rec.abstract.length > seen.abstract.length) seen.abstract = rec.abstract;
        if (!seen.pubTypes && rec.pubTypes) { seen.pubTypes = rec.pubTypes; seen.excludedType = rec.excludedType; }
        seen.citedBy = Math.max(seen.citedBy, rec.citedBy);
        seen.coreVenue = seen.coreVenue || rec.coreVenue;
        continue;
      }
      keys.forEach((k) => byKey.set(k, rec));
      records.push(rec);
    }
  }
  const eligible = [];
  for (const rec of records) {
    if (rec.retracted) { counts.retracted++; continue; }
    if (rec.excludedType || !USABLE_TYPES.has(rec.type)) { counts.type++; continue; }
    if (!rec.title || !rec.authors.length || !rec.year) { counts.incomplete++; continue; }
    if (rec.abstract.length < 200) { counts.noAbstract++; continue; }
    eligible.push(rec);
  }
  return { eligible, counts, databases: [...databases] };
}

// ── Screening ────────────────────────────────────────────────────────────

const SCREENER = `You screen records for a literature review by title and abstract. Reply with ONLY this JSON:
{"records": [{"id": <id>, "relevance": "core" | "background" | "off", "design": "<one of: randomized trial, prospective study, retrospective study, diagnostic accuracy study, systematic review or meta-analysis, narrative review, modelling or economic study, guideline or statement, other>"}]}
- core: the work itself studies the review topic (its own data, methods or evidence on it).
- background: related but not about the topic itself (general disease burden, a general reporting guideline, a method or model not applied to the topic, a broad review of a wider field).
- off: about something else.
Be strict: a work only counts as core when the topic is its subject, not when it shares words with it.`;

function screenerPrompt(subject, batch) {
  return `Review topic: ${subject}\n\n${batch.map(({ id, s }) => `--- ${id} ---\n${s.title} (${s.year}; ${s.venue || s.type})\n${s.abstract.slice(0, 700)}${s.abstract.length > 1000 ? ` … ${s.abstract.slice(-300)}` : ""}`).join("\n\n")}`;
}

function parseScreening(text, batch) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  let rows = [];
  if (start >= 0 && end > start) {
    try { rows = JSON.parse(raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")).records || []; } catch { rows = []; }
  }
  const out = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!batch.some((b) => String(b.id) === String(row?.id))) continue;
    const relevance = ["core", "background", "off"].includes(row?.relevance) ? row.relevance : "background";
    out.set(Number(row.id), { relevance, design: String(row?.design || "other").toLowerCase().slice(0, 60) });
  }
  return out;
}

// Stronger designs are read first: trials, then prospective and diagnostic
// studies, then syntheses, then the rest; preprints last.
const DESIGN_RANK = [
  [/randomi[sz]ed|trial/, 0],
  [/prospective/, 1],
  [/systematic|meta-analys/, 1],
  [/diagnostic|retrospective|cohort|case-control|cross-sectional/, 2],
  [/modelling|modeling|economic/, 3],
  [/narrative review|review/, 4],
];
const designRank = (design) => (DESIGN_RANK.find(([re]) => re.test(design || "")) || [null, 5])[1];

/** The core works to read in full, strongest evidence first, up to `limit`. */
function rankForReading(records, limit) {
  return records
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const score = (x) => designRank(x.s.screen?.design) * 10
        + (x.s.type === "preprint" ? 15 : 0)
        + (x.s.coreVenue ? -3 : 0)
        + (x.s.venue ? 0 : 4)
        - Math.log10(1 + (x.s.citedBy || 0)) * 2
        + x.i / 40;
      return score(a) - score(b);
    })
    .slice(0, limit)
    .map(({ s }) => s);
}

module.exports = {
  searchLiterature,
  openAlex,
  europePmc,
  fromOpenAlex,
  fromEuropePmc,
  fullText,
  jatsText,
  resultsPart,
  SCREENER,
  screenerPrompt,
  parseScreening,
  rankForReading,
  designRank,
  titleKey,
};
