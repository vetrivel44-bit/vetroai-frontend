const test = require("node:test");
const assert = require("node:assert/strict");
const { unsupportedFigures, dropUnsupported, correctFigures } = require("../src/services/answerCheck");
const { judgeSource } = require("../src/services/sourceTrust");

test("a figure the pages do not contain is flagged and not left standing", async () => {
  const evidence = "The policy rate is 6.00% as of 4 Dec 2026.";
  const answer = "The policy rate is 6.50% as of 8 Dec 2026.";
  const notes = unsupportedFigures(answer, evidence);
  assert.ok(notes.some((n) => n.includes("6.50%")));
  assert.ok(notes.some((n) => n.includes("8 Dec 2026")));
  const dropped = dropUnsupported(answer, notes);
  assert.match(dropped, /not stated in the sources/);
  assert.doesNotMatch(dropped, /6\.50%/);
  const corrected = await correctFigures({
    question: "What is the policy rate?",
    answer,
    evidence,
    ask: async () => { throw new Error("checker unavailable"); },
  });
  assert.match(corrected.text, /not stated in the sources/);
  assert.equal(unsupportedFigures(corrected.text, evidence).some((n) => n.includes("6.50%")), false);
});

test("an official page outranks a blog that is only a little closer", () => {
  const official = judgeSource({ url: "https://www.rbi.org.in/rate" });
  const blog = judgeSource({ url: "https://someone.blogspot.com/rate" });
  assert.equal(official.tier, "trusted");
  assert.equal(blog.tier, "weak");
  assert.ok(official.boost > 0.2);
  assert.ok(blog.boost < -0.3);
});
