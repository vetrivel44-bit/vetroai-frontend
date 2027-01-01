// "All the chief ministers of the Indian states": who holds a post changes, and
// a model's memory of it is a year or two old. It typed the one before for
// Tamil Nadu and five other states, and a web search for the whole list mixed
// old pages in. Wikipedia keeps one page with the present holders, changed
// within hours of a swearing-in: that whole list is given to the model.

const logger = require("../utils/logger");

const TIMEOUT_MS = 7000;
const KEPT_MS = 30 * 60_000;
const PAGE_MAX = 18_000;
const MIN_ROWS = 4;

let getJson = async (url) => {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "VetroAI/1.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const ROLES = [
  [/\b(?:deputy|dy\.?)\s+(?:chief ministers?|cms?)\b/i, "deputy chief ministers"],
  [/\bchief ministers?\b|(?<!\b(?:in|per|by|sq|square|\d+) ?)\bcms?\b(?! ?(?:to|in|of (?:rain|snow))\b)/i, "chief ministers"],
  [/\bgovernors?\b/i, "governors"],
  [/\bchief justices?\b/i, "chief justices"],
  [/\b(?:presidents?|prime ministers?|pms?|heads? of (?:state|government)|(?:world|country|countries'?) leaders?)\b/i, "heads of state and government"],
  [/\b(?:ceos?|chief executives?)\b/i, "chief executive officers"],
  [/\bmayors?\b/i, "mayors"],
];
// The places a post is held in, each by somebody else.
const IN_MANY = /\b(?:states?|uts?|union territor(?:y|ies)|countr(?:y|ies)|nations?|world|high courts?|companies|provinces|cities|india|indian|usa?|american)\b/i;
const LIST = /\b(?:all|every|each|list|names?|table|complete|full|entire)\b|\b(?:cms|governors|ministers|presidents|justices|ceos|mayors|heads|leaders|pms)\b/i;
// The ones before, or something else about them.
const NOT_NOW = /\b(?:first|past|former|previous|history|ever|since|until|ex|old|longest|youngest|oldest|female|women|salary|salaries|powers?|elected how|appointed|appoints?|role|duties|difference|between|19\d\d|19\d\ds)\b/i;
const KNOWN = {
  "chief ministers|in": "List of current Indian chief ministers",
  "deputy chief ministers|in": "List of current Indian deputy chief ministers",
  "governors|in": "List of current Indian governors",
  "governors|us": "List of current United States governors",
  "heads of state and government|": "List of current heads of state and government",
};

/** Which list of present holders a question asks for: { role, title } or null. `india`: the person is there. */
function holdersAsked(question, { india = true } = {}) {
  const q = String(question || "").slice(0, 600);
  if (!LIST.test(q) || NOT_NOW.test(q)) return null;
  const role = ROLES.find(([re]) => re.test(q))?.[1];
  if (!role || !IN_MANY.test(q)) return null;
  const us = /\b(?:us|usa|u\.s\.|united states|american)\b/i.test(q.replace(/\b(?:tell|give|show|send|for|to|help|let) us\b/gi, " "));
  const many = /\b(?:countr(?:y|ies)|nations?|world)\b/i.test(q);
  // "All the presidents of India" are the ones before, too.
  if (role === "heads of state and government") return many ? { role, title: KNOWN[`${role}|`] } : null;
  const where = us ? "us" : /minister/.test(role) || india || /\bindian?\b/i.test(q) ? "in" : "";
  const known = many ? null : KNOWN[`${role}|${where}`];
  if (known) return { role, title: known };
  if (role.endsWith("ministers") || role === "governors") return null;
  return { role, title: `List of current ${where === "in" && role === "chief justices" ? "Indian " : ""}${role}` };
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", nbsp: " ", ndash: "–", mdash: "—", apos: "'" };
const words = (html) => html
  .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, "")
  .replace(/<span\b[^>]*display:\s*none[^>]*>[^<]*<\/span>/gi, "")
  .replace(/<br\s*\/?>/gi, " ").replace(/<[^<>]*>/g, " ")
  .replace(/&#(x?)([0-9a-f]{1,6});/gi, (_m, hex, n) => { const c = parseInt(n, hex ? 16 : 10); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : " "; })
  .replace(/&([a-z]{2,6});/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? " ")
  .replace(/\s+([,.;)\]])/g, "$1").replace(/\s+/g, " ").trim();

/** The rows of a page's tables, a cell that stands for several rows written in each. */
function rowsOf(html) {
  const src = String(html || "").slice(0, 3_000_000);
  const tables = [];
  for (const part of src.split(/<table\b/i).slice(1)) {
    const tag = part.slice(0, part.indexOf(">"));
    if (!/wikitable|sortable/i.test(tag)) continue;
    const rows = [];
    const down = []; // column -> { left, text }
    for (const tr of part.split(/<\/table>/i)[0].split(/<tr\b/i).slice(1)) {
      const cells = [];
      const carry = () => { while (down[cells.length]?.left > 0) { const d = down[cells.length]; d.left--; cells.push(d.text); } };
      for (const cell of tr.split(/<t[dh]\b/i).slice(1)) {
        carry();
        const open = cell.indexOf(">");
        const attrs = cell.slice(0, open);
        const text = words(cell.slice(open + 1)).slice(0, 90);
        const over = Math.min(Number(/colspan="?(\d+)/i.exec(attrs)?.[1]) || 1, 12);
        const left = Math.min(Number(/rowspan="?(\d+)/i.exec(attrs)?.[1]) || 1, 300) - 1;
        for (let i = 0; i < over; i++) { if (left) down[cells.length] = { left, text }; cells.push(i ? "" : text); }
      }
      carry();
      if (cells.some((c) => /\p{L}{2}/u.test(c))) rows.push(cells);
    }
    if (rows.length > MIN_ROWS) tables.push(rows);
  }
  return tables;
}

const kept = new Map();
/** The page of present holders a question needs: { title, url, text, rows }, or null. */
async function currentHolders(question, opts) {
  const want = holdersAsked(question, opts);
  if (!want) return null;
  const before = kept.get(want.title);
  if (before && Date.now() - before.at < KEPT_MS) return before.page;
  try {
    const params = new URLSearchParams({ action: "parse", format: "json", formatversion: "2", redirects: "1", prop: "text", disableeditsection: "1", disabletoc: "1", page: want.title });
    const got = (await getJson(`https://en.wikipedia.org/w/api.php?${params}`))?.parse;
    // A redirect to a page on the post itself has the ones before in it.
    const tables = got && /\b(?:current|incumbent|sitting|present)\b/i.test(got.title) ? rowsOf(got.text) : [];
    if (!tables.length) throw new Error(got ? `no table on "${got.title}"` : "no such page");
    const text = tables.map((rows) => rows.map((r) => r.join(" | ").replace(/(?:\s*\|\s*){2,}/g, " | ")).join("\n")).join("\n\n").slice(0, PAGE_MAX);
    const page = { title: got.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(got.title.replace(/ /g, "_"))}`, text, rows: tables.flat().length };
    if (kept.size > 50) kept.clear();
    kept.set(want.title, { at: Date.now(), page });
    logger.info("currentHolders", { page: page.title, rows: page.rows });
    return page;
  } catch (err) {
    logger.warn("currentHolders.failed", { page: want.title, error: err.message });
    return null;
  }
}

/** How a model is told to use it. */
const holdersNote = (page) => `**Who holds each post today**, the whole table of Wikipedia's page "${page.title}", kept up to date as holders change. Take EVERY name from this table, also where you remember somebody else: your memory and older pages have the ones before. Leave no place out, and add no name that isn't here (a place under president's rule or with the post vacant is written so).\n\n${page.text}`;

module.exports = { currentHolders, holdersAsked, holdersNote, rowsOf, setGetJson: (fn) => { getJson = fn; }, clearKept: () => kept.clear() };
