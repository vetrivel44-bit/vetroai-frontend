const test = require("node:test");
const assert = require("node:assert/strict");
const { letterFacts } = require("../src/services/letterFacts");

test("'do it backwards' uses the name from the message before, worked out letter by letter", () => {
  const note = letterFacts("So do backfront properly", "Iam vetrivel");
  assert.match(note, /"vetrivel": letters v-e-t-r-i-v-e-l \(8\); backwards "levirtev"/);
});

test("letter counts are exact, and the letter asked about isn't taken as a word", () => {
  const note = letterFacts("how many r's in strawberry");
  assert.match(note, /"strawberry":.*r×3/);
  assert.doesNotMatch(note, /"r's"/);
  assert.match(letterFacts('reverse "hello world"'), /backwards "dlrow olleh"/);
  assert.match(letterFacts("Is racecar a palindrome?"), /"racecar":.*palindrome yes/);
});

test("ordinary messages get no note", () => {
  assert.equal(letterFacts("what is osmosis?"), "");
  assert.equal(letterFacts("write a cover letter for a nursing job"), "");
  assert.equal(letterFacts("check the spelling mistakes in my essay"), "");
});
