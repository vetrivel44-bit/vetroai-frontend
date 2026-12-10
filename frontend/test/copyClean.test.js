import test from "node:test";
import assert from "node:assert/strict";
import { cleanForCopy } from "../src/lib/copyClean.js";

test("strips markdown headings", () => {
  assert.equal(cleanForCopy("### Calculating Principal Stresses"), "Calculating Principal Stresses");
  assert.equal(cleanForCopy("## Title\nBody"), "Title\nBody");
});

test("strips bold and italic", () => {
  assert.equal(cleanForCopy("**bold text** and *italic*"), "bold text and italic");
});

test("converts inline LaTeX to readable math", () => {
  assert.equal(cleanForCopy("the value $x^2 + y^2$"), "the value x^2 + y^2");
  assert.equal(cleanForCopy("where \\(\\sigma_1\\)"), "where σ_1");
});

test("converts block LaTeX \\[ \\] to readable math", () => {
  const input = "\\[ \\sigma_1 = \\frac{\\sigma + \\tau_f}{2} \\]";
  const result = cleanForCopy(input);
  assert.match(result, /σ_1/);
  assert.match(result, /\(σ \+ τ_f\)\/\(2\)/);
  assert.ok(!result.includes("\\frac"));
  assert.ok(!result.includes("\\sigma"));
});

test("converts $$ block LaTeX", () => {
  const result = cleanForCopy("$$E = mc^2$$");
  assert.equal(result, "E = mc^2");
});

test("strips inline code backticks", () => {
  assert.equal(cleanForCopy("use `console.log()` here"), "use console.log() here");
});

test("strips code fences but keeps content", () => {
  const input = "```python\nprint('hello')\n```";
  assert.equal(cleanForCopy(input), "print('hello')");
});

test("converts bullets to dots", () => {
  assert.equal(cleanForCopy("- item one\n- item two"), "• item one\n• item two");
});

test("strips blockquotes", () => {
  assert.equal(cleanForCopy("> quoted text"), "quoted text");
});

test("strips links but keeps text", () => {
  assert.equal(cleanForCopy("[click here](https://example.com)"), "click here");
});

test("full reply cleans up nicely", () => {
  const input = `### Test 1
- Normal stress on failure plane (σ): 70 kN/m²
- Shear stress at failure (τf): 138 kN/m²

\\[ \\sigma_1 = \\frac{70 + 138}{2} = 104 \\text{ kN/m}^2 \\]`;

  const result = cleanForCopy(input);
  assert.ok(!result.includes("###"));
  assert.ok(!result.includes("\\["));
  assert.ok(!result.includes("\\frac"));
  assert.ok(!result.includes("\\sigma"));
  assert.match(result, /σ_1/);
  assert.match(result, /104/);
});
