import test from "node:test";
import assert from "node:assert/strict";

import { buildImageEditPrompt, editImageWithReference, isImageEditRequest } from "../src/utils/imageEditing.js";

test("attached-image edit intent excludes ordinary image questions", () => {
  assert.equal(isImageEditRequest("add a girl next to me"), true);
  assert.equal(isImageEditRequest("change only the background to a beach"), true);
  assert.equal(isImageEditRequest("what is in this image?"), false);
  assert.equal(isImageEditRequest("describe this"), false);
});

test("the edit prompt preserves the source person and only the requested change", () => {
  const prompt = buildImageEditPrompt("add a girl next to me");
  assert.match(prompt, /Preserve the original person's identity/);
  assert.match(prompt, /Modify only the requested region/);
  assert.match(prompt, /add a girl next to me/);
});

test("reference images are sent together to the image editor", async (t) => {
  const originalReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsDataURL(file) {
      this.result = `data:${file.type};base64,${file.data}`;
      this.onload();
    }
  };
  t.after(() => { globalThis.FileReader = originalReader; });
  const calls = [];
  const result = await editImageWithReference("add a girl next to me", [
    { type: "image/png", data: "first" },
    { type: "image/jpeg", data: "second" },
  ], {
    puter: { ai: { txt2img: async (...args) => {
      calls.push(args);
      return { src: "data:image/png;base64,edited" };
    } } },
  });
  assert.equal(result, "data:image/png;base64,edited");
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].model, "gpt-image-2");
  assert.deepEqual(calls[0][1].input_images, [
    "data:image/png;base64,first",
    "data:image/jpeg;base64,second",
  ]);
  assert.equal(calls[0][1].input_image_mime_type, "image/png");
  assert.match(calls[0][0], /Preserve the original person's identity/);
});
