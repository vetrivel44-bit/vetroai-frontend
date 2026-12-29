// Checks the figures of an answer written from search results.
//
// "What is the RBI repo rate right now?" came back as "6.50% as of 8 Dec
// 2026" with pages saying 6.00% on 4 Dec, and as "raised by 50 bps from 5.25%
// to 5.50%". Small models misremember a figure or a date while writing. A
// percentage, an amount of money or a full date that none of the results has,
// or a rise that doesn't add up, is found here without a model; only then is
// the answer corrected, once, from the same results.

const { calculate } = require("../utils/calc");

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DATE_FORMS = [
  { rx: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH},?(?:\\s+((?:19|20)\\d\\d))?\\b`, "gi"), read: (m) => [m[1], m[2], m[3]] },
  { rx: new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+((?:19|20)\\d\\d))?`, "gi"), read: (m) => [m[2], m[1], m[3]] },
];
const ISO_DATE = /\b((?:19|20)\d\d)-(\d{2})-(\d{2})\b/g;

// Narrow spaces and odd hyphens, as models write them, become plain ones.
// A thin space between digits groups thousands: "₹18 999" is 18999 (and
// "₹1 34 900", grouped the Indian way, 134900).
const plain = (text) => String(text || "").replace(/(?<=\d)[\u00a0\u2009\u202f](?=(?:\d{2}[\u00a0\u2009\u202f])*\d{3}(?!\d))/g, "").normalize("NFKC").replace(/[\u2010-\u2015]/g, "-").replace(/\*\*|__/g, "").replace(/\s+/g, " ");

/** Every day named in `text`: [{ day, month (0-11), year or null, said }]. */
function datesIn(text) {
  const t = plain(text);
  const out = [];
  for (const { rx, read } of DATE_FORMS) {
    for (const m of t.matchAll(rx)) {
      const [day, month, year] = read(m);
      if (Number(day) < 1 || Number(day) > 31) continue;
      out.push({ day: Number(day), month: MONTHS.indexOf(month.slice(0, 3).toLowerCase()), year: year ? Number(year) : null, said: m[0].trim() });
    }
  }
  for (const m of t.matchAll(ISO_DATE)) out.push({ day: Number(m[3]), month: Number(m[2]) - 1, year: Number(m[1]), said: m[0] });
  return out;
}

const PERCENT = /(\d+(?:,\d{2,3})*(?:\.\d+)?)\s*(?:%|per ?cent\b)/gi;
const MONEY = /(?:₹|\$|€|£|\brs\.?|\binr|\busd)\s*(\d+(?:,\d{2,3})*(?:\.\d+)?)/gi;
// Any other number of three digits or more: a score, a count, a distance.
// "Sri Lanka were held to 252 runs" (it was 274) came with players who
// weren't in that match; one wrong number has the whole answer checked.
const BIG_NUMBER = /(?<![\d.,/-])(\d{1,3}(?:,\d{2,3})+|\d{3,})(?:\.\d+)?(?![\d%/-])/g;
const isYear = (s) => /^(?:1[0-9]|20|21)\d\d$/.test(s);
const toNumber = (s) => Number(String(s).replace(/,/g, ""));

// "raised by 50 bps from 5.25% to 5.50%"
const BPS = /(\d+(?:\.\d+)?)[\s-]*(?:bps\b|basis[\s-]points?\b)/i;
const FROM_TO = /\bfrom\s+(\d+(?:\.\d+)?)\s*(?:%|per ?cent)?\s+to\s+(\d+(?:\.\d+)?)\s*(?:%|per ?cent)/i;

