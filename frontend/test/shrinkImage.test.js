import test from "node:test";
import assert from "node:assert/strict";
import { fitWithin, shrinkImage } from "../src/lib/shrinkImage.js";

test("a big photo is drawn at most 2000px on its longest side, keeping its shape", () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 2000, height: 1500 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 1500, height: 2000 });
  assert.deepEqual(fitWithin(1200, 900), { width: 1200, height: 900 });
});

test("files that aren't photos are sent as they are", async () => {
  const pdf = new Blob(["%PDF"], { type: "application/pdf" });
  assert.equal(await shrinkImage(pdf), pdf);
  assert.equal(await shrinkImage("x"), "x");
});
