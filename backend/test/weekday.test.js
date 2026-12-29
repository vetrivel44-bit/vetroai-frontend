const test = require("node:test");
const assert = require("node:assert/strict");
const { weekdayNote, datesIn } = require("../src/services/clockService");

test("the weekday of a written date is computed, not guessed", () => {
  assert.match(weekdayNote("What day of the week was 15 August 1947?"), /15 August 1947 was\/is a Friday/);
  assert.match(weekdayNote("which day was August 15, 1947"), /Friday/);
  assert.match(weekdayNote("what weekday was 26th of January 1950"), /Thursday/);
  assert.match(weekdayNote("what day is 2000-01-01"), /Saturday/);
});

test("no note without a weekday question or a real date", () => {
  assert.equal(weekdayNote("Tell me about 15 August 1947"), "");
  assert.equal(weekdayNote("what day was 31 February 2020"), "");
  assert.equal(weekdayNote("what day is it"), "");
  assert.equal(datesIn("on 3 May 2021 and May 3, 2021").length, 1);
});