// Amounts as people write them: "₹1,92,000", "1.5 lakh", "₹2 – 3 lakh", "40k".
const UNITS = { lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, l: 1e5, crore: 1e7, crores: 1e7, cr: 1e7, k: 1e3, thousand: 1e3, million: 1e6, mn: 1e6, billion: 1e9, bn: 1e9 };
const UNIT = "(?:\\s?(lakhs?|lacs?|crores?|cr|thousand|million|mn|billion|bn|k|L)(?![a-z]))?";
const NUMBER = "(\\d+(?:,\\d{2,3})*(?:\\.\\d+)?)";
const CURRENCY = "(?:₹|\\$|€|£|rs\\.?|inr|usd)";
const scaled = (n, unit) => toNumber(n) * (UNITS[String(unit || "").toLowerCase()] || 1);
const TOKEN = new RegExp(`${CURRENCY}?\\s?${NUMBER}${UNIT}(\\s?%)?|[+×÷*()]|(?<=[\\d)a-z%]\\s)x(?=\\s?[₹$€£(\\d])`, "gi");

/** One side of "=": its value, or null when it isn't a plain sum. */
function valueOf(side) {
  // A percentage or a range ("8,000 - 15,000") isn't worked out here.
  if (/%|per ?cent|\d\s*(?:-|to)\s*(?:₹|\$|€|£|rs\.?)?\s*\d/i.test(side)) return null;
  // "1 cook ₹50,000": how many, not an amount.
  side = side.replace(/(?<![×÷*]\s?)\b\d{1,3}\s+(?=[a-z]{3,}\s*(?:₹|\$|€|£|rs\b))/gi, "");
  const parts = [...side.matchAll(TOKEN)];
  let sum = "";
  let from = -1;
  for (const m of parts) {
    if (from < 0) from = m.index;
    sum += m[1] !== undefined ? ` ${scaled(m[1], m[2])} ` : { "×": "*", x: "*", X: "*", "÷": "/" }[m[0]] || m[0];
  }
  if (!/\d\s*[)\s]*[+*/]\s*[(\s]*\d/.test(sum)) return null;
  // Two numbers with no sign between them ("4 people × 3 days 2 rooms").
  if (/\d\s+\d/.test(sum) || (sum.match(/\(/g) || []).length !== (sum.match(/\)/g) || []).length) return null;
  const { output, error } = calculate(sum);
  return error ? null : { value: Number(output.split(" = ").pop()), said: side.slice(from).trim() };
}

// Longer lines aren't sums or list rows, and would only be slow to read.
const LINE_CHARS = 2000;

