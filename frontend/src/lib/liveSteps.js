// Working ahead in VetroAI's own browser. The model used to be asked again for
// every page and every list of suggestions: about 4 seconds each time. Now it
// may say what to do on the page that comes next, by the words on its buttons
// and fields; the app watches the page and does each step the moment it is
// there. Anything that isn't plainly the thing meant ends the list, and the
// model looks again.

import { actWatching } from "./liveEye.js";

const PAGE_WAIT_MS = 5000; // for a page that hasn't come yet
const THERE_WAIT_MS = 1200; // once it is there, for its last parts
const PICK_WAIT_MS = 1800;
const NO_PICK_WAIT_MS = 600; // on a site whose last field suggested nothing
const LOOK_GAP_MS = 180;

const ALIASES = { mobile: "phone", telephone: "phone", contact: "phone", mail: "email", sex: "gender", travellers: "traveller" };
const FILLER = new Set(["no", "number", "num", "enter", "your", "the", "please", "full", "passenger", "traveller", "select", "choose", "optional", "required", "a", "an", "of", "id"]);
const wordsOf = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/e-mail/g, "email").match(/[\p{L}\p{M}\p{N}]+/gu) || [];
const plain = (s) => wordsOf(s).join(" ");
const fieldWords = (s) => {
  const all = wordsOf(s).map((w) => ALIASES[w] || w);
  const kept = all.filter((w) => !FILLER.has(w));
  return kept.length ? kept : all;
};

// Words that make it another button, or another person's field.
const OTHER_BUTTON = /^(?:with|without|google|facebook|apple|insurance|login|signin|sign|log|skip|dont|don|not|no|cancel|remove|delete|other|another|pay)$/;
const OTHER_FIELD = /^(?:father|mother|husband|wife|spouse|guardian|nominee|emergency|alternate|user|company|card|holder|first|last|middle|surname|city|coupon|promo|gst|return|account|confirm)$/;

const isField = (i) => typeof i.value === "string" && i.kind !== "select";

/**
 * The item that the words name, or null when none does or several might.
 * (Two "Name" boxes, four "Select seats": the model has to look.)
 */
export function findNamed(items = [], step = {}) {
  const typing = ["type", "paste"].includes(step.action);
  const choosing = step.action === "select";
  const split = typing || choosing ? fieldWords : wordsOf;
  const want = split(step.on);
  if (!want.length) return null;
  const other = typing || choosing ? OTHER_FIELD : OTHER_BUTTON;
  const ranked = [];
  for (const item of items) {
    if (item.secret || (typing ? !isField(item) : choosing ? item.kind !== "select" : isField(item))) continue;
    const has = split(item.name);
    if (!has.length || has.some((w) => other.test(w) && !want.includes(w))) continue;
    const same = plain(item.name) === plain(step.on) ? 4 : has.join(" ") === want.join(" ") ? 3
      : want.every((w, n) => has[n] === w) ? 2 : want.every((w) => has.includes(w)) ? 1 : 0;
    if (same) ranked.push({ item, same });
  }
  const best = Math.max(0, ...ranked.map((r) => r.same));
  const top = ranked.filter((r) => r.same === best).map((r) => r.item);
  if (top.length === 1) return top[0];
  const inSight = top.filter((i) => !i.off);
  return inSight.length === 1 ? inSight[0] : null;
}

const signOf = (page) => JSON.stringify([page.url, (page.items || []).map((i) => [i.id, i.name])]);

/** The planned item `id` on the page as it is now: a new page counts its items from 1 again. */
export function samePlanned(id, planned = [], now = []) {
  const meant = planned.find((i) => i.id === Number(id));
  if (!meant) return null;
  const alike = (i) => i.kind === meant.kind && plain(i.name) === plain(meant.name);
  const there = now.find((i) => i.id === meant.id);
  if (there && alike(there)) return there;
  const others = now.filter(alike);
  return others.length === 1 && planned.filter(alike).length === 1 ? others[0] : null;
}

/** The suggestion to click after typing: one that wasn't there before and has the words. First match is the site's own best. */
export function suggestionFor(text, before = [], now = []) {
  const want = wordsOf(text);
  if (!want.length) return { item: null, shown: [] };
  const known = new Map(before.map((i) => [i.id, plain(i.name)]));
  const fresh = now.filter((i) => !i.secret && !isField(i) && i.kind !== "select" && known.get(i.id) !== plain(i.name));
  const starts = (i) => want.every((w, n) => wordsOf(i.name)[n] === w);
  const holds = (i) => want.every((w) => wordsOf(i.name).includes(w));
  const exact = (i) => plain(i.name) === plain(text);
  return { item: fresh.find(exact) || fresh.find(starts) || fresh.find(holds) || null, shown: fresh.map((i) => String(i.name || "").slice(0, 50)).filter(Boolean).slice(0, 8) };
}

