// VetroAI's own browser (desktop app 1.5.0 on, desktop/agentBrowser.cjs): a
// window where it works with a mouse and keyboard of its own, so the person
// can go on using the computer. This decides which tasks go there, and has the
// words the step prompt needs for it.
//
// Also here: what the agent is told so it can decide for itself instead of
// asking — who the person is, where they are, and what was said before.

import { isChessJob, knowsItsVetro, PLAYS_ANYONE, wantsPerson } from "./chessPlayer.js";
import { chatJob } from "./chatForThem.js";
import { isSheetJob } from "./sheetWork.js";
import { isLiveSiteRequest } from "./liveSites.js";
import { LIVE_BROWSE_REQUEST, wantsScreenControl } from "./screenIntent.js";
import { isFollowUp, lastGoal } from "./computerRouting.js";
import { directBrowseUrl } from "./screenAgent.js";
import { isOfficialJob, officialStart } from "./trustedSites.js";

// Work in the person's own apps, or in the browser they named (where they are
// signed in): that needs their screen.
const THEIR_OWN = /\b(?:notepad|wordpad|word|excel|powerpoint|outlook|onenote|spotify|calculator|vlc|whats ?app|telegram|discord|slack|teams|zoom|settings|paint|finder|explorer|terminal|vs ?code|photoshop|gmail|youtube|yt|google (?:docs|sheets|drive|calendar)|desktop|downloads?|folders?|volume|brightness|wi-?fi|bluetooth)\b|\b(?:chrome|edge|firefox|brave|opera|safari|my browser|new tab|this tab)\b|\bmy (?:screen|computer|laptop|pc)\b|\b(?:send|write|compose|check|read|open|reply to)\b[\s\S]{0,30}\be?-?mails?\b/i;
// What they added later, and any mail address, say nothing about where the work is.
const SINCE_SAID = "\n(They have since said:";
const goalOnly = (goal) => String(goal || "").split(SINCE_SAID)[0].replace(/\S+@\S+/g, " ");
const BOOKING = /\b(?:book|reserve|get|find|buy|cheapest|check)\b[\s\S]{0,60}\b(?:bus(?:es)?|trains?|flights?|hotels?|movie|cab|tickets?|seats?|room)\b|\b(?:bus|train|flight|movie)\s+tickets?\b/i;
const WEB_ADDRESS = /\b(?:https?:\/\/\S+|(?:www\.)?[a-z0-9-]+\.(?:com|in|org|net|io|co|ai|dev|app|edu|co\.in|org\.in|gov\.in)\b(?:\/\S*)?)/i;

/** Is this a job on a website, that VetroAI can do in its own window? */
export function isOwnBrowserJob(goal = "") {
  const text = goalOnly(goal);
  const official = isOfficialJob(text);
  // "Download my Aadhaar" is not about the Downloads folder.
  // A chat is held in their own app, whatever it is about ("chat with Kumar about the bus tickets").
  if (chatJob(text) || isSheetJob(text)) return false;
  if (THEIR_OWN.test(official ? text.replace(/\bdownload\b/gi, " ") : text)) return false;
  if (official) return true;
  if (isChessJob(text)) return !/\b(?:app|this board|on (?:the|my) screen|already open)\b/i.test(text);
  return LIVE_BROWSE_REQUEST.test(text) || isLiveSiteRequest(text) || BOOKING.test(text) || WEB_ADDRESS.test(text) || Boolean(directBrowseUrl(text));
}