/** Sums written out in `text` that don't add up. */
function wrongSums(text) {
  const notes = [];
  // "Wages (cook ₹50,000 + helper ₹30,000): ₹1,50,000" is a sum too.
  const t = String(text || "").split("\n").map((line) => plain(line.slice(0, LINE_CHARS)).replace(/\(([^()]*\d[^()]*\+[^()]*\d[^()]*)\)\s*[:-]\s*(?=[₹$€£]|rs)/gi, ": $1 = "));
  const right = new RegExp(`^\\s*(?:≈|~|about\\s)?\\s*${CURRENCY}?\\s?${NUMBER}${UNIT}(\\s?%)?`, "i");
  for (const line of t) {
    const sides = line.split(/\s*(?:=|≈|→)\s*/);
    for (let i = 1; i < sides.length; i++) {
      const total = sides[i].match(right);
      if (!total || total[3]) continue;
      // The sum itself: what comes after the last colon, bullet, comma or bar.
      const left = valueOf(sides[i - 1].split(/[:;|•`]|,\s|\.\s|^\s*[-*]\s/).pop());
      if (!left) continue;
      const said = scaled(total[1], total[2]);
      // A rounded total is fine.
      if (Math.abs(left.value - said) > Math.max(1, Math.abs(left.value) * 0.015)) notes.push(`"${left.said} = ${total[0].trim()}" is wrong: it makes ${Math.round(left.value * 100) / 100}`);
    }
  }
  return notes;
}

const RANGE = new RegExp(`(${CURRENCY}\\s?)?${NUMBER}${UNIT}(?:\\s*(?:-|to)\\s*${CURRENCY}?\\s?${NUMBER}${UNIT})?`, "gi");
/** The money in a cell or line as { low, high }, or null. Several amounts give the widest range. */
function moneyRange(cell, bare = false) {
  let low = Infinity;
  let high = 0;
  for (const m of cell.matchAll(RANGE)) {
    if (/^\s?%/.test(cell.slice(m.index + m[0].length)) || (!m[1] && !bare && !m[3] && !m[5])) continue;
    const unit = m[3] || m[5];
    const a = scaled(m[2], unit);
    const b = m[4] ? scaled(m[4], m[5] || m[3]) : a;
    low = Math.min(low, a, b);
    high = Math.max(high, a, b);
  }
  return high ? { low, high } : null;
}

const TOTAL_LINE = /\b(?:grand total|total|altogether|in all|one-?time|overall|all together)\b/i;
// "Total" of something the list above doesn't add up to.
const NOT_A_SUM = /\b(?:budget|savings?|under|limit|per (?:person|day|night|order|month each)|average|remaining|left|balance|buffer|orders?|revenue|market)\b/i;

// A table's money column, by its heading; and one whose rows aren't summed.
const MONEY_HEAD = /[₹$€£]|\b(?:rs|inr|usd|costs?|prices?|amounts?|fares?|fees?|expenses?|spend|totals?)\b/i;
const RATE_HEAD = /\b(?:per|each|rate|unit|nightly)\b/i;
const HAS_CURRENCY = new RegExp(CURRENCY, "i");
// A row with no amount that isn't simply nothing: "18 % of sales", "varies".
const NO_COST = /^(?:|[-–—]+|free|nil|none|included|n\/?a|0)$/i;

/**
 * Totals that don't match their own list or table: costs that came to
 * ₹9,56,000 were headed "Setup: ₹41,06,000". Ranges count as wrong only when
 * the total can't be reached at all. In a table, a total is held against its
 * own column: the last number in a row can be a source ("[16]") or a note.
 */
function wrongTotals(text) {
  const notes = [];
  const lines = String(text || "").replace(/```[\s\S]*?```/g, " ").split("\n");
  let items = [];
  let heading = "";
  let table = null;
  const compare = (line, said, amounts = items) => {
    if (amounts.length < 3 || !said) return;
    const low = amounts.reduce((n, x) => n + x.low, 0);
    const high = amounts.reduce((n, x) => n + x.high, 0);
    if (said.high < low * 0.97 || said.low > high * 1.03) {
      const makes = low === high ? low : `${low} to ${high}`;
      notes.push(`the total in "${plain(line).replace(/[|#]/g, " ").replace(/\s+/g, " ").trim().slice(0, 90)}" doesn't match its list, which makes ${makes}`);
    }
  };
  const inCell = (cell) => moneyRange(String(cell || "").replace(/\([^)]*\)|\[\d+\]/g, " "), true);
  const column = (c) => table.rows.map((r) => inCell(r[c])).filter(Boolean);
  // Something in the column has no figure, so the total may well be higher.
  const openEnded = (c) => table.rows.some((r) => !inCell(r[c]) && !NO_COST.test(String(r[c] || "").trim()));
  const isMoney = (c, cell = "") => c > 0 && !RATE_HEAD.test(table.head[c] || "") && (MONEY_HEAD.test(table.head[c] || "") || HAS_CURRENCY.test(cell));
  const close = () => {
    if (TOTAL_LINE.test(plain(heading)) && !NOT_A_SUM.test(heading)) {
      const said = moneyRange(plain(heading).replace(/\([^)]*\)/g, " "));
      if (table && !table.done) {
        const c = table.head.map((_h, n) => n).reverse().find((n) => isMoney(n) && column(n).length >= 3);
        if (c && !openEnded(c)) compare(heading, said, column(c));
      } else if (!table) compare(heading, said);
    }
    items = [];
    table = null;
  };
  for (const full of lines) {
    const raw = full.slice(0, LINE_CHARS);
    const line = plain(raw).trim();
    if (!line) continue;
    if (/^\|?[\s:|-]+\|?$/.test(line)) {
      // The line under a table's headings.
      if (line.includes("|") && table && table.rows.length === 1 && !table.head.length) table.head = table.rows.pop();
      continue;
    }
    if (line.startsWith("|")) {
      const cells = line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      table = table || { head: [], rows: [], done: false };
      const name = cells[0].replace(/\([^)]*\)/g, " ");
      if (/\bsub-?\s?total\b/i.test(name)) table.done = true;
      if (!TOTAL_LINE.test(name) || !table.rows.length) { table.rows.push(cells); continue; }
      // "Fixed total" under a one-time setup row doesn't count that row.
      if (/\b(?:fixed|monthly|per month|recurring|running)\b/i.test(name)) table.rows = table.rows.filter((r) => !/\b(?:one-?time|set-?\s?up|initial)\b/i.test(r[0]));
      if (!table.done && !NOT_A_SUM.test(name)) {
        cells.forEach((cell, c) => {
          const said = isMoney(c, cell) ? inCell(cell) : null;
          if (!said) return;
          const amounts = column(c);
          const over = said.low > amounts.reduce((n, x) => n + x.high, 0);
          if (!(over && openEnded(c) && !/\bexclud|\bwithout\b/i.test(cells[0]))) compare(raw, said, amounts);
        });
      }
      table.done = true;
      continue;
    }
    const isItem = /^\s*(?:[-*•]|\d+[.)])\s+/.test(raw);
    // A bullet's amount is what follows its last colon.
    const bare = line.replace(/\([^)]*\)/g, " ");
    const amount = moneyRange(bare.includes(":") ? bare.slice(bare.lastIndexOf(":") + 1) : bare);
    const name = bare.split(":")[0];
    if (TOTAL_LINE.test(name) && amount && items.length) {
      if (!NOT_A_SUM.test(name)) compare(raw, amount);
      items = []; heading = "";
    } else if (isItem && !table) {
      if (amount) items.push(amount);
    } else {
      // A sentence or heading: the end of one list, maybe the start of the next.
      if (items.length && TOTAL_LINE.test(line) && !NOT_A_SUM.test(line)) { compare(raw, moneyRange(bare)); items = []; heading = ""; } else close();
      heading = raw;
    }
  }
  close();
  return [...new Set(notes)];
}

