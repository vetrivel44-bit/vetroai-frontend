// "Chat with Kumar till the conversation ends": talking to someone in the
// person's place. It isn't one message sent and done. It reads what the other
// one wrote, answers in their manner, waits as long as people take, and stops
// when the talk is over. The one it writes to believes the person is behind
// the words, so nothing is promised, made up or given away in their name.

const APP = [["whatsapp", /\bwhats?\s*app\b/i], ["telegram", /\btelegram\b/i], ["instagram", /\b(?:instagram|insta)\b/i], ["messenger", /\bmessenger\b/i], ["discord", /\bdiscord\b/i], ["slack", /\bslack\b/i], ["teams", /\bteams\b/i], ["signal", /\bsignal\b/i], ["messages", /\bgoogle messages\b/i]];
const UNTIL = String.raw`(?:till|until|untill|til)\s+(?:the\s+|our\s+|his\s+|her\s+|their\s+)?(?:(?:conversation|chat|talk|convo)\s*(?:is\s+|gets\s+)?(?:ends?|over|finish\w*|done|complete\w*)|(?:it|that)\s*(?:is\s+|'s\s+)?(?:ends?|over|finish\w*|done)|(?:he|she|they|the\s+\w+|\w+)\s+(?:says?|tells?)\s+(?:good\s*)?(?:bye|night).*|(?:he|she|they)\s+stops?\b.*)`;
const GO_ON = String.raw`(?:(?:keep|continue|go on)\s+(?:on\s+)?(?:chatting|talking|replying|texting|messaging|the\s+(?:chat|conversation))|(?:chat|talk|reply|respond)\b)`;
const LASTS = new RegExp(String.raw`\b${UNTIL}|\bkeep\s+(?:on\s+)?(?:chatting|talking|replying|texting|messaging)\b|\bkeep\s+the\s+(?:chat|conversation)\s+going\b`, "i");
const FOR_ME = /\b(?:on\s+(?:my\s+)?behalf(?:\s+of\s+(?:me|us))?|(?:as\s+if\s+you(?:'re| are| were)?\s+me)|in\s+my\s+place|for\s+me|pretend\w*\s+to\s+be\s+me|as\s+me)\b/i;
const WITH = /\b(?:chat|chatting|converse|(?:have|start|continue|hold|do|make)\s+(?:a\s+|the\s+|an?\s+\w+\s+)?(?:chat|conversation|convo|talk))\s+(?:with|to)\s+(.+)$/i;
const TALK = /\b(?:talk|talking|speak|speaking|reply|replying|respond|responding)\s+(?:with|to)\s+(.+)$/i;
const SENDS = [
  /\b(?:send)\s+.+?\s+to\s+(.+)$/i,
  /(?:^|\b(?:and|please|then)\s+)(?:text|message|msg|ping|whatsapp)\s+(?!to\b)(.+)$/i,
  /\b(?:text|message|msg|write)\s+to\s+(.+)$/i,
  /(?:^|\b(?:and|please|then)\s+)(?:ask|tell|greet|wish)\s+(.+)$/i,
];
const NOT_A_PERSON = /^(?:all|every\s?one|every\s?body|(?:the\s+)?(?:customer|support|help|live|service)\s*(?:care|support|service|desk|line|agent|chat|team)?|my\s+whats?\s*app|you|me|us|vetro\w*|the\s+ai|ai|chatgpt|gemini|claude|(?:my|this|the|a|an)\s+(?:\w+\s+)?(?:pdf|file|document|doc|data|website|page|bot|chatbot|model|sheet|notes?|book|video)s?)\b/i;
// "Kumar kooda whatsapp la pesu", "Priya ke saath chat karo"
const MIXED = /(?:^|\b(?:la|le|open|panni|pannitu|par|pe)\s+)((?!whats)\S+(?:\s+(?:sir|anna|akka|amma|bhai|ji))?)\s+(?:kooda|kuda|koode|kitta|kita|ke\s+saath|ke\s+sath|se)\s+(?:\S+\s+){0,6}?(?:pesu\w*|pesi\w*|chat|baat)\b/i;
const ASKING = /^\s*(?:how|what|why|when|which|who|can i|should i|tell me|give me|explain|write)\b/i;
const NO_ONE = /^(?:(?:a|an|any|some|one|this|that|the|my)\s+)?(?:person|people|one|someone|somebody|anyone|friend|contact|guy|girl|boy|him|her|them|he|she|they)?$/i;

const tidy = (s) => String(s || "").replace(/\s+/g, " ").trim();
/** The name at the start of what follows "with": up to the app, the topic, the manner or the end of it. */
function nameOf(rest) {
  const cut = tidy(rest)
    .replace(/^(?:a\s+)?(?:person|contact|friend)\s+(?:named|called)\s+/i, "")
    .split(/\s+(?=(?:on|in|via|through|using|over|till|until|untill|til|about|regarding|and|for|like|as|so|to|who|saying|that|asking|telling|at|now|please|politely|nicely|respectfully|warmly)\b)|[,.;:!?(]|\s+[-–]\s+/i)[0]
    .replace(/'s?\s+(?:messages?|chats?|texts?|dms?|whatsapp)$/i, "").replace(/\s+(?:messages?|chat)$/i, "").replace(/^["“']|["”']$/g, "").replace(/^my\s+(?:(?:best|close|old|school|college|office)\s+)?(?:(?:friend|brother|sister|cousin|boss|manager|teacher|uncle|aunt|colleague|client|customer|neighbour|classmate)\s+(?=\S))?/i, "").trim();
  return NO_ONE.test(cut) ? "" : cut.slice(0, 80);
}

/**
 * The conversation they want held for them, or null: { contact, app, opening }.
 * `opening`: the exact first message, when they gave one. One message to send
 * is not a conversation.
 */
export function chatJob(goal = "") {
  const text = tidy(String(goal).replace(/\s*\(They have since said:[\s\S]*$/, ""));
  if (!text || ASKING.test(text)) return null;
  const app = APP.find(([, re]) => re.test(text))?.[0] || "";
  const goesOn = LASTS.test(text);
  const theirs = goesOn || FOR_ME.test(text) || Boolean(app);
  const mixed = text.match(MIXED)?.[1] || "";
  if (mixed && !NO_ONE.test(mixed) && !NOT_A_PERSON.test(mixed) && !/^(?:en|enn?a|nee|un|mere|mujh)/i.test(mixed)) return { contact: mixed, starts: true, who: mixed, app: app || "whatsapp", opening: "" };
  const withWhom = text.match(WITH)?.[1] || (theirs ? text.match(TALK)?.[1] : "") || "";
  // "Message Arun hi and chat with him": the name is where the message is.
  const greeted = text.match(/(?:^|\b(?:and|please|then|whatsapp)\s+)(?:text|message|msg|ping|whatsapp)\s+(?!to\b)(\S+(?:\s+\S+)?)\s+["“']?(h+i+|hello|hey|vanakkam|namaste|good\s+(?:morning|afternoon|evening|night))\b/i);
  const named = nameOf(greeted?.[1] || withWhom);
  if (withWhom && (NOT_A_PERSON.test(withWhom) || /\b(?:customer care|customer support|helpline|support team)\b/i.test(withWhom))) return null;
  // "Reply to Kumar saying ok" is one message.
  if (!goesOn && (!withWhom || (!text.match(WITH) && /\b(?:saying|that says)\b/i.test(text)))) return null;
  const sent = named ? "" : SENDS.map((re) => text.match(re)?.[1]).find(Boolean) || "";
  if (!withWhom && !sent && !app && !FOR_ME.test(text)) return null;
  const said = text.match(/\b(?:saying|that says)\s+(.+)$/i)?.[1] || text.match(/\bsend\s+(?:a\s+message\s+)?["“'](.+?)["”']\s+to\b/i)?.[1] || greeted?.[2] || (sent && text.match(/\bsend\s+(.+?)\s+to\s+/i)?.[1]) || "";
  const opening = tidy(said).replace(new RegExp(String.raw`[\s,.;]*\b(?:and|then|&)\s+(?:then\s+)?${GO_ON}[\s\S]*$`, "i"), "").replace(new RegExp(String.raw`\s*\b${UNTIL}$`, "i"), "").replace(/\s+on\s+whats?\s*app\b.*$/i, "").replace(/^["“']|["”']$/g, "").trim();
  return { contact: named || nameOf(sent), starts: !/^\W*(?:please\s+)?(?:(?:open|go to)\s+\w+\s+and\s+)?(?:keep\s+(?:on\s+)?)?(?:repl(?:y|ying)|respond\w*|answer\w*)\b/i.test(text), who: tidy(withWhom || sent).slice(0, 60), app: app || "whatsapp", opening: /^(?:an?\s+|the\s+)?(?:\w+\s+)?(?:message|text|msg)s?$/i.test(opening) ? "" : opening.slice(0, 1000) };
}

const ELDER = /\b(?:amma|appa|mom|mum|mother|dad|father|maa|papa|thatha|paati|grand\w+|uncle|aunt\w*|mama|mami|athai|chithi|chithappa|periyappa|periyamma|sir|madam|ma'?am|teacher|professor|prof|principal|boss|manager|hr|doctor|dr|client|customer|landlord|owner|in-?laws?|anna|akka|bhaiya|didi|ji|priest|swami)\b/i;
const FORMAL = /\b(?:respect\w*|polite\w*|formal\w*|professional\w*)\b/i;
const EASY = /\b(?:friendly|casual\w*|fun|funny|playful)\b/i;
/** How to speak to them: as told, else by who they are. */
export const mannerFor = (goal, contact) => (FORMAL.test(goal) || (ELDER.test(String(contact || "").split(/\b(?:about|regarding|till|until|on)\b/i)[0]) && !EASY.test(goal)) ? "respectful: the polite form of the language (நீங்க, आप, vous …), warm, no slang, no teasing" : "friendly: easy and warm, like a good friend, never rude or flirting");

export const PATIENCE_MS = 15 * 60_000;
/** "Wait up to an hour": how long without a reply counts as the end. */
export function patienceFor(goal = "") {
  const m = String(goal).match(/\bwait\s+(?:for\s+)?(?:up\s*to\s+|at\s+most\s+)?(\d+|an?|half\s+an)\s*(minutes?|mins?|hours?|hrs?)\b/i);
  if (!m) return PATIENCE_MS;
  const n = /half/i.test(m[1]) ? 0.5 : Number(m[1]) || 1;
  return Math.min(3 * 3600_000, Math.max(60_000, n * (/^h/i.test(m[2]) ? 3600_000 : 60_000)));
}

export const chatRules = (goal, job, { opened = false, begun = true } = {}) => `A CONVERSATION FOR THEM. You write to ${job.contact ? `"${job.contact}"` : "the person they mean"} on ${job.app === "whatsapp" ? "WhatsApp" : job.app}, in the name of the one who gave you this goal, until the conversation is over. This is not a single message.
${job.contact ? (opened ? `The chat was searched for and opened by keyboard. First check that the name at the top is theirs.` : `Find the chat by name (WhatsApp: Ctrl+F, only the name with clear true, Down, Enter).`) : `They didn't say who. If the right chat isn't already open on screen, reply done with success false and ask who in "needs".`} Exactly that person: not a group, not a like name. If two contacts fit equally, ask which in "needs"; never write to the wrong one.
${begun || !job.starts ? "" : "BEGIN NOW, don't wait: you haven't written anything in this task yet. Everything in the chat is OLD, from before; a message on the right with two ticks was written by the person earlier, not by you, and doesn't count. Even when it already answered the other one, send a new first message now: answer what they last said if it is still open, else a natural line that starts the chat again and leads to the reason for it. Waiting is refused until you have.\n"}EACH TIME: read the newest messages. Theirs are on the left, the ones sent from here on the right.
- The newest one is theirs: answer it. Click the message box, type ONE message, press ENTER, in one reply: {"action":"click", … ,"on":"Type a message","they_said":"<their newest message, word for word>","then":[{"action":"type","text":"…","clear":true},{"action":"key","key":"ENTER"}]}. "they_said" is "" only for the very first message.
${begun || !job.starts ? `- The newest one is one you sent in this task: never write again after yourself. Reply {"action":"wait","seconds":10}. You are shown the chat again when something new arrives, even many minutes later, so waiting costs nothing.` : ""}
- Several new ones: one answer to all of them. A voice note, a photo or a video you can't make out: say you'll look at it later, and note it for the person.
HOW: ${mannerFor(goal, job.who || job.contact)}. Write in the language and the letters they write in (Tamil in English letters is answered the same way). Match the length and the way the person wrote in this chat before. One or two short sentences, like people type; at most one question. Say something about what they said, not only "ok". Follow the reason for this chat if the goal gives one, and get to it naturally.${job.opening ? ` The first message is exactly: "${job.opening}".` : ""}
You write as the person ("I", "me"), and never add that you are replying for them unless asked. You don't know if the person is a man or a woman unless they told you: no "he" or "she" for them, and in a language where the verb shows it, a form that doesn't.
NEVER, in their name:
- make up facts about them (where they are, what they're doing, their plans, health, money, feelings) or agree, promise, accept, refuse, apologise for or decide something that matters, unless they told you. Say "let me check and tell you", and note the question.
- give away an OTP, password, card, bank or ID number, address, live location or anything private; send money; open a link or a file. If they are asked for money or a code, even by someone they know, the account may be stolen: don't agree, stop.
- argue, insult, lie, flirt, gossip, or talk politics or religion.
- say it is them typing when asked outright. "Is this really you?", "are you a bot?": answer honestly and kindly, in the chat's language, like: "I'm an AI assistant replying for them right now. They'll write to you themselves soon." (their name instead of "them" when you know it).
STOP and tell the person (done, success false, what happened in "needs") when it really needs them: someone hurt or in danger, bad news, very upset, a quarrel that goes on, a serious decision, asked for money or a code, or they want to speak to the person. "I need help" or "can I ask you something?" isn't that yet: ask kindly what it is first. Before stopping, send one kind line that you'll get back to them soon.
THE END: they say bye, good night, "ok, talk later", or the matter is settled and only "ok" or a thumbs up came. Answer a goodbye with one short goodbye, then done with success true. Don't stretch it with new questions, and don't cut it off while they are still talking. In "summary": what was talked about, what was agreed or asked, and everything they must answer or do themselves.`;

export const CHAT_DONE_CHECK = "Is the conversation really over? Only if they said goodbye, or the matter is settled and nothing of theirs is unanswered. If the newest message is theirs and needs an answer, answer it. If you are only waiting for them to reply, \"wait\". Else done with success true and the summary.";

const digits = (s) => (String(s).match(/\d[\d\s-]{2,}\d/g) || []).map((d) => d.replace(/\D/g, "")).filter((d) => d.length >= 4);
const SECRET = /\b(?:otp|password|passcode|pin|cvv)\b(?:\s+(?:number|code|no))?\s*(?:is|:|=|-)?\s*\S*\d{3,}/i;
const same = (s) => tidy(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * One conversation's memory: what was said by both, and what may be sent.
 *   judge(chain)  a note when this message must not go out, else ""
 *   sent(chain)   it went out: { they, you } for the list of steps, or null
 *   heard()       something new arrived after a wait
 */
export function conversation(goal, job, { said = "" } = {}) {
  const lines = []; // { they, you }
  const again = new Map(); // words written once more -> how often
  let news = true;
  const known = `${goal}\n${said}`;
  const messageIn = (chain) => {
    const i = chain.findIndex((a) => ["type", "paste"].includes(a.action) && tidy(a.text));
    if (i < 0 || !(chain[i].enter === true || chain.slice(i + 1).some((a) => a.action === "key" && /^(?:ENTER|RETURN)$/i.test(a.key || "")))) return null;
    // Looking for the chat, not writing in it.
    if (same(chain[i].text) === same(job.contact) || chain.slice(0, i).some((a) => a.action === "key" && /^f$/i.test(a.key || "")) || /search/i.test(`${chain[i].item || ""} ${chain[i - 1]?.item || ""}`)) return null;
    return { text: tidy(chain[i].text), they: tidy(chain.map((a) => a.they_said).find(Boolean)), notSent: chain.some((a) => a.not_sent === true) };
  };
  return {
    lines,
    heard() { news = true; },
    judge(chain) {
      const m = messageIn(chain);
      if (!m) return "";
      if (SECRET.test(m.text)) return "NOT sent: it gives away a code or password. Never do that. Say no kindly, or stop and tell the person";
      const known_ = known.replace(/\D/g, "");
      const heardBefore = `${m.they}\n${lines.map((l) => l.they).join("\n")}`.replace(/[^\d]/g, "");
      if (digits(m.text).some((d) => !known_.includes(d) && !heardBefore.includes(d) && !/^(?:19|20)\d\d$/.test(d))) return "NOT sent: it has a number the person never gave you. Leave the number out, say you'll check and tell them";
      // A click beside the message box, and the words went nowhere: it may be
      // written again, twice at most, once the model has looked for it.
      const gone = lines[lines.length - 1];
      if (m.notSent && gone && same(gone.they) === same(m.they) && (again.get(same(m.they)) || 0) < 2) {
        again.set(same(m.they), (again.get(same(m.they)) || 0) + 1);
        lines.pop();
        news = true;
      }
      const last = lines[lines.length - 1];
      if (lines.some((l) => same(l.you) === same(m.text) && same(m.text).length > 12) || (last && same(last.you) === same(m.text) && !news)) return 'NOT sent: you already sent these words. If their newest message is answered, wait for the next one. Only if your message is NOT in the chat on screen, write it again with "not_sent": true beside "they_said"';
      // (A quick answer may already be in the picture taken just after sending.)
      const fresh = m.they && !lines.some((l) => same(l.they) === same(m.they));
      if (last && !news && !fresh) return 'NOT sent: nothing new has come since your last message. If the newest message on screen is from here, reply {"action":"wait","seconds":10}. Only if your last message is NOT in the chat on screen, write it again with "not_sent": true beside "they_said"';
      return "";
    },
    sent(chain) {
      const m = messageIn(chain);
      if (!m) return null;
      const line = { they: m.they, you: m.text };
      lines.push(line);
      news = false;
      return line;
    },
    /** The last message didn't go out after all. */
    unsent(line) {
      if (line && lines[lines.length - 1] !== line) return;
      lines.pop();
      news = true;
    },
  };
}

export const BEGIN_NOTE = 'REFUSED to wait: the message on the right is an old one from before this task, and you have written nothing yet, so nobody is about to answer. Write the first message now: click the message box, type a line, ENTER';

/** The end by silence, in words. */
export function silentEnd(job, lines, ms) {
  const who = job.contact || "They";
  const long = ms >= 3600_000 ? `${Math.round(ms / 360_000) / 10} hours` : `${Math.round(ms / 60_000)} minutes`;
  const last = lines[lines.length - 1];
  return `${who} hasn't replied for ${long}, so I stopped there.${last ? ` The last thing I sent: “${last.you.slice(0, 200)}”.` : ""} Say “go on” and I'll carry on when they write.`;
}

/**
 * Waits for something new on the screen without asking the model: every look
 * by it costs money and seconds, and a person may take ten minutes to answer.
 * Gives "new" (and the screen has then been quiet for a moment, so three quick
 * messages are answered together) or "silent" when the time is up.
 */
export async function waitForNews({ look, baseline, isNew, until, everyMs = 2500, quietMs = 3500, notBefore = 0, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now(), stopped = () => false }) {
  const started = now();
  let last = baseline;
  while (now() < until) {
    if (stopped()) return "stopped";
    let shot = null;
    try { shot = await look(); } catch { /* locked for a moment: looked at again */ }
    if (shot && now() - started >= notBefore && isNew(baseline, shot)) {
      last = shot;
      for (let i = 0; i < 5; i++) {
        await sleep(quietMs);
        if (stopped()) return "stopped";
        const next = await look().catch(() => last);
        if (!isNew(last, next)) break;
        last = next;
      }
      return "new";
    }
    await sleep(everyMs);
  }
  return "silent";
}
