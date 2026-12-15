// Checks a research paper's text against its sources before anyone reads it
// (paperService). A reviewer of an early paper found figures its sources
// never gave (an AUC "from" a review whose abstract has none), a
// meta-analysis and an expert panel that never happened, author-year
// citations in an IEEE paper, "15 %" next to "15%", mixed British and
// American spelling, and unnumbered sub-headings. These are the checks that
// catch each of those, on every paper, whatever the topic.

const CITE = /\[(\d{1,3}(?:\s*[-–,;]\s*\d{1,3})*)\]/g;

/** "1, 3-5" -> [1, 3, 4, 5] */
function citeNumbers(inner) {
  const out = [];
  for (const part of String(inner).split(/\s*[,;]\s*/)) {
    const range = part.split(/\s*[-–]\s*/).map(Number);
    if (range.length === 2 && range[1] >= range[0] && range[1] - range[0] < 30) for (let n = range[0]; n <= range[1]; n++) out.push(n);
    else if (Number.isInteger(range[0])) out.push(range[0]);
  }
  return out;
}

const canon = (x) => String(+Number(x).toFixed(6));

// A figure in running text: 0.89, 92%, 1,200, 1.2 million. Not part of a
// word or name (COVID-19, BRCA1, 3D, H2O), a citation, or a cross-reference.
const NUMBER = /(?<![\p{L}\p{N}_.\-/])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?![\p{L}\p{N}]|\.\d)(\s*(?:%|percent\b|per cent\b))?(\s*(?:million|billion|thousand)\b)?/giu;

/** Every value a text states, in the forms it could be quoted in. */
function numberValues(text) {
  const values = new Set();
  for (const m of String(text || "").matchAll(NUMBER)) {
    const v = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(v)) continue;
    values.add(canon(v));
    if (m[2]) { values.add(canon(v / 100)); }
    else if (v > 0 && v <= 1) values.add(canon(v * 100));
    const mult = /million/i.test(m[3] || "") ? 1e6 : /billion/i.test(m[3] || "") ? 1e9 : /thousand/i.test(m[3] || "") ? 1e3 : 1;
    if (mult > 1) values.add(canon(v * mult));
  }
  return values;
}

/** The figures a sentence claims, leaving out years, small counts and labels. */
function claimedNumbers(sentence) {
  const text = String(sentence)
    .replace(CITE, " ")
    .replace(/\b(Table|Figure|Fig\.|Section|Sections|Chapter|Phase|Type|Stage|Grade|Level|Step|Class|Tier|Version|v)\s*[IVX\d]+(\.\d+)*[a-z]?\b/gi, " ")
    .replace(/\(n\s*=\s*\d[\d,]*\)/gi, " ");
  const out = [];
  for (const m of text.matchAll(NUMBER)) {
    const raw = m[1].replace(/,/g, "");
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;
    const isYear = Number.isInteger(v) && v >= 1900 && v <= 2100 && !m[2] && !m[3];
    if (isYear) continue;
    if (Number.isInteger(v) && v <= 10 && !m[2] && !m[3] && !raw.includes(".")) continue;
    out.push({ text: m[0].trim(), value: v, percent: !!m[2], mult: m[3] || "" });
  }
  return out;
}

function supportedBy(num, values) {
  if (values.has(canon(num.value))) return true;
  const mult = /million/i.test(num.mult) ? 1e6 : /billion/i.test(num.mult) ? 1e9 : /thousand/i.test(num.mult) ? 1e3 : 1;
  if (mult > 1 && values.has(canon(num.value * mult))) return true;
  if (num.percent && values.has(canon(num.value / 100))) return true;
  return false;
}

/**
 * The text split into checkable pieces: sentences of paragraphs and list
 * items, and whole table rows. Headings, code, formulas and captions are
 * left out.
 */
