import test from "node:test";
import assert from "node:assert/strict";
import { exactWords, isConversation, sendsMessage, waitForReply, whatsAppJob, whatsAppNote, whatsAppSteps, whoIsIt } from "../src/lib/whatsAppChat.js";
import { situationNotes } from "../src/lib/screenAgent.js";
import { wantsScreenControl } from "../src/lib/screenIntent.js";

const who = (goal) => whoIsIt(goal, whatsAppJob(goal)?.contact).kind;

test("the person and what to say are found however it is asked", () => {
  const jobs = [
    ["send a message to ravi on whatsapp", "ravi", ""],
    ["send a message to my teacher on whatsapp asking if there is class tomorrow", "teacher", "asking if there is class tomorrow"],
    ["message my teacher Priya on whatsapp that i cant come tmrw", "Priya", "i cant come tmrw"],
    ["ask Ramesh Sir on whatsapp whether the exam is postponed", "Ramesh Sir", "whether the exam is postponed"],
    ["chat with my friend Ravi on whatsapp about the trip", "Ravi", "about the trip"],
    ["talk to amma on whatsapp and keep the conversation going", "amma", ""],
    ["search ravi on whatsapp and talk to him", "ravi", ""],
    ["reply to ravi's message on whatsapp", "ravi", ""],
    ["text HDFC Bank Support on whatsapp about my card", "HDFC Bank Support", "about my card"],
  ];
  for (const [goal, contact, message] of jobs) assert.deepEqual(whatsAppJob(goal), { contact, message }, goal);
});

test("who it is: what they said first, then the saved name", () => {
  assert.equal(who("message my teacher Priya on whatsapp that i cant come"), "respect");
  assert.equal(who("ask Ramesh Sir on whatsapp whether there is class"), "respect");
  assert.equal(who("text HDFC Bank Support on whatsapp about my card"), "respect");
  assert.equal(who("send good morning to my friend Ravi Sir on whatsapp"), "friend");
  assert.equal(who("send hi to machi on whatsapp"), "friend");
  assert.equal(who("send hi to mom on whatsapp"), "family");
  assert.equal(who("send hi to ravi on whatsapp"), "");
  // The teacher is in the message, not the one written to.
  assert.equal(who("send a message to ravi on whatsapp saying my teacher is ill"), "");
});

test("words in quotes or asked for exactly are sent untouched, all others wait until the chat is read", () => {
  assert.equal(exactWords('send "I\'ll be there at 5!" to ravi on whatsapp'), "I'll be there at 5!");
  assert.equal(exactWords("send exactly I'll be late to mom on whatsapp"), "I'll be late");
  assert.equal(exactWords("search ravi on whatsapp and send I'll be late exactly as it is"), "I'll be late");
  assert.equal(exactWords("message my teacher on whatsapp that i cant come"), "");
  const typed = (goal) => whatsAppSteps(whatsAppJob(goal), exactWords(goal)).filter((s) => s.action === "type").map((s) => s.text);
  assert.deepEqual(typed("send hi to mom on whatsapp"), ["mom"]);
  assert.deepEqual(typed('send "hi!" to mom on whatsapp'), ["mom", "hi!"]);
  assert.doesNotMatch(whatsAppNote('send "hi!" to mom on whatsapp'), /HOW TO WORD IT/);
});

test("the note says how to talk to this person, and never like a letter", () => {
  const teacher = whatsAppNote("message my teacher Priya on whatsapp that i cant come tmrw");
  assert.match(teacher, /own words say this is someone to be respectful with/);
  assert.match(teacher, /Never "Dear Sir\/Madam"/);
  assert.match(teacher, /"i cant come tmrw"/);
  assert.match(teacher, /exact words you sent/);
  assert.match(whatsAppNote("send hi to machi on whatsapp"), /saved name "machi" suggests this is a friend/);
  assert.match(whatsAppNote("send hi to ravi on whatsapp"), /go by the chat/);
  assert.equal(whatsAppNote("open whatsapp"), "");
  assert.equal(whatsAppNote("play believer on youtube"), "");
});

test("a conversation goes on, one message does not", () => {
  for (const goal of ["chat with ravi on whatsapp", "open whatsapp and chat with ravi", "talk to amma on whatsapp and keep the conversation going"]) {
    assert.equal(isConversation(goal), true, goal);
    assert.equal(situationNotes(goal).length, 1, goal);
  }
  for (const goal of ["send hi to mom on whatsapp", "open the chat with ravi on whatsapp and send hi", "reply to ravi on whatsapp"]) assert.equal(isConversation(goal), false, goal);
});

test("asks like these go to the screen, questions about WhatsApp don't", () => {
  for (const ask of ["chat with ravi on whatsapp", "open whatsapp and reply to Ramesh Sir", "wish priya a happy birthday on whatsapp", "ask my teacher on whatsapp if there is class"]) assert.equal(wantsScreenControl(ask), true, ask);
  for (const ask of ["tell me about whatsapp", "how to chat with someone on whatsapp", "tell me how to back up my chats on whatsapp"]) assert.equal(wantsScreenControl(ask), false, ask);
});

test("a message counts as sent only when typed and entered, not the name in search", () => {
  const enter = { action: "key", key: "ENTER" };
  assert.equal(sendsMessage([{ action: "type", text: "hey!", enter: true }], "ravi"), true);
  assert.equal(sendsMessage([{ action: "type", text: "hey!" }, enter], "ravi"), true);
  assert.equal(sendsMessage([enter], "ravi", { action: "type", text: "hey!" }), true);
  assert.equal(sendsMessage([{ action: "type", text: "Ravi" }, enter], "ravi"), false);
  assert.equal(sendsMessage([{ action: "type", text: "hey!" }], "ravi"), false);
});

test("waiting for a reply ends when something new appears, or after two minutes", async () => {
  const run = async (screens, stopped) => {
    let t = 0;
    let i = 0;
    const came = await waitForReply({ before: 1, look: async () => screens[Math.min(i++, screens.length - 1)], differs: (a, b) => Math.abs(a - b), sleep: async (ms) => { t += ms; }, stopped });
    return [came, t];
  };
  assert.deepEqual(await run([10, 10, 900]), [true, 10500]);
  assert.deepEqual(await run([30]), [false, 120000]); // only the clock
  assert.deepEqual(await run([0], () => true), [false, 3000]);
});
