const test = require("node:test");
const assert = require("node:assert/strict");
const { relevantPassages, queryTerms } = require("../src/services/searchPassages");

test("query terms keep names, numbers and short capital abbreviations", () => {
  assert.deepEqual(queryTerms("Who is the CM of Tamil Nadu in 2026?"), ["cm", "tamil", "nadu", "2026"]);
  assert.deepEqual(queryTerms("what is the price of gold"), ["price", "gold"]);
});

test("the passages that match the question are kept, in the page's order, within the size", () => {
  const filler = (tag) => Array.from({ length: 20 }, (_, i) => `${tag} paragraph ${i} about traffic and the weather in the city this season.`).join("\n\n");
  const page = `Home\n\n${filler("Opening")}\n\nGold price today is 7,250 rupees per gram in Chennai.\n\n${filler("Middle")}\n\nThe gold price rose 2% this week.\n\n${filler("End")}`;
  const out = relevantPassages(page, "gold price today", 700);
  assert.ok(out.length <= 700);
  assert.match(out, /7,250 rupees/);
  assert.match(out, /rose 2%/);
  assert.ok(out.indexOf("7,250") < out.indexOf("rose 2%"), "page order kept");
  assert.doesNotMatch(out, /^Home/);
});

test("a short page is kept whole, and a page with no match keeps its start", () => {
  assert.equal(relevantPassages("Short page.", "anything", 3000), "Short page.");
  const long = "Lorem ipsum dolor sit amet. ".repeat(300);
  assert.equal(relevantPassages(long, "quantum physics", 500), long.slice(0, 500).trim());
});