function pieces(markdown) {
  const out = [];
  let inCode = false;
  for (const line of String(markdown).split("\n")) {
    const t = line.trim();
    if (/^(```|~~~)/.test(t)) { inCode = !inCode; continue; }
    if (inCode || !t || /^#/.test(t) || /^\$\$/.test(t) || /^\|?\s*:?-{2,}/.test(t) || /^\*{0,2}(Table|Figure)\b/i.test(t)) continue;
    if (/^\|.*\|$/.test(t)) { out.push({ text: t, row: true }); continue; }
    const body = t.replace(/^([-*+]|\d+[.)])\s+/, "").replace(/^>\s?/, "");
    // A sentence ends at . ! or ? before a capital letter or quote, never
    // inside a number (0.85) or after an abbreviation followed by "(".
    for (const s of body.split(/(?<=[.!?])\s+(?=[A-Z"“])/)) {
      if (s.trim()) out.push({ text: s.trim() });
    }
  }
  return out;
}

// Methods this kind of paper never used. A cited source may have done them
// ("a meta-analysis found [3]"); the paper itself may not claim them.
const OWN_METHOD = /\b(we|our|the present (review|study|analysis)|this (review|study|paper|analysis|work|article))\b[^.]*\b(pooled|meta-?analys[ie]s|meta-?regression|bivariate|hsroc|prisma|quadas|grade assessment|risk[- ]of[- ]bias|delphi|expert panel|panel of experts|interview|survey(ed)?|recruited|participants|budget[- ]impact|cost[- ]effectiveness model|markov|simulation|registered|prospero|deeks|funnel plot|forest plot|sroc|sensitivity analysis|subgroup analys[ie]s|we (collected|measured|trained|tested|ran|built))\b/i;
const FIRST_PERSON_WORK = /\bwe (conducted|performed|pooled|surveyed|interviewed|recruited|collected|measured|trained|tested|developed|built|ran|modelled|modeled|estimated|calculated)\b/i;

/**
 * Sentences the paper can't stand behind: a figure that none of the
 * sources it cites gives (or any figure, uncited, that no source gives), a
 * method this review didn't use, or a citation of a work it doesn't have.
 * `extraValues`: figures the paper may state itself (its own search counts).
 */
function unsupported(markdown, sources, { extraValues = new Set(), checkCopying = false } = {}) {
  const shingles = checkCopying ? sourceShingles(sources) : null;
  const valuesOf = sources.map((s) => numberValues(`${s.title || ""} ${s.abstract || ""} ${s.checkText || ""}`));
  const all = new Set([...extraValues]);
  valuesOf.forEach((v) => v.forEach((x) => all.add(x)));
  const flagged = [];
  for (const piece of pieces(markdown)) {
    const cited = [...piece.text.matchAll(CITE)].flatMap((m) => citeNumbers(m[1])).filter((n) => sources[n - 1]);
    const pool = cited.length ? new Set([...extraValues, ...cited.flatMap((n) => [...valuesOf[n - 1]])]) : all;
    const missing = claimedNumbers(piece.text).filter((num) => !supportedBy(num, pool));
    const reasons = [];
    if (missing.length) {
      reasons.push(cited.length
        ? `states ${missing.map((m) => m.text).join(", ")}, which the cited source${cited.length > 1 ? "s don't" : " doesn't"} give`
        : `states ${missing.map((m) => m.text).join(", ")} with no source that gives it`);
    }
    if (!piece.row && (OWN_METHOD.test(piece.text) || FIRST_PERSON_WORK.test(piece.text))) reasons.push("claims a method this review did not use (it is a narrative review: no pooling, panel, survey, modelling or registration)");
    if (/\b[A-Z][\p{L}'’-]+(?:\s+et al\.?|\s+(?:and|&)\s+[A-Z][\p{L}'’-]+)?,?\s*\(?\b(19|20)\d{2}[a-z]?\)?/u.test(piece.text.replace(CITE, "")) && /\bet al\.?|\((19|20)\d{2}\)|, (19|20)\d{2}\)/.test(piece.text)) {
      reasons.push("cites by author and year instead of a [n] source number");
    }
    if (!piece.row && META_TEXT.test(piece.text)) reasons.push("talks about the paper or this section instead of the topic");
    if (!piece.row && !cited.length && UNCITED_EVIDENCE.test(piece.text)) reasons.push("makes a claim about the evidence without citing a source");
    const copied = shingles && copiedFrom(piece.text, shingles);
    if (copied) reasons.push(`copies the wording of source [${copied}] ("${copiedRun(piece.text, shingles)}"); say it in new words`);
    if (reasons.length) flagged.push({ text: piece.text, row: !!piece.row, reasons, cited });
  }
  return flagged;
}

// The paper talking about itself ("the current section does not address…").
const META_TEXT = /\b(this|the current|the present|the following|the previous|the next) (section|subsection|paragraph|chapter)\b|\bas (will be|is) (discussed|described|shown) (below|in (the )?next)\b|\bthe author should\b/i;
// "Studies show…", "the broader literature suggests…" with no source.
const UNCITED_EVIDENCE = /\b(studies|evidence|research|the (broader |wider |existing )?literature|trials|data|reports|investigations|surveys) (have |has )?(show|shows|shown|suggest|suggests|suggested|indicate|indicates|indicated|demonstrate|demonstrates|demonstrated|found|find|report|reports|reported|confirm|confirms)\b/i;

const SHINGLE = 9;
const wordsOf = (text) => String(text || "").toLowerCase().replace(CITE, " ").match(/[a-z0-9]+(?:[.-][a-z0-9]+)*/g) || [];

/** Every run of nine words in the sources, to catch copied wording. */
function sourceShingles(sources) {
  const map = new Map();
  sources.forEach((s, i) => {
    const words = wordsOf(`${s.abstract || ""} ${s.checkText || ""}`);
    for (let k = 0; k + SHINGLE <= words.length; k++) {
      const key = words.slice(k, k + SHINGLE).join(" ");
      if (!map.has(key)) map.set(key, i + 1);
    }
  });
  return map;
}

function copiedFrom(text, shingles) {
  const words = wordsOf(text);
  for (let k = 0; k + SHINGLE <= words.length; k++) {
    const n = shingles.get(words.slice(k, k + SHINGLE).join(" "));
    if (n) return n;
  }
  return 0;
}

function copiedRun(text, shingles) {
  const words = wordsOf(text);
  for (let k = 0; k + SHINGLE <= words.length; k++) {
    if (shingles.has(words.slice(k, k + SHINGLE).join(" "))) return words.slice(k, k + SHINGLE).join(" ");
  }
  return "";
}

/** The text with these sentences (or table rows) taken out. */
function dropPieces(markdown, flagged) {
  let text = String(markdown);
  for (const f of flagged) {
    if (f.row) {
      text = text.split("\n").filter((line) => line.trim() !== f.text).join("\n");
      continue;
    }
    const at = text.indexOf(f.text);
    if (at < 0) continue;
    text = text.slice(0, at) + text.slice(at + f.text.length);
  }
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([.,;:])/g, "$1")
    .replace(/^[ \t]+(?=\S)/gm, (s) => (s.length >= 2 ? s : ""))
    .replace(/^([-*+]|\d+[.)])\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    // A table left with its header only goes too.
    .replace(/(^|\n)(\|[^\n]*\|\n\|\s*:?-{2,}[^\n]*\|)(?=\n(?!\|)|$)/g, "$1")
    .trim();
}

const familyKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "");

/** The source a surname and year point to, or 0. */
function findSource(sources, surname, year) {
  const key = familyKey(surname);
  const i = sources.findIndex((s) => String(s.year || "") === String(year) && (s.authors || []).some((a, ai) => ai < 3 && familyKey(a.family) === key));
  return i + 1;
}

/**
 * Author-year citations written anyway ("(Li et al., 2026)", "Li et al.
 * (2026) found") turned into [n] when they name a source; a parenthetical
 * one that names no source is taken out.
 */
function authorYearToCites(text, sources) {
  let out = String(text).replace(/\(([^()]*\b(?:19|20)\d{2}[a-z]?[^()]*)\)/g, (whole, inner) => {
    const parts = inner.split(/\s*;\s*/);
    const ns = [];
    for (const part of parts) {
      const m = /^(?:e\.g\.,?\s*|see\s+)?([A-Z][\p{L}'’-]+)(?:\s+et al\.?|\s+(?:and|&)\s+[A-Z][\p{L}'’-]+)?,?\s+((?:19|20)\d{2})[a-z]?$/u.exec(part.trim());
      if (!m) return whole;
      const n = findSource(sources, m[1], m[2]);
      if (n) ns.push(n);
    }
    return ns.length ? `[${ns.join(", ")}]` : "";
  });
  out = out.replace(/\b([A-Z][\p{L}'’-]+)((?:\s+et al\.?|\s+(?:and|&)\s+[A-Z][\p{L}'’-]+)?)\s+\(((?:19|20)\d{2})[a-z]?\)/gu, (whole, surname, rest, year) => {
    const n = findSource(sources, surname, year);
    return n ? `${surname}${rest} [${n}]` : whole;
  });
  return out.replace(/ +([.,;:])/g, "$1");
}

/** "15 %" -> "15%" (SI spacing differs, but one paper uses one form). */
const tidyPercent = (text) => String(text).replace(/(\d)\s+%/g, "$1%");

// Spelling: one variety for the whole paper. -ise/-ize verbs are listed by
// stem so that words that are always -ise (advise, comprise) stay as they are.
const IZE_STEMS = "organ|standard|character|optim|util|recogn|minim|maxim|priorit|general|random|synthes|summar|visual|emphas|categor|harmon|operational|normal|real|special|personal|central|stabil|hospital|monet|digit|modern|mobil|author|critic|famil|hypothes|industrial|initial|local|memor|neutral|popular|rational|contextual|conceptual|individual|custom|anonym|vectori|tokeni|regular|global|commercial|capital|democrat|legal|maxim|item|scrutin|sensit|stigmat|symbol|theor";
// [British, American, reversible]: some only go one way (a "meter" can be a
// device, "gray" a unit or a name, "program" software in British English).
const WORDS = [
  ["tumour", "tumor", true], ["colour", "color", true], ["behaviour", "behavior", true], ["favour", "favor", true], ["honour", "honor", true],
  ["labour", "labor", true], ["neighbour", "neighbor", true], ["centre", "center", true], ["fibre", "fiber", true], ["litre", "liter", false],
  ["metre", "meter", false], ["paediatric", "pediatric", true], ["foetal", "fetal", true], ["foetus", "fetus", true], ["leukaemia", "leukemia", true],
  ["anaemia", "anemia", true], ["orthopaedic", "orthopedic", true], ["programme", "program", false],
  ["centred", "centered", true], ["licence", "license", false], ["practise", "practice", false], ["practised", "practiced", false], ["practising", "practicing", false], ["catalogue", "catalog", true], ["modelling", "modeling", true],
  ["modelled", "modeled", true], ["labelled", "labeled", true], ["labelling", "labeling", true], ["signalling", "signaling", true],
  ["counselling", "counseling", true], ["travelled", "traveled", true], ["judgement", "judgment", false], ["ageing", "aging", true],
  ["grey", "gray", false], ["defence", "defense", true], ["enrolment", "enrollment", true], ["oedema", "edema", true],
];
// Verbs whose plural noun is spelled the same in both ("analyses"): only
// the verb forms change, never the "-es" form.
const VERB_ONLY = [["analyse", "analyze"], ["analysed", "analyzed"], ["analysing", "analyzing"], ["paralyse", "paralyze"], ["paralysed", "paralyzed"], ["catalyse", "catalyze"], ["catalysed", "catalyzed"], ["dialyse", "dialyze"]];
// -ise words that are -ise in American English too.
const ALWAYS_ISE = new Set("practise advise devise revise supervise televise improvise comprise surprise enterprise compromise promise premise demise expertise exercise franchise merchandise chastise despise disguise otherwise likewise clockwise paradise treatise cruise bruise turquoise tortoise porpoise noise poise anise valise reprise apprise arise guise concise precise excise incise circumcise praise raise rise wise mortise".split(" "));
// Word beginnings: haemoglobin, oesophageal, oestrogen, haematology.
const PREFIXES = [["haem", "hem"], ["oesophag", "esophag"], ["oestr", "estr"], ["anaesthe", "anesthe"], ["orthopaed", "orthoped"], ["paediatr", "pediatr"]];

function matchCase(from, to) {
  if (from.length > 1 && from === from.toUpperCase()) return to.toUpperCase();
  if (from[0] === from[0].toUpperCase()) return to[0].toUpperCase() + to.slice(1);
  return to;
}

/** The text in one variety of English: "us" (default) or "uk". */
function oneSpelling(text, variety = "us") {
  const uk = variety === "uk";
  const swap = (stem, mid, end) => {
    const upper = mid === mid.toUpperCase();
    return `${stem}${uk ? (upper ? "IS" : "is") : (upper ? "IZ" : "iz")}${end}`;
  };
  let out = String(text).replace(new RegExp(`\\b(${IZE_STEMS})(is|iz)(e|ed|es|ing|ation|ations|er|ers|able|ability)\\b`, "gi"), (w, stem, mid, end) => swap(stem, mid, end));
  if (!uk) {
    // Any other -ise word (containerised, generalisability), unless it is
    // one that is -ise everywhere (advise, comprise, exercise).
    out = out.replace(/\b([A-Za-z]{2,})(is)(e|ed|es|ing|ation|ations|ational|er|ers|able|ability)\b/g, (w, stem, mid, end) => {
      const base = `${stem}ise`.toLowerCase();
      if (ALWAYS_ISE.has(base) || [...ALWAYS_ISE].some((x) => x.length >= 6 && base.endsWith(x))) return w;
      return swap(stem, mid, end);
    });
  }
  for (const [british, american] of VERB_ONLY) {
    const [from, to] = uk ? [american, british] : [british, american];
    out = out.replace(new RegExp(`\\b${from}\\b`, "gi"), (w) => matchCase(w, to));
  }
  // "analyzes" written as a plural noun is put back to "analyses".
  out = out.replace(/\b(\w+\s+)?(analyzes|paralyzes)\b/gi, (w, before = "", word) => (/^(the|these|those|both|two|three|several|many|such|of|in|and|subgroup|sensitivity|modell?ing|budget[- ]impact|cost[- ]effectiveness|statistical|further|our|their)\s+$/i.test(before) || /(ing|al|ic|ive)\s+$/i.test(before) ? `${before}${matchCase(word, word.replace(/z/i, "s"))}` : w));
  for (const [british, american, reversible] of WORDS) {
    if (uk && !reversible) continue;
    const [from, to] = uk ? [american, british] : [british, american];
    out = out.replace(new RegExp(`\\b${from}(s)?\\b`, "gi"), (w, plural = "") => matchCase(w, to) + plural);
  }
  for (const [british, american] of PREFIXES) {
    const [from, to] = uk ? [american, british] : [british, american];
    out = out.replace(new RegExp(`\\b${from}(?=[a-z])`, "gi"), (w) => matchCase(w, to));
  }
  return out;
}

/** The variety the request asks for: British when it says so. */
const spellingOf = (text) => (/\b(british|uk|u\.k\.|oxford|australian|indian) english\b|\bbritish spelling\b/i.test(String(text)) ? "uk" : "us");

/**
 * Sub-headings numbered under their section: "### Scope" -> "### 2.1 Scope",
 * or in IEEE style ("letters") "### A. Scope" and "#### 1) Detail".
 */
function numberSubsections(markdown, sectionNumber, { letters = false } = {}) {
  let sub = 0;
  let subsub = 0;
  return String(markdown).replace(/^(#{3,4})\s+(?:(?:\d+(?:\.\d+)*\.?|[A-Z]\.|\d+\))\s+)?(.+)$/gm, (whole, hashes, title) => {
    if (hashes.length === 3) {
      sub++;
      subsub = 0;
      return letters ? `### ${String.fromCharCode(64 + Math.min(sub, 26))}. ${title}` : `### ${sectionNumber}.${sub} ${title}`;
    }
    if (!sub) return `#### ${title}`;
    subsub++;
    return letters ? `#### ${subsub}) ${title}` : `#### ${sectionNumber}.${sub}.${subsub} ${title}`;
  });
}

