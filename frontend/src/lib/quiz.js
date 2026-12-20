// A ```quiz block: the test the tutor offers after teaching a topic, or makes
// from photos. The model writes JSON; the chat plays it one question at a
// time and ends with the score and a simple explanation for each mistake.
//
// {"title": "Photosynthesis", "questions": [
//   {"question": "…", "options": ["…", "…", "…", "…"], "answer": "B",
//    "marks": 1, "explanation": "why, in simple words", "example": "…",
//    "remember": "an easy way to never forget it (a mnemonic, a picture, a word trick)"},
//   {"type": "blank", "question": "The ____ nerve supplies the diaphragm.",
//    "answer": "phrenic", "accept": ["phrenic nerve"], "marks": 1, "explanation": "…"}]}
//
// A multiple-choice "answer" may be a letter (A–F), a 0-based index, or the
// option's text. A fill-in-the-blank answer is typed, and its spelling has
// to be exact (medical students are marked on it): a near miss is wrong and
// is shown as a spelling mistake with the right spelling.

import { parseLooseJson } from "./looseJson.js";

export const LETTERS = ["A", "B", "C", "D", "E", "F"];

function answerIndex(answer, options) {
  if (Number.isInteger(answer)) return answer;
  const s = String(answer ?? "").trim();
  if (/^[A-Fa-f]$/.test(s)) return LETTERS.indexOf(s.toUpperCase());
  if (/^[A-Fa-f][).:]/.test(s) && !options.includes(s)) return LETTERS.indexOf(s[0].toUpperCase());
  if (/^\d+$/.test(s)) return Number(s);
  return options.findIndex((o) => o.trim().toLowerCase() === s.toLowerCase());
}

const text = (v) => (v == null ? "" : String(v).trim());

