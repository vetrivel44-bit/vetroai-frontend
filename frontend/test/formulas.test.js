import test from "node:test";
import assert from "node:assert/strict";

import { reportPlan, isReportDocument } from "../src/lib/reportPdf.js";
import { fileRequestInstruction } from "../src/lib/documentExport.js";

const body = (markdown) => reportPlan(`# Notes\n\n${markdown}`).body;

test("a formula written as bare LaTeX on its own line is typeset, not shown as backslashes", () => {
  const [block] = body(String.raw`\sigma = \frac{P}{A} = \frac{40 \times 10^{3}}{314.16}`);
  assert.equal(block.type, "math");
  assert.match(block.latex, /^\\sigma = \\frac\{P\}\{A\}/);
});

test("a ```latex block is a formula, not code", () => {
  const [block] = body("```latex\n\\delta = \\frac{PL}{AE}\n```");
  assert.equal(block.type, "math");
  assert.equal(block.latex, String.raw`\delta = \frac{PL}{AE}`);
});

test("stray LaTeX inside a sentence is typeset in place", () => {
  const [block] = body(String.raw`where \sigma is the stress and \frac{P}{A} is load over area.`);
  assert.equal(block.type, "paragraph");
  const maths = block.runs.filter((r) => r.math).map((r) => r.math);
  assert.deepEqual(maths, [String.raw`\sigma`, String.raw`\frac{P}{A}`]);
  assert.equal(block.runs[0].text, "where ");
});

test("ordinary prose and marked formulas are left alone", () => {
  const plan = reportPlan("# Notes\n\nStress is force per unit area, $\\sigma = P/A$.\n\nA plain sentence.");
  assert.equal(plan.body[0].runs.filter((r) => r.math).length, 1);
  assert.equal(plan.body[1].runs.length, 1);
  assert.equal(isReportDocument(reportPlan("# Notes\n\nA plain sentence.\n\n- a list")), false);
});

test("the document instruction makes formulas read like a textbook", () => {
  const text = fileRequestInstruction(["pdf"]);
  assert.match(text, /FORMULAS must read like a textbook/);
  assert.match(text, /never put a formula in a code block/);
});
