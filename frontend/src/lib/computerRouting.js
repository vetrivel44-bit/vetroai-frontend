// How Computer decides what a message in a task means, and how a screen run
// is told back to the person.
//
// What went wrong before: "do now" after a task was sent to web research and
// came back as an essay about a teaching technique; a new goal after a failed
// screen run was answered as a chat reply inside the old run's thread (which
// then asked for a screenshot); "go to chrome … then go to yt and play a
// video" was taken for the one-step YouTube shortcut; and the result of a run
// was a list of grid positions like "Click left at (500, 300)".

/** "do now", "go ahead", "try again": carry on with the task's last goal, not a new one. */
export const FOLLOW_UP = /^(?:(?:ok(?:ay)?|yes|yeah|yep|sure|please|pls|now|so|then)[\s,.!]*)*(?:do\s+(?:it|that|this|so)?\s*(?:now|again|please)?|do\s+now|go\s+ahead|go\s+on|proceed|continue|carry\s+on|keep\s+going|start(?:\s+it|\s+now)?|run\s+it(?:\s+again)?|try\s+(?:it\s+)?again|retry|again|one\s+more\s+time|ok(?:ay)?|yes|yeah|yep|sure|please\s+do|pls\s+do|do\s+it\s+for\s+me)(?:[\s,.!]*(?:now|please|pls|then|for me))*[\s.!]*$/i;

export function isFollowUp(text = "") {
  const t = String(text).trim();
  return t.length > 0 && t.length <= 40 && FOLLOW_UP.test(t);
}

/**
 * The goal a follow-up refers to: the task's own record of it, or else its
 * last message from the person that wasn't itself a follow-up.
 */
export function lastGoal(task) {
  if (!task) return "";
  if (task.goal) return task.goal;
  const asks = (task.messages || []).filter((m) => m.role === "user" && !m.display && !isFollowUp(m.content));
  return asks.length ? String(asks[asks.length - 1].content || "") : "";
}

// More than one thing to do: "go to chrome and search X and then play …".
const MORE_THAN_ONE_STEP = /\b(?:and then|then|after that|afterwards|and also|followed by)\b|\b(?:chrome|edge|firefox|google|search|seach|serch|notepad|spotify|whatsapp)\b[\s\S]*\b(?:youtube|yt)\b|\b(?:youtube|yt)\b[\s\S]*\b(?:chrome|edge|firefox|notepad|spotify|whatsapp)\b/i;

/**
 * Should a YouTube ask take the one-step shortcut (search and play the first
 * video), rather than the screen agent? Only when playing that video is all
 * it asks for.
 */
export function youTubeShortcut(prompt = "", pattern) {
  const text = String(prompt);
  if (!pattern?.test(text)) return false;
  return !MORE_THAN_ONE_STEP.test(text);
}

/**
 * Where a message should go when a task is already open.
 * - "continue": a follow-up; run the last goal again (the screen agent when
 *   that goal was a screen run).
 * - "same": anything else stays in this chat, a new goal after a screen run
 *   too. That used to start a chat of its own, so replies turned up somewhere
 *   new each time (chatContext keeps the old run's log out of what is read).
 */
export function threadFor(task, prompt) {
  if (!task || !(task.messages || []).length) return "same";
  if (isFollowUp(prompt) && lastGoal(task)) return "continue";
  return "same";
}

const TIDY = (s) => String(s || "").replace(/\s+/g, " ").trim();

/**
 * One step of a screen run as a person would say it. The model's log keeps
 * its grid positions (it needs them); a person can't read "(500, 300)".
 */
export function humanStep(action = {}) {
  const expect = TIDY(action.expect).replace(/[.]$/, "");
  const aim = expect ? ` — to see ${expect.charAt(0).toLowerCase()}${expect.slice(1)}` : "";
  switch (action.action) {
    case "open": return action.youtube ? `Played “${TIDY(action.youtube).slice(0, 60)}” on YouTube` : `Opened ${TIDY(action.app || action.url)}${action.tab ? " in a new tab" : ""}`;
    case "tab": return "Went to another tab";
    case "close_tab": return "Closed a tab";
    case "click": return `${action.double ? "Double-clicked" : action.button === "right" ? "Right-clicked" : "Clicked"}${action.item ? ` “${TIDY(action.item).slice(0, 60)}”` : aim || " on the screen"}`;
    case "move": return "Moved the pointer";
    case "type": return `Typed “${TIDY(action.text).slice(0, 60)}”`;
    case "select": return `Chose “${TIDY(action.option).slice(0, 60)}”`;
    case "nearest": return "Measured which place is nearest to you";
    case "write_table": return "Wrote the rows into the sheet";
    case "get_table": return `Looked up ${TIDY(action.about).slice(0, 80)}`;
    case "paste": return action.text ? `Pasted “${TIDY(action.text).slice(0, 60)}”` : "Pasted";
    case "key": {
      const keys = [...(action.modifiers || []), action.key].filter(Boolean).map((k) => {
        const name = String(k).toUpperCase();
        return name === "META" ? "Start" : name.length > 1 ? name.charAt(0) + name.slice(1).toLowerCase() : name;
      });
      return `Pressed ${keys.join("+")}`;
    }
    case "scroll": return `Scrolled ${Number(action.amount) > 0 ? "down" : "up"}`;
    case "drag": return "Dragged";
    case "copy": return "Copied the selection";
    case "wait": return "Waited for it to load";
    default: return TIDY(action.action) || "Step";
  }
}
