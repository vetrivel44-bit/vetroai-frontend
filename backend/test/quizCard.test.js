const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPrompt, parseQuizCard, textToQuizCard } = require("../src/services/quizCardService");

const TEXT = `Biology – Hard Quiz (Total 25 marks)
1. Which enzyme converts pyruvate to lactate?
a) Pyruvate dehydrogenase b) Lactate dehydrogenase c) Hexokinase d) PFK
10. The cytokine that drives Th17 cells is IL-23 (name the interleukin).
Answer Key | 1 | b | | 10 | IL-23 |`;

test("the prompt asks to keep every question, fix wrong answers and blank out given-away answers", () => {
  const { system, user } = buildPrompt({ text: TEXT, brief: "hard, 25 marks" });
  assert.match(system, /correct any that is wrong/);
  assert.match(system, /must not contain or give away the answer/);
  assert.match(user, /hard, 25 marks/);
  assert.match(user, /Lactate dehydrogenase/);
});

test("the model's JSON becomes playable questions; broken ones are dropped", async () => {
  const reply = 'Here it is:\n```json\n{"title":"Biology","questions":['
    + '{"question":"Which enzyme converts pyruvate to lactate?","options":["PDH","LDH","HK","PFK"],"answer":"B","marks":2},'
    + '{"type":"blank","question":"Th17 differentiation is driven by IL-6 with ____.","answer":"TGF-beta","marks":3},'
    + '{"question":"no answer","options":["a","b"]}]}\n```';
  const card = await textToQuizCard({ text: TEXT, callModel: async () => reply });
  assert.equal(card.title, "Biology");
  assert.equal(card.questions.length, 2);
  assert.equal(parseQuizCard("not json").questions.length, 0);
});
