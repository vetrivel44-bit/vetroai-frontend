import test from "node:test";
import assert from "node:assert/strict";
import { askFor, factAsked, madeUp, saidBy, wasSaid } from "../src/lib/personFacts.js";

const type = (item, text) => ({ action: "type", id: 1, item, text });
const goal = "book special entry darshan at Tirupati, my name is Asha Kumar, age 28";

test("the temple's town is never given as the person's native place", () => {
  const said = saidBy({ goal });
  for (const label of ["Native place", "Native Place *", "Your city", "Address", "Permanent address", "Place of birth"]) assert.match(madeUp(type(label, "Tirupati"), { said }), /NOT filled in/, label);
  assert.match(madeUp({ action: "select", id: 1, item: "District", option: "Tirupati" }, { said, items: [{ name: "Pilgrim name" }] }), /NOT filled in/);
  // A plain list of cities on a search page is not about the person.
  assert.equal(madeUp({ action: "select", id: 1, item: "City", option: "Tirupati" }, { said, items: [{ name: "Search" }] }), "");
  assert.equal(madeUp(type("Temple name", "Tirupati"), { said }), "");
  assert.equal(madeUp(type("From", "Chennai"), { said }), "");
});

test("a place they did say is used: in the goal, a memory, or an answer", () => {
  assert.equal(madeUp(type("Native place", "Salem"), { said: saidBy({ goal: `${goal}, my native place is Salem` }) }), "");
  assert.equal(madeUp(type("Native place", "Salem"), { said: saidBy({ goal, memories: ["Hometown is Salem"] }) }), "");
  assert.equal(madeUp(type("Native place", "Salem"), { said: saidBy({ goal: `${goal}\n(They have since said: "Salem, 9876500000". Carry on from where it stopped.)` }) }), "");
  assert.equal(madeUp(type("Address", "12 Gandhi Street, Tambaram"), { said: saidBy({ goal, memories: ["Lives in 12 Gandhi Street Tambaram Chennai"] }) }), "");
  assert.equal(madeUp({ action: "select", id: 1, item: "Your state", option: "Tamil Nadu" }, { said: saidBy({ goal, memories: ["Lives in Tambaram"] }) }), "", "follows from the city");
  // Living somewhere is not being from there, and wanting to go isn't either.
  assert.notEqual(madeUp(type("Native place", "Chennai"), { said: saidBy({ goal, memories: ["Lives in Chennai"] }) }), "");
  assert.notEqual(madeUp(type("Native place", "Tirupati"), { said: saidBy({ goal, memories: ["Wants to visit Tirupati"] }) }), "");
  assert.notEqual(madeUp(type("Native place", "Chennai"), { said: saidBy({ goal: "book a bus from Chennai to Tirupati" }) }), "");
});

test("no other detail is made up, on any site", () => {
  const said = saidBy({ goal });
  for (const [label, text] of [["Mobile number", "9999999999"], ["Email", "asha@example.com"], ["Father's name", "Ramesh"], ["Gothram", "Kashyapa"], ["Nakshatram", "Rohini"], ["Aadhaar number", "123412341234"], ["Date of birth", "1998-01-01"], ["Age", "30"], ["Passenger name", "Priya"], ["Occupation", "Engineer"], ["Pincode", "517501"]]) assert.notEqual(madeUp(type(label, text), { said }), "", label);
  for (const [label, text] of [["Pilgrim name", "Asha Kumar"], ["First name", "Asha"], ["Age", "28"], ["Number of persons", "1"], ["Search", "darshan"], ["Coupon code", "ABC"]]) assert.equal(madeUp(type(label, text), { said }), "", label);
});

test("what they said is recognised in the form's own way of writing it", () => {
  const said = saidBy({ goal: "apply for a passport, I am Asha, born 1 May 2005 in Salem, phone +91 98765 00000, asha@mail.example, Aadhaar 1234 5678 9012, passport number Z1234567" });
  for (const [kind, value] of [["birthdate", "2005-05-01"], ["birthdate", "01/05/2005"], ["age", "21"], ["phone", "9876500000"], ["email", "Asha@mail.example"], ["id", "123456789012"], ["id", "Z1234567"], ["birthplace", "Salem"], ["name", "ASHA"]]) assert.equal(wasSaid(kind, value, said), true, value);
  assert.equal(wasSaid("birthdate", "1999-05-01", said), false);
  assert.equal(wasSaid("phone", "9876511111", said), false);
});

test("gender: from the name on a bus seat, never on an official form", () => {
  const click = { action: "click", id: 5, item: "Female" };
  assert.equal(madeUp(click, { said: saidBy({ goal }) }), "");
  assert.match(madeUp(click, { said: saidBy({ goal }), mayGuessGender: false }), /"gender" was NOT/);
  assert.equal(madeUp(click, { said: saidBy({ goal: `${goal}, female` }), mayGuessGender: false }), "");
  assert.notEqual(madeUp({ action: "click", item: "Male" }, { said: saidBy({ goal: `${goal}, female` }), mayGuessGender: false }), "");
  assert.equal(askFor(click), "your gender");
  assert.equal(askFor(type("Native Place *", "x")), "your native place");
});

test("a task written in another script isn't held up, but the temple's town still isn't theirs", () => {
  const said = saidBy({ goal: "Tirupati தரிசனம் புக் பண்ணு, என் பெயர் ஆஷா" });
  assert.equal(madeUp(type("Pilgrim name", "Asha"), { said }), "");
  assert.notEqual(madeUp(type("Native place", "Tirupati"), { said }), "");
});

test("fields are read by their label", () => {
  for (const [label, kind] of [["Username", ""], ["Card number", ""], ["Name on card", ""], ["Full Name", "name"], ["Hotel name", ""], ["DOB (DD/MM/YYYY)", "birthdate"], ["WhatsApp number", "phone"], ["Message", ""], ["Boarding point", ""]]) assert.equal(factAsked(label), kind, label);
});
