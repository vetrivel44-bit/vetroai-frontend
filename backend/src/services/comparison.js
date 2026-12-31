// Comparing VetroAI with another product, and tables with nothing in them.

/** Said when VetroAI is one of the things compared. */
function versusNote(names) {
  const other = names.join(", ");
  return `[COMPARING VETROAI WITH ${other.toUpperCase()}]
This is a comparison, not a question about who you are. VetroAI's side comes only from ABOUT VETROAI. The other side (${other}) comes from the search results: first its own website, then established outlets; name it and describe it freely.
- The name they gave may be a model or version inside a product (a model in ChatGPT, say): say in the first sentence what it is, and compare VetroAI with the product people use.
- Compare on what both sides tell you: what it is, main features, plans and prices, apps, who makes it. Leave out a row you can't fill on both sides. Never write "Unknown", "Not confirmed" or an empty cell, and never ask the user to fill the gaps.
- Be fair: say plainly where the other one is stronger and where VetroAI is, and who each suits. Never run the other one down, and never claim for VetroAI what ABOUT VETROAI doesn't say.
- If the results give nothing on it, say in one sentence that no official information was found under that name, and compare with the closest product they do describe. No table then.`;
}

const EMPTY = /^(?:unknown|unclear|unverified|n\/?a|tbd|\?+|not (?:known|sure|confirmed|verified|specified|found|stated|disclosed|listed|mentioned|given|provided|covered)\b.*|no (?:data|info(?:rmation)?|details?)\b.*|(?:couldn'?t|could not|can'?t|cannot|unable to) (?:confirm|verify|find|be (?:confirmed|verified|found))\b.*)$/i;
const cellsOf = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.replace(/\[\d+\]|[*_`]/g, "").replace(/[\s.]+$/, "").trim());
const isRow = (line) => /^\s*\|.*\|\s*$/.test(line);
const isRule = (line) => /^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(line);

/** How many rows of the tables in a text have a cell that says nothing. */
function emptyRows(text) {
  return String(text || "").split("\n").filter((l) => isRow(l) && !isRule(l) && cellsOf(l).slice(1).some((c) => EMPTY.test(c))).length;
}

/**
 * The text without the table rows that only say "Unknown": a row is there to
 * compare something. A table that would keep fewer than two rows is left as it is.
 */
function withoutEmptyRows(text) {
  const lines = String(text || "").split("\n");
  const drop = new Set();
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(?:```|~~~)/.test(lines[i])) fenced = !fenced;
    if (fenced || !isRule(lines[i])) continue;
    const rows = [];
    for (let j = i + 1; j < lines.length && isRow(lines[j]); j++) rows.push(j);
    const empty = rows.filter((j) => cellsOf(lines[j]).slice(1).some((c) => EMPTY.test(c)));
    if (empty.length && rows.length - empty.length >= 2) empty.forEach((j) => drop.add(j));
  }
  return drop.size ? lines.filter((_l, i) => !drop.has(i)).join("\n") : text;
}

module.exports = { versusNote, emptyRows, withoutEmptyRows };
