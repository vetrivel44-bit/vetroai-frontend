import test from "node:test";
import assert from "node:assert/strict";

import { reportPlan, isReportDocument, cleanSketchSvg, documentVisual } from "../src/lib/reportPdf.js";
import { fileRequestInstruction } from "../src/lib/documentExport.js";

const ASSIGNMENT = `Here is your assignment:

# Geotechnical Engineering - 1: Assignment 2

*Answers to all twelve questions, with explanatory sketches*

| Course | Geotechnical Engineering - 1 |
|---|---|
| Course code | CV53 |
| Submitted by | Vetri Vel R |
| USN | 1MS24CS218 |

> **Scope of this document.** Sketches are schematic.

## Question 1

> **Question 1.** With neat sketches, explain the structure of kaolinite.

### 1.1 The building blocks

Clay minerals are sheet silicates, as shown in Fig. 1.1.

\`\`\`sketch
<svg viewBox="0 0 300 120"><rect x="10" y="10" width="120" height="60" fill="#dbe8f5"/><line x1="140" y1="40" x2="200" y2="40" marker-end="arrow"/><text x="210" y="45">Silica</text><script>alert(1)</script></svg>
\`\`\`

*Fig. 1.1 The silica tetrahedron.*

> A plain note.
`;

test("an assignment opens with a cover built from its title and details table", () => {
  const plan = reportPlan(ASSIGNMENT);
  assert.equal(plan.hasCover, true);
  assert.equal(plan.kicker, "Geotechnical Engineering - 1");
  assert.equal(plan.title, "Assignment 2");
  assert.equal(plan.details.length, 4);
  assert.deepEqual(plan.details[0], ["Course", "Geotechnical Engineering - 1"]);
  assert.match(plan.note.map((r) => r.text).join(""), /Scope of this document/);
  assert.equal(plan.header, "Geotechnical Engineering - 1 (CV53)  |  Assignment 2");
  assert.equal(plan.footer, "Vetri Vel R  |  1MS24CS218");
  assert.equal(plan.body[0].type, "heading");
  assert.ok(isReportDocument(plan));
});

test("figures carry their captions, and questions are told apart from notes", () => {
  const plan = reportPlan(ASSIGNMENT);
  const figure = plan.body.find((b) => b.type === "figure");
  assert.equal(figure.language, "sketch");
  assert.match(figure.caption.map((r) => r.text).join(""), /^Fig\. 1\.1/);
  assert.ok(!plan.body.some((b) => b.type === "paragraph" && /Fig\. 1\.1 The/.test(b.runs.map((r) => r.text).join(""))));
  const quotes = plan.body.filter((b) => b.type === "quote").map((b) => b.kind);
  assert.deepEqual(quotes, ["question", "note"]);
});

test("a generic header row in the details table is dropped", () => {
  const plan = reportPlan("# Lab Record\n\n| Field | Details |\n|---|---|\n| Name | A |\n| Roll no. | 42 |\n\n## Aim\n\nText.");
  assert.deepEqual(plan.details, [["Name", "A"], ["Roll no.", "42"]]);
  assert.equal(plan.footer, "A  |  42");
});

test("placeholders stay on the cover but not in the footer", () => {
  const plan = reportPlan("# Report\n\n| Submitted by | [Your name] |\n|---|---|\n| USN | 1AB |\n\n## One\n\nText.");
  assert.equal(plan.footer, "1AB");
});

test("an ordinary reply is not turned into a report", () => {
  const plan = reportPlan("# Notes\n\nSome text.\n\n- a\n- b\n\n| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |");
  assert.equal(plan.hasCover, false);
  assert.equal(isReportDocument(plan), false);
});

test("a sketch is redrawn as clean SVG with arrows, and nothing else gets through", () => {
  const { svg, width, height } = cleanSketchSvg('<svg viewBox="0 0 300 120"><rect x="10" y="10" width="120" height="60" fill="#dbe8f5" onclick="x()"/><line x1="140" y1="40" x2="200" y2="40" marker-end="arrow"/><text x="210" y="45">Si &lt;O&gt;</text><script>alert(1)</script><image href="http://evil/x.png"/></svg>');
  assert.equal(width, 300);
  assert.equal(height, 120);
  assert.match(svg, /<rect [^>]*fill="#dbe8f5"/);
  assert.match(svg, /marker-end="url\(#vr-arrow\)"/);
  assert.match(svg, />Si &lt;O&gt;<\/text>/);
  assert.doesNotMatch(svg, /script|onclick|image|evil/);
  assert.equal(cleanSketchSvg("<svg><rect/></svg>"), null);
});

