// A model can fall into a loop and write the same run of text again and again
// until its token limit (a small model drawing a brain wrote one <path> of
// repeating coordinates for a minute and a half: nothing could be drawn, and
// the broken block ended up on screen as code). The stream is watched for
// that, and cut back to where the loop began, so another try can carry on
// from the good part instead (AIOrchestrator).

const MIN_LOOP_CHARS = 400; // repeated text in a drawing before it counts as a loop
const MIN_TEXT_LOOP_CHARS = 1500; // in ordinary text (a table or list can repeat a little)
const MAX_UNIT = 1500; // longest repeating run looked for
const MAX_ELEMENT = 6000; // longest one drawing shape may be

/**
 * The repetition at the end of `text`, if it repeats a run at least three
 * times over 400+ characters: { start } where the first copy began, and
 * { keep } where the first copy ends.
 */
function findLoop(text, min = MIN_LOOP_CHARS) {
  const n = text.length;
  for (let unit = 1; unit <= MAX_UNIT && unit * 3 <= n; unit++) {
    let same = 0;
    const most = Math.min(n - unit, 8000);
    while (same < most && text.charCodeAt(n - 1 - same) === text.charCodeAt(n - 1 - same - unit)) same++;
    if (same >= Math.max(2 * unit, min)) return { start: n - same - unit, keep: n - same, unit };
  }
  return null;
}

/** Where the body of a ```sketch (or ```svg) block still open at the end begins, or -1. */
function openSketchAt(text) {
  const fences = [...text.matchAll(/```([^\n`]*)/g)];
  if (fences.length % 2 === 0) return -1;
  const last = fences[fences.length - 1];
  return /^\s*(sketch|svg)\b/i.test(last[1]) ? last.index + last[0].length : -1;
}

/**
 * Where to cut a reply that has started looping, or -1 when it hasn't. In a
 * drawing, the cut goes back to the start of the shape the loop began in (or
 * the shape that never ends), so what is left is a drawing of whole shapes.
 */
function loopCut(text) {
  const t = String(text || "");
  // Padding that never ends (a table cell filled with spaces): the row is
  // written again from its start, so the table isn't left with half a header.
  const pad = /[ \t\u00a0]{250,}$/.exec(t.slice(-4000));
  if (pad) {
    const at = t.length - pad[0].length;
    const row = t.lastIndexOf("\n", at - 1) + 1;
    return /^\s*\|/.test(t.slice(row, at)) ? row : at;
  }
  const sketch = openSketchAt(t);
  if (sketch >= 0) {
    const lt = t.lastIndexOf("<");
    if (lt >= sketch && t.indexOf(">", lt) < 0 && t.length - lt > MAX_ELEMENT) return lt;
  }
  const tail = t.length > 12000 ? t.slice(-12000) : t;
  let loop = findLoop(tail, sketch >= 0 ? MIN_LOOP_CHARS : MIN_TEXT_LOOP_CHARS);
  // Whole shapes written again (the run holds a ">") get the longer limit:
  // the tight one is for coordinates going round inside one shape.
  if (loop && sketch >= 0 && tail.slice(loop.keep - loop.unit, loop.keep).includes(">")) loop = findLoop(tail, MIN_TEXT_LOOP_CHARS);
  if (!loop) return -1;
  const offset = t.length > 12000 ? t.length - 12000 : 0;
  if (sketch >= 0 && loop.start + offset >= sketch) {
    return Math.max(t.lastIndexOf("<", loop.start + offset), sketch);
  }
  return loop.keep + offset;
}

/** "Write thank you 100 times", "repeat it": repetition was asked for. */
const asksForRepeats = (query) => /\b(\d+|ten|twenty|fifty|hundred|thousand)\s+times\b|\brepeat/i.test(String(query || ""));

module.exports = { findLoop, loopCut, openSketchAt, asksForRepeats };
