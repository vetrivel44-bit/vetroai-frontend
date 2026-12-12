// A ```quiz block: the multiple-choice test the tutor offers after teaching a
// topic. The model writes JSON; the chat plays it one question at a time and
// ends with the score and a simple explanation (with an example) for each
// mistake.
//
// {"title": "Photosynthesis", "questions": [{
//    "question": "…", "options": ["…", "…", "…", "…"], "answer": "B",
//    "explanation": "why the answer is right, in simple words",
//    "example": "an everyday example that makes it click"}]}
//
// "answer" may be a letter (A–D), a 0-based index, or the option's text.

import { parseLooseJson } from "./looseJson.js";

export const LETTERS =["A", "B", "C", "D", "E", "F"];

function answerIndex(answer, options) {
  if (Number.isInteger(answer)) return answer;
  const s = String(answer ?? "").trim();
  if (/^[A-Fa-f]$/.test(s)) return LETTERS.indexOf(s.toUpperCase());
  if (/^[A-Fa-f][).:]/.test(s) && !options.includes(s)) return LETTERS.indexOf(s[0].toUpperCase());
  if (/^\d+$/.test(s)) return Number(s);
  return options.findIndex((o) => o.trim().toLowerCase() === s.toLowerCase());
}

const text = (v) => (v == null ? "" : String(v).trim());

export function parseQuiz(code) {
  const data = parseLooseJson(code);
  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list) || !list.length) throw new Error("no questions");
  const questions = list.map((q, i) => {
    const options = (Array.isArray(q?.options) ? q.options : []).map(text).slice(0, LETTERS.length);
    if (!text(q?.question)) throw new Error(`question ${i + 1} has no text`);
    if (options.length < 2) throw new Error(`question ${i + 1} needs at least 2 options`);
    const answer = answerIndex(q.answer ?? q.correct, options);
    if (!(answer >= 0 && answer < options.length)) throw new Error(`question ${i + 1} has no valid answer`);
    // "marks": what the question is worth, when the quiz is out of marks.
    const marks = Number(q.marks);
    return {
      question: text(q.question), options, answer, explanation: text(q.explanation), example: text(q.example),
      ...(marks > 0 && marks <= 100 ? { marks } : {}),
    };
  });
  return { title: text(Array.isArray(data) ? "" : data.title) || "Quick quiz", questions };
}

// picks: the chosen option index per question (null when skipped).
export function scoreQuiz(quiz, picks) {
  const mistakes = [];
  let score = 0;
  let marks = 0;
  const marked = quiz.questions.some((q) => q.marks);
  quiz.questions.forEach((q, i) => {
    if (picks[i] === q.answer) { score++; marks += q.marks || 1; }
    else mistakes.push({ index: i, picked: picks[i] ?? null, ...q });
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