/** Could `n` be worked out from these amounts: one of them times a small number, or two of them added? */
function workedOut(n, known) {
  const base = [...known].filter((k) => k >= 10 && k < n).slice(0, 60);
  if (base.some((k) => { const times = n / k; return Number.isInteger(times) && times <= 31; })) return true;
  const all = new Set(base);
  return base.some((a) => all.has(n - a));
}

// Words that name no particular thing: "Grand Total", "Hotel (3 nights)".
const COMMON = new Set("fixed variable setup recurring operating running expenses expense overall breakdown net gross revenue income profit orders order break even commission staff salaries wages salary utilities ingredients packaging marketing licences licenses equipment deposit subtotal a an the of for in at on to per and or with from by via total grand daily sub budget cost costs price prices rate rates person people day days night nights week month food meals breakfast lunch dinner snacks hotel hotels stay room rooms transport travel bus train car taxi cab flight round trip one way return option options estimate estimated approx average local item items category notes summary contingency entry fee fees ticket tickets best cheapest current new old basic premium standard deluxe family double single phone phones camera battery display storage model variant india indian rs inr usd january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday".split(" "));

/**
 * Names given with a price that no result mentions: "Hotel Green View,
 * ₹4,000 a night" was made up when the search for hotels had failed. Only a
 * name that heads a line or a table row with an amount in it.
 */
