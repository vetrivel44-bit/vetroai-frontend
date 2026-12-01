import test from "node:test";
import assert from "node:assert/strict";

import { lengthWish, lengthInstruction } from "../src/lib/answerLength.js";

const level = (text) => lengthWish(text)?.level ?? null;

test("short, medium and long asks are told apart", () => {
  for (const t of ["explain photosynthesis in short", "keep it short", "the content should be short", "briefly explain TCP", "give a concise answer", "tl;dr of this", "don't make it too long", "short and simple please"]) {
    assert.equal(level(t), "short", t);
  }
  for (const t of ["medium length answer on DNA", "keep it medium", "the answers should be medium", "not too long, not too short", "a moderate level of detail", "reasonable length please"]) {
    assert.equal(level(t), "medium", t);
  }
  for (const t of ["explain in detail", "give a detailed answer", "write an in-depth report", "elaborate on the causes", "make it long", "explain fully with examples", "comprehensive notes on thermodynamics"]) {
    assert.equal(level(t), "long", t);
  }
});

test("a question without a length wish gets none", () => {
  for (const t of ["what is a short circuit?", "explain photosynthesis", "1. Define stress. (2 marks)\n2. Derive the equation (10 marks)", "write short notes on soil types", "answer all these questions in pdf"]) {
    assert.equal(lengthWish(t), null, t);
  }
});

test("an exact amount is kept, and sets the level", () => {
  assert.deepEqual(lengthWish("explain inflation in 200 words"), { count: "200", unit: "words", level: "medium" });
  assert.deepEqual(lengthWish("summarise in 3 lines"), { count: "3", unit: "lines", level: "short" });
  assert.deepEqual(lengthWish("notes within 2 pages"), { count: "2", unit: "pages", level: "medium" });
  assert.deepEqual(lengthWish("give 10 points on AI"), { count: "10", unit: "points", level: "medium" });
  assert.equal(lengthWish("an essay of 1000 words").level, "long");
  assert.equal(lengthWish("100-150 words please").count, "100–150");
});

test("the instruction says how long, and a document still answers every question", () => {
  const chat = lengthInstruction({ level: "short" });
  assert.match(chat, /ANSWER LENGTH/);
  assert.match(chat, /40 to 120 words/);
  const doc = lengthInstruction({ level: "short" }, { document: true });
  assert.match(doc, /SHORT DOCUMENT/);
  assert.match(doc, /never drop a question/);
  assert.match(lengthInstruction({ level: "medium" }), /200 to 400 words/);
  assert.match(lengthInstruction({ level: "long", count: "1000", unit: "words" }), /1000 words.*within about 10%/);
  assert.equal(lengthInstruction(null), "");
});
