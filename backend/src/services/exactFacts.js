"use strict";

// Dates, remainders and letter-by-letter writing rules. Models count these
// in their heads and state the wrong day, the wrong remainder, or a sentence
// that skips a letter — and they say it as if it were checked. The numbers
// are worked out here and handed over as facts. A wrong claim in the answer
// is replaced with the computed one before the reply is kept.

const { datesIn } = require("./clockService");

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_WORD = /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/gi;

const WORD_FOR = {
  A: "A", B: "brave", C: "child", D: "drew", E: "each", F: "fine", G: "giraffe",
  H: "holding", I: "ivory", J: "jars", K: "kindly", L: "last", M: "month",
  N: "near", O: "old", P: "pine", Q: "quiet", R: "rivers", S: "slowly",
  T: "toward", U: "upper", V: "valleys", W: "west", X: "xeric", Y: "yellow", Z: "zones",
};

function label(date) {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function full(date) {
  return `${WEEKDAYS[date.getUTCDay()]}, ${label(date)}`;
}

function addDays(date, n) {
  const dt = new Date(date.getTime());
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt;
}

function daysAfter(date) {
  const end = Date.UTC(date.getUTCFullYear(), 11, 31);
  return Math.round((end - date.getTime()) / 86400000);
}

function formatNum(n) {
  if (!Number.isFinite(n)) return "";
  const rounded = Math.round(n * 1e6) / 1e6;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function sameNumber(text, n) {
  const v = Number(String(text).replace(/,/g, ""));
  return Number.isFinite(v) && Math.abs(v - n) <= Math.max(1e-6, Math.abs(n) * 1e-9);
}

function parseNum(raw) {
  const m = String(raw).replace(/,/g, "").match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) return null;
  const scale = 10 ** (m[2] || "").length;
  return { n: Number(m[1]) * scale + Number(m[2] || 0), scale };
}

/** Integer quotient and remainder of a ÷ b, exact for decimals. */
function divide(aRaw, bRaw) {
  const a = parseNum(aRaw);
  const b = parseNum(bRaw);
  if (!a || !b || !b.n) return null;
  const scale = Math.max(a.scale, b.scale);
  const av = a.n * (scale / a.scale);
  const bv = b.n * (scale / b.scale);
  const q = Math.floor((av + 1e-9) / bv);
  const rem = (av - q * bv) / scale;
  return { q, rem, a: av / scale, b: bv / scale };
}

const DIV_RE = /(?<![\d./-])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(?:÷|\/|divided by)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?![\d/])/gi;
const FIT_RE = /\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s+fit(?:s)?\s+into\s+(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/gi;
const MOD_RE = /\b(\d{1,3}(?:,\d{3})+|\d+)\s*(?:mod(?:ulo)?|%)\s*(\d{1,3}(?:,\d{3})+|\d+)\b/gi;

function numText(m, i, f) {
  return `${m[i]}${m[f] ? `.${m[f]}` : ""}`;
}

function inDate(text, index, raw) {
  return /\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(text.slice(Math.max(0, index - 8), index + raw.length + 8));
}

/** Divisions written in `text`: [{ said, q, rem, a, b }]. */
function divisionsIn(text) {
  const s = String(text || "");
  const out = [];
  const push = (said, a, b) => {
    const d = divide(a, b);
    if (d && !out.some((x) => x.said === said)) out.push({ said, ...d });
  };
  for (const m of s.matchAll(DIV_RE)) {
    if (inDate(s, m.index, m[0])) continue;
    push(m[0], numText(m, 1, 2), numText(m, 3, 4));
  }
  for (const m of s.matchAll(FIT_RE)) push(m[0], m[2], m[1]);
  for (const m of s.matchAll(MOD_RE)) {
    const d = divide(m[1], m[2]);
    if (d) out.push({ said: m[0], ...d, mod: true });
  }
  return out.slice(0, 6);
}

function dayCounts(text) {
  return [...new Set([...String(text).matchAll(/\b(\d{1,4})\s+days?\b/gi)].map((m) => Number(m[1])))]
    .filter((n) => n > 0 && n <= 4000);
}

/** One forward or backward jump the question asks for, or null. */
function spanOf(query) {
  const q = String(query || "");
  const dates = datesIn(q);
  const counts = dayCounts(q);
  if (!dates.length || counts.length !== 1) return null;
  const n = counts[0];
  const forward = /\b(?:after|later|from|following|adding|plus|ahead)\b/i.test(q);
  const backward = /\b(?:before|earlier|prior)\b/i.test(q);
  if (forward === backward) return null;
  const start = dates[0];
  const result = addDays(start.date, forward ? n : -n);
  return { n, forward, start, result };
}

function dateSpanNote(query) {
  const q = String(query || "");
  const lines = [];
  const span = spanOf(q);
  if (span) {
    const way = span.forward ? "after" : "before";
    lines.push(`${span.n} days ${way} ${label(span.start.date)} is ${full(span.result)}.`);
  }
  if (/\bdays?\b(?:\s+\w+){0,4}\s+(?:left|remaining)\b|\bremaining\s+days?\b/i.test(q)) {
    for (const d of datesIn(q).slice(0, 2)) {
      lines.push(`Days left in ${d.date.getUTCFullYear()} after ${label(d.date)}, not counting that day: ${daysAfter(d.date)}.`);
    }
  }
  if (datesIn(q).length >= 2 && /\b(?:how many days|days between|days from|days until)\b/i.test(q)) {
    const [a, b] = datesIn(q);
    const n = Math.round((b.date.getTime() - a.date.getTime()) / 86400000);
    lines.push(`From ${label(a.date)} to ${label(b.date)} is ${Math.abs(n)} days.`);
  }
  if (!lines.length) return "";
  return `[CALENDAR FACT — computed, Gregorian calendar]\n${lines.join("\n")}\nUse this date and weekday exactly. Do not count the days again.`;
}

function arithmeticNote(query) {
  const found = divisionsIn(query);
  if (!found.length) return "";
  const lines = found.map((d) => (
    d.mod
      ? `${formatNum(d.a)} mod ${formatNum(d.b)} = ${formatNum(d.rem)}.`
      : `${formatNum(d.a)} ÷ ${formatNum(d.b)} = ${d.q} whole times, remainder ${formatNum(d.rem)} (${d.q} × ${formatNum(d.b)} = ${formatNum(d.q * d.b)}; ${formatNum(d.a)} − ${formatNum(d.q * d.b)} = ${formatNum(d.rem)}).`
  ));
  return `[ARITHMETIC FACT — computed]\n${lines.join("\n")}\nUse this quotient and remainder exactly. Do not round a digit off the remainder.`;
}

function letterRange(query) {
  const q = String(query || "");
  const ranged = q.match(/\b([A-Za-z])\s*(?:to|through|–|—|-)\s*([A-Za-z])\b/);
  if (ranged) {
    const a = ranged[1].toUpperCase().charCodeAt(0);
    const b = ranged[2].toUpperCase().charCodeAt(0);
    if (a >= 65 && b <= 90 && b - a >= 1 && b - a <= 12) {
      return Array.from({ length: b - a + 1 }, (_, i) => String.fromCharCode(a + i));
    }
  }
  const lead = q.match(/\b(?:initials?|first letters?|starting with|starts with|begins with)\b[^.]{0,80}/i);
  if (!lead) return null;
  const singles = [...lead[0].matchAll(/\b([A-Za-z])\b/g)].map((m) => m[1].toUpperCase());
  if (singles.length < 2 || singles.length > 13) return null;
  for (let i = 1; i < singles.length; i++) {
    if (singles[i].charCodeAt(0) !== singles[i - 1].charCodeAt(0) + 1) return null;
  }
  return singles;
}

/** A sentence whose word-initials must run through a letter range. */
function isWritingRule(query) {
  const q = String(query || "");
  if (!/\b(?:initials?|first letters?|acrostic|starting with|starts with|begins with)\b/i.test(q)) return false;
  return Boolean(letterRange(q));
}

function sentenceFor(letters) {
  const words = letters.map((ch) => WORD_FOR[ch] || ch.toLowerCase());
  const sentence = `${words.join(" ")}.`;
  return sentence[0].toUpperCase() + sentence.slice(1);
}

function writingNote(query) {
  if (!isWritingRule(query)) return "";
  const letters = letterRange(query);
  const sentence = sentenceFor(letters);
  return `[WRITING RULE — counted by the app, letter by letter]\nExactly ${letters.length} words. Initials in order: ${letters.join(" ")}.\nA sentence that meets the rule: "${sentence}"\nFewer words, or an initial that skips or repeats a letter, does not count.`;
}

// 1 arcminute at the Moon's mean distance. A width of tens of metres is not
// a serious answer to "how wide would it have to be to be seen from the Moon".
const MOON_KM = 384400;
const ARC_KM = Math.round((MOON_KM * (Math.PI / (180 * 60))) * 10) / 10;
const MOON_SIGHT = /\b(?:see|seen|visible|visibility|resolv\w*|make out|spot)\b[\s\S]{0,80}\b(?:from|on)\s+the\s+moon\b|\b(?:from|on)\s+the\s+moon\b[\s\S]{0,80}\b(?:see|seen|visible|visibility|width|wide|resolv\w*)\b/i;

function sightNote(query) {
  if (!MOON_SIGHT.test(String(query || ""))) return "";
  return `[SIGHT FACT — computed]\nThe naked eye resolves about 1 arcminute. At ${MOON_KM.toLocaleString("en-US")} km that is about ${ARC_KM} km across. A thing tens of metres wide cannot be seen from the Moon. Do not invent a width in metres.`;
}

/** The note added to the system prompt, or "". */
function promptNote(query) {
  return [dateSpanNote(query), arithmeticNote(query), writingNote(query), sightNote(query)].filter(Boolean).join("\n\n");
}

function replaceNear(text, at, span, pattern, value) {
  const from = Math.max(0, at - 40);
  const to = Math.min(text.length, at + span + 220);
  const slice = text.slice(from, to);
  const next = slice.replace(pattern, value);
  return next === slice ? text : text.slice(0, from) + next + text.slice(to);
}

function fixOffsetDate(query, answer) {
  const span = spanOf(query);
  if (!span) return answer;
  const others = datesIn(answer).filter((d) => d.date.getTime() !== span.start.date.getTime());
  if (others.length !== 1 || others[0].date.getTime() === span.result.getTime()) return answer;
  return answer.replace(others[0].text, label(span.result));
}

function fixWeekdays(answer) {
  let text = String(answer || "");
  const hits = datesIn(text).map((d) => ({ ...d, at: text.toLowerCase().indexOf(d.text.toLowerCase()) })).filter((d) => d.at >= 0);
  hits.sort((a, b) => b.at - a.at);
  for (const d of hits) {
    const right = WEEKDAYS[d.date.getUTCDay()];
    text = replaceNear(text, d.at, d.text.length, WEEKDAY_WORD, right);
  }
  return text;
}

function fixRemainders(answer) {
  let text = String(answer || "");
  for (const d of divisionsIn(text)) {
    const at = text.indexOf(d.said);
    if (at < 0) continue;
    const right = formatNum(d.mod ? d.rem : d.rem);
    text = replaceNear(text, at, d.said.length, /remainder(?:\s+of)?\s+(-?\d[\d,]*(?:\.\d+)?)/i, (full, num) => (
      sameNumber(num, d.rem) ? full : full.replace(num, right)
    ));
    if (d.mod) {
      text = replaceNear(text, text.indexOf(d.said), d.said.length, /=\s*(-?\d[\d,]*(?:\.\d+)?)/, (full, num) => (
        sameNumber(num, d.rem) ? full : full.replace(num, right)
      ));
    }
  }
  return text;
}

function wordsOf(sentence) {
  return sentence.match(/[\p{L}\p{N}]+/gu) || [];
}

function fixWriting(query, answer) {
  if (!isWritingRule(query)) return answer;
  const letters = letterRange(query);
  const good = sentenceFor(letters).replace(/\.$/, "");
  let text = String(answer);
  const re = /[A-Za-z][\p{L}\p{N}'’]*(?:\s+[\p{L}\p{N}'’]+){2,14}/gu;
  for (const m of text.matchAll(re)) {
    const words = wordsOf(m[0]);
    if (!words.length || words[0][0].toUpperCase() !== letters[0]) continue;
    if (words.length < letters.length - 1 || words.length > letters.length + 2) continue;
    const initials = words.map((w) => w[0].toUpperCase());
    const ok = initials.length === letters.length && initials.every((ch, i) => ch === letters[i]);
    if (ok) continue;
    text = `${text.slice(0, m.index)}${good}${text.slice(m.index + m[0].length)}`;
    break;
  }
  return text;
}

function fixSight(query, answer) {
  if (!MOON_SIGHT.test(String(query || ""))) return answer;
  return String(answer).replace(/[^.!?\n]+/g, (sentence) => {
    if (!/\b(?:need(?:ed)?|would|to be seen|visible|resolv|width|wide)\b/i.test(sentence)) return sentence;
    return sentence.replace(/(?:about|around|roughly|~)?\s*\d+(?:\.\d+)?\s*(?:metres|meters|m)\b/gi, `about ${Math.round(ARC_KM)} km`);
  });
}

/** The answer with computed dates, remainders and writing rules put right. */
function correctAnswer(query, answer) {
  return fixSight(query, fixWriting(query, fixRemainders(fixWeekdays(fixOffsetDate(query, answer)))));
}

module.exports = {
  promptNote,
  correctAnswer,
  isWritingRule,
  divide,
  ARC_KM,
};