/**
 * Tables and figures numbered in the order they appear. Captions are
 * "**Table:** text" / "*Figure:* text" (an id after the colon, "**Table:sel**",
 * lets the text refer to it as "Table @sel"). A table without a caption gets
 * a plain one.
 */
function numberCaptions(markdown) {
  const ids = {};
  let tables = 0;
  let figures = 0;
  const lines = String(markdown).split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const table = /^\*\*Table(?:\s*\d+)?(?::(\w+))?[.:]?\*\*[.:]?\s*(.*)$/.exec(line.trim());
    const figure = /^\*Figure(?:\s*\d+)?(?::(\w+))?[.:]?\*[.:]?\s*(.*)$/.exec(line.trim());
    if (table) {
      tables++;
      if (table[1]) ids[table[1]] = `Table ${tables}`;
      out.push(`**Table ${tables}.** ${table[2]}`);
      continue;
    }
    if (figure) {
      figures++;
      if (figure[1]) ids[figure[1]] = `Figure ${figures}`;
      out.push(`*Figure ${figures}.* ${figure[2]}`);
      continue;
    }
    // A table that starts without a caption line above it.
    if (/^\|.*\|$/.test(line.trim()) && !/^\|.*\|$/.test((lines[i - 1] || "").trim())) {
      let k = out.length - 1;
      while (k >= 0 && !out[k].trim()) k--;
      if (k < 0 || !/^\*\*Table \d+\.\*\*/.test(out[k])) {
        tables++;
        out.push(`**Table ${tables}.** Summary`, "");
      }
    }
    out.push(line);
  }
  return out.join("\n").replace(/\b(Table|Figure) @(\w+)\b/g, (w, kind, id) => ids[id] || w);
}

/** "10suppl" -> "10 Suppl."; "S1" stays. */
function cleanIssue(issue) {
  const t = String(issue || "").trim();
  const m = /^(\d+)?\s*-?\s*(suppl(?:ement)?\.?)\s*(\d+)?$/i.exec(t);
  if (m) return [m[1], "Suppl.", m[3]].filter(Boolean).join(" ");
  return t;
}

module.exports = {
  CITE,
  citeNumbers,
  numberValues,
  claimedNumbers,
  pieces,
  unsupported,
  dropPieces,
  authorYearToCites,
  tidyPercent,
  oneSpelling,
  spellingOf,
  numberSubsections,
  numberCaptions,
  cleanIssue,
};
