const test = require("node:test");
const assert = require("node:assert/strict");
const { decideSearch, isCodeRequest } = require("../src/services/searchIntentService");
const { visibleText, generateFollowUps } = require("../src/services/followUpService");

test("a plain code request doesn't search the web; a version question does", async () => {
  assert.equal((await decideSearch({ query: "Write a deepClone function in JavaScript that handles Date and RegExp" })).search, false);
  assert.equal((await decideSearch({ query: "Now JavaScript only: same thing" })).search, false);
  assert.equal((await decideSearch({ query: "write a script using the latest version of React" })).search, true);
  assert.equal(isCodeRequest("Go to the market"), false);
  assert.equal(isCodeRequest("Python vs Java which is better"), false);
});

test("related questions see only the visible answer", async () => {
  const quiz = "Here is your quiz:\n```quiz\n{\"questions\":[{\"type\":\"blank\",\"accept\":[\"x\"]}]}\n```";
  assert.doesNotMatch(visibleText(quiz), /accept|questions/);
  assert.doesNotMatch(visibleText("Area is $\\frac{1}{2}bh$ here."), /frac/);
  assert.match(visibleText("```js\nconst a = [1];\n```"), /const a/);
  let called = false;
  const out = await generateFollowUps({ userQuery: "quiz me", answer: quiz, history: [], callModel: async () => { called = true; return "[]"; } });
  assert.deepEqual(out, []);
  assert.equal(called, false, "a quiz-only reply needs no related questions");
});
