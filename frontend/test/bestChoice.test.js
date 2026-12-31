import test from "node:test";
import assert from "node:assert/strict";
import { choiceKind, reviewCheck, reviewInstructions, seatInstructions } from "../src/lib/bestChoice.js";

test("knows what is being chosen", () => {
  for (const [goal, kind] of [
    ["book a bus from Chennai to Madurai tomorrow night", "bus"], ["bus ticket to Salem", "bus"],
    ["book a train to Coimbatore on Friday", "train"], ["find the cheapest flight to Delhi", "flight"],
    ["book 2 tickets for Kadal Raja movie", "movie"], ["book a hotel in Ooty under 3000", "hotel"],
    ["buy a bluetooth speaker under 2000 on Amazon", "shop"], ["order running shoes size 9", "shop"], ["add a rice cooker to my cart on flipkart", "shop"],
    ["order biryani from swiggy", "food"],
    ["what is the best bus to Madurai", ""], ["book darshan at Tirupati", ""], ["open notepad", ""], ["track my amazon order", ""], ["apply for a passport", ""],
  ]) assert.equal(choiceKind(goal), kind, goal);
});

test("nothing is taken before its reviews were looked at", () => {
  const click = (item, reviewed) => ({ action: "click", id: 3, item, ...(reviewed ? { reviewed } : {}) });
  const bus = reviewCheck("book a bus to Madurai");
  assert.match(bus(click("View seats")), /reviews/);
  assert.equal(bus(click("View seats", "4.5 from 812: on time, clean")), "");
  assert.equal(bus(click("Search buses")), "");
  assert.match(bus(click("Select seats", "2.9 from 340: late, dirty")), /poor rating/);
  assert.equal(bus(click("Select seats", "2.9 from 340: late, dirty")), "", "nothing better: allowed the second time");
  const alone = reviewCheck("book a bus to Madurai");
  assert.match(alone(click("View seats", "4.6 from 2310 ratings; no review text shown on the list")), /only the rating/);
  assert.equal(alone(click("View seats", "4.6 from 2310")), "", "asked for once");
  const shop = reviewCheck("buy a kettle on amazon");
  assert.match(shop(click("Add to Cart")), /product/);
  assert.match(shop(click("Buy Now")), /product/);
  assert.equal(shop(click("Add to Cart")), "", "a page without reviews doesn't stop the job");
  for (const good of ["none shown", "4.3 from 5,120: works well", "8.6/10 from 200: clean, quiet", "1,204 ratings, 4.2 stars: boils fast, sturdy", "92% positive, fast delivery"]) assert.equal(reviewCheck("buy a kettle on amazon")(click("Add to Cart", good)), "", good);
  assert.equal(reviewCheck("book darshan at Tirupati")(click("Book now")), "");
});

test("each journey gets its own rules for a comfortable seat", () => {
  assert.match(seatInstructions("book a bus to Madurai"), /LOWER berth in the MIDDLE of the bus/);
  assert.match(seatInstructions("book a train to Salem"), /LOWER berth, in the middle of the coach/);
  assert.match(seatInstructions("book a flight to Delhi"), /over or just before the wings/);
  assert.match(seatInstructions("book movie tickets"), /two thirds of the way back/);
  assert.match(seatInstructions("book a bus to Madurai"), /Seats they named/);
  assert.equal(seatInstructions("buy a kettle on amazon"), "");
  assert.match(reviewInstructions("buy a kettle on amazon"), /who sells it/);
  assert.equal(reviewInstructions("book a train to Salem"), "");
});
