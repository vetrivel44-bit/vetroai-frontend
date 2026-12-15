import test from "node:test";
import assert from "node:assert/strict";

import { sectionHeading, refRuns, captionOf, columnWidths, needsOtherScript, runningTitle } from "../src/lib/paperExport.js";
import { parseMarkdownBlocks } from "../src/lib/documentExport.js";

test("headings: IEEE Roman numerals, others Arabic, Declarations unnumbered", () => {
  assert.equal(sectionHeading("Methods", 2, "ieee"), "II. METHODS");
  assert.equal(sectionHeading("Methods", 2, "apa"), "2. Methods");
  assert.equal(sectionHeading("Declarations", null, "apa"), "Declarations");
});

test("a reference keeps the underscores in its DOI; only *asterisks* are italics", () => {
  assert.deepEqual(refRuns('A. Li, "T," *J. Med_Sci*, doi: 10.1000/a_b_c.'), [
    { text: 'A. Li, "T," ' }, { text: "J. Med_Sci", italic: true }, { text: ", doi: 10.1000/a_b_c." },
  ]);
});

test("table and figure captions are recognised", () => {
  const [table, , figure] = parseMarkdownBlocks("**Table 2.** Characteristics of works\n\n| a |\n|---|\n| 1 |\n\n*Figure 1.* Selection.");
  assert.deepEqual(captionOf(table), { kind: "Table", number: 2, text: "Characteristics of works" });
  assert.deepEqual(captionOf(figure), { kind: "Figure", number: 1, text: "Selection." });
  assert.equal(captionOf({ type: "paragraph", runs: [{ text: "Tables show this." }] }), null);
});

test("a long column gets more room than a short one", () => {
  const [ref, finding] = columnWidths(["Ref", "Main finding"], [["[1]", "A very long finding sentence that needs much more space than the reference."]], 400);
  assert.ok(finding > ref * 2);
  assert.equal(Math.round(ref + finding), 400);
});

test("only a paper in another script leaves the paper layout", () => {
  assert.equal(needsOtherScript("# AI: A Review\n\nSensitivity of α and β was 0.9 [1]. Café résumé."), false);
  assert.equal(needsOtherScript("# செயற்கை நுண்ணறிவு\n\nபுற்றுநோய் கண்டறிதல் பற்றிய ஆய்வு."), true);
});

test("the running head is the title before its colon, or cut at a word", () => {
  assert.equal(runningTitle("Artificial Intelligence in Early Cancer Diagnosis: A Narrative Review"), "Artificial Intelligence in Early Cancer Diagnosis");
  assert.equal(runningTitle("Artificial intelligence across the screening, detection and early diagnosis of breast, lung and colorectal cancer in adults"), "Artificial intelligence across the screening, detection and early…");
  assert.equal(runningTitle("Short title"), "Short title");
});