const SITES = [
  [/\bred ?bus\b/i, "https://www.redbus.in/"], [/\babhi ?bus\b/i, "https://www.abhibus.com/"],
  [/\bmake ?my ?trip\b/i, "https://www.makemytrip.com/"], [/\bgoibibo\b/i, "https://www.goibibo.com/"], [/\bixigo\b/i, "https://www.ixigo.com/"],
  [/\bcleartrip\b/i, "https://www.cleartrip.com/"], [/\birctc\b/i, "https://www.irctc.co.in/nget/train-search"], [/\bbooking\.com\b/i, "https://www.booking.com/"],
  [/\bbook ?my ?show\b/i, "https://in.bookmyshow.com/"], [/\bflipkart\b/i, "https://www.flipkart.com/"], [/\bamazon\b/i, "https://www.amazon.in/"],
  [/\bmyntra\b/i, "https://www.myntra.com/"], [/\bmeesho\b/i, "https://www.meesho.com/"], [/\bajio\b/i, "https://www.ajio.com/"], [/\bnykaa\b/i, "https://www.nykaa.com/"],
  [/\bcroma\b/i, "https://www.croma.com/"], [/\bswiggy\b/i, "https://www.swiggy.com/"], [/\bzomato\b/i, "https://www.zomato.com/"],
  [/\bbig ?basket\b/i, "https://www.bigbasket.com/"], [/\bblinkit\b/i, "https://blinkit.com/"], [/\bzepto\b/i, "https://www.zeptonow.com/"],
];
const CHESS_SITE = "https://www.chess.com/play/computer";
const KINDS = [
  [/\bbus(?:es)?\b/i, "https://www.redbus.in/"], [/\btrains?\b/i, "https://www.ixigo.com/trains"], [/\bflights?\b/i, "https://www.google.com/travel/flights"],
  [/\bhotels?\b/i, "https://www.booking.com/"], [/\bmovie\b/i, "https://in.bookmyshow.com/"],
];

/**
 * The page to begin on, opened before the first step is planned: the first
 * step used to be spent only on choosing it. Empty when the agent should choose.
 */
export function startPage(goal = "") {
  const text = goalOnly(goal);
  const address = text.match(WEB_ADDRESS)?.[0];
  if (address) return /^https?:/i.test(address) ? address.replace(/[).,;!?]+$/, "") : `https://${address.replace(/[).,;!?]+$/, "")}`;
  const searched = directBrowseUrl(text);
  if (/amazon\.in\/s/.test(searched)) return searched;
  const named = SITES.find(([re]) => re.test(text));
  if (named) return named[1];
  // (Lichess makes an unrated game with a link, without an account.)
  if (isChessJob(text)) {
    if (knowsItsVetro(text)) return /\bchess\.com\b/i.test(text) ? "https://www.chess.com/" : "https://lichess.org/?any#friend";
    if (PLAYS_ANYONE && wantsPerson(text)) return /\bchess\.com\b/i.test(text) ? "https://www.chess.com/" : "https://lichess.org/?any#hook";
    return /\blichess\b/i.test(text) ? "https://lichess.org/?any#ai" : CHESS_SITE;
  }
  const office = officialStart(text);
  if (office) return office;
  if (BOOKING.test(text) || LIVE_BROWSE_REQUEST.test(text)) {
    const kind = KINDS.find(([re]) => re.test(text));
    if (kind) return kind[1];
  }
  return searched;
}

// ─── What the agent is told ────────────────────────────────────────────────

/** How to work in VetroAI's own browser, instead of OPEN_INSTRUCTIONS. */
export const BROWSER_INSTRUCTIONS = `You are in VetroAI's own browser window, with your own mouse and keyboard. There are no apps, address bar or Start menu here, only the page.
Under "ON THE PAGE" is every button, link and field on it, each with a number. Use the number, not a position: {"action": "click", "id": 12}, {"action": "type", "id": 7, "text": "Chennai"} (it clicks into the field and types, and "clear": true replaces what is there, "enter": true presses ENTER after, "pick": "Chennai" takes that suggestion), {"action": "select", "id": 9, "option": "Male"} for a drop-down list. Items marked "below" or "above" are further down or up the page: use them by number all the same, with no scrolling first. If the picture looks blank but the list has the items you need, go by the list. Give x and y only for something you can see in the picture that has no number (a seat on a seat map, a point on a map). {"action": "open", "url": "https://…"} goes to an address; ALT+LEFT goes back. A date field takes "YYYY-MM-DD".
Anything can come up in between (a cookie notice, an offer, a pop-up, "download our app", a location or notification question, an error): deal with it yourself and go on with the goal: close it, skip it, continue as a guest, or open the page again. If the choice is sold out or the site doesn't work, take the next best choice or another site for the same thing. Check what is already filled in before doing it again. Only if the page asks to prove you are human, or can't go on without signing in, stop with done, success false and "needs".`;

