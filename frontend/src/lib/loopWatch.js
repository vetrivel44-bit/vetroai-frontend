// Is a run going round in circles? "The same step changed nothing three times"
// (isStuck) never sees a page being scrolled on and on, because every scroll
// changes the picture, nor a run that goes down, up, down, up. Both went on to
// the step limit, several minutes of nothing.
//
// The model is warned first, then the step is refused and it is told what to
// do instead, and only when it keeps at it does the run end.

import { THUMB, UNCHANGED_AT_MOST, changedPixels } from "./screenAgent.js";

/** Scrolls (less the useful steps between them) before a warning, and before a refusal. */
export const SCROLL_WARN = 4;
export const SCROLL_MAX = 7;
/** Waits in a row on a screen where nothing moves: before a warning, and before a refusal. */
export const WAIT_WARN = 6;
export const WAIT_MAX = 20;
/** While something moves (a download, an update) it may wait longer, but not for ever. */
export const WAIT_MAX_MOVING = 60;
/** The same step on the same screen, with other steps in between: this many times is a circle. */
export const REPEAT_MAX = 3;
/** Refusals in a row, and in the whole run, before it ends. */
export const REFUSED_IN_A_ROW = 3;
export const REFUSED_IN_ALL = 8;

// (Not the arrows: those move in a menu, a list or a game.)
const SCROLL_KEYS = new Set(["PAGEDOWN", "PAGEUP", "HOME", "END"]);
const idle = (a) => a.action === "wait" || a.action === "move";
const scrolls = (a) => a.action === "scroll" || (a.action === "key" && SCROLL_KEYS.has(String(a.key || "").toUpperCase()));

/**
 * What it has seen, in its own words. Each step is shown one picture and
 * nothing of the ones before, so on a long list it forgot the best one it had
 * found and scrolled back up to look for it, again and again.
 */
export const NOTE_INSTRUCTIONS = `You see only this one picture: whatever scrolls away or closes is forgotten. So when the picture shows something you will need later (a name with its price and rating, the best choice so far, a time, a number), add "note" to your reply, short: "note": "Zoomer 101: 4.3, ₹1073, best so far under ₹1500". Your notes are given back to you under YOUR NOTES. Trust them: don't go back to look at the same thing again.`;
const NOTES_KEPT = 14;
export function noteBook() {
  const notes = [];
  return {
    add(text) {
      const note = String(typeof text === "string" ? text : "").replace(/\s+/g, " ").trim().slice(0, 240);
      if (!note || notes.includes(note)) return;
      notes.push(note);
      if (notes.length > NOTES_KEPT) notes.shift();
    },
    text: () => (notes.length ? `YOUR NOTES (what you saw earlier in this task):\n${notes.map((n) => `- ${n}`).join("\n")}` : ""),
  };
}

/** Scrolling is the job itself ("scroll through my feed", "watch reels"). */
export const wantsScrolling = (goal = "") => /\b(?:scroll\w*|reels?|shorts|feed)\b/i.test(String(goal));

// A clock or a blinking cursor is not a different screen.
const SAME_SCREEN = Math.round(THUMB.width * THUMB.height * 0.004);

const near = (n) => (Number.isFinite(Number(n)) && n !== "" && n != null ? Math.round(Number(n) / 30) : "");
const signature = (chain) => JSON.stringify(chain.filter((a) => !idle(a)).map((a) => [
  a.action, a.id ?? (a.x === undefined && a.on ? a.on : ""), (a.places || []).join("|"), ...(a.id === undefined ? [near(a.x), near(a.y)] : []), String(a.text ?? "").trim(), String(a.key ?? "").toUpperCase(), a.option ?? "", a.url ?? a.app ?? a.to ?? "", a.action === "write_table" ? JSON.stringify(a.rows ?? "").slice(0, 400) : a.about ?? "", a.action === "scroll" ? Math.sign(Number(a.amount) || 1) : "",
]));

