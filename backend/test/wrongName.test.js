const test = require("node:test");
const assert = require("node:assert/strict");
const { wrongNameIn, wrongNameNote } = require("../src/config/wrongName");

test("being called another assistant's name is noticed", () => {
  for (const [text, name] of [
    ["Hey ChatGPT, what's the capital of France?", "ChatGPT"],
    ["thanks chatgpt", "ChatGPT"],
    ["ChatGPT, write a poem about rain", "ChatGPT"],
    ["chat gpt can you help me with maths", "ChatGPT"],
    ["are you ChatGPT?", "ChatGPT"],
    ["You're Gemini right", "Gemini"],
    ["Ok Claude explain photosynthesis", "Claude"],
    ["Explain gravity, ChatGPT", "ChatGPT"],
  ]) assert.equal(wrongNameIn(text), name, text);
});

test("a question about ChatGPT isn't calling VetroAI that", () => {
  for (const text of ["Is ChatGPT free?", "compare ChatGPT and Gemini", "ChatGPT is down today", "What model does ChatGPT use?", "how to use chatgpt for notes", "Hi, how are you?"]) {
    assert.equal(wrongNameIn(text), "", text);
  }
});

test("the first time it says lightly that it is VetroAI and still answers; after that, no repeat joke", () => {
  const first = wrongNameNote("Hey ChatGPT, what's 2+2?");
  assert.match(first, /you are VetroAI/);
  assert.match(first, /little humour/);
  assert.match(first, /answer their message fully as VetroAI/);
  const again = wrongNameNote("thanks chatgpt", ["Hey ChatGPT, what's 2+2?"]);
  assert.match(again, /Don't make the joke again/);
  assert.equal(wrongNameNote("What is osmosis?"), "");
});
