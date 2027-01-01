// "All the chief ministers of the Indian states": who holds a post changes, and
// a model's memory of it is a year or two old. It typed the one before for
// Tamil Nadu and five other states, and a web search for the whole list mixed
// old pages in. Wikipedia keeps one page with the present holders, changed
// within hours of a swearing-in: that whole list is given to the model.

const logger = require("../utils/logger");
const { config } = require("../config/env");

const TIMEOUT_MS = 7000;
const KEPT_MS = 30 * 60_000;
const PAGE_MAX = 24_000;
const MIN_ROWS = 4;
const COLUMNS = 4; // the place, who, since when, the party

// The page as anyone reads it, not the API: that one counts every request of a
// shared server address together and often says "too many".
let getPage = async (url) => {
  const res = await fetch(url, { headers: { Accept: "text/html", "User-Agent": "VetroAI-Search/1.0 (lists of office holders; https://vetroai.web.app)" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
};

// Wikipedia now and then refuses a cloud server altogether. Tavily reads the
// page then (its own credits, not AI Router's), and gives it as Markdown.
let extract = async (url) => {
  const apiKey = config.tavilyApiKey || process.env.TAVILY_API_KEY;
  if (!apiKey) return "";
  const { tavily } = require("@tavily/core");
  const got = await tavily({ apiKey }).extract([url], { extractDepth: "basic", format: "markdown", timeout: TIMEOUT_MS / 1000 });
  return got?.results?.[0]?.rawContent || "";
};

const ROLES = [
  [/\b(?:deputy|dy\.?)\s+(?:chief ministers?|cms?)\b/i, "deputy chief ministers"],
  [/\bchief ministers?\b|(?<!\b(?:in|per|by|sq|square|\d+) ?)\bcms?\b(?! ?(?:to|in|of (?:rain|snow))\b)/i, "chief ministers"],
  [/\bgovernors?\b/i, "governors"],
  [/\b(?:presidents?|prime ministers?|pms?|heads? of (?:state|government)|(?:world|country|countries'?) leaders?)\b/i, "heads of state and government"],
];
// The places a post is held in, each by somebody else.
const IN_MANY = /\b(?:states?|uts?|union territor(?:y|ies)|countr(?:y|ies)|nations?|world|provinces|india|indian|usa?|american)\b/i;
const LIST = /\b(?:all|every|each|list|names?|table|complete|full|entire)\b|\b(?:cms|governors|ministers|presidents|heads|leaders|pms)\b/i;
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
  return known ? { role, title: known } : null;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", nbsp: " ", ndash: "–", mdash: "—", apos: "'" };
const words = (html) => html
  .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, "")
  .replace(/<span\b[^>]*display:\s*none[^>]*>[^<]*<\/span>/gi, "")
  .replace(/<br\s*\/?>/gi, " ").replace(/<\/?[a-z](?:[^<>"']|"[^"]*"|'[^']*')*>/gi, " ")
  .replace(/&#(x?)([0-9a-f]{1,6});/gi, (_m, hex, n) => { const c = parseInt(n, hex ? 16 : 10); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : " "; })
  .replace(/&([a-z]{2,6});/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? " ")
  .replace(/\s+([,.;)\]])/g, "$1").replace(/\s+/g, " ").trim();

/** The rows of a page's tables, a cell that stands for several rows written in each. */
function rowsOf(html) {
  const src = String(html || "").slice(0, 3_000_000);
  const tables = [];
  let heading = "";
  let part2 = ""; // "Deputy chief minister", with "Current list" under it
  const headingIn = (text) => {
    for (const h of text.match(/<h[2-4]\b[^>]*>[\s\S]{1,400}?<\/h[2-4]>/gi) || []) {
      if (/^<h2/i.test(h)) part2 = heading = words(h);
      else heading = `${part2}: ${words(h)}`;
    }
  };
  const [intro, ...parts] = src.split(/<table\b/i);
  headingIn(intro);
  for (const [n, part] of parts.entries()) {
    if (n) headingIn(parts[n - 1].slice(parts[n - 1].toLowerCase().lastIndexOf("</table>") + 1));
    const tag = part.slice(0, part.indexOf(">"));
    if (!/wikitable|sortable/i.test(tag)) continue;
    const rows = [];
    const down = []; // column -> { left, text }
    for (const tr of part.split(/<\/table>/i)[0].split(/<tr\b/i).slice(1)) {
      const cells = [];
      const carry = () => { while (down[cells.length]?.left > 0) { const d = down[cells.length]; d.left--; cells.push(d.text); } };
      for (const cell of tr.split(/<t[dh]\b/i).slice(1)) {
        carry();
        const open = /^(?:[^>"']|"[^"]*"|'[^']*')*/.exec(cell)[0].length;
        const attrs = cell.slice(0, open);
        const text = words(cell.slice(open + 1)).slice(0, 90);
        const over = Math.min(Number(/colspan="?(\d+)/i.exec(attrs)?.[1]) || 1, 12);
        const left = Math.min(Number(/rowspan="?(\d+)/i.exec(attrs)?.[1]) || 1, 300) - 1;
        for (let i = 0; i < over; i++) { if (left) down[cells.length] = { left, text }; cells.push(text); } // ("Vacant", across)
      }
      carry();
      if (cells.some((c) => /\p{L}{2}/u.test(c))) rows.push(cells);
    }
    if (rows.length > MIN_ROWS) tables.push(Object.assign(rows, { heading }));
  }
  return tables;
}

/** The same out of a page's Markdown. */
function rowsOfMarkdown(text) {
  const tables = [];
  let rows = [];
  let heading = "";
  let over = "";
  const close = () => { if (rows.length > MIN_ROWS) tables.push(Object.assign(rows, { heading })); rows = []; };
  for (const line of String(text || "").slice(0, 3_000_000).split("\n")) {
    const title = /^(#{1,4})\s+(.{1,200})/.exec(line);
    if (title) { close(); if (title[1].length < 3) over = heading = title[2]; else heading = `${over}: ${title[2]}`; continue; }
    if (!/^\s*\|/.test(line)) { if (line.trim()) close(); continue; }
    if (/^[\s|:-]+$/.test(line)) continue;
    rows.push(line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.replace(/\[\\?\[[^[\]]{1,12}\]\]\([^()]*\)/g, "").replace(/!\[[^\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g, " ").replace(/\[([^[\]]*)\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g, "$1").replace(/\[+\d+\]+/g, "").replace(/[*_`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 90)));
  }
  close();
  return tables;
}

/** The tables that say who holds the post (not the one of their salaries), and of those the first columns that say something. */
function holdersTables(html, role = "") {
  const all = /<table\b/i.test(html) ? rowsOf(html) : rowsOfMarkdown(html);
  const deputies = all.filter((t) => /\bdeputy\b/i.test(t.heading));
  const wanted = /^deputy/.test(role) ? deputies : all.filter((t) => !deputies.includes(t));
  return wanted.filter(([head]) => /\b(?:office ?holder|incumbent|name|head of (?:state|government)|governor|took office|chief minister)\b/i.test(head.join(" ")) && !/salary|assets|pending/i.test(head.join(" ")))
    .map((rows) => {
      const says = (c) => rows.slice(1).filter((r) => /\p{L}{2}|\d/u.test(r[c] || "") && !/^(?:\(?list\)?|flag|portrait)$/i.test(r[c].trim())).length > rows.length / 3;
      const columns = rows[0].map((_, c) => c).filter((c) => !/^(?:born|date of birth|appointed by|portrait)/i.test(rows[0][c]) && says(c)).slice(0, COLUMNS);
      return Object.assign(rows.map((r) => columns.map((c) => (r[c] || "").replace(/\s*\(\s*list\s*\)/i, ""))), { heading: rows.heading });
    });
}

let problem = ""; // why the last page could not be read
const kept = new Map();
/** The page of present holders a question needs: { title, url, text, rows }, or null. */
async function currentHolders(question, opts) {
  const want = holdersAsked(question, opts);
  if (!want) return null;
  const key = `${want.role}|${want.title}`;
  const before = kept.get(key);
  if (before && Date.now() - before.at < KEPT_MS) return before.page;
  try {
    const address = `https://en.wikipedia.org/wiki/${encodeURIComponent(want.title.replace(/ /g, "_"))}`;
    let html = "";
    let title = want.title;
    try {
      html = await getPage(address);
      title = words(/<title>([^<]{1,200})<\/title>/i.exec(html)?.[1] || "").replace(/\s*[-–—]\s*Wikipedia$/, "");
    } catch (err) {
      logger.warn("currentHolders.refused", { error: err.message });
      html = await extract(address).catch((e) => { throw new Error(`${err.message}; extract: ${e.message}`); });
      if (!html) throw err;
    }
    // It may lead to the page on the post itself, with the ones before in it
    // too: there only the tables under "Current list" count.
    const NOW = /\b(?:current|incumbent|sitting|present)\b/i;
    const tables = holdersTables(html, want.role).filter((t) => NOW.test(title) || NOW.test(t.heading));
    if (!tables.length) throw new Error(`no table on "${title}"`);
    const text = tables.map((rows) => rows.map((r) => r.join(" | ").replace(/(?:\s*\|\s*){2,}/g, " | ")).join("\n")).join("\n\n").slice(0, PAGE_MAX);
    const page = { title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, text, rows: tables.flat().length, role: want.role, tables };
    if (kept.size > 50) kept.clear();
    kept.set(key, { at: Date.now(), page });
    logger.info("currentHolders", { page: page.title, rows: page.rows });
    return page;
  } catch (err) {
    problem = err.message;
    logger.warn("currentHolders.failed", { page: want.title, error: err.message });
    return null;
  }
}

// They asked for more than who it is: a model makes that table.
const MORE_ASKED = /\b(?:with|along|plus|part(?:y|ies)|since|when|dates?|age|photos?|salar(?:y|ies)|capitals?|population|columns?|education|only|except|south|north|east|west|female|and (?!prime ministers?\b|ut|union|governments?\b|all\b|the (?:uts?|union)\b)\w+)\b/i;
/** The plain list, "State | Chief Minister", without asking a model: { rows } or null. */
function plainTable(question, page) {
  if (!page?.tables?.length || MORE_ASKED.test(question)) return null;
  const ut = /\b(?:uts?|union territor(?:y|ies))\b/i.test(question);
  const label = { "chief ministers": "Chief Minister", "deputy chief ministers": "Deputy Chief Minister", governors: "Governor" }[page.role];
  const out = [];
  let heading = null;
  for (const [head, ...rows] of page.tables) {
    // "The governors of the states": the union territories are a table of their own.
    if (/^union territor|^territor/i.test(head[0]) && !ut) continue;
    const who = head.map((h, c) => c).filter((c) => c && /\b(?:office ?holder|incumbent|name|governor|chief minister|head of (?:state|government))\b/i.test(head[c])).slice(0, label ? 1 : 2);
    if (!who.length || (heading && who.length !== heading.length - 1)) continue;
    heading ||= [/^country|^state$/i.test(head[0]) && !label ? "Country" : head[0].replace(/^Name$/i, "State"), ...who.map((c) => label || head[c])];
    for (const r of rows) if (r[0] && who.some((c) => r[c] && r[c] !== r[0])) out.push([r[0], ...who.map((c) => r[c])]);
  }
  return out.length >= MIN_ROWS ? { rows: [heading, ...out] } : null;
}

/** How a model is told to use it. */
const holdersNote = (page) => `**Who holds each post today**, the whole table of Wikipedia's page "${page.title}", kept up to date as holders change. Take EVERY name from this table, also where you remember somebody else: your memory and older pages have the ones before. Leave no place out, and add no name that isn't here (a place under president's rule or with the post vacant is written so).\n\n${page.text}`;

module.exports = { lastProblem: () => problem, setExtract: (fn) => { extract = fn; }, rowsOfMarkdown, currentHolders, holdersAsked, holdersNote, plainTable, rowsOf, holdersTables, setGetPage: (fn) => { getPage = fn; }, clearKept: () => kept.clear() };
