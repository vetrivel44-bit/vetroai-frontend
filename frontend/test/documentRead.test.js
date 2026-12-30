import test from "node:test";
import assert from "node:assert/strict";

import { textIsUseful, pageDrawScale, pageWords, readScannedPages, fitDocument, DOC_READ_RULE } from "../src/lib/documentRead.js";

test("a normal page is drawn at 1.6, a phone scan is shrunk to the long-side cap", () => {
  assert.equal(pageDrawScale(612, 792), 1.6);
  assert.ok(Math.abs(pageDrawScale(2480, 3508) - 1400 / 3508) < 1e-9);
  assert.ok(pageDrawScale(2480, 3508) < 1);
});

test("a caption on a multi-megabyte file is not the document; a real page is", () => {
  assert.equal(textIsUseful("Page 1 of 9\nPage 2 of 9", { pages: 9, bytes: 10 * 1024 * 1024 }), false);
  assert.equal(textIsUseful("short", { pages: 1, bytes: 1000 }), false);
  assert.equal(textIsUseful("The meeting is on Tuesday at the town hall and everyone should bring the signed form.", { pages: 1, bytes: 20_000 }), true);
  assert.equal(textIsUseful("[Page 1]\nonly a number\n1", { pages: 1, bytes: 100 }), false);
});

test("a page keeps the original writing and adds a translation only when it differs", () => {
  assert.equal(pageWords({ text: "வணக்கம் நண்பா", translation: "Hello friend", targetName: "English" }), "வணக்கம் நண்பா\n\n(English)\nHello friend");
  assert.equal(pageWords({ text: "Hello there friend", translation: "Hello there friend" }), "Hello there friend");
  assert.equal(pageWords({ text: "x", translation: "" }), "");
});

test("two failures stop the middle pages, but the last page is still read", async () => {
  const seen = [];
  const read = await readScannedPages(4, async (index) => {
    seen.push(index);
    if (index === 0) return { text: "The first page explains the rent and the deposit in full." };
    if (index === 3) return { text: "The appeal is allowed. The traders won." };
    throw new Error("no");
  }, { concurrency: 1 });
  assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.match(read.text, /\[Page 1\]\nThe first page explains/);
  assert.match(read.text, /\[Page 4\]\nThe appeal is allowed/);
  assert.equal(read.failures, 2);
  assert.match(DOC_READ_RULE, /Do not ask them to paste/);
  assert.match(DOC_READ_RULE, /any language they ask for/);
  assert.match(DOC_READ_RULE, /plain everyday words/);
  assert.match(DOC_READ_RULE, /state the decision in the first sentence/);
  assert.match(DOC_READ_RULE, /Do not replace the document with a web search/);
});

test("a long document keeps its ending, where an order's decision is", () => {
  const start = "START ".repeat(2000);
  const end = "THE APPEAL IS ALLOWED. The traders won.";
  const fitted = fitDocument(`${start}${end}`, 4000);
  assert.ok(fitted.length <= 4000);
  assert.match(fitted, /^START /);
  assert.match(fitted, /THE APPEAL IS ALLOWED\. The traders won\.$/);
  assert.match(fitted, /middle of the document was left out/);
  assert.equal(fitDocument("short text"), "short text");
});
