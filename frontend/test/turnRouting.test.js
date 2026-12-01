import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { providerForTurn, effortForTurn, DOCUMENT_PROVIDER, SKETCH_PROVIDER } from "../src/lib/turnRouting.js";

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

test("the document model is one the app sends to the server as an AI Router model", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /const HAIKU_55_PROVIDER = "Claude Haiku 5\.5";/);
  assert.match(app, /AIROUTER_PROVIDERS = new Set\(\[[^\]]*HAIKU_55_PROVIDER/);
});

// "AI Router didn't answer" happened with a file attached and Low effort: Low
// says "keep it short, 1 to 4 sentences" and gives a thinking model a small
// budget, which is wrong for a whole question paper.

test("a document request never runs at Low effort; other turns keep the effort picked", () => {
  assert.equal(effortForTurn({ selected: "quick", documentTurn: true }), "balanced");
  assert.equal(effortForTurn({ selected: undefined, documentTurn: true }), "balanced");
  assert.equal(effortForTurn({ selected: "deep", documentTurn: true }), "deep", "a higher choice is kept");
  assert.equal(effortForTurn({ selected: "max", documentTurn: true }), "max");
  assert.equal(effortForTurn({ selected: "quick" }), "quick", "an ordinary Low turn stays Low");
  assert.equal(effortForTurn({ selected: "balanced", voice: true, documentTurn: true }), "quick", "voice stays Low");
});
