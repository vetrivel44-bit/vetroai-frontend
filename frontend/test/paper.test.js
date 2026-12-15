import test from "node:test";
import assert from "node:assert/strict";

import { isPaperRequest, applyPaperEvent, paperParts, paperLatex, paperBibtex, latexInline, latexBody, withAuthor, flowLabels } from "../src/lib/paper.js";

const MD = `# Microplastics in Drinking Water: A Review

*Author Name¹ · ¹Department, Institution · email@example.com*

**Abstract** — This review examines microplastics & health.

**Keywords:** microplastics, drinking water

## 1. Introduction

Plastics are everywhere [1]. Others agree [1], [2].

### 1.1 Scope

- First point
- Second point

## 2. Results and Analysis

| Study | Particles/L |
|---|---|
| A | 83 |

## References

[1] P. Raman, "My Attached Study," *Water Research*, 2023.

[2] A. Smith and R. Kumar, "Study 2," *Env. Sci.*, vol. 12, 2017, doi: 10.1000/test_2.`;

test("research paper requests are recognised, questions about papers are not", () => {
  for (const t of [
    "Write a research paper on microplastics in drinking water",
    "make me a research paper about AI in healthcare in IEEE format",
    "research paper on climate change and agriculture",
    "Can you prepare a review paper on CRISPR therapies as pdf and word",
    "write a paper on renewable energy policy in India",
  ]) assert.equal(isPaperRequest(t), true, t);
  assert.equal(isPaperRequest("do a research paper using these 3 papers", { attachedDocs: 3 }), true);
  assert.equal(isPaperRequest("make a paper from these papers", { attachedDocs: 2 }), true);
  for (const t of [
    "how to write a research paper",
    "what is a research paper?",
    "summarize this research paper",
    "explain this research paper to me",
    "check my research paper for grammar",
    "make a paper plane",
    "make a paper from these papers",
  ]) assert.equal(isPaperRequest(t), false, t);
});

test("events build up the paper card", () => {
  let p = { id: "x", phase: "running", sections: [] };
  p = applyPaperEvent(p, { type: "sources", data: { count: 9, attached: 2 } });
  p = applyPaperEvent(p, { type: "plan", data: { title: "T", style: "IEEE", sections: [{ heading: "Introduction" }, { heading: "Conclusion" }] } });
  p = applyPaperEvent(p, { type: "section", data: { n: 2, heading: "Conclusion" } });
  assert.deepEqual(p.sections.map((s) => s.state), ["pending", "done"]);
  assert.deepEqual(p.sources, { count: 9, attached: 2 });
  p = applyPaperEvent(p, { type: "done", data: { title: "T", style: "ieee", styleName: "IEEE", markdown: MD, references: [] } });
  assert.equal(p.phase, "done");
  assert.equal(p.markdown, MD);
});

test("the paper's parts are read back from its Markdown", () => {
  const parts = paperParts(MD);
  assert.equal(parts.title, "Microplastics in Drinking Water: A Review");
  assert.equal(parts.abstract, "This review examines microplastics & health.");
  assert.deepEqual(parts.keywords, ["microplastics", "drinking water"]);
  assert.deepEqual(parts.sections.map((s) => s.heading), ["Introduction", "Results and Analysis"]);
  assert.equal(parts.references.length, 2);
});

