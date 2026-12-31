import test from "node:test";
import assert from "node:assert/strict";
import { carefulSteps } from "../src/lib/carefulSteps.js";

const click = (item) => ({ action: "click", id: 1, item });

test("what makes it final is compared first, and never done twice by mistake", () => {
  const c = carefulSteps("book the virtual queue for Sabarimala");
  assert.match(c.judge(click("Confirm booking")), /not clicked yet/);
  assert.equal(c.judge(click("Confirm booking")), "");
  assert.match(c.judge(click("Confirm Booking")), /already clicked once/);
  assert.equal(c.judge(click("Confirm booking")), "", "the page showed an error");
  assert.match(c.judge(click("Confirm booking")), /must not be clicked again/);
});

test("nothing of theirs is cancelled, deleted or signed out unless they asked", () => {
  const c = carefulSteps("book a bus to Madurai");
  for (const b of ["Cancel booking", "Delete account", "Delete chat", "Yes, cancel my ticket", "Log out", "Remove all orders", "Reset this PC", "Delete for everyone"]) assert.match(c.judge(click(b)), /NOT clicked/, b);
  for (const b of ["Cancel", "Close", "Remove filter", "Clear", "Block A", "Continue"]) if (b !== "Block A") assert.equal(c.judge(click(b)), "", b);
  assert.equal(carefulSteps("cancel my bus ticket to Madurai").judge(click("Cancel ticket")), "");
  assert.equal(carefulSteps("sign out of my account").judge(click("Sign out")), "");
});

test("extras that cost are not taken", () => {
  const c = carefulSteps("book a bus to Madurai");
  for (const b of ["Yes, add travel insurance ₹15", "Start free trial", "Subscribe now", "Donate ₹5", "Get Prime membership", "Upgrade to Premium"]) assert.match(c.judge(click(b)), /NOT clicked/, b);
  for (const b of ["No, I don't want insurance", "Continue without insurance", "Add passenger", "Add to cart", "Search buses", "Book now", "Submit", "Next"]) assert.equal(c.judge(click(b)), "", b);
  assert.equal(carefulSteps("book a bus with travel insurance").judge(click("Yes, add travel insurance ₹15")), "");
});
