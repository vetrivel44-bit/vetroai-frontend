// Some models write "no-break" characters where a normal space or hyphen
// belongs: U+202F / U+00A0 / U+2007 between words, U+2011 in "Salem‑to‑
// Chennai". The browser then can't wrap those words, so a table on a phone
// grew wider than the screen and its columns had to be scrolled to. Replies
// are shown with ordinary spaces and hyphens instead.
const NO_BREAK_SPACE = /[   ]/g;
const NO_BREAK_HYPHEN = /‑/g;
const WORD_JOINER = /⁠/g;

export function plainSpaces(text) {
  if (typeof text !== "string" || !/[   ‑⁠]/.test(text)) return listNumbersAsText(text);
  return listNumbersAsText(text.replace(NO_BREAK_SPACE, " ").replace(NO_BREAK_HYPHEN, "-").replace(WORD_JOINER, ""));
}

// "2. 206." — a list item whose answer is itself a number with a full stop —
// was read as a second list inside the first, so an empty "206." list sat on
// top of "2". The inner number's full stop is escaped, so it stays text.
// Lines inside ``` code blocks are left alone.
const ITEM_STARTS_WITH_NUMBER = /^(\s*(?:\d{1,9}[.)]|[-*+])[ \t]+)(\d{1,9})([.)])(?=[ \t]|$)/;

export function listNumbersAsText(text) {
  if (typeof text !== "string" || !/^\s*(?:\d{1,9}[.)]|[-*+])[ \t]+\d{1,9}[.)]/m.test(text)) return text;
  let fence = null;
  return text.split("\n").map((line) => {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      return line;
    }
    return fence ? line : line.replace(ITEM_STARTS_WITH_NUMBER, "$1$2\\$3");
  }).join("\n");
}