// What counts as the same answer: case, spaces, curly quotes, a hyphen for a
// space and a full stop at the end don't matter. Letters do.
export function normalizeAnswer(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[‐-―-]+/g, " ")
    .replace(/^[\s"'(]+|[\s"'.,;:!?)]+$/g, "")
    .replace(/^(?:the|a|an)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Letters to change to turn one word into the other.
export function editDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// A typed answer against a blank: right only when spelt exactly like one of
// the accepted answers; a few letters off is a spelling mistake (still wrong).
// A number answer's value: "x = 12", "12", "12.0", "1,200", "1/2", "-3.5".
// null when it isn't just a number (a word, or a number with words).
export function numberValue(value) {
  let s = String(value ?? "").normalize("NFKC").trim()
    .replace(/^[a-z]\w?\s*=\s*/i, "")   // "x = 12"
    .replace(/[\s,]/g, "")               // "1 200", "1,200"
    .replace(/[−–]/g, "-")
    .replace(/\.$/, "");
  if (!s) return null;
  const fraction = /^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(s);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  return /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s) ? Number(s) : null;
}

const sameNumber = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

export function checkBlank(q, typed) {
  const given = normalizeAnswer(typed);
  const accepted = [q.answer, ...(q.accept || [])].map(normalizeAnswer).filter(Boolean);
  if (!given) return { correct: false, spelling: false };
  if (accepted.includes(given)) return { correct: true, spelling: false };
  // Numbers are compared by value ("x = 12" is 12, "36.0" is 36), and a
  // wrong number is a wrong answer, never a spelling mistake.
  const typedNumber = numberValue(typed);
  const acceptedNumbers = [q.answer, ...(q.accept || [])].map(numberValue).filter((n) => n != null);
  if (acceptedNumbers.length) {
    if (typedNumber != null) return { correct: acceptedNumbers.some((n) => sameNumber(n, typedNumber)), spelling: false };
    if (acceptedNumbers.length === [q.answer, ...(q.accept || [])].length) return { correct: false, spelling: false };
  }
  const closest = Math.min(...accepted.map((a) => editDistance(given, a)));
  const longest = Math.max(...accepted.map((a) => a.length));
  const allowed = longest <= 4 ? 1 : longest <= 8 ? 2 : 3;
  return { correct: false, spelling: closest <= allowed };
}

export const isBlank = (q) => q?.type === "blank";

// Whether the person's answer (an option index, or the typed text) is right.
export function isRight(q, pick) {
  if (pick == null) return false;
  return isBlank(q) ? checkBlank(q, pick).correct : pick === q.answer;
}

function parseQuestion(q, i) {
  // "remember": a memory trick, shown with a mistake at the end so a hard
  // word or fact sticks (medical students asked for it).
  const remember = text(q?.remember ?? q?.mnemonic ?? q?.memoryTip ?? q?.memory_tip);
  const base = { question: text(q?.question), explanation: text(q?.explanation), example: text(q?.example), ...(remember ? { remember } : {}) };
  if (!base.question) throw new Error(`question ${i + 1} has no text`);
  const marks = Number(q.marks);
  const marked = marks > 0 && marks <= 100 ? { marks } : {};
  const options = (Array.isArray(q?.options) ? q.options : []).map(text).filter(Boolean).slice(0, LETTERS.length);
  const blank = /blank|fill|short|type/i.test(text(q?.type)) || (!options.length && typeof (q.answer ?? q.correct) === "string");
  if (blank) {
    const answer = text(q.answer ?? q.correct);
    if (!answer) throw new Error(`question ${i + 1} has no answer`);
    const accept = (Array.isArray(q.accept) ? q.accept : []).map(text).filter(Boolean);
    return { type: "blank", ...base, answer, ...(accept.length ? { accept } : {}), ...marked };
  }
  if (options.length < 2) throw new Error(`question ${i + 1} needs at least 2 options`);
  const answer = answerIndex(q.answer ?? q.correct, options);
  if (!(answer >= 0 && answer < options.length)) throw new Error(`question ${i + 1} has no valid answer`);
  return { ...base, options, answer, ...marked };
}

export function parseQuiz(code) {
  const data = parseLooseJson(code);
  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list) || !list.length) throw new Error("no questions");
  // One broken question (often the last one, when a long quiz was cut off)
  // is left out; the rest are still played. Only a quiz with none fails.
  const questions = [];
  const seen = new Set();
  let firstError = null;
  list.forEach((q, i) => {
    try {
      const question = parseQuestion(q, i);
      // The same question asked twice (models repeated Q1-Q3 as Q4-Q6) is
      // played once.
      const key = normalizeAnswer(question.question).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (seen.has(key)) return;
      seen.add(key);
      questions.push(question);
    } catch (err) { firstError ??= err; }
  });
  if (!questions.length) throw firstError || new Error("no questions");
  return { title: text(Array.isArray(data) ? "" : data.title) || "Quick quiz", questions };
}

// How many questions a quiz that is still being written has so far, for the
// "Preparing your quiz…" line.
export function questionsSoFar(code) {
  return (String(code || "").match(/"question"\s*:/g) || []).length;
}

// picks: per question, the chosen option index, or the typed text for a
// blank (null when skipped).
export function scoreQuiz(quiz, picks) {
  const mistakes = [];
  let score = 0;
  let marks = 0;
  const marked = quiz.questions.some((q) => q.marks);
  quiz.questions.forEach((q, i) => {
    const pick = picks[i] ?? null;
    if (isRight(q, pick)) { score++; marks += q.marks || 1; return; }
    const spelling = isBlank(q) && pick != null && checkBlank(q, pick).spelling;
    mistakes.push({ index: i, picked: pick, ...(spelling ? { spelling: true } : {}), ...q });
  });
  const total = quiz.questions.length;
  const result = { score, total, percent: total ? Math.round((score / total) * 100) : 0, mistakes };
  if (!marked) return result;
  // Out of marks: the percent follows the marks, not the question count.
  const totalMarks = quiz.questions.reduce((sum, q) => sum + (q.marks || 1), 0);
  return { ...result, marks, totalMarks, percent: Math.round((marks / totalMarks) * 100) };
}

export function verdict(percent) {
  if (percent === 100) return "Perfect score — you’ve mastered this!";
  if (percent >= 80) return "Great job — just a small gap to close.";
  if (percent >= 50) return "Good effort — review the mistakes below and try again.";
  return "Keep going — read the simple explanations below, then retry.";
}