const mayChangePage = (a) => ["click", "key", "open", "tab"].includes(a?.action) || a?.enter === true || a?.enter === "true" || Boolean(a?.pick);

/**
 * Carries out `chain` on VetroAI's own browser.
 *   page     what the model saw: { url, items }
 *   look()   the page now
 *   act(a)   does one action
 *   judge(a, items, { first })  why this one may not be done, or ""
 *   landed(url)  is this website one to be on
 *   onStep({ action, page, n }) before each one
 * Gives { done, stopped, note, page, picked }: `note` is for the model's log.
 * An error of act() is passed on with `at`, the number of the step.
 */
export async function runAhead(chain, { page, look, act, judge = () => "", landed = async () => true, onStep = () => {}, stopped = () => false, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now() } = {}) {
  let seen = page || { url: "", items: [] };
  let stale = false; // the page may be another one since `seen`
  let done = 0;
  let result = null;
  let pickWait = PICK_WAIT_MS;
  const picked = [];
  const say = (a) => `"${String(a.on || a.item || a.key || a.action).slice(0, 60)}"`;
  const end = (why) => ({ done, stopped: done < chain.length, note: why, page: seen, picked, result });
  const lookNow = async () => { seen = await look(); stale = false; return landed(seen.url); };

  for (let n = 0; n < chain.length; n++) {
    if (stopped()) return end("");
    let action = chain[n];
    const byName = action.id === undefined && action.on && ["click", "type", "paste", "select"].includes(action.action) && action.x === undefined;
    if (n > 0 && (byName || stale)) {
      const before = signOf(seen);
      if (!await lookNow()) return end(`stopped before ${say(action)}: this led to another website`);
      if (byName) {
        // "Continue", then "Continue": the second one is on the page after it.
        const again = action.action === "click" && chain[n - 1].action === "click" && plain(chain[n - 1].item || chain[n - 1].on) === plain(action.on);
        let until = now() + (mayChangePage(chain[n - 1]) ? PAGE_WAIT_MS : THERE_WAIT_MS);
        let changed = false;
        const find = () => {
          if (!changed && signOf(seen) !== before) { changed = true; until = Math.min(until, now() + THERE_WAIT_MS); }
          return again && !changed ? null : findNamed(seen.items, action);
        };
        let item = find();
        while (!item && now() < until) {
          if (stopped()) return end("");
          await sleep(LOOK_GAP_MS);
          if (!await lookNow()) return end(`stopped before ${say(action)}: this led to another website`);
          item = find();
        }
        if (!item) return end(`stopped before ${say(action)}: nothing on the page is plainly that, so look and choose`);
        action = { ...action, id: item.id, item: item.name, itemX: item.x, itemY: item.y };
      } else if (action.id !== undefined) {
        const item = samePlanned(action.id, page?.items, seen.items);
        if (!item) return end(`stopped before ${say(action)}: the page changed and that is no longer there`);
        action = { ...action, id: item.id, itemX: item.x, itemY: item.y };
      } else if (action.x !== undefined && seen.url !== page?.url) {
        return end(`stopped before ${say(action)}: the page changed`);
      }
    } else if (byName) {
      const item = findNamed(seen.items, action);
      if (!item) return end(`not done: nothing on the page is plainly ${say(action)}. Use its number`);
      action = { ...action, id: item.id, item: item.name, itemX: item.x, itemY: item.y };
    }
    const why = judge(action, seen.items, { changed: action.item !== chain[n].item });
    if (why) return end(why);
    onStep({ action, page: seen, n });
    const before = seen.items;
    try {
      const did = await actWatching(action, { act, look, before: seen, last: n === chain.length - 1 && !action.pick, sleep, now });
      result = did.result ?? result;
      if (did.page) {
        seen = did.page;
        if (!await landed(seen.url)) { done = n + 1; return end("this led to another website"); }
      }
    } catch (error) {
      error.at = n;
      throw error;
    }
    done = n + 1;
    stale = mayChangePage(action);
    if (action.pick && action.action === "type") {
      const wanted = typeof action.pick === "string" && !/^(?:true|yes)$/i.test(action.pick) ? action.pick : action.text;
      const began = now();
      let found = { item: null, shown: [] };
      for (;;) {
        if (stopped()) return end("");
        if (!await lookNow()) return end("stopped: this led to another website");
        found = suggestionFor(wanted, before, seen.items);
        if (found.item || now() - began >= pickWait) break;
        await sleep(LOOK_GAP_MS);
      }
      if (found.item) {
        const click = { action: "click", id: found.item.id, item: found.item.name, itemX: found.item.x, itemY: found.item.y };
        const no = judge(click, seen.items, { changed: true });
        if (no) return end(no);
        onStep({ action: click, page: seen, n });
        try { await actWatching(click, { act, look, before: seen, sleep, now }); } catch (error) { error.at = n; throw error; }
        picked.push(String(found.item.name).slice(0, 60));
        stale = true;
      } else if (found.shown.length) {
        return end(`typed "${String(action.text).slice(0, 40)}", but none of what came up is plainly "${String(wanted).slice(0, 40)}": ${found.shown.join(" | ")}. Choose, then go on`);
      } else pickWait = NO_PICK_WAIT_MS;
    }
  }
  return end("");
}

