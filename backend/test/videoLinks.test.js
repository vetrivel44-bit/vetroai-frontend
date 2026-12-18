const test = require("node:test");
const assert = require("node:assert/strict");
const { asksForVideoLinks, videoSearchQuery } = require("../src/services/videoLinks");

test("asks for a video link", () => {
  assert.equal(asksForVideoLinks("give me yt video link so i can learn all the questions it should be in tamil"), true);
  assert.equal(asksForVideoLinks("suggest a youtube tutorial for react"), true);
  assert.equal(asksForVideoLinks("வீடியோ லிங்க் கொடு"), true);
});

test("other messages are not video asks", () => {
  assert.equal(asksForVideoLinks("explain this image"), false);
  assert.equal(asksForVideoLinks("what is a video codec"), false);
  assert.equal(asksForVideoLinks(""), false);
});

test("the search names the topic, the language and youtube", () => {
  const q = videoSearchQuery("TNPSC Group 4 general knowledge questions", "give me yt link in tamil");
  assert.match(q, /TNPSC/);
  assert.match(q, /tamil/);
  assert.match(q, /youtube/);
});
