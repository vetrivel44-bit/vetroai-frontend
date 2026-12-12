const test = require("node:test");
const assert = require("node:assert/strict");
const { attachImages } = require("../src/controllers/chatController");

const photo = (bytes = 10) => ({ mimetype: "image/jpeg", buffer: Buffer.alloc(bytes, 1) });

test("all 10 attached photos reach the model, numbered in order", () => {
  const msg = attachImages({ role: "user", content: "make a quiz" }, Array.from({ length: 10 }, () => photo()), "chat");
  assert.equal(msg.images.length, 10);
  assert.match(msg.content, /10 IMAGES ARE ATTACHED/);
  assert.match(msg.content, /Image 1 to Image 10/);
  assert.doesNotMatch(msg.content, /ONLY THE FIRST/);
});

test("one photo gets no extra note", () => {
  const msg = attachImages({ role: "user", content: "what is this" }, [photo()], "chat");
  assert.equal(msg.images.length, 1);
  assert.equal(msg.content, "what is this");
});

test("a photo too big for the model is left out and said, not a failed reply", () => {
  const msg = attachImages({ role: "user", content: "read these" }, [photo(), photo(4 * 1024 * 1024)], "chat");
  assert.equal(msg.images.length, 1);
  assert.match(msg.content, /1 ATTACHED IMAGE WAS TOO LARGE/);
});

test("more than 10: the rest are named as not sent; screen control keeps one", () => {
  const msg = attachImages({ role: "user", content: "x" }, Array.from({ length: 12 }, () => photo()), "chat");
  assert.equal(msg.images.length, 10);
  assert.match(msg.content, /ONLY THE FIRST 10 OF 12/);
  assert.equal(attachImages({ role: "user", content: "x" }, [photo(), photo()], "computer_use").images.length, 1);
});
