import { VISUALS_PROMPT } from "./visualsPrompt.js";
import { isOrthoRequest, orthoInstruction } from "./orthoRules.js";
import { exactInstruction, exactKind, EXACT_RULES } from "./exactRules.js";

// "Draw the brain", "hand-drawn diagram of the heart", "labelled diagram of a
// flower": a picture of the thing itself (a ```sketch), never a flowchart.
// The general instructions already say so, but a model can still reach for a
// flowchart, so a request like this carries its own instruction — with the
// sketch rules, so it works even where the server's instructions are older.

const DRAWING = /\b(draw|drawing|drawn|sketch|sketched|diagram|illustrat\w*|picture of|labell?ed (?:diagram|picture|drawing))\b/i;
// A process, structure or data: these stay flowcharts, UML or charts.
const NOT_A_PICTURE = /\b(flow\s?-?charts?|flow diagram|process(?:es)?|steps?|stages?|mind\s?-?maps?|sequence diagram|uml|use[- ]case|class diagram|er diagram|erd|entity|architecture|timeline|gantt|org(?:anisation|anization)? chart|hierarchy|data|bar chart|pie chart|line chart|chart of)\b/i;

/**
 * What a drawing question needs: "ortho" (an engineering drawing), an exact
 * drawing the app works out ("optics", "circuit", "geometry", "plot",
 * "molecule"), a "sketch" of a thing, or null for no drawing.
 */
export function drawingKind(text) {
  const t = String(text || "");
  if (isOrthoRequest(t)) return "ortho";
  const exact = exactKind(t);
  if (exact) return exact;
  return DRAWING.test(t) && !NOT_A_PICTURE.test(t) ? "sketch" : null;
}

export const isDrawingRequest = (text) => Boolean(drawingKind(text));

export { isOrthoRequest };

const SKETCH_RULES = (() => {
  const start = VISUALS_PROMPT.indexOf("Sketch rules (```sketch)");
  const end = VISUALS_PROMPT.indexOf("Chart rules (```chartjs)");
  return start >= 0 && end > start ? VISUALS_PROMPT.slice(start, end).trim() : "";
})();

/**
 * The drawing rules a whole document needs: a question paper may want an
 * engineering drawing in Q2, a circuit in Q5 and a labelled sketch in Q7.
 * Every question (line or paragraph) is checked, and the rules for each kind
 * found are sent, so the model writes blocks the app can draw exactly.
 */
export function documentDrawingRules(text) {
  const chunks = String(text || "").split(/\n\s*\n|\n(?=\s*(?:q(?:uestion)?\.?\s*)?\(?\d+[.)\]]|\s*\(?[a-h]\)|\s*\(?(?:i|ii|iii|iv|v|vi)\))/i).map((c) => c.trim()).filter(Boolean);
  const kinds = new Set();
  for (const chunk of chunks.slice(0, 400)) {
    const kind = drawingKind(chunk);
    if (kind) kinds.add(kind);
  }
  if (!kinds.size) return "";
  const rules = [];
  if (kinds.has("ortho")) rules.push(orthoInstruction());
  for (const kind of kinds) if (kind !== "ortho" && kind !== "sketch" && EXACT_RULES[kind]) rules.push(EXACT_RULES[kind]);
  if (kinds.has("sketch") && SKETCH_RULES) rules.push(SKETCH_RULES);
  return [
    "[DRAWING RULES FOR THIS DOCUMENT — FOLLOW EXACTLY]",
    "Some questions here need figures. Draw each in the block its kind uses, as set out below, so the app draws it exactly and puts it in the document; never as ASCII art, an image link or a description of a picture. Each figure is followed by its caption line.",
    ...rules,
  ].join("\n\n");
}

export function drawingInstruction(text) {
  // Worked out exactly by the app from a description, never freehand.
  const kind = drawingKind(text);
  if (kind === "ortho") return orthoInstruction();
  if (kind && kind !== "sketch") return exactInstruction(kind);
  return [
    "[DRAWING REQUEST — FOLLOW EXACTLY]",
    `The user asked: "${String(text || "").slice(0, 300)}". They want a picture of the thing itself, drawn like a labelled textbook diagram: its real shape, its parts in their real places, each part labelled.`,
    "Reply with one short line, then exactly one ```sketch block (the rules are below), then a few short points about the parts.",
    "Do NOT answer with a flowchart, a ```mermaid or ```mermaid sketch block, a mind map, boxes joined by arrows, or a list of parts instead of the drawing. A brain is drawn as a brain (its outline, the lobes, the cerebellum and the brainstem), a heart as a heart, a flower as a flower.",
    "A complex diagram is one outline with the parts drawn inside it. Labels sit outside, each on its own straight leader line. Never a pile of overlapping circles, and never one blob per part.",
    "Put the subject in the <title>, for example <title>Brain</title>, <title>Heart</title>, <title>Eye</title>, <title>Neuron</title>, <title>Plant cell</title> or <title>Flower</title>.",
    SKETCH_RULES,
    // Smaller models copied the rules' example (a house) instead of the subject.
    `The house above only shows the format. Draw what the user asked for — "${String(text || "").slice(0, 120)}" — and nothing else; never draw a house unless a house was asked for. Write the whole <svg> through to </svg> before the notes.`,
  ].filter(Boolean).join("\n");
}
