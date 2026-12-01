import test from "node:test";
import assert from "node:assert/strict";

import { diagramFromJson } from "../src/lib/jsonDiagram.js";
import { detectVisual, mightBeVisual } from "../src/lib/visualDetect.js";
import { stripModelStyling, alignSubgraphs } from "../src/lib/mermaidCode.js";
import { MERMAID_SAMPLES, STYLING_LINE } from "./fixtures/mermaidSamples.js";

// The library-system class diagram, as a model wrote it in JSON: shown as it
// was, the user got raw JSON instead of a diagram.
const LIBRARY = {
  classes: [
    { name: "User", abstract: true, attributes: [{ name: "userId", type: "int", visibility: "private" }, "-name : String"], methods: [{ name: "login", returnType: "void", visibility: "public" }, "+logout()"] },
    { name: "Student", parent: "User", attributes: [{ name: "maxBooksAllowed", type: "int", default: 5, visibility: "private" }] },
    { name: "Faculty", attributes: ["-facultyId : int"] },
    { name: "Book", attributes: ["-isbn : String"] },
    { name: "BookCopy", attributes: ["-barcode : String"] },
    { name: "LoanTransaction", methods: [{ name: "calculateFine()", returnType: "double", visibility: "+" }] },
  ],
  relationships: [
    { from: "Faculty", to: "User", type: "inheritance" },
    { from: "Book", to: "BookCopy", type: "composition", fromMultiplicity: "1", toMultiplicity: "1..*", label: "has" },
    { from: "User", to: "LoanTransaction", type: "association", fromMultiplicity: "1", toMultiplicity: "0..*", label: "borrows" },
  ],
};

test("a class diagram written as JSON becomes a UML class diagram", () => {
  const code = diagramFromJson(LIBRARY);
  assert.match(code, /^classDiagram$/m);
  assert.match(code, /class User \{\n {8}<<abstract>>\n {8}-userId : int\n {8}-name : String\n {8}\+login\(\) void\n {8}\+logout\(\)\n {4}\}/);
  assert.match(code, /-maxBooksAllowed : int = 5/);
  assert.match(code, /User <\|-- Student/, "parent on the class");
  assert.match(code, /User <\|-- Faculty/, "inheritance points at the parent");
  assert.match(code, /Book "1" \*-- "1\.\.\*" BookCopy : has/);
  assert.match(code, /User "1" --> "0\.\.\*" LoanTransaction : borrows/);
  assert.match(code, /\+calculateFine\(\) double/);
});

test("the chat draws diagram JSON instead of showing it", () => {
  const json = JSON.stringify(LIBRARY, null, 2);
  for (const tag of ["json", "", "diagram"]) {
    assert.ok(mightBeVisual(tag, json), `looked at (${tag || "untagged"})`);
    const found = detectVisual(tag, json);
    assert.equal(found?.kind, "mermaid", `drawn (${tag || "untagged"})`);
  }
  const flow = detectVisual("json", JSON.stringify({ nodes: [{ id: "a", label: "Start" }, { id: "b", label: "Check \"stock\"" }], edges: [{ from: "a", to: "b", label: "next" }] }));
  assert.equal(flow.kind, "mermaid");
  assert.equal(flow.code, 'flowchart TD\n    a["Start"]\n    b["Check \'stock\'"]\n    a -->|"next"| b');
});

test("JSON that isn't a diagram, and real code, stay as they are", () => {
  assert.equal(diagramFromJson({ name: "config", port: 80 }), null);
  assert.equal(diagramFromJson({ nodes: ["a", "b"] }), null, "nodes without edges");
  assert.equal(detectVisual("python", JSON.stringify(LIBRARY)), null, "a ```python block is code");
});

// Every Mermaid type the model is taught: the clean-ups before drawing may
// take away styling lines only, never a line the diagram is made of. (A
// class diagram lost every "class User {" line and could never be drawn.)
test("cleaning a diagram before drawing keeps every structural line, for every type", () => {
  for (const [kind, code] of Object.entries(MERMAID_SAMPLES)) {
    const cleaned = alignSubgraphs(stripModelStyling(code)).split("\n");
    for (const line of code.split("\n")) {
      if (STYLING_LINE.test(line) && kind !== "classDiagram") continue;
      if (/^\s*(style|classDef|cssClass|linkStyle)\s/.test(line)) continue;
      const kept = line.replace(/(\S):::[A-Za-z_][\w-]*/g, "$1");
      assert.ok(cleaned.includes(kept), `${kind}: lost the line ${JSON.stringify(line)}`);
    }
  }
});
