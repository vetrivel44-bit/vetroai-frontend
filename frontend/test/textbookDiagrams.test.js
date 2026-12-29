import test from "node:test";
import assert from "node:assert/strict";
import { textbookFor } from "../src/lib/textbookDiagrams.js";

test("a brain sketch is replaced by the brain diagram, even from its labels", () => {
  assert.equal(textbookFor("Brain"), "brain");
  assert.equal(textbookFor("Temporal Lobe Cerebellum Brainstem Occipital Lobe"), "brain");
  assert.equal(textbookFor("brainstorm a logo"), "");
});

test("the other textbook subjects are recognised and a house is not", () => {
  assert.equal(textbookFor("Human heart"), "heart");
  assert.equal(textbookFor("Right atrium Left ventricle"), "heart");
  assert.equal(textbookFor("Eye Cornea Lens Retina"), "eye");
  assert.equal(textbookFor("Neuron axon dendrites"), "neuron");
  assert.equal(textbookFor("Plant cell Chloroplast Vacuole"), "cell");
  assert.equal(textbookFor("Flower petal stamen"), "flower");
  assert.equal(textbookFor("a house with a door"), "");
});