/** What the model is told about it. */
export const AHEAD_INSTRUCTIONS = `WORK AHEAD. Every reply costs seconds; what is in one reply is done at once. So write down all you already know you will do, on this page AND on the next ones, and the app does each step the moment it can:
- For something not on this page yet, give the words on it instead of a number: {"action": "click", "on": "Continue"}, {"action": "type", "on": "Mobile number", "text": "9876500000"}, {"action": "select", "on": "Gender", "option": "Female"}. The app waits for it, and stops and shows you the page when nothing is plainly that, so guessing the usual words costs nothing.
- A field that suggests as you type (a city, a place): add "pick" with the suggestion to take: {"action": "type", "id": 1, "text": "Chennai", "pick": "Chennai"}. The app clicks it when it comes up. So From, To, date and Search are one reply.
- Example, from a search page to the results: {"action": "type", "id": 1, "text": "Chennai", "pick": "Chennai", "then": [{"action": "type", "id": 2, "text": "Salem", "pick": "Salem"}, {"action": "type", "id": 3, "text": "2027-01-02"}, {"action": "click", "on": "Search buses"}], "expect": "buses to Salem"}. Another, from the seat map to the payment: {"action": "click", "id": 4, "then": [{"action": "click", "id": 11}, {"action": "click", "on": "Continue"}, {"action": "type", "on": "Name", "text": "Asha"}, {"action": "type", "on": "Age", "text": "28"}, {"action": "select", "on": "Gender", "option": "Female"}, {"action": "type", "on": "Mobile number", "text": "9876500000"}], "expect": "…"}.
- Before you end a list with Continue, Next or the like, ask yourself what the next page will want. When it is details you were given (name, age, gender, phone, mail, date), write those steps too.
- Stop the list only where you must first read something to choose (results, prices, a seat map), and before anything final. Up to 14 steps.`;

/** Said again at the very end, where it is heeded most. */
export const WRITE_AHEAD = 'Write down the whole way you can see from here in this one reply, also past this page: after a "Continue" or "Next" in "then" come the details the next form will ask for, by their words ("on": "Name", "on": "Age", "on": "Mobile number" …), as far as they were given to you. "reviewed" only on the click that takes a bus, a hotel or a product.';

const QUICK = new Set(["click", "type", "select", "key", "scroll"]);
/**
 * The action out of a reply that is still being written: everything up to
 * "expect" is there, and that only says what the next picture will show.
 * Null when it has to be read to the end.
 */
export function earlyAction(text, parse) {
  const start = String(text || "").indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let from = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      from = i;
      if (depth === 1 && /^"expect"\s*:/.test(text.slice(from, from + 14)) && /,\s*$/.test(text.slice(start, from))) {
        const action = parse(`${text.slice(start, from).replace(/,\s*$/, "")}}`);
        return action && QUICK.has(action.action) ? action : null;
      }
    } else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") { depth--; if (!depth) return null; }
  }
  return null;
}

/** Is this where a booking or an order ends for VetroAI: the page where the person pays? */
export const isPayPage = (page) => Boolean(page) && ((page.items || []).some((i) => /^\W*(?:pay\b|make payment|proceed to pay\W*$)/i.test(i.name || "") || (i.secret && /card|cvv|upi/i.test(i.name || "")))
  && /\b(?:pay|payment|checkout|pay now|amount)\b/i.test(`${page.title || ""} ${page.url || ""} ${(page.items || []).map((i) => i.name).join(" ")}`));