/** Tabs, when the desktop app has them (1.5.2 on). `tabs`: from browser.look(). */
export function tabsNote(tabs) {
  if (!Array.isArray(tabs) || !tabs.length) return "";
  return `TABS. You can open more tabs and go back whenever it helps, and the page you leave stays exactly as it is, with what is filled in: {"action": "open", "url": "https://…", "tab": "new"} opens a page in a new tab, {"action": "tab", "to": 2} goes to a tab, {"action": "close_tab", "to": 2} closes one. Use a new tab to look something up in the middle of a form or a booking, to compare two sites, or for a second part of the goal; put what you found in "note", then go back to the first tab and carry on there. A site may open a tab itself (a pop-up, a payment page): go on in it, and come back when it is done. Close what you no longer need, never one with unfinished work.
OPEN TABS:\n${tabs.map((t) => `${t.id}. ${line(t.title, 70) || "(new tab)"} — ${line(t.url, 100)}${t.on ? " ← you are here" : ""}`).join("\n")}`;
}
/** The same on the person's own screen, where the keyboard does it. */
export const SCREEN_TABS = `You may leave what you are doing for something it needs, and come back: in a browser CTRL+T opens a new tab (then type the address and ENTER), CTRL+TAB and CTRL+SHIFT+TAB go through the tabs, CTRL+1 to CTRL+8 go to a tab, CTRL+W closes the one in front; ALT+TAB goes to the last window. Never load another address over a half-filled form: use a new tab. Put what you found in "note", go back, check that the page is as you left it, and carry on. Never close a tab or window the person had open.`;

/** More than one action in a reply: a form filled in one round trip, not one per field. */
export const batchInstructions = (own) => `Be fast: put every action you are already sure of in ONE reply. After the first action, list the ones that follow in "then": ${own
  ? '{"action": "type", "id": 3, "text": "Asha", "then": [{"action": "type", "id": 4, "text": "28"}, {"action": "click", "id": 6}, {"action": "click", "id": 9}], "expect": "…"}'
  : '{"action": "type", "x": 420, "y": 310, "text": "Asha", "then": [{"action": "type", "x": 420, "y": 380, "text": "28"}, {"action": "key", "key": "ENTER"}], "expect": "…"} ("type" with x and y clicks into that field first)'}. Use it for a whole form, for typing and then pressing ENTER, for choosing options and then Continue.${own ? "" : " Only for things already on this screen that the earlier actions won't move or replace; stop the list where you need to look first. At most 8."} Never "done" in it${own ? "" : ', nor "open"'}.
Write the keys in this order: the action and its fields, "reviewed", "note", "then", and "expect" last, in at most 10 words. No "reasoning", and nothing before or after the JSON: you are acted on while you write.`;

/** Deciding instead of asking. */
const DECIDE = `DECIDE FOR THEM. The person gave you this task so they would not be asked questions. Never stop to ask about something you can settle:
- Use what they said, in the goal, earlier in this chat, or in ABOUT THE PERSON.
- Time, seat, bus, price, sort order: the best rated of the reasonably priced ones, at a normal hour, the most comfortable seat, unless they said otherwise.
- Boarding or pick-up point: the nearest to the person. Drop point: the one nearest where they are going, or else the main one in that city.
- Optional extras (insurance, donations, add-ons, offers, marketing messages): no.
Then go on, and list every choice you made for them in the final summary, so they can change one.
Stop for the person only when you need something you cannot know and must not make up (a phone number, an age nobody gave), for signing in, a password or an OTP, and before paying. First do everything else that can be done without it. Then reply {"action": "done", "success": false, "needs": "your mobile number and age", "summary": "…"}: "needs" says in a few words, in their language, all that you need, in one go.
A booking or an order counts as reached when the payment page shows the right details: reply done with success true, and say in the summary what was chosen, what it costs, and that only the payment is left for them. Never pay.`;

const NAME_RULE = `- Name, title and gender: if their gender is given, use it. If only the name is, choose the one that name usually goes with, in the culture the name is from (Priya, Asha, Lakshmi: female, Ms; Arun, Karthik, Vetri: male, Mr). Never leave or pick the first option just because it comes first.`;
const OFFICIAL_NAME_RULE = "- Name, title and gender: on this official form, only what they told you. Their name does NOT tell you their gender: if they didn't say it, leave it as it is and ask for it in \"needs\" with the rest. The same for every other fact about them.";
const DECIDE_START = "ABOUT THE PERSON.\n";
/** A bus seat may go by the name's usual gender; a passport may not. */
export const decideInstructions = (goal = "") => DECIDE.replace(DECIDE_START, `${DECIDE_START}${isOfficialJob(goal) ? OFFICIAL_NAME_RULE : NAME_RULE}\n`);
export const DECIDE_INSTRUCTIONS = decideInstructions();

