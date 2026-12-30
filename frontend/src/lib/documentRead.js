// Turning an attached document into text the model can actually answer from.
// A digital PDF already has a text layer. A scan is only pictures: its pages
// are read (the words kept in the language they were written in) and that
// text is what every model, including ones that cannot see pictures, answers
// from. The same rules are in the backend's scanned-PDF note.

// Said with the document so the model answers from it, in the language the
// user wrote in or any language they ask for, and never tells them to paste it.
// An order's decision is stated first. The pages given are the whole document
// unless a line says some were cut, and a web search does not replace them.
export const DOC_READ_RULE = "Answer from this document. Reply in the language the user wrote in, or in any language they ask for. When they ask for simple terms, use plain everyday words. Do not ask them to paste, retype or screenshot it. If it is an order, appeal or judgment, state the decision in the first sentence: who won, and whether it was allowed or dismissed. Every page given is the whole document unless a line says some pages were cut. Do not replace the document with a web search, and do not say you cannot tell when the order is in the pages.";

// A long document has to fit in one message. The ending is kept: an appeal's
// "allowed" or "dismissed" is usually the last page, and cutting the tail is
// what made the model say it could not tell who won.
export function fitDocument(text, limit = 18000) {
  const body = String(text || "").trim();
  const cap = Math.max(800, Number(limit) || 18000);
  if (body.length <= cap) return body;
  const note = "\n\n[…the middle of the document was left out so the ending still fits. The ending is part of the document.]\n\n";
  const tail = Math.min(7000, Math.floor(cap * 0.4));
  const head = Math.max(0, cap - tail - note.length);
  return `${body.slice(0, head)}${note}${body.slice(body.length - tail)}`;
}

// How large to draw a PDF page. A normal page stays at 1.6 (sharp enough to
// read). A scan whose page is already thousands of pixels is shrunk so the
// long side is at most `maxSide`: drawing it at 1.6 made a canvas the browser
// refused, and the PDF was then sent raw, which a text model cannot read.
export function pageDrawScale(width, height, { maxSide = 1400, maxScale = 1.6 } = {}) {
  const long = Math.max(1, Number(width) || 1, Number(height) || 1);
  return Math.max(0.12, Math.min(maxScale, maxSide / long));
}

// Whether `text` is the document rather than a scan's page numbers. A
// multi-megabyte file with only a caption is a scan: the pictures are the
// document, and answering from the caption made the model ask for a paste.
export function textIsUseful(text, { pages = 1, bytes = 0 } = {}) {
  const body = String(text || "")
    .replace(/\[Page \d+\]/g, "")
    .replace(/^\s*(?:page\s*)?\d+\s*(?:of\s*\d+)?\s*$/gim, "");
  const chars = body.replace(/\s+/g, "").length;
  const count = Math.max(1, Number(pages) || 1);
  if (chars < 40) return false;
  if (bytes >= 500 * 1024 && chars < 180) return false;
  if (count >= 4 && chars < count * 25) return false;
  return true;
}

const wordsOf = (value) => String(value || "").trim();
const charsOf = (value) => wordsOf(value).replace(/\s+/g, "").length;

// One page, as the camera reader returned it: the original writing first,
// then a translation only when it actually translated.
export function pageWords(result) {
  if (!result) return "";
  if (typeof result === "string") return charsOf(result) >= 8 ? wordsOf(result) : "";
  const text = wordsOf(result.text);
  const translation = wordsOf(result.translation);
  if (charsOf(text) < 8 && charsOf(translation) < 8) return "";
  if (text && translation && translation !== text && charsOf(translation) >= 8 && charsOf(text) >= 8) {
    return `${text}\n\n(${result.targetName || "English"})\n${translation}`;
  }
  return charsOf(text) >= 8 ? text : translation;
}

// `readPage(index)` reads one already-rendered page and resolves to a lens
// result (or throws). Pages are read a few at a time. Two failures stop the
// pages in between, but the last page is always read: that is where an
// order says allowed or dismissed. The caller sends the pictures themselves
// when too little of the document could be read.
export async function readScannedPages(pageCount, readPage, { concurrency = 2 } = {}) {
  const count = Math.max(0, Number(pageCount) || 0);
  const results = new Array(count);
  let next = 0;
  let failures = 0;
  const last = count - 1;
  const worker = async () => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= count) return;
      if (failures >= 2 && index !== last) continue;
      try {
        results[index] = await readPage(index);
      } catch {
        failures += 1;
      }
    }
  };
  const workers = Math.min(Math.max(1, concurrency), Math.max(1, count));
  if (count) await Promise.all(Array.from({ length: workers }, worker));
  const text = results
    .map((result, index) => {
      const words = pageWords(result);
      return words ? `[Page ${index + 1}]\n${words}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
  return { text, failures };
}