export const SCROLL_WARNING = "You have been scrolling for several steps. Don't go on looking for something better: a list like this can go on for ever. Pick the best of what you have already seen, or use the page's search box, filter or sort.";
export const SCROLL_REFUSED = "Not done: too much scrolling. Do something else now: choose the best of what you have seen so far, use the search box, a filter or a sort, or go to the item by its number. If what the goal needs really isn't here, reply done with success false and say what is missing";
export const REPEAT_REFUSED = "Not done: you have already done exactly this on this same screen several times, and it led back here. Try a different way, or reply done with success false and say what is in the way";
export const END_REFUSED = "Not done: this can't be scrolled any further that way. Choose from what is here, or do something else";
export const NEAREST_REFUSED = "Not done: this was just measured, and the distances are in the log above. Choose the nearest and go on";
export const WAIT_WARNING = "You have waited several times in a row. If nothing is visibly loading, act on what is on the screen now.";
export const WAIT_REFUSED = "Not done: waited long enough. Act on what is on the screen, or reply done with success false and say what never finished loading";

/**
 * One run's memory of its steps.
 *   warning()                      a line for the next step's prompt, or ""
 *   judge(chain, { thumb, page, lastChanged })
 *                                  before a step is carried out: { ok } or { ok: false, note, stop }
 */
export function loopWatch(goal = "") {
  const mayScroll = wantsScrolling(goal);
  const taken = []; // { sign, thumb, page }
  let scrolled = 0;
  let waited = 0; // in a row, all of them
  let still = 0; // those on a screen where nothing moved
  let waitThumb = null;
  let inARow = 0;
  let inAll = 0;

  const refuse = (note, why) => {
    inARow++;
    inAll++;
    return { ok: false, note, stop: inARow >= REFUSED_IN_A_ROW || inAll >= REFUSED_IN_ALL ? why : "" };
  };
  const sameScreen = (a, b) => Boolean(a.page && a.page === b.page) || Boolean(a.thumb && b.thumb && changedPixels(a.thumb, b.thumb) <= SAME_SCREEN);

  return {
    warning() {
      if (!mayScroll && scrolled >= SCROLL_WARN) return SCROLL_WARNING;
      return still >= WAIT_WARN ? WAIT_WARNING : "";
    },
    judge(chain, { thumb = null, page = "", lastChanged = null } = {}) {
      const doing = chain.filter((a) => !idle(a));
      if (!doing.length) {
        if (still >= WAIT_MAX || waited >= WAIT_MAX_MOVING) return refuse(WAIT_REFUSED, "it waited a long time and nothing more loaded.");
        waited++;
        if (!(waitThumb && thumb && changedPixels(waitThumb, thumb) > UNCHANGED_AT_MOST)) still++;
        waitThumb = thumb;
        return { ok: true };
      }
      const scrolling = doing.every(scrolls);
      if (scrolling && !mayScroll && scrolled >= SCROLL_MAX) {
        return refuse(SCROLL_REFUSED, "it kept scrolling without finding what the task needs.");
      }
      const now = { sign: signature(chain), thumb, page };
      // The same step twice running is something else: pressing + five times,
      // or a click that does nothing, which isStuck ends.
      const before = taken[taken.length - 1];
      const again = before?.sign === now.sign;
      if (again && scrolling && lastChanged === false) return refuse(END_REFUSED, "it reached the end of the page without finding what the task needs.");
      if (again && chain[0].action === "nearest") return refuse(NEAREST_REFUSED, "it kept measuring the same places.");
      if (before && !again) {
        const times = taken.filter((t) => t.sign === now.sign && sameScreen(t, now)).length;
        if (times >= REPEAT_MAX) return refuse(REPEAT_REFUSED, "it kept coming back to the same place.");
      }
      taken.push(now);
      waited = 0;
      still = 0;
      waitThumb = null;
      inARow = 0;
      // One useful step doesn't wipe out a long scroll: scroll, click, scroll,
      // click is the same loop, only slower.
      scrolled = scrolling ? scrolled + 1 : Math.max(0, scrolled - 2);
      return { ok: true };
    },
  };
}