export const NEAREST_INSTRUCTIONS = `To choose the nearest of several places (boarding points, pick-up points, shops), don't guess and don't ask: {"action": "nearest", "places": ["Koyambedu", "Guindy", "Tambaram"], "city": "Chennai"} measures how far each is from the person and gives the distances back in the action log. Give the names as the page writes them, all of them at once. If where the person is isn't known, add "near" with the area they live in or named. If that isn't known either, choose the main one in the city.`;

const line = (s, max) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

/** The page's items as the step prompt lists them. */
export function itemList(items = []) {
  return (items || []).map((i) => {
    const bits = [`[${i.id}] ${i.kind} "${line(i.name, 110)}"`];
    if (i.secret) bits.push("(the person fills this in, not you)");
    if (i.value) bits.push(`= "${line(i.value, 80)}"`);
    if (i.options?.length) bits.push(`choices: ${i.options.map((o) => line(o, 60)).join(" | ")}`);
    if (i.on) bits.push("(chosen)");
    if (i.off) bits.push(`(${i.off})`);
    return bits.join(" ");
  }).join("\n");
}

const CHAINABLE = new Set(["click", "type", "select", "key", "paste", "wait", "scroll"]);
export const MAX_CHAIN = 9;
export const MAX_CHAIN_AHEAD = 15; // in its own browser, where each step is looked for first
const NAMED = new Set(["click", "type", "paste", "select"]);

/**
 * The actions of one reply, in order: the action itself, then its "then" list
 * as far as it can be trusted. `ahead`: its own browser, where a step may name
 * something on the page that comes next (lib/liveSteps.js), also after "open".
 */
export function actionChain(action, { ahead = false } = {}) {
  if (!action) return [];
  const { then, ...first } = action;
  const out = [first];
  const opens = ahead && first.action === "open";
  if (!opens && ["done", "open", "nearest", "write_table", "get_table", "tab", "close_tab"].includes(first.action)) return out;
  // (A list inside a step of the list is the rest of it, written one inside the other.)
  const flat = (list) => (Array.isArray(list) ? list : []).flatMap((one) => (one && Array.isArray(one.then) ? [one, ...flat(one.then)] : [one]));
  for (const next of ahead ? flat(then) : Array.isArray(then) ? then : []) {
    if (!next || !CHAINABLE.has(next.action) || out.length >= (ahead ? MAX_CHAIN_AHEAD : MAX_CHAIN)) break;
    const { then: _nested, ...step } = next;
    // The page it opens isn't known yet: only by words.
    if (opens && out.length === 1 && !(NAMED.has(step.action) && step.on)) break;
    if (opens) { delete step.id; delete step.x; delete step.y; }
    out.push(step);
  }
  return out;
}

/** An action that names an item gets the item's words and place, for the log and the pointer. */
export function withItem(action, items = []) {
  if (action?.id === undefined || action.id === null || action.id === "") return action;
  const item = (items || []).find((i) => i.id === Number(action.id));
  return { ...action, id: Number(action.id), ...(item ? { item: line(item.name, 80), ...(item.off ? {} : { itemX: item.x, itemY: item.y }) } : {}) };
}

/** window.vetroDesktop.browser with what the run loop needs from the desktop app. */
export function browserHands(browser) {
  return {
    ownBrowser: true,
    ownMouse: true,
    look: () => browser.look(),
    act: (action) => browser.act(action),
    setWorking: (on, label = "") => (on ? browser.label(label) : Promise.resolve()),
  };
}

// ─── Who they are, where they are, what was said ───────────────────────────

const PLACE_WANTED = /\b(?:near(?:est|by|er)?|closest|close to me|around me|boarding|board(?:ing)? point|pick ?-?up|my (?:place|area|location)|where i am)\b|\b(?:bus|cab|taxi|auto)\b/i;
/** Does the task turn on where the person is? */
export const wantsPlace = (goal = "") => PLACE_WANTED.test(String(goal));

