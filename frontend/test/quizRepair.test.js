import test from "node:test";
import assert from "node:assert/strict";
import { looksLikeTextQuiz, quizCardReply, requestQuizCard } from "../src/lib/quizRepair.js";
import { parseQuiz } from "../src/lib/quiz.js";
import { asksForQuiz, typedQuizBrief, typedSettings } from "../src/lib/quizSetup.js";

// The reply a model actually gave: the quiz as text, with an answer key.
const TEXT_QUIZ = `Biology – Hard Quiz (Total 25 marks)

| # | Question Type | Marks |
|---|---------------|-------|
| 1 | MCQ (single-answer) | 2 |

Multiple-Choice Questions

1. Which of the following enzymes catalyzes the conversion of pyruvate to lactate during anaerobic glycolysis?
   a) Pyruvate dehydrogenase
   b) Lactate dehydrogenase
   c) Hexokinase
   d) Phosphofructokinase

2. In the human eye, the structure that provides the greatest refractive power is the:
   a) Cornea
   b) Lens
   c) Vitreous humor
   d) Retina

8. (3 marks) The three subunits of the mitochondrial ATP synthase F0F1 complex are α, β, and γ (fill in the missing subunit).

Answer Key

| # | Answer |
|---|--------|
| 1 | b |
| 2 | a |`;

test("a quiz written out as text is recognised; a card or a normal answer is not", () => {
  assert.equal(looksLikeTextQuiz(TEXT_QUIZ), true);
  assert.equal(looksLikeTextQuiz('Here you go\n\n```quiz\n{"questions":[]}\n```'), false);
  assert.equal(looksLikeTextQuiz("Arteries carry blood away from the heart. Veins bring it back.\n\n1. Arteries\n2. Veins\n3. Capillaries"), false);
});

test("the server's quiz comes back as a playable card", async () => {
  const quiz = { title: "Biology", questions: [{ question: "Pyruvate to lactate?", options: ["PDH", "LDH", "HK", "PFK"], answer: "B" }] };
  const fetchImpl = async (url, init) => {
    assert.match(url, /\/quiz-card$/);
    assert.match(JSON.parse(init.body).text, /Answer Key/);
    return { ok: true, json: async () => ({ success: true, data: quiz }) };
  };
  const got = await requestQuizCard("http://api", { text: TEXT_QUIZ, brief: "hard" }, { fetchImpl });
  const reply = quizCardReply(got);
  const block = reply.match(/```quiz\n([\s\S]*?)\n```/)[1];
  assert.equal(parseQuiz(block).questions[0].answer, 1);
  await assert.rejects(requestQuizCard("http://api", { text: "x" }, { fetchImpl: async () => ({ ok: false, json: async () => ({ message: "nope" }) }) }), /nope/);
});

test("typed settings are read from the message, and any quiz request gets the full brief", () => {
  assert.deepEqual(typedSettings("Make a hard quiz with MCQ and fill in the blanks for 25 marks"), { difficulty: "hard", marks: 25, type: "both" });
  assert.deepEqual(typedSettings("quiz me on the heart"), { difficulty: "medium", marks: 10, type: "both" });
  const brief = typedQuizBrief("Quiz me on cranial nerves, hard, 10 marks, fill in the blanks", 0);
  assert.match(brief, /total 10 marks/);
  assert.match(brief, /Every question is fill in the blank/);
  assert.match(brief, /Never write the questions, options, a marks table or an answer key as text/);
  assert.match(brief, /Every answer must be correct/);
  assert.match(brief, /on the topic asked/);
  assert.equal(asksForQuiz("quiz me on the heart"), true);
  assert.equal(asksForQuiz("10 MCQs on kidney"), true);
  assert.equal(asksForQuiz("what is a quiz bowl?"), false);
});

test("an answer key or a spelled-out layout is a written answer, not a quiz card", async () => {
  const { wantsWrittenOutput } = await import("../src/lib/quizSetup.js");
  for (const text of [
    "Give the answer key for this question paper with a ### heading, #### sections, a numbered list, bullets and a table",
    "give answers for this mcq test paper",
    "solve this question paper",
    "make a question paper on the heart as a pdf",
    "write the marking scheme for this mock test",
  ]) {
    assert.equal(asksForQuiz(text), false, text);
    assert.equal(wantsWrittenOutput(text), true, text);
  }
  // Still quiz cards:
  assert.equal(asksForQuiz("quiz me on the heart"), true);
  assert.equal(asksForQuiz("make a hard quiz, 20 marks, on kidneys"), true);
  assert.equal(asksForQuiz("give me 10 MCQs on the brachial plexus"), true);
  // The Quiz plugin chip always makes the card.
  assert.equal(asksForQuiz("answer key please", ["quiz-master"]), true);
});
