import test from "node:test";
import assert from "node:assert/strict";

import { requestedFileFormats, fileRequestInstruction } from "../src/lib/documentExport.js";
import { documentDrawingRules } from "../src/lib/drawingRequest.js";
import { pageText } from "../src/lib/pdfText.js";

const PAPER = `Model Question Paper — Basic Engineering (all subjects)

1. (a) Define stress and strain. (2 marks)
   (b) Draw the front view, top view and side view of the stepped block shown, in first angle projection. Base 60 mm x 40 mm x 20 mm, step 30 mm x 40 mm x 20 mm. (10 marks)

2. Draw the circuit diagram to verify Ohm's law using a battery, key, ammeter, voltmeter, resistor and rheostat. (5 marks)

3. Draw the ray diagram for an object placed between F and 2F of a convex lens. (5 marks)

4. Plot the graph of y = x^2 - 4 and mark its roots. (5 marks)

5. Draw a neat labelled diagram of the human heart. (5 marks)

6. Draw the structure of ethanol and ethanoic acid. (3 marks)

7. Construct a triangle ABC with AB = 6 cm, BC = 5 cm and CA = 4 cm. (4 marks)`;

test("a question paper gets the exact drawing rules for every kind of figure it needs", () => {
  const rules = documentDrawingRules(PAPER);
  assert.match(rules, /DRAWING RULES FOR THIS DOCUMENT/);
  for (const tag of ["```ortho", "```circuit", "```optics", "```plot", "```sketch", "```molecule", "```geometry"]) {
    assert.ok(rules.includes(tag), `missing rules for ${tag}`);
  }
});

test("a paper with no figures gets no drawing rules", () => {
  assert.equal(documentDrawingRules("1. Define osmosis. (2 marks)\n\n2. State Newton's laws of motion. (6 marks)"), "");
});

test("with a file attached, 'the pdf' is that file; a plain ask for a PDF still counts", () => {
  const attached = { attached: true };
  assert.deepEqual(requestedFileFormats("answer the questions in this pdf", attached), []);
  assert.deepEqual(requestedFileFormats("give me the answers to the questions in the pdf I attached", attached), []);
  assert.deepEqual(requestedFileFormats("answer all these questions in pdf", attached), ["pdf"]);
  assert.deepEqual(requestedFileFormats("solve this paper and give me a pdf", attached), ["pdf"]);
  assert.deepEqual(requestedFileFormats("write the answers as a PDF file", attached), ["pdf"]);
  assert.deepEqual(requestedFileFormats("answers in word format please", attached), ["docx"]);
  assert.deepEqual(requestedFileFormats("give me the notes as a PDF"), ["pdf"]);
});

test("the document instruction makes the model answer every question, accurately", () => {
  const text = fileRequestInstruction(["pdf"]);
  assert.match(text, /answer EVERY question and EVERY sub-part/);
  assert.match(text, /Never skip, merge, shorten or summarise/);
  assert.match(text, /Given \(with units\)/);
  assert.match(text, /match the depth to the marks/);
});

test("PDF text keeps its lines, so questions and sub-parts stay apart", () => {
  const item = (str, y, hasEOL = false) => ({ str, transform: [1, 0, 0, 1, 50, y], hasEOL });
  const text = pageText({ items: [item("1. (a) Define stress.", 700), item("(2 marks)", 700), item("(b) Draw the front view.", 680), item("2. State Hooke's law.", 650, true)] });
  assert.equal(text, "1. (a) Define stress. (2 marks)\n(b) Draw the front view.\n2. State Hooke's law.");
});
