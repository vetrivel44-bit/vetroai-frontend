"use strict";

// The first piece of a voice reply the app will ask to hear, worked out while
// the reply is still being written, so its voice can be made before the app
// asks (services/voiceHead.js). It must be exactly the app's own first piece
// (frontend/src/lib/voiceStream.js): backend/test/voiceHead.test.js compares
// the two. Anything the app would clean up first (markdown, links, emoji) gives
// null, and the app's own request makes that clip as usual.

const FIRST_CLAUSE = 48; // voiceConfig.js firstPieceMinChars
const NEEDS_CLEANING = /[`$*#_~<>|\[\]()\n\t→⟶➜➡【】]|https?:|->|\be\.g\.|\bi\.e\.|:-|;-|[:;=8][)(DPpOo3/\\]|\p{Extended_Pictographic}/u;
const SHORT_FORM = /(?:^|[\s(])(?:mr|mrs|ms|dr|prof|sr|jr|st|mt|vs|etc|no|nos|approx|fig|vol|inc|ltd|co|dept|govt|rs|[a-z]\.[a-z]|[a-z])\.$/i;

/** The first sentence of clean text, or all of it. */
function firstSentence(text) {
  const re = /[.!?।]+["'’”)\]]*(?=\s|$)/g;
  let match;
  while ((match = re.exec(text))) {
    const end = match.index + match[0].length;
    if (match[0] === "." && end < text.length && SHORT_FORM.test(text.slice(0, end))) continue;
    if (/^\.{3}$/.test(match[0]) && /^\s+\p{Ll}/u.test(text.slice(end))) continue;
    if (text.slice(0, end).trim().length < 2) continue;
    return text.slice(0, end).trim();
  }
  return text.trim();
}

/** The reply so far → its first piece to speak, or null (not there yet, or not plain). */
function firstSpoken(raw) {
  const text = String(raw || "");
  let cut = 0;
  for (const match of text.matchAll(/[.!?।](?=\s|$)/g)) cut = match.index + 1;
  if (!cut) {
    for (const match of text.matchAll(/[,;:—–।](?=\s|$)| - /g)) {
      const at = match.index + match[0].trimEnd().length;
      if (at >= FIRST_CLAUSE) { cut = at; break; }
    }
  }
  if (!cut) return null;
  const said = text.slice(0, cut);
  if (NEEDS_CLEANING.test(said)) return null;
  const clean = said.replace(/\s+([.!?,])/g, "$1")
    .replace(/…|\.(?:[ \t]*\.){2,}/g, "\u2026").replace(/([.!?])(?:\s*\.)+/g, "$1").replace(/\u2026(?:\s*[.\u2026])*/g, "...")
    .replace(/([!?])\.\.\./g, "$1").replace(/\s{2,}/g, " ").trim();
  return firstSentence(clean) || null;
}

module.exports = { firstSpoken };
