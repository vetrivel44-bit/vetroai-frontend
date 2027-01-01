import { isDocJob, isSheetJob, needsFacts } from "./sheetWork.js";

// The parts of Computer's screen-control loop (ComputerUI runComputerAgent)
// that decide where a click goes, whether it did anything, and whether the
// task is really finished.
//
// The model used to give pixel positions on a downscaled screenshot, was never
// told when a click changed nothing, and any "done" (even running out of
// steps) was reported as a completed task. Now it points on a 0-1000 grid,
// the format vision models like Gemini are trained to point in; every action
// is checked against the next screenshot; repeating a click that does nothing
// stops the run; and "done" counts only when the model says it succeeded and
// says so again on a fresh screenshot.

/** Model coordinates run from 0 to GRID across the screenshot, in both directions. */
export const GRID = 1000;

/**
 * How the step prompt explains coordinates to the model. It wins over the
 * server's own prompt, which a server not yet updated may still say pixels in.
 */
export const GRID_INSTRUCTIONS = `Coordinates are on a 0-${GRID} grid over the screenshot, not pixels, whatever else you were told about them: x = 0 is its left edge and x = ${GRID} its right edge; y = 0 is its top and y = ${GRID} its bottom. Point at the centre of what you want to click. (The picture is the whole screen squeezed to 1000 x 1000, so shapes look a little narrow or tall.)`;

/**
 * Added to the step prompt when the desktop app can open apps itself
 * (1.2.0 on): one sure step instead of Start, typing a name and Enter, which
 * went wrong when the search box opened on another tab or a letter was lost.
 */
export const OPEN_INSTRUCTIONS = `One more action is allowed here, whatever else you were told about the list of actions: {"action": "open", "app": "Google Chrome"} opens an installed app by its name, and {"action": "open", "url": "https://example.com"} opens a web address in the default browser. To open an app or a website, always use "open" first; do not press META and type its name unless "open" failed. After "open", the next screenshot shows the app; use "wait" if it is still loading. To search, go straight to the results in one step instead of clicking a search box and typing: {"action": "open", "url": "https://www.google.com/search?q=apj+abdul+kalam"} for the web, "https://www.youtube.com/results?search_query=..." for YouTube, "https://www.amazon.in/s?k=..." for Amazon. To play a video on YouTube, use {"action": "open", "youtube": "the real title"}: it finds the top video and opens it already playing, so there is no thumbnail to click. When they leave the song to you ("a song you like", "tamil song that u like"), the title must be a real song, never those words. A browser named in the goal ("in chrome") is opened with "open" first, then the search address goes in its address bar (CTRL+L, type it, ENTER).`;

/**
 * The run is judged on finishing the whole goal. A run that stopped at "the
 * results are on the screen, click the video yourself" or typed "song name"
 * into YouTube's search box was no use to anyone.
 */
export const FINISH_INSTRUCTIONS = `Finish the whole goal yourself, every part of it, in order: searching, opening a result, clicking a video so it plays, scrolling to find something are all yours to do, never the human's. Say "done" with success true only when the last part is visibly done (the video is playing, the page asked for is open). Never type placeholder words like "song name" or "query": when the goal leaves a choice open ("play a song", "a video about X"), pick a sensible popular one yourself and go on. Scroll only to reach something, not to hunt for something better: lists can go on for ever, so after about three screens choose the best of what you have seen, or use the search box, a filter or a sort.`;

/** An app or a site: open it once, then do the task there, as fast as a sure click allows. */
export const TASK_INSTRUCTIONS = `An app or a website: open it in one step, then do the task on that screen and nowhere else. Do not search for instructions and do not stop until the task is visibly finished. The person may use their own mouse while you work: that is never a reason to stop, wait or ask. A click goes to the place you give it, wherever the mouse is, so find the control in this picture and carry on.`;

/** Game controls and progress are checked on screen, not guessed from the goal. */
export const GAME_INSTRUCTIONS = `A game: play it yourself and finish the goal shown on screen. Read the visible score, controls, turn, and game state before each action. Do not claim a win or finished game without visible evidence. If a prompt or dialog asks for a choice, make the sensible in-game choice and continue. Play fast, above all when there is a clock: decide at once, and put every move you are already sure of in one reply ("then"), as in a puzzle, a sudoku or a card game where nobody plays in between; one move at a time only when the other side answers. Look at the clock, and never let it run out over a perfect move. Play the computer unless the goal says who else.`;

/** Game rules go only to the goals they are about: every line of the prompt is read again on every step. */
export function situationNotes(goal = "") {
  const text = String(goal);
  return [
    ...(/\b(?:games?|chess|win|solitaire|minesweeper|sudoku|puzzle|level|score)\b/i.test(text) ? [GAME_INSTRUCTIONS] : []),
  ];
}

/** Whatever comes up in between is part of the task, not a reason to stop. */
export const BLOCKER_INSTRUCTIONS = `ANYTHING CAN COME UP IN BETWEEN: an update, a notice, an error, a permission question, an advert, a call, another app's window. Deal with it yourself, whatever it is, then go back and finish the goal from where it was cut off. Check on screen what was already done, so nothing is done or sent twice.
- Something covers the app: click the button that lets the task go on (Update, Continue, Next, Install, Finish, I Agree, Accept, OK, Got it), or the one that puts it off when the task doesn't need it (Not now, Remind me later, Skip, Decline for a call, Close, the X).
- The app itself must be updated ("Couldn't Update Automatically"): click UPDATE and go through what opens: its installer's Next and Install, or the Microsoft Store's Update or Get. While it downloads, "wait" 10 seconds at a time. Then open the app again and do the part that was lost.
- An error, "not connected" or "not responding": Retry, or wait, once or twice; then close and open the app again; then find another way to the same result.
- Another window came to the front: bring the right app back and carry on.
- Never lose the person's work: leave an unsaved file alone, or choose Save or Cancel, never Don't save. Never restart or shut down the computer.
- Never buy, renew, pay or delete anything to get past it, and never install something the app didn't ask for.
Stop only for what the person alone can do: signing in, scanning a QR code, a password or OTP, a Windows permission (admin) box. Then reply done with success false, and in "needs" say in plain words exactly what to click or do.`;

