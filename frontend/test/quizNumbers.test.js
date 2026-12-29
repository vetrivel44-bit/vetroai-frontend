import test from "node:test";
import assert from "node:assert/strict";
import { checkBlank, numberValue, parseQuiz, scoreQuiz } from "../src/lib/quiz.js";

const q = (answer, accept) => ({ type: "blank", question: "Solve", answer, ...(accept ? { accept } : {}) });

test("number answers are marked by value", () => {
  assert.equal(checkBlank(q("12"), "x = 12").correct, true);
  assert.equal(checkBlank(q("x = 12"), "12").correct, true);
  assert.equal(checkBlank(q("36"), "36.0").correct, true);
  assert.equal(checkBlank(q("36"), " 36 ").correct, true);
  assert.equal(checkBlank(q("1,200"), "1200").correct, true);
  assert.equal(checkBlank(q("0.5"), "1/2").correct, true);
  assert.equal(checkBlank(q("-3"), "−3").correct, true);
  const wrong = checkBlank(q("36"), "35");
  assert.deepEqual(wrong, { correct: false, spelling: false }, "a wrong number isn't a spelling mistake");
  assert.equal(checkBlank(q("36"), "thirty six").correct, false);
  assert.equal(numberValue("Paris"), null);
  assert.equal(numberValue("C3"), null);
});

test("word answers still allow for spelling", () => {
  assert.deepEqual(checkBlank(q("diaphragm"), "diaphram"), { correct: false, spelling: true });
  assert.equal(checkBlank(q("diaphragm"), "Diaphragm").correct, true);
});

test("a repeated question is played once", () => {
  const quiz = parseQuiz(JSON.stringify({ questions: [
    { question: "What is 2+2?", options: ["3", "4"], answer: 1 },
    { question: "Capital of France?", options: ["Paris", "Rome"], answer: 0 },
    { question: "What is 2 + 2 ?", options: ["4", "5"], answer: 0 },
    { question: "capital of france", options: ["Paris", "Rome"], answer: 0 },
    { question: "Largest planet?", options: ["Mars", "Jupiter"], answer: 1 },
  ] }));
  assert.deepEqual(quiz.questions.map((x) => x.question), ["What is 2+2?", "Capital of France?", "Largest planet?"]);
});

test("the review marks a number mistake as a wrong answer", () => {
  const quiz = { questions: [q("36")] };
  const { mistakes } = scoreQuiz(quiz, ["35"]);
  assert.equal(mistakes[0].spelling, undefined);
});
