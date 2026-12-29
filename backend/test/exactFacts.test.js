const test = require("node:test");
const assert = require("node:assert/strict");
const { promptNote, correctAnswer, isWritingRule } = require("../src/services/exactFacts");
const { letterFacts } = require("../src/services/letterFacts");

test("adding days gives the date and the weekday", () => {
  const note = promptNote("Adding 100 days to 23 August 2023, what weekday is that?");
  assert.match(note, /100 days after 23 August 2023 is Friday, 1 December 2023/);
  const fixed = correctAnswer(
    "Adding 100 days to 23 August 2023, what weekday is that?",
    "Adding 100 days gives 1 December 2023, a Sunday.",
  );
  assert.match(fixed, /1 December 2023, a Friday/);
  assert.doesNotMatch(fixed, /Sunday/);
});

test("270 days after 20 July 1971 is a Saturday in April, not a February count", () => {
  const q = "What date is 270 days after 20 July 1971, and what day of the week?";
  assert.match(promptNote(q), /270 days after 20 July 1971 is Saturday, 15 April 1972/);
  const fixed = correctAnswer(q, "That is Friday, 25 February 1972.");
  assert.match(fixed, /Saturday, 15 April 1972/);
  assert.doesNotMatch(fixed, /February/);
});

test("days left in the year are not the same as a long span", () => {
  const note = promptNote("How many days are left in the year after 20 July 1971?");
  assert.match(note, /Days left in 1971 after 20 July 1971, not counting that day: 164/);
});

test("a division remainder keeps every digit", () => {
  const q = "8848.86 divided by 828: how many whole times, and what is the remainder?";
  assert.match(promptNote(q), /10 whole times, remainder 568\.86/);
  const fixed = correctAnswer(q, "8848.86 ÷ 828 is 10 whole times, leaving a remainder of 68.86 m.");
  assert.match(fixed, /remainder of 568\.86/);
  assert.doesNotMatch(fixed, /(?<!\d)68\.86/);
});

test("2008 mod 7 stays 6 when the answer says otherwise", () => {
  const fixed = correctAnswer("What is 2008 mod 7?", "2008 mod 7 = 5.");
  assert.match(fixed, /2008 mod 7 = 6/);
});

test("initials A to G need seven words, and a short sentence is rewritten", () => {
  const q = "Write a sentence whose first letters run from A to G.";
  assert.equal(isWritingRule(q), true);
  assert.match(promptNote(q), /Exactly 7 words\. Initials in order: A B C D E F G/);
  assert.match(promptNote(q), /A brave child drew each fine giraffe/);
  const fixed = correctAnswer(q, 'Here it is: "A big cat grabbed green gold."');
  assert.match(fixed, /A brave child drew each fine giraffe/);
  assert.doesNotMatch(fixed, /grabbed/);
  assert.equal(letterFacts(q), "", "a writing rule is not also spelled as a word");
});

test("a sentence that already follows the rule is left alone", () => {
  const q = "Write a sentence whose initials run A to G.";
  const good = "A brave child drew each fine giraffe.";
  assert.equal(correctAnswer(q, good), good);
});

test("seen from the Moon is about 112 km, not a few metres", () => {
  const q = "How wide would the Great Wall have to be to be seen from the Moon?";
  assert.match(promptNote(q), /about 111\.8 km/);
  const fixed = correctAnswer(q, "It would need to be about 20 m wide.");
  assert.match(fixed, /about 112 km/);
  assert.doesNotMatch(fixed, /20 m/);
});

test("ordinary questions are left untouched", () => {
  assert.equal(promptNote("What is the capital of France?"), "");
  assert.equal(correctAnswer("What is the capital of France?", "Paris."), "Paris.");
  assert.equal(isWritingRule("what is the first letter of apple"), false);
  assert.match(letterFacts("how many r's in strawberry"), /r×3/);
});
