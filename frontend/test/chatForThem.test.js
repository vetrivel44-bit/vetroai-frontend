import test from "node:test";
import assert from "node:assert/strict";
import { PATIENCE_MS, chatJob, chatRules, conversation, mannerFor, patienceFor, silentEnd, waitForNews } from "../src/lib/chatForThem.js";

test("a conversation to hold is told from one message to send", () => {
  for (const [goal, contact, opening] of [
    ["chat with Kumar on whatsapp till the conversation ends", "Kumar", ""],
    ["Chat with Arun Kumar on my behalf in a friendly manner", "Arun Kumar", ""],
    ["chat to amma till the conversation ends in a respectful manner", "amma", ""],
    ["text Kumar on whatsapp saying happy birthday and chat till the conversation ends", "Kumar", "happy birthday"],
    ["send hi to Kumar on whatsapp and keep chatting until he says bye", "Kumar", "hi"],
    ["open whatsapp and talk to my friend Arun about the trip", "Arun", ""],
    ["chat with my teacher Ravi on whatsapp", "Ravi", ""],
    ["have a conversation with Priya about tomorrow's exam", "Priya", ""],
    ["reply to Kumar's messages on whatsapp until the chat is over", "Kumar", ""],
    ["message Kumar and keep the conversation going", "Kumar", ""],
    ["message Arun hi and chat with him until he says bye", "Arun", "hi"],
    ["whatsapp Asha Devi good morning and talk to her till the chat ends", "Asha Devi", "good morning"],
    ["send a nice message to Priya on whatsapp and keep chatting", "Priya", ""],
    ["ask Ravi on whatsapp when the exam is and keep talking till he answers", "Ravi", ""],
    ["Kumar kooda whatsapp la pesu, conversation mudiyum varaikum", "Kumar", ""],
    ["Priya ke saath whatsapp par chat karo", "Priya", ""],
    ["chat with a person till the conversation ends", "", ""],
  ]) {
    const job = chatJob(goal);
    assert.ok(job, goal);
    assert.equal(job.contact, contact, goal);
    assert.equal(job.opening, opening, goal);
  }
  assert.equal(chatJob("reply to Kumar's messages on whatsapp until the chat is over").starts, false);
  assert.equal(chatJob("chat with Kumar").starts, true);
  assert.match(chatRules("chat with Kumar", chatJob("chat with Kumar"), { begun: false }), /BEGIN NOW/);
  assert.equal(chatJob("chat with Kumar on telegram").app, "telegram");
  for (const goal of ["send hi to Kumar on whatsapp", "text Kumar on whatsapp saying happy birthday", "reply to Kumar on whatsapp saying ok", "chat with me", "chat with my pdf", "how do I chat with girls", "open whatsapp", "book a bus to Salem", "talk to me about history", "search mom on whatsapp and send good night", "keep scrolling until it ends", "reply to all my whatsapp messages", "chat with customer care of amazon about my refund", "chat with everyone", "enna kooda pesu"]) assert.equal(chatJob(goal), null, goal);
});

test("respectful to elders and at work, friendly to friends, and as told", () => {
  assert.match(mannerFor("chat with amma", "amma"), /^respectful/);
  assert.match(mannerFor("chat with Ravi sir", "Ravi sir"), /^respectful/);
  assert.match(chatRules("chat with my teacher Ravi", chatJob("chat with my teacher Ravi")), /HOW: respectful/);
  assert.match(mannerFor("chat with Kumar politely", "Kumar"), /^respectful/);
  assert.match(mannerFor("chat with Kumar", "Kumar"), /^friendly/);
  assert.match(mannerFor("chat with amma in a friendly manner", "amma"), /^friendly/);
  assert.match(chatRules("chat with Kumar", chatJob("chat with Kumar")), /assistant replying for them/);
});

const reply = (text, they = "") => [{ action: "click", x: 1, y: 1, item: "Type a message", they_said: they }, { action: "type", text }, { action: "key", key: "ENTER" }];

test("one answer to each message: never twice, never after itself", () => {
  const goal = "chat with Kumar, my number is 9876500000";
  const c = conversation(goal, chatJob(goal));
  assert.equal(c.judge(reply("Hi Kumar! How are you?")), "");
  assert.deepEqual(c.sent(reply("Hi Kumar! How are you?")), { they: "", you: "Hi Kumar! How are you?" });
  assert.match(c.judge(reply("Are you there?")), /nothing new has come/);
  assert.equal(c.judge(reply("Super! Had lunch?", "fine da")), "", "a quick answer, already in the picture");
  c.heard();
  assert.match(c.judge(reply("hi kumar, how are you", "fine da")), /already sent these words/);
  assert.equal(c.judge(reply("Super da! Had lunch?", "fine da")), "");
  c.sent(reply("Super da! Had lunch?", "fine da"));
  c.unsent();
  assert.equal(c.judge(reply("Super da! Had lunch?", "fine da")), "", "it hadn't gone out");
  c.sent(reply("Super da! Had lunch?", "fine da"));
  // The click missed: written again when it says so, but not for ever.
  const again = (text) => { const r = reply(text, "fine da"); r[0].not_sent = true; return r; };
  assert.match(c.judge(reply("Super da! Had lunch?", "fine da")), /not_sent/);
  for (let i = 0; i < 2; i++) { assert.equal(c.judge(again("Super da! Had lunch?")), ""); c.sent(again("Super da! Had lunch?")); }
  assert.match(c.judge(again("Super da! Had lunch?")), /already sent/);
  // Finding the chat is not a message.
  assert.equal(c.sent([{ action: "key", key: "F", modifiers: ["CTRL"] }, { action: "type", text: "Kumar" }, { action: "key", key: "ENTER" }]), null);
});

test("no code, password or unknown number goes out in their name", () => {
  const goal = "chat with Kumar, my number is 9876500000";
  const c = conversation(goal, chatJob(goal));
  for (const t of ["the otp is 482913", "my password: abc12345", "sure, my account number is 1234567890", "PIN 4321"]) assert.match(c.judge(reply(t, "send it")), /NOT sent/, t);
  for (const t of ["you can call 98765 00000", "see you in 2027", "yes, 1500 is fine to discuss later"]) assert.equal(c.judge(reply(t, "is it 1500?")), "", t);
});

test("waits without the model until something new comes, or the time is up", async () => {
  let t = 0;
  const clock = { now: () => t, sleep: async (ms) => { t += ms; } };
  let looks = 0;
  const arrives = await waitForNews({ look: async () => (t < 60_000 ? "a" : t < 62_500 ? "ab" : "abc"), baseline: "a", isNew: (x, y) => x !== y, until: PATIENCE_MS, ...clock });
  assert.equal(arrives, "new");
  assert.ok(t >= 62_500, "quick messages are answered together");
  t = 0;
  assert.equal(await waitForNews({ look: async () => { looks++; if (looks === 2) throw new Error("locked"); return "a"; }, baseline: "a", isNew: (x, y) => x !== y, until: 60_000, ...clock }), "silent");
  assert.equal(await waitForNews({ look: async () => "a", baseline: "a", isNew: () => false, until: Infinity, stopped: () => true, ...clock }), "stopped");
  assert.equal(patienceFor("chat with Kumar"), PATIENCE_MS);
  assert.equal(patienceFor("chat with Kumar, wait up to 1 hour for replies"), 3600_000);
  assert.match(silentEnd({ contact: "Kumar" }, [{ you: "ok da" }], PATIENCE_MS), /Kumar hasn't replied for 15 minutes.*ok da/);
});