test("a PDF request tells the model how to lay out a document and when to draw", () => {
  const text = fileRequestInstruction(["pdf"]);
  assert.match(text, /COVER/);
  assert.match(text, /never invent names/i);
  assert.match(text, /Question 3\./);
  assert.match(text, /draw one only where a picture explains something/i);
  assert.match(text, /No figure for definitions/);
  assert.doesNotMatch(fileRequestInstruction(["xlsx"]), /COVER/);
});

// The EV report: a chart written as a json block in the app's own chart
// format was printed as raw JSON in the PDF.
const EV = [
  "# Subject: Electric Vehicles - Overview Report",
  "",
  "| Course | Details |",
  "|---|---|",
  "| Course Code | EV101 |",
  "| Submitted by | [Your name] |",
  "",
  "## 5. Global Market Trends",
  "",
  "```json",
  '{"type": "chart", "chartType": "pie", "title": "EV Sales Share by Region (2025)", "data": [{"label": "China", "value": 60}, {"label": "Europe", "value": 22}, {"label": "North America", "value": 15}, {"label": "Rest of World", "value": 3}]}',
  "```",
  "",
  "*Fig. 5.1 Global EV sales distribution for 2025.*",
].join("\n");

test("a chart in the app's own JSON format becomes a drawn chart, never raw JSON", () => {
  const plan = reportPlan(EV);
  assert.equal(plan.body.some((b) => b.type === "code"), false);
  const figure = plan.body.find((b) => b.type === "figure");
  assert.equal(figure.language, "chartjs");
  const config = JSON.parse(figure.code);
  assert.equal(config.type, "pie");
  assert.deepEqual(config.data.labels, ["China", "Europe", "North America", "Rest of World"]);
  assert.deepEqual(config.data.datasets[0].data, [60, 22, 15, 3]);
  assert.match(figure.caption.map((r) => r.text).join(""), /Fig\. 5\.1/);
});

test("the cover ignores a literal 'Subject:' and a 'Course | Details' header", () => {
  const plan = reportPlan(EV);
  assert.equal(plan.kicker, "");
  assert.equal(plan.title, "Electric Vehicles - Overview Report");
  assert.deepEqual(plan.details[0], ["Course Code", "EV101"]);
});

test("every chart and diagram form the chat draws is drawn in a document; real code stays code", () => {
  assert.equal(documentVisual("chart", '{"type":"chart","chartType":"bar","data":[{"name":"A","value":"40%"}]}').figure.language, "chartjs");
  assert.equal(documentVisual("json", '{"type":"bar","data":{"labels":["a"],"datasets":[{"data":[1]}]}}').figure.language, "chartjs");
  assert.equal(documentVisual("", "flowchart TD\n A-->B").figure.language, "mermaid");
  assert.equal(documentVisual("svg", '<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>').figure.language, "sketch");
  const timeline = documentVisual("json", '{"type":"timeline","steps":[{"title":"2020","description":"Start"}]}');
  assert.equal(timeline.blocks[0].type, "table");
  assert.equal(documentVisual("python", "print(1)"), null);
  assert.equal(documentVisual("json", '{"name": "config", "port": 80}'), null);
});

test("working-out before the document's title and a run_code call never reach the document", async () => {
  const { documentBlocks } = await import("../src/lib/reportPdf.js");
  const reply = [
    "```run_code(python)",
    "print(2 + 2)",
    "```",
    "",
    "Now the document. For the heart sketch, let me construct an SVG carefully.",
    "",
    "Hmm, the outline needs to be wider.",
    "",
    "# Engineering Science: Answers",
    "",
    "## Question 1",
    "",
    "Answer text.",
  ].join("\n");
  const blocks = documentBlocks(reply);
  assert.equal(blocks[0].type, "heading");
  assert.equal(blocks[0].level, 1);
  assert.ok(!blocks.some((b) => b.type === "code"));
  assert.ok(!blocks.some((b) => b.type === "paragraph" && /Hmm|let me/i.test(b.runs.map((r) => r.text).join(""))));
});