/**
 * Has the model say, with each action, what the screen should show if it
 * worked. The next step holds it to that (checkLastAction), so a click that
 * missed or text typed into the wrong place is caught and put right, instead
 * of the run carrying on as if it had worked.
 */
export const EXPECT_INSTRUCTIONS = `Add "expect" to every action except "done": one short sentence (10 words at most) saying what the next screenshot will show if all of it worked (for example "the address bar shows youtube.com", "the Save dialog is open", "the message box contains Hello").`;

/** How typing works, for the step prompt. */
export const TYPE_INSTRUCTIONS = `Typing: "type" adds text where the cursor is, after any text already there. Add "clear": true to replace what the field holds instead; use it whenever a field might already have text in it, and always when typing something again. In a browser, CTRL+L selects the whole address bar, so typing after it replaces the address. In Calculator and other number fields, type * to multiply and / to divide, never × or ÷ or the letter x.`;

// A local app, not a website. Searching inside one of these is still a click job.
const LOCAL_APP = /\b(notepad|word|excel|powerpoint|spotify|calculator|vlc|whatsapp|telegram|settings|paint|finder|explorer)\b/i;

/**
 * A web search the desktop can open in one step, instead of clicking a search
 * box and typing (that miss is what made "search for …" fail). Empty when the
 * task is not a search, or it belongs in a local app, or YouTube (that path
 * opens the video itself).
 */
