const test = require("node:test");
const assert = require("node:assert/strict");
const { execute, extractCodeBlocks } = require("../src/services/codeRunner");

test("extractCodeBlocks finds run_code blocks with language", () => {
  const text = 'Here is the answer:\n```run_code(python)\nprint(2 + 2)\n```\nDone.';
  const blocks = extractCodeBlocks(text);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].lang, "python");
  assert.equal(blocks[0].code, "print(2 + 2)");
});

test("extractCodeBlocks defaults to python when no language given", () => {
  const text = '```run_code\nprint("hello")\n```';
  const blocks = extractCodeBlocks(text);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].lang, "python");
});

test("extractCodeBlocks finds javascript blocks", () => {
  const text = '```run_code(javascript)\nconsole.log(Math.sqrt(144));\n```';
  const blocks = extractCodeBlocks(text);
  assert.equal(blocks[0].lang, "javascript");
});

test("extractCodeBlocks returns empty for no run_code blocks", () => {
  assert.deepEqual(extractCodeBlocks("```python\nprint(1)\n```"), []);
  assert.deepEqual(extractCodeBlocks("just text"), []);
});

test("execute runs Python and returns output", async () => {
  const result = await execute("print(2 ** 10)", "python");
  assert.equal(result.error, false);
  assert.match(result.output, /1024/);
});

test("execute runs JavaScript and returns output", async () => {
  const result = await execute("console.log(Array.from({length: 5}, (_, i) => i * i));", "javascript");
  assert.equal(result.error, false);
  assert.match(result.output, /0,1,4,9,16/);
});

test("execute handles Python errors gracefully", async () => {
  const result = await execute("raise ValueError('test error')", "python");
  assert.equal(result.error, true);
  assert.match(result.output, /ValueError/);
});

test("execute handles JavaScript errors gracefully", async () => {
  const result = await execute("throw new Error('oops');", "javascript");
  assert.match(result.output, /oops/);
});

test("execute rejects unsupported languages", async () => {
  const result = await execute("puts 'hi'", "ruby");
  assert.equal(result.error, true);
  assert.match(result.output, /Unsupported/);
});

test("Python math: compound interest calculation", async () => {
  const code = `
principal = 100000
rate = 0.08
years = 5
amount = principal * (1 + rate) ** years
print(f"Amount: {amount:.2f}")
print(f"Interest: {amount - principal:.2f}")
`;
  const result = await execute(code, "python");
  assert.equal(result.error, false);
  assert.match(result.output, /Amount: 146932\.81/);
  assert.match(result.output, /Interest: 46932\.81/);
});
