// Which model answers a turn when the user is on Auto and the turn needs a
// particular one. A model the user picked always answers itself.
//
// - A whole document (a question paper's answers as a PDF or Word file) goes
//   to Claude Haiku 5.5 on AI Router. Auto's usual pick, DeepSeek V4.1 Flash,
//   wrote its working-out into the reply and never wrote the document. Haiku
//   streams, so a long paper is continued part by part and never cut off by a
//   time limit, and it counts as a light model for usage limits. A turn with
//   pictures that asks for that downloadable paper stays on Auto: the server
//   sends it to a model that can see them.
// - Reading a document the user attached (a scan, a PDF, a follow-up such as
//   "did they win") goes to Gemini 2.5 Flash Lite on AI Router. It reads the
//   pages and states the decision, and it costs a fraction of Sonnet. This is
//   not the "write me a PDF" route.
// - A hand-drawn sketch ("draw the heart") goes to Sarvam 105B.

export const DOCUMENT_PROVIDER = "Claude Haiku 5.5";
export const READ_PROVIDER = "Gemini 2.5 Flash Lite";
export const SKETCH_PROVIDER = "Sarvam 105B";

// How hard a turn works. Low tells the model "keep it short, 1 to 4
// sentences", which cuts off a real job (write this, fix this, translate
// this). Those run at Medium unless the user asked for it short. Voice
// stays Low, and a higher choice is kept.
const JOB = /\b(?:write|draft|compose|make|build|create|generate|fix|debug|solve|calculate|translate|summari[sz]e|convert|implement|refactor|design|code|program)\b/i;
const ASKED_SHORT = /\b(?:in short|briefly|keep it short|tl;?dr|one[- ]liner)\b/i;

export function effortForTurn({ selected, voice = false, documentTurn = false, query = "" }) {
  if (voice) return "quick";
  const job = documentTurn || (JOB.test(query) && !ASKED_SHORT.test(query));
  if (job && (!selected || selected === "quick")) return "balanced";
  return selected;
}

export function providerForTurn({ selected, documentTurn = false, hasImages = false, sketch = false, readingDocument = false }) {
  if (selected !== "Auto") return selected;
  if (documentTurn && !hasImages) return DOCUMENT_PROVIDER;
  if (documentTurn && hasImages) return selected;
  if (readingDocument) return READ_PROVIDER;
  if (sketch) return SKETCH_PROVIDER;
  return selected;
}

// The chat already holds a document, and this question is about that document
// (who won, what the order says) rather than a new lookup ("capital of france").
const DOC_HELD = /\[Files the user attached|Attached file \(|\[PDF:|\[Word document:|\[PowerPoint:|\[Excel workbook:|a scanned PDF|Answer from this document|\[The user attached/i;
const ABOUT_DOC = /\b(?:documents?|pdfs?|files?|attachments?|attached|uploaded|pages?|orders?|appeals?|judgments?|judgements?|petitions?|cases?|plaints?|suits?|decrees?|verdicts?|worksheets?|papers?)\b|\b(?:won|lost|wins?|loses?|losing|winning|allowed|dismissed|outcomes?|decisions?)\b|\b(?:they|them|their)\b|\bsimple terms\b|\b(?:summarise|summarize|translate)\b|\bwhat (?:does|did|are|is) (?:it|this|that|they|the)\b/i;

const isDocumentFile = (file) => {
  const name = String(file?.name || "");
  const type = String(file?.type || "");
  if (type.startsWith("image/")) return /-page-\d+\.jpe?g$/i.test(name);
  return type.startsWith("text/") || /\.(pdf|docx?|txt|pptx?|xlsx?)$/i.test(name);
};

export function readsAttachedDocument({ files = [], history = [], query = "", documentTurn = false } = {}) {
  if (documentTurn) return false;
  const list = Array.isArray(files) ? files : files ? [files] : [];
  if (list.some(isDocumentFile)) return true;
  const all = Array.isArray(history) ? history : [];
  const last = all[all.length - 1];
  const prior = last?.role === "user" && String(last.content || "") === String(query || "") ? all.slice(0, -1) : all;
  const held = prior.some((m) => m?.role === "user" && (
    (Array.isArray(m.files) && m.files.some((f) => typeof f?.text === "string" && f.text.trim()))
    || DOC_HELD.test(m?.content || "")
  ));
  return held && ABOUT_DOC.test(String(query || ""));
}