function unknownNames(answer, evidence) {
  const known = ` ${plain(evidence).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const notes = [];
  for (const line of String(answer || "").replace(/```[\s\S]*?```/g, " ").split("\n")) {
    const row = plain(line);
    if (!/(?:₹|\$|€|£|\brs\.?\s?)\s*\d{2,}/i.test(row) && !(/\|/.test(row) && /\d{3,}/.test(row))) continue;
    const head = /^\s*\|/.test(line) ? line.split("|")[1] : (line.match(/\*\*([^*]+)\*\*/) || line.match(/^\s*(?:[-*•]|\d+[.)])\s+([^:₹$€£|(–-]{4,60})/) || [])[1];
    const name = plain(head).replace(/\([^)]*\)|\[\d+\]/g, " ").split(/[:–(,]| - /)[0].trim();
    // A route ("Ooty → Chennai") isn't the name of something.
    if (!name || name.length > 60 || /→|->|⇄|↔/.test(name) || (name.match(/(?:^|\s)\p{Lu}/gu) || []).length < 2) continue;
    const words = name.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    if (words.length < 2 || !words.some((w) => !COMMON.has(w) && !/^\d+$/.test(w))) continue;
    // Any two of its words side by side in the results is enough: "Samsung
    // Galaxy S26" is backed by "Galaxy S26".
    const pairs = words.slice(1).map((w, i) => [words[i], w]).filter((pair) => pair.some((w) => !COMMON.has(w)));
    if (pairs.length && !pairs.some((pair) => known.includes(` ${pair.join(" ")} `))) notes.push(`the name "${name}" is not in the results`);
  }
  return [...new Set(notes)];
}

// Posts whose holder changes. (searchIntentService makes sure they are searched.)
const HOLDER_ROLE = /\b(?:governor|president|prime minister|chief minister|finance minister|home minister|chief justice|secretary[- ]general|ceo|chief executive|chair(?:man|woman|person)|captain|head coach|mayor)\b/i;
const NAME = "((?:(?:Mr|Mrs|Ms|Dr|Shri|Smt|Sir)\\.?\\s+)?\\p{Lu}[\\p{L}'’-]+(?:\\s+\\p{Lu}[\\p{L}.'’-]*){1,3})";
const HOLDER_AFTER = new RegExp(`^[^.;:|\\n]{0,70}?\\b(?:is|remains)\\s+(?:currently\\s+|now\\s+|still\\s+)?${NAME}`, "u");
const HOLDER_BEFORE = new RegExp(`${NAME}\\s+(?:is|remains)\\s+(?:currently\\s+|now\\s+|still\\s+)?(?:the\\s+)?[^.;:|\\n]{0,40}$`, "u");
/** People said to hold a post now whom no result names: remembered, so maybe the one before. */
function unknownHolders(answer, evidence) {
  const known = ` ${plain(evidence).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const text = plain(answer);
  const notes = [];
  for (const m of text.matchAll(new RegExp(HOLDER_ROLE, "gi"))) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 140).match(HOLDER_AFTER);
    const before = text.slice(Math.max(0, m.index - 110), m.index).match(HOLDER_BEFORE);
    const name = (after || before)?.[1].replace(/[.'’]+$/, "").trim();
    const last = name?.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").pop();
    if (last && !known.includes(` ${last} `)) notes.push(`"${name}" as ${m[0].toLowerCase()} is not in the results, and who holds that post changes`);
  }
  return [...new Set(notes)];
}

const PER_DAY = new RegExp(`${NUMBER}\\s*(?:orders?|meals?|customers?|sales|units|bills?)?\\s*(?:per|a|each|\\/)\\s*day\\b|\\b(?:orders?|meals?|customers?|sales|units)\\b[^.|\\n\\d]{0,30}(?:per|a|\\/)\\s*day\\b[^.\\n\\d]{0,12}${NUMBER}`, "gi");
/**
 * A month's costs divided by what one sale leaves gives sales a MONTH. Told as
 * sales a day, a small kitchen needed "636 orders per day" instead of 22.
 */
function monthsAsDays(text) {
  const lines = String(text || "").replace(/```[\s\S]*?```/g, " ").split("\n").map((l) => plain(l.slice(0, LINE_CHARS)));
  const costs = new Set();
  const left = new Set();
  for (const line of lines) {
    const monthly = /\bmonth/i.test(line) || /\bfixed\b/i.test(line);
    const perSale = /\b(?:contribution|profit|margin|left|net)\b/i.test(line);
    if (!monthly && !perSale) continue;
    for (const m of [...line.matchAll(RANGE)].slice(0, 40)) {
      if (!m[1]) continue;
      const n = scaled(m[2], m[3]);
      if (monthly && n >= 10000) costs.add(n);
      if (perSale && n >= 5 && n < 3000) left.add(n);
    }
  }
  const notes = [];
  for (const line of lines) {
    for (const m of line.matchAll(PER_DAY)) {
      const said = toNumber(m[1] || m[2]);
      if (!(said >= 60)) continue;
      for (const cost of costs) for (const one of left) {
        const month = cost / one;
        if (Math.abs(month - said) <= 1) notes.push(`"${m[0].trim()}" is wrong: ${cost} ÷ ${one} is the number for a whole MONTH; for a day it is about ${Math.ceil(month / 30)}`);
      }
    }
  }
  return [...new Set(notes)].slice(0, 3);
}

const DIVIDED = new RegExp(`${CURRENCY}?\\s?${NUMBER}${UNIT}\\s*(?:÷|\\/)\\s*${CURRENCY}?\\s?${NUMBER}`, "gi");
/** A break-even worked out from the one-time setup cost instead of what every month costs. */
function setupAsMonthly(text) {
  const lines = String(text || "").replace(/```[\s\S]*?```/g, " ").split("\n").map((l) => plain(l.slice(0, LINE_CHARS)));
  const setup = new Set();
  for (const line of lines) {
    if (!/\b(?:set-?\s?up|one-?time|initial investment)\b/i.test(line) || /\bmonthly\b/i.test(line)) continue;
    for (const m of [...line.matchAll(RANGE)].slice(0, 20)) if (scaled(m[2], m[3]) >= 50000) setup.add(scaled(m[2], m[3]));
  }
  if (!setup.size) return [];
  const notes = [];
  lines.forEach((line, i) => {
    for (const m of line.matchAll(DIVIDED)) {
      const cost = scaled(m[1], m[2]);
      if (!setup.has(cost) || /\b(?:pay\s?back|recover|recoup|earn back)\b/i.test(line)) continue;
      if (/\bbreak.?even\b/i.test(lines.slice(Math.max(0, i - 4), i + 1).join(" "))) notes.push(`the break-even divides ${cost}, the one-time setup cost: it must divide the fixed MONTHLY costs (rent, wages, power, marketing; not ingredients, already taken off each sale) by what one sale leaves, then by 30 for a day`);
    }
  });
  return [...new Set(notes)].slice(0, 1);
}

/** A food business whose break-even never takes off the food. */
function foodLeftOut(text) {
  const t = plain(text);
  if (!/\bbreak.?even\b/i.test(t) || !/\borders?\b[^.|]{0,40}\bday\b/i.test(t) || !/\b(?:kitchen|restaurant|caf[eé]|food|meals?|bakery|tiffin|menu)\b/i.test(t)) return [];
  // Where one order's costs are set out: from "per order" on, and the lines around it.
  const parts = [...t.matchAll(/\b(?:net|left|contribution|profit|margin|deduct\w*|costs?)\b[^.|]{0,25}\b(?:per|each|an?|one)[ -](?:order|sale|meal)\b/gi)];
  if (!parts.length || parts.some((m) => /\b(?:ingredients?|food costs?|raw materials?|groceries|cogs|variable costs?|materials?)\b/i.test(t.slice(Math.max(0, m.index - 400), m.index + 400)))) return [];
  return ["the break-even leaves out the cost of the food: take the ingredients (about 35% of the price, called an estimate, if none was found) off each order too, and correct every figure that follows from it"];
}

/** Everything wrong with the answer's own arithmetic. */
const sumProblems = (text) => [...wrongSums(text), ...wrongTotals(text), ...monthsAsDays(text), ...setupAsMonthly(text), ...foodLeftOut(text)];

/** What in `answer` isn't backed by `evidence` (the results, the question, the chat). At most 8 notes. */
function unsupportedFigures(answer, evidence, { sums = "" } = {}) {
  // Citations, links and code aren't claims.
  const text = plain(String(answer || "").replace(/```[\s\S]*?```/g, " ").replace(/\[\d+\]/g, " ").replace(/https?:\/\/\S+/g, " "));
  const known = plain(evidence);
  const numbers = new Set((known.match(/\d+(?:,\d{2,3})*(?:\.\d+)?/g) || []).map(toNumber));
  const notes = [...sumProblems(answer), ...unknownNames(answer, evidence), ...unknownHolders(answer, evidence)];
  // `sums`: a text whose amounts of money may be multiplied and added up.
  const amounts = new Set([...plain(sums).matchAll(MONEY)].map((m) => toNumber(m[1])));
  // A price from the results times the people or nights, next to it in the
  // same line: "₹1,076 | ₹4,304" for four.
  for (const line of String(answer || "").split("\n")) {
    const row = [...plain(line.slice(0, LINE_CHARS)).matchAll(MONEY)].map((m) => toNumber(m[1])).slice(0, 12);
    for (const n of row) if (row.some((m) => m !== n && numbers.has(m) && m > 0 && n / m <= 31 && Number.isInteger(n / m))) { numbers.add(n); amounts.add(n); }
  }
  const backed = (n) => {
    if (numbers.has(n)) return true;
    if (!workedOut(n, amounts)) return false;
    amounts.add(n);
    return true;
  };
  for (const rx of [PERCENT, MONEY]) {
    for (const m of text.matchAll(rx)) if (!(rx === MONEY ? backed(toNumber(m[1])) : numbers.has(toNumber(m[1])))) notes.push(`"${m[0].trim()}" is not in the results`);
  }
  const noted = notes.join(" ");
  for (const m of text.matchAll(BIG_NUMBER)) {
    // "600k parameters" for 600,000.
    if (/^\s?(?:k|thousand)\b/i.test(text.slice(m.index + m[0].length)) && numbers.has(toNumber(m[0]) * 1000)) continue;
    if (!isYear(m[1]) && !backed(toNumber(m[0])) && !noted.includes(m[0])) notes.push(`"${m[0]}" is not in the results`);
  }
  const days = datesIn(known);
  for (const d of datesIn(text)) {
    const known = days.some((k) => k.day === d.day && k.month === d.month && (!k.year || !d.year || k.year === d.year));
    if (!known) notes.push(`the date "${d.said}" is not in the results`);
  }
  for (const sentence of text.split(/(?<=[.!?;])\s+(?=[A-Z•-])/)) {
    const change = sentence.match(FROM_TO);
    const bps = sentence.match(BPS);
    if (change && bps && (sentence.match(new RegExp(BPS, "gi")) || []).length === 1) {
      const real = Math.round(Math.abs(Number(change[2]) - Number(change[1])) * 100);
      if (Math.abs(real - Number(bps[1])) > 0.5) notes.push(`"${change[0]}" is ${real} basis points, not ${bps[1]}`);
    }
  }
  return [...new Set(notes)].slice(0, 8);
}

/** A wrong figure taken out, when a rewrite isn't available. "" if nothing could be removed cleanly. */
function dropUnsupported(answer, notes) {
  let text = String(answer || "");
  let removed = 0;
  for (const note of notes || []) {
    const quoted = note.match(/^"([^"]{1,80})" is not in the results$/)
      || note.match(/^the date "([^"]{1,40})" is not in the results$/);
    const token = quoted?.[1];
    if (!token || text.split(token).length !== 2) continue;
    text = text.replace(token, "not stated in the sources");
    removed += 1;
  }
  return removed ? text : "";
}

