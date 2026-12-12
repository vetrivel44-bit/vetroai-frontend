import test from "node:test";
import assert from "node:assert/strict";
import { hasQuizSettings, marksPlan, quizSettingsText, shouldAskQuizSettings, wantsQuiz } from "../src/lib/quizSetup.js";
import { parseQuiz, scoreQuiz } from "../src/lib/quiz.js";

test("a quiz from photos asks for difficulty and marks first", () => {
  assert.equal(shouldAskQuizSettings({ text: "make a quiz from these", fileCount: 2 }), true);
  assert.equal(shouldAskQuizSettings({ text: "make MCQs from this chapter", fileCount: 1 }), true);
  assert.equal(shouldAskQuizSettings({ text: "", plugins: ["quiz-master"], fileCount: 1 }), true);
});

test("no question when there is nothing attached, it's not a quiz, or both are already said", () => {
  assert.equal(shouldAskQuizSettings({ text: "make a quiz on photosynthesis", fileCount: 0 }), false);
  assert.equal(shouldAskQuizSettings({ text: "what is in this photo?", fileCount: 1 }), false);
  assert.equal(shouldAskQuizSettings({ text: "make a hard quiz for 20 marks", fileCount: 1 }), false);
  assert.equal(hasQuizSettings("easy quiz with 10 questions"), true);
  assert.equal(hasQuizSettings("hard quiz"), false);
  assert.equal(wantsQuiz("test me on this"), true);
});

test("marks are split into at most 20 questions and always add up", () => {
  for (const marks of [1, 5, 10, 20, 25, 33, 50, 77, 100]) {
    const p = marksPlan(marks);
    assert.equal(p.full * p.each + p.rest, marks, `marks ${marks}`);
    assert.ok(p.questions <= 20 && p.questions >= 1);
  }
  assert.deepEqual(marksPlan(10), { total: 10, each: 1, full: 10, rest: 0, questions: 10 });
  assert.deepEqual(marksPlan(25), { total: 25, each: 2, full: 12, rest: 1, questions: 13 });
});

test("the settings tell the model the difficulty, marks, count and format", () => {
  const brief = quizSettingsText({ difficulty: "hard", marks: 20 });
  assert.match(brief, /difficulty Hard/);
  assert.match(brief, /total 20 marks = 20 questions worth 1 mark each/);
  assert.match(brief, /exactly 20 questions/);
  assert.match(brief, /```quiz/);
});

test("a quiz out of marks is scored in marks", () => {
  const quiz = parseQuiz(JSON.stringify({ title: "T", questions: [
    { question: "a", options: ["1", "2"], answer: "A", marks: 2 },
    { question: "b", options: ["1", "2"], answer: "B", marks: 3 },
  ] }));
  const r = scoreQuiz(quiz, [0, 0]);
  assert.equal(r.marks, 2);
  assert.equal(r.totalMarks, 5);
  assert.equal(r.percent, 40);
  assert.equal(scoreQuiz(parseQuiz('{"questions":[{"question":"a","options":["1","2"],"answer":"A"}]}'), [0]).totalMarks, undefined);
});

test("a quiz from many photos must cover every photo and everything in them", async () => {
  const { coverageText } = await import("../src/lib/quizSetup.js");
  const brief = quizSettingsText({ difficulty: "medium", marks: 20, photoCount: 10 });
  assert.match(brief, /10 attached photos\/files: read every one/);
  assert.match(brief, /at least one from each/);
  assert.match(brief, /Cover each and everything/);
  assert.match(coverageText(10, 5), /two photos' points in one question/);
  assert.doesNotMatch(coverageText(1), /attached photos/);
});
