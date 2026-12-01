// Which model answers a turn when the user is on Auto and the turn needs a
// particular one. A model the user picked always answers itself.
//
// - A whole document (a question paper's answers as a PDF or Word file) goes
//   to Claude Haiku 5.5 on AI Router. Auto's usual pick, DeepSeek V4.1 Flash,
//   wrote its working-out into the reply and never wrote the document. Haiku
//   streams, so a long paper is continued part by part and never cut off by a
//   time limit, and it counts as a light model for usage limits. A turn with
//   pictures (a scanned paper) stays on Auto: the server sends it to a model
//   that can see them.
// - A hand-drawn sketch ("draw the heart") goes to Sarvam 105B.

export const DOCUMENT_PROVIDER = "Claude Haiku 5.5";
export const SKETCH_PROVIDER = "Sarvam 105B";

// How hard a turn works. Low tells the model "keep it short, 1 to 4
// sentences" and gives a thinking model (Claude Haiku on AI Router) a small
// budget: wrong for a whole document (a question paper's answers), where it
// meant a short, cut-off or empty reply. A document request runs at Medium
// at least. Voice turns stay Low, and a higher choice is kept.
export function effortForTurn({ selected, voice = false, documentTurn = false }) {
  if (voice) return "quick";
  if (documentTurn && (!selected || selected === "quick")) return "balanced";
  return selected;
}

export function providerForTurn({ selected, documentTurn = false, hasImages = false, sketch = false }) {
  if (selected !== "Auto") return selected;
  if (documentTurn && !hasImages) return DOCUMENT_PROVIDER;
  if (sketch) return SKETCH_PROVIDER;
  return selected;
}