export function parseAgentAction(text) {
  const action = firstJsonObject(String(text || "").replace(/```(?:json)?/gi, "")) || taggedAction(text);
  if (!action || typeof action.action !== "string") return null;
  const out = { ...action };
  for (const key of ["x", "y", "fromX", "fromY", "toX", "toY", "amount"]) {
    if (out[key] != null && out[key] !== "" && Number.isFinite(Number(out[key]))) out[key] = Number(out[key]);
  }
  return out;
}

/** The same action written as tags (<parameter name="action">click</parameter>), which some models slip into. */
function taggedAction(text) {
  const out = {};
  for (const [, name, value] of String(text || "").matchAll(/<parameter name="(\w+)">([\s\S]*?)<\/parameter>/g)) {
    try { out[name] = JSON.parse(value); } catch { out[name] = value.trim(); }
  }
  return Object.keys(out).length ? out : null;
}

/** How often a reply that isn't an action is asked for again before stopping. */
export const MAX_UNREADABLE_REPLIES = 2;
export const ACTION_ONLY_PROMPT = "Your last reply was not an action, so nothing was done. Don't introduce yourself or explain: look at the picture and reply with only the one JSON object for the next step.";

function firstJsonObject(text) {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "{") continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(text.slice(i, j + 1)); } catch { break; }
        }
      }
    }
    // Still being written (or cut off): an action inside its "then" list is a
    // later step, never the one to do now.
    if (depth > 0 && /^\{\s*"/.test(text.slice(i))) return null;
  }
  return null;
}

export function directBrowseUrl(goal) {
  const text = String(goal || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 500 || /\b(youtube|\byt\b)\b/i.test(text)) return "";
  if (LOCAL_APP.test(text) && !/\b(chrome|google|browser|amazon)\b/i.test(text)) return "";
  if (/\bclick\b/i.test(text) && !/\b(search|google|amazon)\b/i.test(text)) return "";
  const found = text.match(/\b(?:search(?:\s+for)?|google|look up|find)\s+(.+)$/i);
  if (!found) return "";
  const q = found[1]
    .replace(/\s+(?:in|on|using|with)\s+(?:the\s+|my\s+)?(?:google\s+)?(?:chrome|browser|google|a new tab|new tab|amazon(?:\.in)?)\b.*$/i, "")
    .replace(/^(?:for|about)\s+/i, "")
    .replace(/[?.!]+$/, "")
    .trim();
  if (q.length < 2) return "";
  const query = encodeURIComponent(q.slice(0, 180));
  if (/\bamazon\b/i.test(text)) return `https://www.amazon.in/s?k=${query}`;
  return `https://www.google.com/search?q=${query}`;
}

/**
 * A job the desktop can finish without a vision model: open an app, or open
 * an app and type what was asked. A screen step costs a model call, and the
 * vision model's daily cap is what stopped "open Notepad and write …".
 * Null when the job needs looking at the screen (search, click, a website).
 */
export function scriptedDesktopPlan(goal) {
  const text = String(goal || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 600 || isSheetJob(text)) return null;
  // "… and write all the districts": those are looked up, not typed as words.
  if (isDocJob(text) && needsFacts(text)) return null;
  if (/\b(search|google|click|scroll|website|https?:|youtube|amazon)\b/i.test(text)) return null;
  // A message goes to a person, and the app may first want an update: that
  // needs looking at. "open whatsapp and send hi to Kumar" was taken for an
  // app of that name.
  if (/\b(?:whats?\s*app|telegram|signal|instagram|messenger|teams|slack|discord|skype)\b/i.test(text)) return null;
  // More to do after the typing ("… and save it"): not one step.
  if (/\b(?:and|then)\s+(?:then\s+)?(?:send|save|print|close|press|open|share|e-?mail|mail|copy|delete)\b/i.test(text)) return null;

  const write = text.match(/^(?:please\s+)?(?:open|launch|start)\s+(?:the\s+|my\s+)?(.+?)\s+and\s+(?:write|type|put|enter|add)\s+(.+)$/i);
  if (write) {
    const app = write[1].replace(/\s+(?:app|application)$/i, "").trim();
    let body = write[2].replace(/[?.!]+$/, "").trim()
      .replace(/^(?:in\s+)?(?:my\s+|a\s+|the\s+)?(?:shopping\s+list|list|note|message|text)\s*:\s*/i, "");
    if (!app || app.length > 40 || body.length < 1 || body.length > 2000) return null;
    if (body.includes(",") && !body.includes("\n") && body.length < 500) {
      body = body.split(/\s*,\s*/).filter(Boolean).join("\n");
    }
    return [
      { action: "open", app },
      { action: "type", text: body, clear: true },
      { action: "done", success: true, summary: `Opened ${app} and wrote it.` },
    ];
  }

  const onlyOpen = text.match(/^(?:please\s+)?(?:open|launch|start)\s+(?:the\s+|my\s+)?([a-z0-9][\w .+-]{1,40})$/i);
  if (!onlyOpen) return null;
  const app = onlyOpen[1].replace(/\s+(?:app|application)$/i, "").trim();
  // Words that join a second thing on are not part of an app's name.
  if (!app || /\b(?:and|then|to|so|which|that|n)\b/i.test(app)) return null;
  return [
    { action: "open", app },
    { action: "done", success: true, summary: `Opened ${app}.` },
  ];
}

// A sum to work out, like "245 × 18 =" or "12.5 x 4": digits and operators only.
const SUM = /^[\d\s.,()+\-*/×÷xX=%^]+$/;

/**
 * A "type" action made safe to carry out. A sum's × and ÷ (and an x between
 * numbers) become * and /: those are the keys that multiply and divide, and
 * text with × in it was pasted, and Calculator threw the × away, so
 * 245 × 18 came out as 24518. Typing text again that one of the last few
 * actions typed replaces the field's text instead of adding to it: a retry
 * put "weather in chennai" in Chrome's address bar three times over.
 * `recent`: the last actions carried out, oldest first.
 */
export function prepareTypeAction(action, recent = [], { keep = false } = {}) {
  if (action?.action !== "type") return action;
  let text = String(action.text ?? "");
  if (SUM.test(text) && /\d/.test(text)) {
    text = text.replace(/×/g, "*").replace(/÷/g, "/").replace(/(\d)\s*[xX]\s*(?=\d)/g, "$1*");
  }
  // (Only for a spreadsheet or a document.) The same value comes again and again ("31°C"), typing
  // replaces a cell by itself, and CTRL+A selects the whole table: ENTER then
  // went back to its top, and the rows there were written over. In a document it
  // would replace the whole text.
  if (keep && !/\b(?:file ?name|save|dialog|search|address|name box|rename|replace)\b/i.test(`${action.field || ""} ${action.on || ""} ${action.item || ""} ${action.expect || ""}`)) {
    const { clear: _clear, ...cell } = action;
    return { ...cell, text };
  }
  const retyping = (recent || []).slice(-4).some((a) => a?.action === "type" && String(a.text ?? "").trim() === text.trim());
  const clear = action.clear === true || action.clear === "true" || retyping;
  return { ...action, text, ...(clear ? { clear: true } : {}) };
}

/**
 * The step prompt's check of the last action: what the model expected, and
 * whether the screen changed at all. Empty when there is nothing to check.
 */
export function checkLastAction(last) {
  if (!last) return "";
  const expected = String(last.expect || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!expected && last.changed !== false) return "";
  return [
    "CHECK YOUR LAST ACTION FIRST, before choosing the next one.",
    expected ? `You expected: "${expected}". Look for exactly that in this screenshot.` : "",
    last.changed === false ? "The screen is the same as before that action, so it had no effect." : "",
    "If the screenshot does not show what you expected, the action did not work: do not carry on as if it had. Put it right first: to fix text in a field, use \"type\" with \"clear\": true, which replaces what the field holds (typing again without it adds to the text that is already there), wait if the app is still loading, press ESCAPE to close something that opened by mistake, or do it another way. Say in \"reasoning\" what you saw.",
  ].filter(Boolean).join(" ");
}

const POINT_KEYS = [["x", "y"], ["fromX", "fromY"], ["toX", "toY"]];

/**
 * The action with its grid coordinates turned into pixels of the image the
 * model saw (`width` x `height`). A value past the grid can only be a pixel
 * position (a model ignoring the grid): it is then taken as one.
 */
export function gridToPixels(action, width, height) {
  const out = { ...action };
  const pixels = POINT_KEYS.some(([kx, ky]) => Number(action[kx]) > GRID || Number(action[ky]) > GRID);
  for (const [kx, ky] of POINT_KEYS) {
    if (typeof action[kx] !== "number" || typeof action[ky] !== "number") continue;
    if (pixels) {
      out[kx] = Math.max(0, Math.min(width - 1, Math.round(action[kx])));
      out[ky] = Math.max(0, Math.min(height - 1, Math.round(action[ky])));
    } else {
      out[kx] = Math.round((Math.max(0, Math.min(GRID, action[kx])) / GRID) * (width - 1));
      out[ky] = Math.round((Math.max(0, Math.min(GRID, action[ky])) / GRID) * (height - 1));
    }
  }
  return out;
}

/**
 * Size of the grayscale copy of each screenshot that the next one is compared
 * with. Large enough that a ticked check box or one typed letter still shows.
 */
export const THUMB = { width: 640, height: 360 };

/**
 * How many pixels of two same-size grayscale copies (arrays of 0-255) differ
 * by more than `tolerance`. Copies that can't be compared count as all changed.
 */
export function changedPixels(a, b, tolerance = 10) {
  if (!a || !b || a.length !== b.length || !a.length) return Infinity;
  let changed = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > tolerance) changed++;
  return changed;
}

/**
 * At most this many changed pixels and the screen counts as unchanged. The
 * same screen gives 0; a ticked check box, a focus ring or one typed letter
 * give more. Set this low on purpose: when the model is told that nothing
 * changed, that has to be true, or it would give up on a click that worked.
 */
export const UNCHANGED_AT_MOST = 4;

/**
 * Before each action: is the screen still the one the step was planned on?
 * The person moving their mouse never holds a run up: a click carries its own
 * place and puts the pointer there itself. Only a screen that really looks
 * different (2% of it: they opened or closed something) is looked at again
 * before acting. Desktop apps up to 1.3 say when the mouse moved, so there the
 * screen is compared only then; later ones never do, their pointer is their
 * own. `thumbOf(dataUrl)` makes the comparison copy.
 */
export const CHANGED_BY_HAND = Math.round(THUMB.width * THUMB.height * 0.02);
export async function screenMovedOn(desktop, plannedThumb, thumbOf) {
  if (desktop?.ownMouse || !plannedThumb || !thumbOf) return false;
  try {
    if (desktop?.handsOn && !(await desktop.handsOn())?.moved) return false;
    const now = await thumbOf(await desktop.screenshot());
    return changedPixels(plannedThumb, now) > CHANGED_BY_HAND;
  } catch {
    return false;
  }
}

/** A run that gives up because the person used their mouse is sent on, at most this often. */
export const MAX_MOUSE_EXCUSES = 2;
export const KEEP_GOING_NOTE = "Not stopped: the person using their own mouse is fine and is never a reason to stop, wait or ask. Find what you need in this picture and carry on with the goal";
/** Did it give up only because the mouse was moved? */
export const blamesMouse = (action) => action?.action === "done" && doneVerdict(action) === "failure"
  && /\b(?:you|user|person|human|someone|they|by hand|manual(?:ly)?)\b[^.]*\b(?:mouse|cursor|pointer)\b|\b(?:mouse|cursor|pointer)\b[^.]*\b(?:mov(?:ed|ing|ement)|in use|being used|used|by hand|taken)\b|\bmov(?:e|ed|ing) (?:your|the|their) (?:mouse|cursor|pointer)\b/i.test(`${action.needs || ""} ${action.summary || ""} ${action.reasoning || ""}`);

/** Grayscale copy of RGBA pixel data, for changedPixels. */
export function grayscale(rgba) {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  return out;
}

/** Fewer changed pixels than this in the app is a cursor, not typed text. */
export const TYPED_AT_LEAST = 40;
// The app without the taskbar and the menu bar: a clock ticking there passed
// for the name having been typed.
const appArea = (thumb) => (thumb?.length === THUMB.width * THUMB.height ? thumb.subarray(Math.round(THUMB.height * 0.035) * THUMB.width, Math.round(THUMB.height * 0.93) * THUMB.width) : null);
/** Did what was typed show up? Copies that can't be compared count as yes. */
export const showedUp = (before, after) => changedPixels(appArea(before), appArea(after)) >= TYPED_AT_LEAST;
/** A picture with nothing in it: the screen is locked, off, or behind a Windows permission box. */
export const isBlank = (thumb) => Boolean(thumb?.length) && thumb.every((v) => v < 8);
export const CANT_SEE = "I can't see your screen. It may be locked, or Windows may be asking for permission.";
export const CANT_SEE_NEEDS = "unlock the computer, or answer the Windows box, then reply “continue”";

/**
 * Waits until two pictures in a row are the same (an app has finished
 * opening), at most `tries` looks. Gives the last one.
 */
export async function untilSettled(look, { tries = 8, gapMs = 450, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let last = await look();
  for (let i = 1; i < tries; i++) {
    await sleep(gapMs);
    const now = await look();
    if (!showedUp(last, now)) return now;
    last = now;
  }
  return last;
}

/**
 * The screen, tried again when it can't be seen for a moment: a lock screen or
 * a permission box used to end the whole task. `ready(shot)` says it shows something.
 */
export async function lookPatiently(look, { ready = async () => true, tries = 5, gapMs = 2000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let problem = null;
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(gapMs);
    try {
      const shot = await look();
      if (await ready(shot)) return shot;
      problem = null;
    } catch (error) {
      if (isControlStopped(error)) throw error;
      problem = error;
    }
  }
  throw Object.assign(new Error(CANT_SEE), { cantSee: true, cause: problem });
}

/** Told once before a run that repeats a step with no effect is ended. */
export const STUCK_NOTE = "That did nothing three times. Do it another way: the keyboard (TAB to the button, then ENTER), another button or the X, close and open the app again, or another route to the same result";

/** What makes two actions "the same thing again" (coordinates within a small radius). */
function sameAction(a, b) {
  if (!a || !b || a.action !== b.action) return false;
  const near = (k) => Math.abs((Number(a[k]) || 0) - (Number(b[k]) || 0)) <= 15;
  return near("x") && near("y") && ["text", "key", "id", "option", "url"].every((k) => String(a[k] ?? "") === String(b[k] ?? ""));
}

/**
 * Whether the run is stuck: the last `times` actions were the same action at
 * (about) the same place, and none of them changed the screen.
 * `history`: [{ action (in grid coordinates), changed: boolean | null }].
 */
export function isStuck(history, times = 3) {
  if (!history || history.length < times) return false;
  const last = history.slice(-times);
  const chain = (h) => h.chain || [h.action];
  const first = chain(last[0]);
  return last.every((h) => h.changed === false && chain(h).length === first.length && chain(h).every((a, i) => sameAction(a, first[i])));
}

/**
 * What a "done" reply means: "success" when the model says the goal is
 * reached (or, from an older reply, doesn't say either way), "failure" when it
 * says it couldn't or shouldn't go on.
 */
export function doneVerdict(action) {
  return action?.success === false || action?.success === "false" ? "failure" : "success";
}

/** The line the step prompt adds after the model has said it's finished, to have it check. */
export const CONFIRM_PROMPT = "You said the goal is reached. This is a fresh screenshot taken after a short pause. Reply done with success true only if this screenshot itself shows the goal achieved, and say what on the screen shows it. If it doesn't, carry on with the next action, or reply done with success false and say what is in the way.";

/**
 * The run's reply, outcome first (it is what the phone shows for a Dispatch
 * task), then the steps it took.
 * outcome: "done" | "failed" | "stopped".
 */
export function finalMessage({ outcome, summary = "", steps = [], needs = "" }) {
  const head = needs ? `**I need this from you:** ${needs}${summary ? `\n\n${summary}` : ""}\n\nReply here and I'll carry on from where I stopped.`
    : outcome === "done" ? `**Done:** ${summary || "the goal is reached."}`
    : outcome === "stopped" ? `**Stopped.** ${summary}`.trim()
    : `**Couldn't finish:** ${summary || "the task wasn't completed."}`;
  if (!steps.length) return head;
  const shown = steps.slice(-25);
  const skipped = steps.length - shown.length;
  return `${head}\n\n**Steps**\n${skipped ? `_(${skipped} earlier step${skipped > 1 ? "s" : ""} not shown)_\n` : ""}${shown.map((s, i) => `${skipped + i + 1}. ${s}`).join("\n")}`;
}

/** A short line for each action, in the model's own (grid) coordinates. */
export function describeAgentAction(action) {
  const at = (x, y) => `(${Math.round(x)}, ${Math.round(y)})`;
  switch (action.action) {
    case "click": if (action.id == null && action.x == null && action.on) return `Click "${action.on}"`;
      if (action.id != null) return `${action.double ? "Double-click" : "Click"} [${action.id}] "${action.item || ""}"`;
      return `${action.double ? "Double-click" : "Click"} ${action.button || "left"} at ${at(action.x, action.y)}`;
    case "move": return `Move to ${at(action.x, action.y)}`;
    case "type": if (action.id == null && action.x == null && action.on) return `Type "${String(action.text || "").slice(0, 40)}" in "${action.on}"`;
      return `${action.clear ? "Replace the text with" : "Type"} "${String(action.text || "").slice(0, 40)}"${action.id != null ? ` in [${action.id}] "${action.item || ""}"` : ""}${action.enter ? " and press ENTER" : ""}`;
    case "select": if (action.id == null) return `Choose "${String(action.option || "").slice(0, 60)}" in "${action.on || ""}"`;
      return `Choose "${String(action.option || "").slice(0, 60)}" in [${action.id}] "${action.item || ""}"`;
    case "nearest": return `Measure which is nearest: ${(Array.isArray(action.places) ? action.places : []).join(", ").slice(0, 200)}`;
    case "key": return `Press ${[...(action.modifiers || []), action.key].join("+")}`;
    case "scroll": return `Scroll ${Number(action.amount) > 0 ? "down" : "up"}${typeof action.x === "number" && typeof action.y === "number" ? ` at ${at(action.x, action.y)}` : ""}`;
    case "drag": return `Drag from ${at(action.fromX, action.fromY)} to ${at(action.toX, action.toY)}`;
    case "copy": return "Copy to clipboard";
    case "write_table": return `Write a table of ${Array.isArray(action.rows) ? action.rows.length : "all the"} rows${typeof action.x === "number" ? ` from ${at(action.x, action.y)}` : ""}`;
    case "get_table": return `Look up ${String(action.about || "").slice(0, 100)}`;
    case "paste": return action.text ? `Paste "${String(action.text).slice(0, 40)}"` : "Paste from clipboard";
    case "open": return action.youtube ? `Play the top YouTube video for "${String(action.youtube).slice(0, 60)}"` : `Open ${String(action.url || action.app || "").slice(0, 80)}${action.tab ? " in a new tab" : ""}`;
    case "tab": return `Go to tab ${action.to ?? ""}`;
    case "close_tab": return `Close tab ${action.to ?? ""}`;
    case "wait": return `Wait ${waitSeconds(action)}s for the screen to settle`;
    case "done": return action.summary || "Done";
    default: return `Unrecognized action: ${action.action}`;
  }
}

/** How long a "wait" action waits: 0.5 to 10 seconds, 2 by default. */
export function waitSeconds(action) {
  const s = Number(action?.seconds);
  return Number.isFinite(s) ? Math.max(0.5, Math.min(10, Math.round(s * 10) / 10)) : 2;
}

/**
 * A "key" action as the desktop app takes it. Only CTRL/SHIFT/ALT are held,
 * and META (Start) is pressed alone: "META + CTRL+SHIFT" or "ENTER + META"
 * fire stray shortcuts instead of opening the Start menu.
 */
export function normalizeKeyAction(action) {
  if (action?.action !== "key") return action;
  const [key, ...inKey] = String(action.key || "").split("+").map((p) => p.trim()).filter(Boolean).reverse();
  const name = String(key || action.key || "").toUpperCase();
  const mods = [...inKey.reverse(), ...(Array.isArray(action.modifiers) ? action.modifiers : [])]
    .map((m) => String(m).toUpperCase()).map((m) => (m === "CONTROL" ? "CTRL" : m))
    .filter((m, i, all) => ["CTRL", "SHIFT", "ALT"].includes(m) && all.indexOf(m) === i);
  return { ...action, key: name, modifiers: ["META", "WIN", "CMD", "SUPER", "START"].includes(name) ? [] : mods };
}

/**
 * Carries out one action on the desktop app (`desktop` = window.vetroDesktop).
 * Coordinates are already real screenshot pixels. "wait" only waits.
 */
export async function performDesktopAction(desktop, action, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  // VetroAI's own browser carries out the action, and waits for the page, itself.
  if (desktop.ownBrowser) {
    if (action.action === "wait") return sleep(waitSeconds(action) * 1000);
    if (action.action === "open" && !action.url) throw new Error("only websites open here: give a \"url\"");
    return desktop.act(action);
  }
  switch (action.action) {
    case "move": return desktop.moveMouse(Number(action.x), Number(action.y), action.duration);
    case "click":
      // From 1.2.0 the app moves and clicks as one action, so a mouse moved
      // by hand in between can't send the click somewhere else.
      if (desktop.version && desktop.version >= "1.2.0") return desktop.click(action.button || "left", Boolean(action.double), Number(action.x), Number(action.y));
      await desktop.moveMouse(Number(action.x), Number(action.y), 150);
      return desktop.click(action.button || "left", Boolean(action.double));
    case "type":
      // With a position: into that field first, as one action.
      if (typeof action.x === "number" && typeof action.y === "number") {
        await performDesktopAction(desktop, { action: "click", x: action.x, y: action.y }, { sleep });
        await sleep(80);
      }
      // Select what the field holds first, so the text replaces it.
      if (action.clear) {
        await desktop.pressKey("A", ["CTRL"]);
        await sleep(80);
      }
      {
        const typed = await desktop.typeText(String(action.text || "").slice(0, 2000));
        if (action.enter === true || action.enter === "true") await desktop.pressKey("ENTER", []);
        return typed;
      }
    case "key": return desktop.pressKey(action.key, action.modifiers || []);
    case "scroll": {
      const amount = Number(action.amount) || 0;
      const at = typeof action.x === "number" && typeof action.y === "number";
      // An older desktop app scrolls wherever the cursor is: point it first.
      if (at && desktop.version && desktop.version < "1.1.0") await desktop.moveMouse(action.x, action.y, 120);
      return at ? desktop.scroll(amount, action.x, action.y) : desktop.scroll(amount);
    }
    case "drag": return desktop.drag(Number(action.fromX), Number(action.fromY), Number(action.toX), Number(action.toY), action.duration);
    case "copy": {
      if (desktop.copy) return desktop.copy();
      await desktop.pressKey("C", ["CTRL"]);
      await sleep(150);
      return desktop.readClipboard();
    }
    case "paste": {
      if (desktop.paste) return desktop.paste(action.text ? String(action.text) : "");
      if (action.text) await desktop.writeClipboard(String(action.text));
      return desktop.pressKey("V", ["CTRL"]);
    }
    case "open": {
      if (!desktop.openApp) throw new Error("this computer's VetroAI can't open apps directly: press META, type the app's name, then press ENTER");
      const result = await desktop.openApp(String(action.app || ""), String(action.url || ""));
      // The window takes a moment to appear; the next screenshot should show it.
      await sleep(400);
      return result;
    }
    case "wait": return sleep(waitSeconds(action) * 1000);
    default: throw new Error(`"${action.action}" isn't an action VetroAI can take`);
  }
}

/** Added to an action's line in the log when the person moved the mouse during it. */
export const USER_MOVED_NOTE = " — the person at the computer moved their mouse meanwhile, which is fine: go by this screenshot and carry on";

/** The desktop app refused because control was turned off (Stop, Ctrl+Shift+X). */
export const isControlStopped = (error) => /computer control is disabled/i.test(String(error?.message || error || ""));

/** The useful part of an error from the desktop app ("Error invoking remote method 'computer:key': Error: …"). */
export const actionErrorText = (error) => String(error?.message || error || "it failed").replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "").replace(/\.$/, "");

/** Actions in a row that may fail (the model is told why) before the run stops. */
export const MAX_ACTION_ERRORS = 3;

/** A step request worth trying again: busy, rate limited, or the network blinked. */
export const retryableStatus = (status) => status === 408 || status === 429 || status === 502 || status === 503 || status === 504;
export const STEP_RETRY_DELAYS_MS = [1500, 3000, 6000];
/**
 * How long to wait when the model is busy or the internet is gone for a
 * moment, or 0 when waiting won't help. "Rate limited, try again in about 30
 * seconds" ended a conversation half way.
 */
export const MAX_BUSY_WAITS = 8;
export function busyWait(error) {
  const text = String(error?.message || error || "");
  if (/\b(?:daily|plan|credits?|quota|upgrade|sign in|log ?in|today)\b/i.test(text)) return 0;
  const named = text.match(/\bin (?:about )?(\d+)\s*s(?:ec|\b)/i);
  if (named) return Math.min(60, Math.max(3, Number(named[1]))) * 1000;
  return /rate.?limit|too many|busy|overload|try again|timed? ?out|timeout|temporar|unavailable|failed to fetch|network|load failed|server error: 5|did not return a stream|without success/i.test(text) ? 12000 : 0;
}

/** What the pill on the screen says for an action: the model's own reason, or the action. */
export function stepLabel(action, description) {
  const reason = String(action?.reasoning || "").replace(/\s+/g, " ").trim();
  return (reason || description || "").slice(0, 80);
}

// A choice left to VetroAI ("play a song what you like", "tamil song that u like"),
// not a title. A language in front of it is still a choice.
const OPEN_SONG = /^(?:(?:please|pls)\s+)?(?:(?:a|an|some|any|the)\s+)?(?:songs?|videos?|music|tune|track|something|anything)(?:\s+(?:what|that|which)\s+(?:you|u)\s+like|\s+(?:you|u)\s+like|\s+of\s+your\s+(?:choice|liking))?$|^(?:what|whatever|anything)\s+(?:you|u)\s+like$|^(?:your|ur)\s+(?:choice|favourite|favorite)(?:\s+(?:song|music))?$|^(?:you|u)\s+(?:choose|pick|like)(?:\s+(?:a|one|any))?(?:\s+(?:song|one))?$/i;
const CHOICE_SONG = /\b(?:what|that|which)\s+(?:you|u)\s+like\b|\b(?:you|u)\s+like\b|\bof\s+your\s+(?:choice|liking)\b|\b(?:your|ur)\s+(?:choice|favourite|favorite)\b|\b(?:any|some)\s+(?:song|music)\b/i;

const LIKED_SONGS = [
  "Shape of You Ed Sheeran",
  "Blinding Lights The Weeknd",
  "Kesariya Brahmastra",
  "Believer Imagine Dragons",
  "Apna Bana Le",
];
const LIKED_BY_LANGUAGE = {
  tamil: ["Vaathi Coming", "Rowdy Baby", "Why This Kolaveri Di", "Arabic Kuthu", "Enjoy Enjaami"],
  hindi: ["Kesariya Brahmastra", "Apna Bana Le", "Tum Hi Ho", "Kal Ho Naa Ho", "Chaiyya Chaiyya"],
  telugu: ["Naatu Naatu", "Butta Bomma", "Samajavaragamana", "Inkem Inkem"],
  malayalam: ["Jimikki Kammal", "Poomuthole", "Pavizha Mazha", "Aaro Nenjil"],
  kannada: ["Belakina Kavithe", "Neene Modalu", "Baanigondu Elle Ellide"],
  punjabi: ["Proper Patola", "Na Ja", "Amplifier Imran Khan"],
  english: LIKED_SONGS,
  korean: ["Dynamite BTS", "Gangnam Style", "Cupid FIFTY FIFTY"],
};

/** A real song, one per day, when the person left the choice open. `kind` is a language such as "tamil". */
export function likedSong(now = new Date(), kind = "") {
  const list = LIKED_BY_LANGUAGE[String(kind || "").toLowerCase()] || LIKED_SONGS;
  const start = Date.UTC(now.getUTCFullYear(), 0, 0);
  const day = Math.floor((Number(now) - start) / 86400000);
  return list[((day % list.length) + list.length) % list.length];
}

/**
 * What to search on YouTube. "a song what you like" and "tamil song that u like"
 * are a choice, not the title — searching those words opened the wrong results.
 */
export function youtubePlayQuery(raw, now = new Date()) {
  const text = String(raw || "").replace(/\s+/g, " ").trim().replace(/[?.!]+$/, "");
  if (!text || OPEN_SONG.test(text) || CHOICE_SONG.test(text)) {
    const kind = text.match(/\b(tamil|hindi|telugu|malayalam|kannada|punjabi|english|korean)\b/i);
    return likedSong(now, kind?.[1]);
  }
  return text.replace(/^(?:a|the)\s+/i, "").trim();
}

const tidyEnd = (s) => String(s || "").replace(/\s+/g, " ").replace(/[?.!]+$/, "").trim();

/**
 * Gmail compose, already filled in, for "send a mail to X saying Y" and
 * "switch mail id to A and send to B". Empty when this is not a send.
 */
export function mailComposeUrl(goal) {
  const text = String(goal || "").replace(/\s+/g, " ").trim();
  if (!/\b(?:e-?mail|gmail|mail)\b/i.test(text) || !/\b(?:send|compose)\b/i.test(text)) return "";
  const fromMatch = text.match(/\b(?:switch(?:\s+(?:the|my|to|mail\s*id|e-?mail|gmail|account))*|from|using)\s+([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i);
  const from = fromMatch ? fromMatch[1] : "";
  const toEmail = text.match(/\b(?:send|compose)\b[\s\S]{0,120}?\bto\s+(?:my\s+)?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i);
  const toName = !toEmail && text.match(/\b(?:send|compose)\b[\s\S]{0,120}?\bto\s+(?:my\s+)?([a-z][\w.'’-]{0,40}(?:\s+[a-z][\w.'’-]{0,40}){0,2})(?=\s+(?:saying|that|with|about|subject)\b|[?.!]|$)/i);
  const to = (toEmail || toName)?.[1]?.trim() || "";
  if (!to) return "";
  const said = text.match(/\b(?:saying|that says|which says)\s+(.+)$/i);
  let body = said ? tidyEnd(said[1]) : "";
  const sub = text.match(/\bsubject\s*[:\-]?\s*(.+?)(?=\s+(?:saying|that says|message|body)\b|$)/i);
  const subject = sub ? tidyEnd(sub[1]) : "";
  if (!body) {
    const at = text.toLowerCase().lastIndexOf(to.toLowerCase());
    if (at >= 0) body = tidyEnd(text.slice(at + to.length).replace(/^\s*[,:\-]?\s*/, "").replace(/\bsubject\s*[:\-]?\s*.+$/i, ""));
  }
  if (subject) body = body.replace(/\bsubject\b[\s\S]*$/i, "").trim();
  const params = new URLSearchParams();
  params.set("view", "cm");
  params.set("fs", "1");
  params.set("to", to);
  if (subject) params.set("su", subject);
  if (body) params.set("body", body);
  const auth = from ? `authuser=${encodeURIComponent(from)}&` : "";
  return `https://mail.google.com/mail/?${auth}${params.toString()}`;
}

const unquote = (s) => tidyEnd(String(s || "").replace(/^["“']|["”']$/g, "").replace(/\s+on\s+whatsapp$/i, ""));

function cleanContact(s) {
  return unquote(s)
    .replace(/\b(?:on|in|using|via|through)\s+whats?\s*app\b/gi, " ")
    .replace(/\bwhats?\s*app\b/gi, " ")
    .replace(/^(?:(?:for|to|my|the|a|an|contact|person|friend|number)\s+)+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanMessage(s) {
  const message = unquote(s)
    .replace(/^(?:him|her|them)\s+(?:saying|that)\s+/i, "")
    .replace(/^(?:saying|that)\s+/i, "")
    .replace(/^(?:(?:a|the)\s+)?message\s+(?:saying|that)\s+/i, "");
  if (/^(?:(?:the|a)\s+)?(?:message\s+)?(?:i|you)\s+(?:told|said)$|^what\s+i\s+(?:told|said)$/i.test(message)) return "";
  return message;
}

/**
 * Who to find on WhatsApp and the exact message. Null when this is not a
 * WhatsApp send. "the message I told" is not itself the message.
 */
export function whatsAppJob(goal) {
  const text = String(goal || "").replace(/\s+/g, " ").trim();
  if (!/\bwhats?\s*app\b/i.test(text)) return null;
  const searchSend = text.match(/\bsearch(?:\s+for)?\s+(.+?)\s+and\s+(?:send|message|text)\s+(?:(?:a|the)\s+message\s+)?(?:saying\s+|that\s+)?(.+)$/i);
  const toSaying = text.match(/\b(?:send|text|message)\s+(?:(?:a|the|an)\s+)?(?:message|whatsapp|text)\s+to\s+(.+?)\s+(?:saying|that|:)\s+(.+)$/i);
  const waNamed = text.match(/\bwhats?\s*app\s+(?:message|text|send)\s+(?:to\s+)?(.+?)\s+(?:saying|that|:)\s+(.+)$/i);
  const named = text.match(/\b(?:message|text|send)\s+(?:to\s+)?(.+?)\s+(?:saying|that|:)\s+(.+)$/i);
  const sendTo = text.match(/\b(?:send|text)\s+(?:saying\s+)?(.+?)\s+to\s+(.+)$/i);
  let contact = "";
  let message = "";
  if (searchSend) {
    contact = searchSend[1];
    message = searchSend[2];
  } else if (toSaying) {
    contact = toSaying[1];
    message = toSaying[2];
  } else if (waNamed) {
    contact = waNamed[1];
    message = waNamed[2];
  } else if (named && !/\bsearch\b/i.test(text)) {
    contact = named[1];
    message = named[2];
  } else if (sendTo && !/\bsearch\b/i.test(text)) {
    message = sendTo[1];
    contact = sendTo[2];
  }
  return { contact: cleanContact(contact).slice(0, 80), message: cleanMessage(message).slice(0, 1000) };
}

/**
 * Keys that search a WhatsApp chat and send, without a vision model choosing
 * the box. Ctrl+F is chat search. Down and Enter open the match. The message
 * is typed only after that. No "done": the next screenshot has to show the
 * message in that chat, because a dialog may have taken the keys.
 */
export function whatsAppSteps(job) {
  if (!job?.contact) return null;
  const message = String(job.message || "").replace(/\s*\n+\s*/g, " ").trim();
  // "settle" waits until the app has stopped loading; "landed" goes on only if
  // the name typed shows on screen. Without it, an update box over WhatsApp
  // took the keys, and the message was typed and sent into nothing.
  const steps = [
    { action: "settle" },
    { action: "key", key: "F", modifiers: ["CTRL"] },
    { action: "type", text: job.contact, clear: true },
    { action: "wait", seconds: 0.9 },
    { action: "landed" },
    { action: "key", key: "DOWN" },
    { action: "key", key: "ENTER" },
    { action: "wait", seconds: 0.5 },
  ];
  if (message) {
    steps.push(
      { action: "type", text: message, clear: true },
      { action: "key", key: "ENTER" },
    );
  }
  return steps;
}

/** Extra step-prompt lines so mail and WhatsApp do that job and not another. */
export function appTaskNote(goal, { keysRan = true, chat = false } = {}) {
  const text = String(goal || "");
  const lines = [];
  if (/\b(?:switch|change)\b/i.test(text) && /\b(?:mail\s*id|gmail|e-?mail|google\s+account)\b/i.test(text)) {
    lines.push("MAIL ACCOUNT: Switch the Google account first. Click the round profile photo at the top-right of Gmail and choose the account named in the goal. Do not search the web for \"switch mail id\".");
  }
  if (mailComposeUrl(text)) {
    lines.push("MAIL: Gmail compose is already open with the recipient and their exact words. Do not change the words and do not search. Click Send.");
  } else if (/\b(?:send|compose)\b/i.test(text) && /\b(?:e-?mail|gmail|mail)\b/i.test(text)) {
    lines.push("MAIL: Open Gmail, click Compose, put only the person they named in To, type only the words they gave, then click Send. Do not write a different email.");
  }
  // (A conversation has rules of its own: chatForThem.js.)
  const wa = chat ? null : whatsAppJob(text);
  if (wa && (wa.contact || wa.message)) {
    const who = wa.contact ? `"${wa.contact}"` : "the person they named";
    const sent = wa.message ? ` Then it typed only "${wa.message}" and pressed Enter to send.` : "";
    lines.push(`WHATSAPP CHECK: ${keysRan
      ? `WhatsApp was opened and the keys already ran: Ctrl+F, typed only ${who} into chat search, Down, Enter to open that chat.${sent} Look at this screenshot before any new key.`
      : `The message is NOT sent, unless your own actions listed above sent it. Once WhatsApp shows its chats: Ctrl+F, type only ${who} with clear true, then Down, Enter to open that chat.`}
If an Update dialog or any box covers WhatsApp, click the button that clears it, then press Ctrl+F and repeat that search. Do not type the message until the chat is open.
The search box must contain only the contact name, never the message. If it shows anything else, Ctrl+F and type only the name again with clear true, then Down, Enter.
Open the chat whose name matches ${who}. If several match, choose the exact name, not a group and not a different person.
Click the bottom box that says Type a message before typing, if the cursor is not already there. Type only their message, with clear true, then Enter.
Done with success true only when that person's chat is open and their message is in the conversation as a sent message, not still in the box. If it was sent to someone else, do not send it again: done with success false and say who received it.
Never search Google or YouTube. Never press Escape to leave the chat. Never message anyone else.`);
  }
  return lines.join("\n");
}