test("LaTeX: IEEEtran with \\cite, escaped text, lists, tables and a bibliography", () => {
  const tex = paperLatex({ markdown: MD, style: "ieee", styleName: "IEEE" });
  assert.match(tex, /\\documentclass\[conference\]\{IEEEtran\}/);
  assert.match(tex, /\\begin\{abstract\}\nThis review examines microplastics \\& health\.\n\\end\{abstract\}/);
  assert.match(tex, /\\section\{Introduction\}\nPlastics are everywhere~\\cite\{ref1\}\. Others agree~\\cite\{ref1,ref2\}\./);
  assert.match(tex, /\\subsection\{Scope\}/);
  assert.match(tex, /\\begin\{itemize\}\n  \\item First point/);
  assert.match(tex, /\\textbf\{Study\} & \\textbf\{Particles\/L\} \\\\/);
  assert.match(tex, /\\bibitem\{ref2\} A\. Smith and R\. Kumar, ``Study 2,'' \\emph\{Env\. Sci\.\}, vol\. 12, 2017, doi: 10\.1000\/test\\_2\./);
  assert.match(tex, /\\end\{document\}\n$/);
  // APA: a plain article, citations left as written, no \cite.
  const apa = paperLatex({ markdown: MD.replace(/\[(\d)\]/g, "(Raman, 2023)"), style: "apa" });
  assert.match(apa, /\\documentclass\[12pt\]\{article\}/);
  assert.doesNotMatch(apa, /\\cite\{/);
});

test("formulas pass into LaTeX untouched", () => {
  assert.equal(latexInline("Energy $E = mc^2$ is 100% real"), "Energy $E = mc^2$ is 100\\% real");
});

test("BibTeX entries carry authors, venue and DOI", () => {
  const bib = paperBibtex([
    { kind: "paper", title: "Study 2", authors: [{ given: "Alice", family: "Smith" }, { given: "Ravi", family: "Kumar" }], year: 2017, venue: "Env & Sci", volume: "12", pages: "100–120", doi: "10.1000/x" },
    { kind: "paper", title: "Another", authors: [{ given: "Alice", family: "Smith" }], year: 2017, venue: "J" },
    { kind: "web", title: "A page", authors: [{ family: "who.int", organisation: true }], year: null, url: "https://who.int/x", accessed: "2026-12-15" },
  ]);
  assert.match(bib, /@article\{smith2017,\n  author = \{Smith, Alice and Kumar, Ravi\},\n  title = \{\{Study 2\}\},\n  journal = \{Env \\& Sci\},\n  year = \{2017\},\n  volume = \{12\},\n  pages = \{100--120\},\n  doi = \{10\.1000\/x\}\n\}/);
  assert.match(bib, /@article\{smith2017a,/);
  assert.match(bib, /@misc\{whoint/);
});

test("the author's details replace the placeholder; sections keep their numbers", () => {
  const md = withAuthor(MD, { name: "Priya Raman", affiliation: "AIIMS Delhi", email: "" });
  assert.match(md, /^# Microplastics in Drinking Water: A Review\n\n\*Priya Raman · AIIMS Delhi\*$/m);
  assert.equal(withAuthor(MD, {}), MD);
  const parts = paperParts(`${MD.replace("## References", "## Declarations\n\n### Funding\n\nNone.\n\n## References")}`);
  assert.deepEqual(parts.sections.map((s) => [s.heading, s.number]), [["Introduction", 1], ["Results and Analysis", 2], ["Declarations", null]]);
  const tex = paperLatex({ markdown: md.replace("## References", "## Declarations\n\n### Funding\n\nNone.\n\n## References"), style: "ieee" });
  assert.match(tex, /\\author\{\\IEEEauthorblockN\{Priya Raman\}\\IEEEauthorblockA\{AIIMS Delhi\}\}/);
  assert.match(tex, /\\section\*\{Declarations\}\n\\subsection\*\{Funding\}/);
});

test("LaTeX: captions go inside tables and figures; the selection flow becomes boxes", () => {
  const body = "```mermaid\nflowchart TD\n  A[\"Records (n = 10)\"] --> B[\"Included (n = 4)\"]\n```\n\n*Figure 1.* Selection of works.\n\n**Table 1.** Characteristics\n\n| A | B | C | D |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |";
  assert.deepEqual(flowLabels(body), ["Records (n = 10)", "Included (n = 4)"]);
  const tex = latexBody(body, { wide: true });
  assert.match(tex, /\\fbox\{\\parbox\{0\.8\\linewidth\}\{\\centering\\small Records \(n = 10\)\}\}\\\\\[2pt\]\n\$\\downarrow\$/);
  assert.match(tex, /\\caption\{Selection of works\.\}\n\\end\{figure\}/);
  assert.match(tex, /\\begin\{table\*\}\[htbp\]\\centering\\small\n\\caption\{Characteristics\}/);
  assert.doesNotMatch(tex, /Table 1\./);
});

test("LaTeX sub-headings lose the numbers and IEEE letters the class adds itself", () => {
  const tex = latexBody("### A. Design\n\nText.\n\n#### 1) Detail\n\nMore.\n\n### 2.3 Scope\n\nEnd.");
  assert.match(tex, /\\subsection\{Design\}/);
  assert.match(tex, /\\subsubsection\{Detail\}/);
  assert.match(tex, /\\subsection\{Scope\}/);
});
