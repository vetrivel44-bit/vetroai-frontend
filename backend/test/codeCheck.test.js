"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { testableBlock, checkCode, withFixedCode, runnable } = require("../src/services/codeCheck");

// The deepClone Auto wrote: the Date and RegExp branches build the copy and
// never return it.
const BUGGY = `function deepClone(obj) {
  if (obj === null || typeof obj !== "object") return obj;
  let clone;
  if (obj instanceof Date) {
    clone = new Date(obj.getTime());
  }
  if (obj instanceof RegExp) {
    clone = new RegExp(obj.source, obj.flags);
  }
  if (Array.isArray(obj)) return obj.map(deepClone);
  clone = {};
  for (const key of Object.keys(obj)) clone[key] = deepClone(obj[key]);
  return clone;
}`;
const FIXED = `function deepClone(obj) {
  if (obj === null || typeof obj !== "object") return obj;
  if (obj instanceof Date) return new Date(obj.getTime());
  if (obj instanceof RegExp) return new RegExp(obj.source, obj.flags);
  if (Array.isArray(obj)) return obj.map(deepClone);
  const clone = {};
  for (const key of Object.keys(obj)) clone[key] = deepClone(obj[key]);
  return clone;
}`;
const TEST = `function check(name, ok) { if (!ok) throw new Error(name); }
const d = new Date(5);
const c = deepClone(d);
check("a Date is copied", c instanceof Date && c.getTime() === 5 && c !== d);
const r = deepClone(/a+/gi);
check("a RegExp is copied", r instanceof RegExp && r.source === "a+" && r.flags === "gi");
const o = { a: [1, { b: 2 }] };
const oc = deepClone(o);
check("nested objects are copied", JSON.stringify(oc) === JSON.stringify(o) && oc.a !== o.a);
console.log("ALL TESTS PASSED");`;
const answer = (code) => `Here's a deep clone:\n\n\`\`\`javascript\n${code}\n\`\`\`\n\nIt handles dates and regular expressions.`;

test("the program in a coding answer is picked for testing; code that needs the outside isn't", () => {
  assert.deepEqual(testableBlock(answer(BUGGY)), { lang: "javascript", code: BUGGY });
  assert.equal(testableBlock("```python\nname = input()\ndef greet(n):\n    return n\nprint(greet(name))\n```"), null);
  assert.equal(testableBlock("```python\nimport requests\ndef get(u):\n    return requests.get(u)\nprint(1)\n```"), null);
  assert.equal(testableBlock("```html\n<html>\n<body>\n<script>function a(){}</script>\n</body>\n</html>\n```"), null);
  assert.equal(testableBlock("```js\nconst a = 1;\n```"), null, "too short to test");
  assert.equal(testableBlock("```js\nconst x = 1;\nconst y = 2;\nconst z = 3;\nconsole.log(x + y + z);\n```"), null, "defines nothing to call");
  assert.equal(testableBlock("```js\nfunction f() {\n  document.body.innerHTML = 'x';\n}\nf();\n```"), null, "needs a page");
  const py = "```python\nfrom collections import Counter\n\ndef top(words, n):\n    return Counter(words).most_common(n)\n```";
  assert.equal(testableBlock(py).lang, "python");
});

test("a program that fails its test is fixed, and the fix is run before it's used", async () => {
  const prompts = [];
  const ask = async (prompt) => {
    prompts.push(prompt);
    return prompts.length === 1 ? `\`\`\`javascript\n${TEST}\n\`\`\`` : `\`\`\`javascript\n${FIXED}\n\`\`\`\nBug: the Date and RegExp copies were made but never returned.`;
  };
  const block = testableBlock(answer(BUGGY));
  const result = await checkCode({ question: "write a deepClone in JavaScript that handles Date and RegExp", block, ask });
  assert.equal(result.status, "fixed");
  assert.equal(result.code, FIXED);
  assert.equal(result.checks, 3);
  assert.match(result.bug, /never returned/);
  assert.match(prompts[1], /a Date is copied/, "the fix prompt shows what failed");
  assert.equal(withFixedCode(answer(BUGGY), block, result.code), answer(FIXED));
});

test("a program that passes is left as it is", async () => {
  const ask = async () => `\`\`\`javascript\n${TEST}\n\`\`\``;
  const result = await checkCode({ question: "deepClone", block: testableBlock(answer(FIXED)), ask });
  assert.deepEqual(result, { status: "passed", lang: "javascript", checks: 3 });
});

test("a wrong test, or a fix that still fails, changes nothing", async () => {
  let n = 0;
  const testWrong = async () => (++n === 1 ? `\`\`\`javascript\n${TEST}\n\`\`\`` : "TEST_WRONG");
  assert.equal((await checkCode({ question: "q", block: testableBlock(answer(BUGGY)), ask: testWrong })).status, "unverified");
  let m = 0;
  const stillBroken = async () => (++m === 1 ? `\`\`\`javascript\n${TEST}\n\`\`\`` : `\`\`\`javascript\n${BUGGY.replace("let clone;", "let clone; // tried")}\n\`\`\``);
  assert.equal((await checkCode({ question: "q", block: testableBlock(answer(BUGGY)), ask: stillBroken })).status, "unverified");
  // No usable test: nothing is claimed.
  assert.equal((await checkCode({ question: "q", block: testableBlock(answer(BUGGY)), ask: async () => "I can't." })).status, "skipped");
});

test("module exports don't stop the program from running", () => {
  const code = "export function add(a, b) {\n  return a + b;\n}\nexport default add;\nmodule.exports = { add };";
  const out = runnable(code, "javascript");
  assert.doesNotMatch(out, /export|module\.exports/);
  assert.match(out, /function add/);
});
