import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { providerForTurn, effortForTurn, readsAttachedDocument, DOCUMENT_PROVIDER, SKETCH_PROVIDER, READ_PROVIDER } from "../src/lib/turnRouting.js";

test("on Auto, a PDF or Word document is answered by Claude", () => {
  assert.equal(providerForTurn({ selected: "Auto", documentTurn: true }), "Claude Haiku 5.5");
  assert.equal(DOCUMENT_PROVIDER, "Claude Haiku 5.5");
});

test("a scanned paper (pictures) stays on Auto, which picks a model that can see", () => {
  assert.equal(providerForTurn({ selected: "Auto", documentTurn: true, hasImages: true }), "Auto");
});

test("a model the user picked always answers, document or not", () => {
  assert.equal(providerForTurn({ selected: "GPT-5.6 Sol", documentTurn: true }), "GPT-5.6 Sol");
  assert.equal(providerForTurn({ selected: "Claude Fable 5", documentTurn: true, sketch: true }), "Claude Fable 5");
});

test("a sketch on Auto still goes to Sarvam; an ordinary turn stays on Auto", () => {
  assert.equal(providerForTurn({ selected: "Auto", sketch: true }), SKETCH_PROVIDER);
  assert.equal(providerForTurn({ selected: "Auto" }), "Auto");
});

test("reading an attached document on Auto uses Gemini 2.5 Flash Lite", () => {
  assert.equal(READ_PROVIDER, "Gemini 2.5 Flash Lite");
  assert.equal(providerForTurn({ selected: "Auto", readingDocument: true }), "Gemini 2.5 Flash Lite");
  assert.equal(providerForTurn({ selected: "Auto", readingDocument: true, hasImages: true }), "Gemini 2.5 Flash Lite");
  assert.equal(providerForTurn({ selected: "GPT-5.6 Sol", readingDocument: true }), "GPT-5.6 Sol");
  assert.equal(providerForTurn({ selected: "Auto", documentTurn: true, readingDocument: true }), "Claude Haiku 5.5");
  assert.equal(providerForTurn({ selected: "Auto", documentTurn: true, hasImages: true, readingDocument: true }), "Auto");
});

test("a follow-up about the attached order is the document; a new question is not", () => {
  const history = [
    { role: "user", content: "see this", files: [{ name: "senthur mur.txt", text: "Appeal order" }] },
    { role: "assistant", content: "I read the first pages." },
    { role: "user", content: "did they win the case?" },
  ];
  assert.equal(readsAttachedDocument({ history, query: "did they win the case?" }), true);
  assert.equal(readsAttachedDocument({ history, query: "what are they saying in simple terms" }), true);
  assert.equal(readsAttachedDocument({
    history: history.slice(0, 2),
    query: "capital of france",
  }), false);
  assert.equal(readsAttachedDocument({
    files: [{ name: "senthur mur.txt", type: "text/plain" }],
    query: "what does it say",
  }), true);
  assert.equal(readsAttachedDocument({
    files: [{ name: "photo.jpg", type: "image/jpeg" }],
    query: "what is this",
  }), false);
  assert.equal(readsAttachedDocument({
    files: [{ name: "order.pdf", type: "text/plain" }],
    query: "answer these as a pdf",
    documentTurn: true,
  }), false);
});

test("the document model is one the app sends to the server as an AI Router model", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /const HAIKU_55_PROVIDER = "Claude Haiku 5\.5";/);
  assert.match(app, /const DOC_READ_PROVIDER = "Gemini 2\.5 Flash Lite";/);
  assert.match(app, /AIROUTER_PROVIDERS = new Set\(\[[^\]]*HAIKU_55_PROVIDER/);
  assert.match(app, /AIROUTER_PROVIDERS = new Set\(\[[^\]]*DOC_READ_PROVIDER/);
});

// "AI Router didn't answer" happened with a file attached and Low effort: Low
// says "keep it short, 1 to 4 sentences" and gives a thinking model a small
// budget, which is wrong for a whole question paper.

test("a document request never runs at Low effort; a real job doesn't either", () => {
  assert.equal(effortForTurn({ selected: "quick", documentTurn: true }), "balanced");
  assert.equal(effortForTurn({ selected: undefined, documentTurn: true }), "balanced");
  assert.equal(effortForTurn({ selected: "quick", query: "write a python function to sort a list" }), "balanced");
  assert.equal(effortForTurn({ selected: "quick", query: "write it in short" }), "quick", "a short job stays short");
  assert.equal(effortForTurn({ selected: "deep", documentTurn: true }), "deep", "a higher choice is kept");
  assert.equal(effortForTurn({ selected: "max", documentTurn: true }), "max");
  assert.equal(effortForTurn({ selected: "quick" }), "quick", "an ordinary Low turn stays Low");
  assert.equal(effortForTurn({ selected: "balanced", voice: true, documentTurn: true }), "quick", "voice stays Low");
});
