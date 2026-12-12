import test from "node:test";
import assert from "node:assert/strict";
import { checkBlank, parseQuiz, questionsSoFar, scoreQuiz } from "../src/lib/quiz.js";
import { askedType, quizSettingsText, typedQuizBrief, wantsQuiz } from "../src/lib/quizSetup.js";

const QUIZ = JSON.stringify({ title: "Thorax", questions: [
  { type: "blank", question: "The ____ nerve supplies the diaphragm.", answer: "phrenic", accept: ["phrenic nerve"], marks: 2 },
  { type: "blank", question: "Oxygen is carried by ____.", answer: "haemoglobin", accept: ["hemoglobin"] },
  { question: "Largest artery?", options: ["Aorta", "Vena cava", "Femoral", "Radial"], answer: "A" },
] });

test("a typed blank is right only when spelt exactly (case, spaces and a full stop don't matter)", () => {
  const [phrenic, hb] = parseQuiz(QUIZ).questions;
  assert.equal(phrenic.type, "blank");
  assert.equal(checkBlank(phrenic, "Phrenic").correct, true);
  assert.equal(checkBlank(phrenic, "  phrenic nerve. ").correct, true);
  assert.equal(checkBlank(hb, "Hemoglobin").correct, true, "the other standard spelling is accepted");
  assert.equal(checkBlank(hb, "haemoglobin").correct, true);
});

test("a near miss is wrong and called a spelling mistake; a different word is just wrong", () => {
  const [phrenic, hb] = parseQuiz(QUIZ).questions;
  assert.deepEqual(checkBlank(phrenic, "frenic"), { correct: false, spelling: true });
  assert.deepEqual(checkBlank(phrenic, "phrenik"), { correct: false, spelling: true });
  assert.deepEqual(checkBlank(hb, "haemoglobn"), { correct: false, spelling: true });
  assert.deepEqual(checkBlank(phrenic, "vagus"), { correct: false, spelling: false });
  assert.deepEqual(checkBlank(phrenic, ""), { correct: false, spelling: false });
});

test("blanks and MCQs score together, in marks, with spelling mistakes marked", () => {
  const quiz = parseQuiz(QUIZ);
  const r = scoreQuiz(quiz, ["frenic", "hemoglobin", 0]);
  assert.equal(r.score, 2);
  assert.equal(r.marks, 2);
  assert.equal(r.totalMarks, 4);
  assert.equal(r.mistakes[0].spelling, true);
  assert.equal(r.mistakes[0].picked, "frenic");
});

test("a long quiz that was cut off still plays the questions it has", () => {
  const full = JSON.stringify({ title: "Long", questions: Array.from({ length: 20 }, (_, i) => (
    { question: `Q${i + 1}?`, options: ["a", "b", "c", "d"], answer: "B", explanation: "because" })) });
  const cut = full.slice(0, full.indexOf('"Q19?"') + 30);
  const quiz = parseQuiz(cut);
  assert.equal(quiz.questions.length, 18);
  assert.equal(questionsSoFar(cut), 19);
});

test("question type comes from the message or the panel, and the brief asks for perfect spelling", () => {
  assert.equal(wantsQuiz("fill in the blanks from these pages"), true);
  assert.equal(askedType("fill in the blanks"), "blank");
  assert.equal(askedType("MCQ and fill in the blanks"), "both");
  const brief = quizSettingsText({ difficulty: "hard", marks: 20, type: "blank", photoCount: 3 });
  assert.match(brief, /Every question is fill in the blank/);
  assert.match(brief, /Spelling must be perfect/);
  assert.match(brief, /Leave out "example"/, "a 20-question quiz is kept short so it finishes");
  assert.match(quizSettingsText({ difficulty: "easy", marks: 5, type: "mcq" }), /Every question is multiple choice/);
  assert.match(typedQuizBrief("hard fill in the blanks, 20 marks", 4), /fill in the blank/);
});

test("a hard answer comes with an easy way to remember it, shown with the mistake", async () => {
  const { REMEMBER_RULE } = await import("../src/lib/quizSetup.js");
  const quiz = parseQuiz(JSON.stringify({ questions: [
    { type: "blank", question: "The ____ nerve supplies the diaphragm.", answer: "phrenic", remember: "C3, 4, 5 keeps the diaphragm alive." },
    { question: "x?", options: ["a", "b"], answer: "A", mnemonic: "A comes first." },
  ] }));
  assert.equal(quiz.questions[0].remember, "C3, 4, 5 keeps the diaphragm alive.");
  assert.equal(quiz.questions[1].remember, "A comes first.", "a mnemonic field is read too");
  assert.equal(scoreQuiz(quiz, ["frenic", 0]).mistakes[0].remember, "C3, 4, 5 keeps the diaphragm alive.");
  assert.match(quizSettingsText({ difficulty: "hard", marks: 20, type: "both" }), /"remember"/);
  assert.match(REMEMBER_RULE, /never one with a wrong fact/);
  assert.match(typedQuizBrief("hard quiz 10 marks", 2), /"remember"/);
});
