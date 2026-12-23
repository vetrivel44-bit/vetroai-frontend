// Checks the figures of an answer written from search results.
//
// "What is the RBI repo rate right now?" came back as "6.50% as of 8 Dec
// 2026" with pages saying 6.00% on 4 Dec, and as "raised by 50 bps from 5.25%
// to 5.50%". Small models misremember a figure or a date while writing. A
// percentage, an amount of money or a full date that none of the results has,
// or a rise that doesn't add up, is found here without a model; only then is
// the answer corrected, once, from the same results.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DATE_FORMS = [
  { rx: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH},?(?:\\s+((?:19|20)\\d\\d))?\\b`, "gi"), read: (m) => [m[1], m[2], m[3]] },
  { rx: new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+((?:19|20)\\d\\d))?`, "gi"), read: (m) => [m[2], m[1], m[3]] },
];
const ISO_DATE = /\b((?:19|20)\d\d)-(\d{2})-(\d{2})\b/g;

// Narrow spaces and odd hyphens, as models write them, become plain ones.
// A thin space between digits groups thousands: "₹18 999" is 18999.
const plain = (text) => String(text || "").replace(/(?<=\d)[\u00a0\u2009\u202f](?=\d{3}(?!\d))/g, "").normalize("NFKC").replace(/[\u2010-\u2015]/g, "-").replace(/\*\*|__/g, "").replace(/\s+/g, " ");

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

// "₹400 × 4 × 3 = ₹4,800", "4,080 + 9,000 = 13,080": sums written out.
const AMOUNT = "(?:₹|\\$|€|£|rs\\.?\\s?)?\\s?(\\d+(?:,\\d{2,3})*(?:\\.\\d+)?)";
const SUM = new RegExp(`(?<![\\d.,/=+*×-]\\s?)${AMOUNT}((?:[^\\d=+*×\\n]{0,24}[+*×]\\s*${AMOUNT}){1,8})[^\\d=\\n]{0,24}=\\s*(?:≈\\s*)?${AMOUNT}(?!\\s?%)`, "gi");
const PART = new RegExp(`([+*×])\\s*${AMOUNT}`, "gi");

/** Sums written out in `text` that don't add up. */
function wrongSums(text) {
  const notes = [];
  for (const m of plain(text).matchAll(SUM)) {
    // Products first, then the additions.
    const terms = [toNumber(m[1])];
    for (const p of m[2].matchAll(PART)) {
      if (p[1] === "+") terms.push(toNumber(p[2])); else terms[terms.length - 1] *= toNumber(p[2]);
    }
    const real = terms.reduce((a, b) => a + b, 0);
    const said = toNumber(m[m.length - 1]);
    // A rounded total is fine.
    if (Math.abs(real - said) > Math.max(1, real * 0.01)) notes.push(`"${m[0].trim()}" is wrong: it makes ${Math.round(real * 100) / 100}`);
  }
  return notes;
}

/** Could `n` be worked out from these amounts: one of them times a small number, or two of them added? */
function workedOut(n, known) {
  const base = [...known].filter((k) => k >= 10 && k < n).slice(0, 60);
  if (base.some((k) => { const times = n / k; return Number.isInteger(times) && times <= 31; })) return true;
  const all = new Set(base);
  return base.some((a) => all.has(n - a));
}

// Words that name no particular thing: "Grand Total", "Hotel (3 nights)".
const COMMON = new Set("a an the of for in at on to per and or with from by via total grand daily sub budget cost costs price prices rate rates person people day days night nights week month food meals breakfast lunch dinner snacks hotel hotels stay room rooms transport travel bus train car taxi cab flight round trip one way return option options estimate estimated approx average local item items category notes summary contingency entry fee fees ticket tickets best cheapest current new old basic premium standard deluxe family double single phone phones camera battery display storage model variant india indian rs inr usd january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday".split(" "));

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
    if (!name || name.length > 60 || (name.match(/(?:^|\s)\p{Lu}/gu) || []).length < 2) continue;
    const words = name.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    if (words.length < 2 || !words.some((w) => !COMMON.has(w) && !/^\d+$/.test(w))) continue;
    // Any two of its words side by side in the results is enough: "Samsung
    // Galaxy S26" is backed by "Galaxy S26".
    const pairs = words.slice(1).map((w, i) => [words[i], w]).filter((pair) => pair.some((w) => !COMMON.has(w)));
    if (pairs.length && !pairs.some((pair) => known.includes(` ${pair.join(" ")} `))) notes.push(`the name "${name}" is not in the results`);
  }
  return [...new Set(notes)];
}

/** What in `answer` isn't backed by `evidence` (the results, the question, the chat). At most 8 notes. */
function unsupportedFigures(answer, evidence, { sums = "" } = {}) {
  // Citations, links and code aren't claims.
  const text = plain(String(answer || "").replace(/```[\s\S]*?```/g, " ").replace(/\[\d+\]/g, " ").replace(/https?:\/\/\S+/g, " "));
  const known = plain(evidence);
  const numbers = new Set((known.match(/\d+(?:,\d{2,3})*(?:\.\d+)?/g) || []).map(toNumber));
  const notes = [...wrongSums(text), ...unknownNames(answer, evidence)];
  // `sums`: a text whose amounts of money may be multiplied and added up.
  const amounts = new Set([...plain(sums).matchAll(MONEY)].map((m) => toNumber(m[1])));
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

/**
 * The corrected answer, or null when nothing needs correcting or the
 * correction isn't better. `ask(prompt)` runs a model.
 */
async function correctFigures({ question, answer, evidence, ask, now = "", sums = "" }) {
  // Today without its year too: "a year ago, 22 Dec 2025" is worked out, not found.
  const known = `${evidence}\n${question}\n${now}\n${now.replace(/\b20\d\d\b/g, "")}`;
  const notes = unsupportedFigures(answer, known, { sums });
  if (!notes.length) return { notes, text: null };
  const reply = String(await ask(`Correct an answer that was written from search results. ${now}

QUESTION:
${question}

SEARCH RESULTS:
${evidence}

ANSWER TO CORRECT:
${answer}

PROBLEMS FOUND:
${notes.map((n) => `- ${n}`).join("\n")}

Check every figure, date and name in the answer against the results. For what is true now, use the result with the newest date: an older page's "current" value is out of date. Correct what is wrong; take out a detail the results don't support (a name as much as a number), unless you are certain of it as a settled fact or it is worked out correctly from the results. Change only what is wrong: every other sentence, tip and list stays as it is written, with the same language and layout, and the [n] citations, each only on what that result says.
Reply with the corrected answer only: no notes about the corrections.`) || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  // A correction that threw half the answer away isn't one.
  if (reply.length < answer.length * 0.6) return { notes, text: null };
  const left = unsupportedFigures(reply, known, { sums });
  return { notes, text: left.length < notes.length ? reply : null };
}

module.exports = { unsupportedFigures, wrongSums, unknownNames, correctFigures, datesIn };
