import test from "node:test";
import assert from "node:assert/strict";
import { isBookingJob, seatOf, seatsAsked, wrongSeat } from "../src/lib/exactBooking.js";

test("the seats they named are read; numbers that mean something else aren't", () => {
  for (const [goal, seats] of [
    ["book 2 movie tickets, seats F7 and F8", ["F7", "F8"]], ["book seat no 12 in the bus to Salem", ["12"]], ["book seat number L5", ["L5"]], ["seats A1, A2 & A3 please", ["A1", "A2", "A3"]], ["book seat 14A on the flight", ["14A"]],
    ["book 2 seats for the 7 pm show", []], ["book seats for 4 people", []], ["book 3 seats 7 pm", []], ["book seats 2 tickets", []], ["book a window seat", []], ["book a bus for 2 January", []],
  ]) assert.deepEqual(seatsAsked(goal), seats, goal);
});

test("another seat is never chosen in place of theirs", () => {
  const goal = "book 2 movie tickets, seats F7 and F8";
  const click = (item) => ({ action: "click", id: 1, item });
  for (const s of ["F7", "Seat F8, ₹190", "F-7"]) assert.equal(wrongSeat(click(s), goal), "", s);
  for (const s of ["F9", "Seat E7 available", "G7 ₹190"]) assert.match(wrongSeat(click(s), goal), /NOT chosen: they asked for F7 and F8/, s);
  for (const s of ["12", "Continue", "7:00 PM", "Sat 2 Jan", "Select 2 seats"]) assert.equal(wrongSeat(click(s), goal), "", s);
  assert.equal(wrongSeat(click("F9"), "book 2 movie tickets"), "", "none named: any will do");
  assert.equal(seatOf("Seat no. 12 (Lower)"), "12");
});

test("which jobs are bookings", () => {
  for (const g of ["book abhishekam at Palani temple", "buy two movie tickets", "reserve a table for 4"]) assert.equal(isBookingJob(g), true, g);
  for (const g of ["how do I book a ticket?", "open calculator", "what movies can I book today"]) assert.equal(isBookingJob(g), false, g);
});
