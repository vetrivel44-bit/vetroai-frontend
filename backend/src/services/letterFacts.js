"use strict";

// Letter-level questions ("write my name backwards", "how many r's in
// strawberry", "spell it", "is it a palindrome"): models read text in
// chunks, not letters, and got them wrong ("vetrivel" backwards came out as
// "livertev"). The exact letters are worked out here and given to the model
// as facts to use.

const { isWritingRule } = require("./exactFacts");

const LETTER_TASK = /\b(?:revers(?:e|ed|ing)|backwards?|back\s*-?\s*(?:front|to front)|ulta|spell(?:ed|s)?|(?:letters?|characters?|vowels?|consonants?)\s+(?:in|of|does|are|has)|how many (?:letters?|characters?|vowels?|consonants?)|anagrams?|palindromes?|how many\s+["“]?[a-z]["”]?(?:['’]?s)?\s+(?:are\s+)?(?:in|does)|count (?:the )?(?:letters?|characters?|[a-z]['’]?s)\b|first letter|last letter)\b/i;

// Words that are the instruction, not the thing to work on.
const INSTRUCTION = new Set(("reverse reversed reversing backwards backward back front backfront ulta spell spelling spelled spells "
  + "letter letters character characters vowel vowels consonant consonants anagram anagrams palindrome palindromes "
  + "how many count the a an in of is it its this that my name word words please pls do does can you write give say "
  + "properly correctly correct again now so and or to me for what are with from first last initial initials "
  + "make tell show then just order").split(" "));

const MAX_WORDS = 6;

const wordsOf = (text) => (String(text || "").match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || []);
// Not "r's" in "how many r's": that is the letter asked about, not a word.
const subjectWords = (text) => wordsOf(text).filter((w) => !INSTRUCTION.has(w.toLowerCase()) && w.length >= 2 && !/^\p{L}['’]s$/u.test(w));
// Text in double quotes is the exact thing to work on (single quotes are
// left alone: "r's" is not a quote).
const quoted = (text) => [...String(text || "").matchAll(/["“]([^"”]{1,80})["”]/g)].map((m) => m[1].trim()).filter(Boolean);

function describe(word) {
  const letters = [...word];
  const counts = {};
  for (const ch of letters.map((c) => c.toLowerCase())) if (/\S/.test(ch)) counts[ch] = (counts[ch] || 0) + 1;
  const countText = Object.entries(counts).map(([ch, n]) => `${ch}×${n}`).join(", ");
  const vowels = letters.filter((c) => /[aeiou]/i.test(c)).length;
  const backwards = letters.slice().reverse().join("");
  return `"${word}": letters ${letters.join("-")} (${letters.length}); backwards "${backwards}"; counts ${countText}; vowels ${vowels}; palindrome ${backwards.toLowerCase() === word.toLowerCase() ? "yes" : "no"}`;
}

/**
 * The [EXACT LETTERS] note for a letter-level question, or "". `previous` is
 * the person's earlier message, used when this one only says what to do
 * ("so do it backwards properly").
 */
function letterFacts(query, previous = "") {
  const q = String(query || "");
  if (!LETTER_TASK.test(q) || isWritingRule(q)) return "";
  let targets = quoted(q);
  if (!targets.length) targets = subjectWords(q);
  if (!targets.length) {
    targets = quoted(previous);
    if (!targets.length) targets = subjectWords(previous);
  }
  targets = [...new Set(targets)].slice(0, MAX_WORDS);
  if (!targets.length) return "";
  return `[EXACT LETTERS — worked out by the app, letter by letter; use these exactly and never re-spell from memory]\n${targets.map(describe).join("\n")}`;
}

module.exports = { letterFacts, LETTER_TASK };