const NEAREST_WANTED = /\b(?:near(?:est|by|er)?|closest|close to me|around me|my (?:place|area|location)|where i am)\b/i;
/**
 * Should this computer ask for its location? Only when the person is at it and
 * asked for something near them. "Bus" alone isn't that, and a task from the
 * phone brings the phone's place: nobody may be there to answer a question.
 */
export const asksHere = (goal = "", { fromPhone = false } = {}) => !fromPhone && NEAREST_WANTED.test(String(goal));

/** A position worth keeping with a task: about 100 m, no finer. */
export function roundPlace(place) {
  const lat = Number(place?.lat);
  const lng = Number(place?.lng);
  if (place?.lat == null || place?.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat: Math.round(lat * 1000) / 1000, lng: Math.round(lng * 1000) / 1000 };
}

/** The step prompt's section on the person. `now` gives today's date, for "tomorrow". */
export function personNote({ memories = [], place = null, area = "", now = new Date() } = {}) {
  const facts = (memories || []).map((m) => line(m, 200)).filter(Boolean).slice(-40);
  const lines = [`Today is ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`];
  if (place) lines.push(`Where they are now: ${area ? `${area} ` : ""}(${place.lat}, ${place.lng}).`);
  if (facts.length) lines.push("Known about them (use only what this task needs):", ...facts.map((f) => `- ${f}`));
  return `ABOUT THE PERSON\n${lines.join("\n")}`;
}

/** The chat so far, short: details given earlier ("my name is …") still count. */
export function earlierNote(messages = [], { turns = 8, max = 1800 } = {}) {
  const lines = [];
  for (const m of (messages || []).slice(-turns)) {
    const text = m.role === "assistant" ? (m.screenRun ? [m.screenRun.summary, m.screenRun.needs ? `(asked for: ${m.screenRun.needs})` : ""].filter(Boolean).join(" ") : m.content) : m.display || m.content;
    if (line(text, 1)) lines.push(`${m.role === "assistant" ? "You" : "They"}: ${line(text, 300)}`);
  }
  const text = lines.join("\n");
  return text ? `EARLIER IN THIS CHAT (for the details in it; the task now is the Goal above)\n${text.slice(-max)}` : "";
}

// A word on the run that just ended, not a new job: "make it a sleeper", "no, the 10 pm one".
const CORRECTION = /^(?:no\b|nope\b|not\b|wrong\b|change\b|make (?:it|that)\b|use\b|pick\b|choose\b|select\b|switch\b|instead\b|actually\b)|\binstead\b/i;
const FRESH_MS = 6 * 60 * 60 * 1000;

/**
 * The goal to carry on with when `prompt` answers what the last run asked for
 * ("9876543210, 21") or corrects what it chose, else "". Said on the phone,
 * an answer used to start a task of its own that knew nothing of the first.
 */
export function carriedOnGoal(task, prompt, now = Date.now()) {
  const last = [...(task?.messages || [])].reverse().find((m) => m.role === "assistant");
  const run = last?.screenRun;
  const goal = lastGoal(task);
  const text = line(prompt, 400);
  if (!run || !goal || !text || now - (last.finishedAt || 0) > FRESH_MS) return "";
  // "Submit the passport application" is the go-ahead it asked for, not a new job.
  const goAhead = /^(?:yes|ok(?:ay)?|sure|submit|confirm|go ahead|it'?s (?:right|correct|fine)|correct)\b/i.test(text);
  const answers = Boolean(run.needs) && text.length <= 300 && !/\?$/.test(text) && (goAhead || !wantsScreenControl(text));
  if (run.needs && isFollowUp(text)) return goal;
  if (!answers && !(text.length <= 160 && CORRECTION.test(text) && !wantsScreenControl(text))) return "";
  return `${goal}${SINCE_SAID} "${text}". Carry on from where it stopped.)`;
}

/** A chat's messages for a written reply: a screen run counts as what came of it, not its list of steps. */
export function chatContext(messages = [], keep = 40) {
  return (messages || []).slice(-keep).map(({ role, content, screenRun }) => ({
    role,
    content: role === "assistant" && screenRun ? `(Worked on the computer. ${screenRun.outcome === "done" ? "Done" : screenRun.outcome === "stopped" ? "Stopped" : "Not finished"}: ${line(screenRun.summary, 400) || "no details"})` : content,
  }));
}
