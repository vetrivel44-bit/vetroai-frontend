// A question about a document already in the chat is answered from that
// document. A later "did they win?" must not be looked up on the web, where
// one unrelated page was treated as the order. "capital of france" in the
// same chat is still a lookup. The wording matches frontend turnRouting.js.

const DOC_READ_RULE = "Answer from this document. Reply in the language the user wrote in, or in any language they ask for. When they ask for simple terms, use plain everyday words. Do not ask them to paste, retype or screenshot it. If it is an order, appeal or judgment, state the decision in the first sentence: who won, and whether it was allowed or dismissed. Every page given is the whole document unless a line says some pages were cut. Do not replace the document with a web search, and do not say you cannot tell when the order is in the pages.";

const DOC_HELD = /\[Files the user attached|Attached file \(|\[PDF:|\[Word document:|\[PowerPoint:|\[Excel workbook:|a scanned PDF|Answer from this document|\[The user attached/i;

const ABOUT_DOC = /\b(?:documents?|pdfs?|files?|attachments?|attached|uploaded|pages?|orders?|appeals?|judgments?|judgements?|petitions?|cases?|plaints?|suits?|decrees?|verdicts?|worksheets?|papers?)\b|\b(?:won|lost|wins?|loses?|losing|winning|allowed|dismissed|outcomes?|decisions?)\b|\b(?:they|them|their)\b|\bsimple terms\b|\b(?:summarise|summarize|translate)\b|\bwhat (?:does|did|are|is) (?:it|this|that|they|the)\b/i;

function aboutAttachedDocument(messages) {
  const users = (Array.isArray(messages) ? messages : []).filter((m) => m?.role === "user" && typeof m.content === "string");
  if (!users.length) return false;
  const last = users[users.length - 1].content;
  if (/User's question about the files?:/i.test(last) || /^\s*(?:Attached file \(|\[The user attached\b|\[PDF:)/.test(last)) return true;
  const earlier = users.slice(0, -1).some((m) => DOC_HELD.test(m.content));
  if (!earlier) return false;
  return ABOUT_DOC.test(last);
}

module.exports = { aboutAttachedDocument, DOC_READ_RULE };