const LONG_ANSWER = 2500;
/** `answer` with the edits in a model's reply made; "" when none of them fits. */
function withEdits(answer, reply) {
  let edits;
  try { edits = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)).edits; } catch { return ""; }
  let text = answer;
  let made = 0;
  for (const edit of (Array.isArray(edits) ? edits : []).slice(0, 40)) {
    const { find, replace } = edit || {};
    if (typeof find !== "string" || typeof replace !== "string" || !find.trim() || find === replace) continue;
    // Only a passage that is there once: anywhere else would be a guess.
    if (text.split(find).length !== 2) continue;
    text = text.replace(find, () => replace);
    made += 1;
  }
  return made ? text : "";
}

/**
 * The corrected answer, or null when nothing needs correcting or the
 * correction isn't better. `ask(prompt)` runs a model. `sumsOnly`: only its
 * own sums and totals are checked (a researched report cites its claims itself).
 * `shown`: the evidence the model reads, when all of it would take too long.
 */
async function correctFigures({ question, answer, evidence, ask, now = "", sums = "", sumsOnly = false, shown = evidence }) {
  // Today without its year too: "a year ago, 22 Dec 2025" is worked out, not found.
  const known = `${evidence}\n${question}\n${now}\n${now.replace(/\b20\d\d\b/g, "")}`;
  const problems = (text) => (sumsOnly ? sumProblems(text) : unsupportedFigures(text, known, { sums }));
  const notes = problems(answer);
  if (!notes.length) return { notes, text: null };
  // Writing a long answer out again takes most of a minute, and ran out of
  // time: only its wrong passages are rewritten.
  const inPlace = answer.length > LONG_ANSWER;
  let said;
  try { said = String(await ask(`Correct an answer that was written from search results. ${now}

QUESTION:
${question}

SEARCH RESULTS:
${shown}

ANSWER TO CORRECT:
${answer}

PROBLEMS FOUND:
${notes.map((n) => `- ${n}`).join("\n")}

Check every figure, date and name in the answer against the results. For what is true now, use the result with the newest date: an older page's "current" value is out of date. Correct what is wrong; take out a detail the results don't support (a name as much as a number), unless you are certain of it as a settled fact or it is worked out correctly from the results. Change only what is wrong: every other sentence, tip and list stays as it is written, with the same language and layout, and the [n] citations, each only on what that result says.
${inPlace ? `Reply with JSON only: {"edits":[{"find":"","replace":""}]}
"find" is a passage copied exactly from the answer, one line or less, that appears in it only once; "replace" is that passage corrected. When a figure changes, change it in every place it appears or is used, and any conclusion that rested on it.` : "Reply with the corrected answer only: no notes about the corrections."}`) || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  } catch (err) {
    const dropped = dropUnsupported(answer, notes);
    return { notes, text: dropped && problems(dropped).length < notes.length ? dropped : null, error: err.message };
  }
  const reply = inPlace ? withEdits(answer, said) : said;
  // A correction that threw half the answer away isn't one.
  const kept = reply.length >= answer.length * 0.6 ? reply : "";
  const left = kept ? problems(kept) : notes;
  if (kept && left.length < notes.length) return { notes, text: kept };
  const dropped = dropUnsupported(answer, notes);
  if (dropped && problems(dropped).length < notes.length) return { notes, text: dropped };
  return { notes, text: null };
}

module.exports = { HOLDER_ROLE, unsupportedFigures, wrongSums, wrongTotals, unknownNames, unknownHolders, monthsAsDays, setupAsMonthly, foodLeftOut, sumProblems, correctFigures, datesIn, dropUnsupported };
