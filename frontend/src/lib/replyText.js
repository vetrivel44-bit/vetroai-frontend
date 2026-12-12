// Some models write "no-break" characters where a normal space or hyphen
// belongs: U+202F / U+00A0 / U+2007 between words, U+2011 in "Salem‑to‑
// Chennai". The browser then can't wrap those words, so a table on a phone
// grew wider than the screen and its columns had to be scrolled to. Replies
// are shown with ordinary spaces and hyphens instead.
const NO_BREAK_SPACE = /[   ]/g;
const NO_BREAK_HYPHEN = /‑/g;
const WORD_JOINER = /⁠/g;

export function plainSpaces(text) {
  if (typeof text !== "string" || !/[   ‑⁠]/.test(text)) return text;
  return text.replace(NO_BREAK_SPACE, " ").replace(NO_BREAK_HYPHEN, "-").replace(WORD_JOINER, "");
}
