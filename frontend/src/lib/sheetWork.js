// Filling in a spreadsheet on the screen (Excel, Google Sheets, LibreOffice).
//
// "Open a spreadsheet and note the weather of all the districts" was typed
// cell by cell. Once the sheet had scrolled, the agent saw other rows than it
// remembered and went back up, writing over what it had written; and a value
// typed twice ("31°C") was taken for a retry, which pressed CTRL+A first and
// sent ENTER back to the top of the table. Now the facts are fetched first,
// the whole table is pasted in one go below what is there, never over it, and
// read back to check it.

const SHEET_APP = /\b(?:my (?:[\w-]+ ){1,3}sheets?|spread ?sheets?|excel|google sheets?|libre ?office calc|(?:excel|work) ?(?:sheet|book)s?)\b/i;
const OPENS = /\b(?:open|launch|start|go to|switch to|use|in|into|on|to)\b/i;
const WRITES = /\b(?:note|noting|write|writing|type|put|enter|fill|add|list|record|copy|paste|insert|jot)\b/i;
const GIVEN_FILE = /\b(?:attached|attachment|uploaded|i (?:sent|shared|gave) you)\b/i;
const SINCE_SAID = "\n(They have since said:";
const goalOnly = (goal) => String(goal || "").split(SINCE_SAID)[0].replace(/\s+/g, " ").trim();

/** Work in a spreadsheet on their screen ("open excel and note …"), not a question about Excel. */
export function isSheetJob(goal = "") {
  const text = goalOnly(goal);
  if (!SHEET_APP.test(text) || GIVEN_FILE.test(text) || /^(?:what|why|who|how|when|which|is|are|does|explain|tell me)\b/i.test(text)) return false;
  return /\b(?:open|launch|start|go to|switch to)\s+(?!source\b)(?:(?:up|an?|the|my|our|new|blank|empty|another|google|microsoft|ms)\s+)*(?:[\w-]+\s+)?(?:spread ?sheet|excel|sheets?|calc|workbook)\b/i.test(text)
    || (WRITES.test(text) && OPENS.test(text) && /\b(?:in|into|on|to)\s+(?:an?\s+|the\s+|my\s+|new\s+)*(?:excel|google sheets?|libre ?office)\b/i.test(text));
}

const DOC_APP = /\b(?:notepad|wordpad|(?:ms |microsoft )?word|google docs?|onenote|libre ?office writer)\b/i;
/** A list or a text written into a document on their screen. */
export function isDocJob(goal = "") {
  const text = goalOnly(goal);
  return !isSheetJob(text) && DOC_APP.test(text) && OPENS.test(text) && WRITES.test(text) && !GIVEN_FILE.test(text) && !/^(?:what|why|who|how|when|which|is|are|does|explain|tell me)\b/i.test(text);
}

/** What the table is about: the goal without "open a spreadsheet and note …". */
export function sheetSubject(goal = "") {
  return goalOnly(goal)
    .replace(/\b(?:please|pls|plz|can you|could you)\b/gi, " ")
    .replace(/\b(?:open|launch|start|go to|switch to)\s+(?:up\s+)?(?:an?\s+|the\s+|my\s+|new\s+|blank\s+)*(?:google\s+|microsoft\s+|ms\s+)?(?:spread ?sheets?|excel(?:\s+sheet)?|sheets?|libre ?office \w+|workbook|notepad|wordpad|word|docs?|onenote)\b/gi, " ")
    .replace(/\b(?:in|into|on|to)\s+(?:an?\s+|the\s+|my\s+|that\s+|new\s+)*(?:google\s+|microsoft\s+|ms\s+)?(?:spread ?sheets?|excel(?:\s+sheet)?|sheets?|workbook|notepad|wordpad|word|docs?|onenote)\b/gi, " ")
    .replace(/^[\s,.]*(?:(?:and|then|to|also)\s+)*(?:note|write|type|put|enter|fill|add|list|record|save|make|create|insert|jot|collect)(?:\s+(?:down|in|up|out))?\b/i, " ")
    .replace(/\s+/g, " ").replace(/^[\s,.]+|[\s,.]+$/g, "").trim();
}

// Facts that have to be looked up, not words the person gave to be typed in.
const LOOKED_UP = /\b(?:all|every|each|top \d+|list of|names? of|details? of|weather|temperature|rainfall|population|price|prices|rate|rates|score|scores|ranking|districts?|states?|countries|capitals?|cities|taluks?|companies|movies|colleges|universities|ministers?|presidents?|latest|current|today'?s?)\b/i;
const THEIR_WORDS = /:\s*\S+|(?:\d[\d.,]*\s*,\s*){2,}|\bmy\b|\bwhat(?:'s| is) on (?:the|my) screen\b|\bfrom (?:this|the|my) (?:page|site|website|screen|file|mail|email|pdf|folder)\b/i;
export function needsFacts(goal = "") {
  const subject = sheetSubject(goal);
  return Boolean(newSheetApp(goal)) && subject.length >= 4 && LOOKED_UP.test(subject) && !THEIR_WORDS.test(subject);
}

/** Changing what is there is the job itself. */
const MAY_REPLACE = /\b(?:replace|overwrite|correct|edit|change|update|modify|redo|fix)\b/i;
export const mayReplace = (goal = "") => MAY_REPLACE.test(goalOnly(goal));

export const NEW_GOOGLE_SHEET = "https://docs.google.com/spreadsheets/create";
/** Opens a new sheet at once when that is all the opening asked for: { app } or { url }, or null. */
export function newSheetApp(goal = "") {
  const text = goalOnly(goal);
  if (/\b(?:my|existing|the same|saved|yesterday'?s?|old)\b[\s\S]{0,30}\b(?:spread ?sheet|excel|sheet|workbook|file)\b|\b(?:called|named|titled|file|downloads?|folder)\b|\.(?:xlsx?|csv|ods)\b|\b(?:already open|that is open|opened)\b/i.test(text)) return null;
  if (isDocJob(text)) {
    if (/\bgoogle docs?\b/i.test(text)) return { url: "https://docs.google.com/document/create" };
    return { app: /\bnotepad\b/i.test(text) ? "Notepad" : /\bwordpad\b/i.test(text) ? "WordPad" : /\bonenote\b/i.test(text) ? "OneNote" : /\blibre/i.test(text) ? "LibreOffice Writer" : "Word" };
  }
  return /\bgoogle sheets?\b/i.test(text) ? { url: NEW_GOOGLE_SHEET } : { app: /\blibre/i.test(text) ? "LibreOffice Calc" : "Excel" };
}

// ─── The rows ──────────────────────────────────────────────────────────────

// A formula only when it plainly is one: "=HYPERLINK(…)" from a web page isn't run.
const SAFE_FORMULA = /^=(?:(?:SUM|AVERAGE|COUNT|COUNTA|MIN|MAX|ROUND|PRODUCT)\([A-Z0-9:,.\s$]+\)|[A-Z$]{1,4}\d+(?:\s*[-+*/]\s*(?:[A-Z$]{1,4}\d+|[\d.]+))*)$/i;
const cell = (value) => {
  const text = String(value ?? "").replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  if (/^[=@]/.test(text) && !SAFE_FORMULA.test(text)) return `'${text}`;
  if (/^[+-]/.test(text) && !/^[+-]?[\d.,\s]+\D{0,4}$/.test(text)) return `'${text}`;
  return text;
};
export const MAX_ROWS = 300;
/** Rows as equal-length lists of plain cells; empty rows left out. */
export function tidyRows(rows) {
  const list = (Array.isArray(rows) ? rows : []).map((r) => (Array.isArray(r) ? r : [r]).map(cell)).filter((r) => r.some(Boolean)).slice(0, MAX_ROWS);
  const width = Math.min(26, Math.max(0, ...list.map((r) => r.length)));
  return list.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
}
export const toTsv = (rows) => rows.map((r) => r.join("\t")).join("\n");

// The desktop app pastes, and reads back, 2,000 characters at a time.
const CHUNK = 1700;
export function chunksOf(rows, size = CHUNK) {
  const out = [];
  let length = 0;
  for (const row of rows) {
    const add = row.join("\t").length + 1;
    if (!out.length || length + add > size) { out.push([]); length = 0; }
    out[out.length - 1].push(row);
    length += add;
  }
  return out;
}

export const bareText = (text) => String(text || "").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
/** Is what was read back the table that was pasted? Numbers and dates may be shown another way. */
export function sameTable(read, rows) {
  const got = String(read || "").replace(/\r/g, "").split("\n").map((l) => l.split("\t").map(bareText));
  let same = 0;
  let all = 0;
  rows.forEach((row, i) => row.forEach((value, j) => {
    if (!bareText(value)) return;
    all++;
    if (got[i]?.[j] === bareText(value)) same++;
  }));
  return all > 0 && same / all >= 0.6;
}

const NOTHING_COPIED = "\u2063vetro\u2063";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const STOPPED = "Computer control is disabled"; // isControlStopped reads it as a stop

/**
 * Writes `rows` with its first value in the cell at (x, y), or in the cell
 * already selected. Cells that hold something are never written over, unless
 * `replace`. Resolves to { ok, written, holds, error }: `written` rows are in
 * the sheet, `holds` is what was found in the way.
 */
export async function writeTable(desktop, { x, y, rows, replace = false }, { sleep = wait, stopped = () => false, onRows } = {}) {
  const table = tidyRows(rows);
  if (!table.length) return { ok: false, written: 0, error: "there were no rows to write" };
  const width = table[0].length;
  const keep = await desktop.readClipboard?.().then((r) => r?.text || "", () => "");
  const press = async (key, times, modifiers = []) => {
    for (let i = 0; i < times; i++) {
      if (stopped()) throw new Error(STOPPED);
      await desktop.pressKey(key, modifiers);
    }
  };
  // What is selected now, or null when nothing could be copied.
  const read = async () => {
    await desktop.writeClipboard(NOTHING_COPIED);
    for (let tries = 0; tries < 3; tries++) {
      const text = (await desktop.copy())?.text ?? "";
      if (text !== NOTHING_COPIED) return text;
      await sleep(300);
    }
    return null;
  };
  // That many cells from the active one, and back to it the way it came: a long
  // table has scrolled the sheet, and a click on the same spot would now hit
  // another cell.
  const readBlock = async (wide, high) => {
    await press("RIGHT", wide - 1, ["SHIFT"]);
    await press("DOWN", high - 1, ["SHIFT"]);
    const text = await read();
    await press("UP", high - 1, ["SHIFT"]);
    await press("LEFT", wide - 1, ["SHIFT"]);
    return text;
  };
  let written = 0;
  try {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      await desktop.pressKey("ESCAPE", []); // out of a cell being typed in
      await desktop.click("left", false, Number(x), Number(y));
      await sleep(150);
    }
    if (!replace) {
      const there = await readBlock(width, table.length);
      if (there === null) return { ok: false, written: 0, error: "no cell of a spreadsheet was selected, so nothing was written" };
      if (bareText(there)) {
        // (An earlier try that could not be checked did get there.)
        if (sameTable(there, table) && there.trim().split("\n").length >= Math.min(table.length, 20)) {
          await press("DOWN", table.length);
          return { ok: true, written: table.length };
        }
        return { ok: false, written: 0, holds: there.replace(/\s+/g, " ").trim().slice(0, 120) };
      }
      await desktop.pressKey("ESCAPE", []);
    }
    for (const part of chunksOf(table)) {
      if (stopped()) throw new Error(STOPPED);
      await desktop.paste(toTsv(part));
      await sleep(450);
      // What was just pasted is still selected.
      let back = await read();
      // LibreOffice asks how to split the columns first ("Text Import"): its OK is right.
      if (back === null) { await desktop.pressKey("ENTER", []); await sleep(700); back = await read(); }
      if (back !== null && !sameTable(back, part)) {
        // (Not left selected, after that question: selected here instead.)
        await sleep(400);
        await desktop.pressKey("ESCAPE", []);
        back = await readBlock(width, part.length);
      }
      if (back === null || !sameTable(back, part)) return { ok: false, written, error: "the rows couldn't be read back from the sheet as they were pasted" };
      written += part.length;
      onRows?.(written);
      // On to the first cell below it.
      await desktop.pressKey("ESCAPE", []);
      await press("DOWN", part.length);
    }
    return { ok: true, written };
  } finally {
    await desktop.writeClipboard?.(keep).catch?.(() => {});
  }
}

// A new, empty sheet needs no arrow key per row (a tenth of a second each, and
// twice over for 39 rows) and no look at the screen: the corner keys do it.
const GOOGLE_EMPTY = 1990; // (Google Sheets copies its 1,000 empty rows, and the copy is cut)
/** Is an empty sheet in front, with A1 selected? "empty", "filled", or "none" when it's no sheet (yet). */
async function emptySheet(desktop, { google = false } = {}) {
  await desktop.pressKey("ESCAPE", []); // also Excel's first window: a blank workbook
  await desktop.pressKey("HOME", ["CTRL"]);
  await desktop.pressKey("END", ["CTRL", "SHIFT"]);
  await desktop.writeClipboard(NOTHING_COPIED);
  const text = (await desktop.copy())?.text ?? NOTHING_COPIED;
  if (text === NOTHING_COPIED) return "none";
  if (bareText(text) || (!google && text.length >= GOOGLE_EMPTY)) return "filled";
  await desktop.pressKey("HOME", ["CTRL"]);
  return "empty";
}

/** Waits for the sheet that was just opened, while its facts are looked up. */
export async function sheetReady(desktop, { google = false, forMs = 12000, sleep = wait, stopped = () => false } = {}) {
  const until = Date.now() + forMs;
  const keep = await desktop.readClipboard?.().then((r) => r?.text || "", () => "");
  let filled = 0;
  try {
    while (!stopped() && Date.now() < until) {
      const is = await emptySheet(desktop, { google });
      if (is === "empty") return true;
      // (Their own workbook came up, not a new one.)
      if (is === "filled" && !google && ++filled > 1) return false;
      await sleep(600);
    }
    return false;
  } finally {
    await desktop.writeClipboard?.(keep).catch?.(() => {});
  }
}

/** The whole table into a new, empty sheet from A1. `fresh: false` when that isn't what is in front: nothing was touched. */
export async function writeFresh(desktop, { rows, google = false }, { sleep = wait, stopped = () => false, onRows } = {}) {
  const table = tidyRows(rows);
  const keep = await desktop.readClipboard?.().then((r) => r?.text || "", () => "");
  const gaps = table.some((r) => !r[0]);
  const read = async (tries = 3) => {
    await desktop.writeClipboard(NOTHING_COPIED);
    for (; tries > 0; tries--) {
      const text = (await desktop.copy())?.text ?? "";
      if (text !== NOTHING_COPIED) return text;
      await sleep(250);
    }
    return null;
  };
  let written = 0;
  // The first empty cell below what is in, in column A.
  const below = async () => {
    await desktop.pressKey("ESCAPE", []);
    await desktop.pressKey("HOME", ["CTRL"]);
    if (written > 1 && !gaps) { await desktop.pressKey("DOWN", ["CTRL"]); await desktop.pressKey("DOWN", []); } else for (let i = 0; i < written; i++) await desktop.pressKey("DOWN", []);
  };
  // From the first of the rows just pasted to the end of the sheet.
  const choose = async (part) => {
    await desktop.pressKey("ESCAPE", []);
    await desktop.pressKey("HOME", ["CTRL"]);
    if (written && gaps) for (let i = 0; i < written; i++) await desktop.pressKey("DOWN", []);
    else if (written) {
      await desktop.pressKey("DOWN", ["CTRL"]); // the last row that is in now
      for (let i = 1; i < part.length; i++) await desktop.pressKey("UP", []);
    }
    await desktop.pressKey("END", ["CTRL", "SHIFT"]);
  };
  try {
    if (!table.length || await emptySheet(desktop, { google }) !== "empty") return { ok: false, fresh: false, written: 0 };
    for (const part of chunksOf(table)) {
      if (stopped()) throw new Error(STOPPED);
      await desktop.paste(toTsv(part));
      // A sheet that is still opening takes the rows a moment later: read until
      // they are there. (ESCAPE too soon closed the question below, and the rows
      // were lost; the slow way after that took 20 seconds.)
      let right = false;
      let questions = 0;
      let chosen = 0;
      for (let tries = 0; tries < 12 && !right; tries++) {
        if (stopped()) throw new Error(STOPPED);
        await sleep(tries ? 300 : 150);
        const back = await read(1);
        if (back === null) {
          // LibreOffice's "Text Import" question: its OK is right.
          if (questions++ < 2) { await desktop.pressKey("ENTER", []); await sleep(300); }
        } else if (sameTable(back, part)) right = true;
        else if (bareText(back) || questions || tries > 6) {
          // (Not left selected, after that question: selected from its first row.)
          if (++chosen > 3) break;
          await choose(part);
        }
      }
      if (!right) return { ok: false, fresh: true, written, error: "the rows couldn't be read back from the sheet as they were pasted" };
      written += part.length;
      onRows?.(written);
      await below();
    }
    return { ok: true, fresh: true, written };
  } finally {
    await desktop.writeClipboard?.(keep).catch?.(() => {});
  }
}

/** The same rows in Notepad or Word, one line each, after everything already there. */
export async function writeLines(desktop, { x, y, rows }, { sleep = wait, stopped = () => false, onRows, first = true } = {}) {
  const table = tidyRows(rows);
  if (!table.length) return { ok: false, written: 0, error: "there were no rows to write" };
  if (Number.isFinite(x) && Number.isFinite(y)) {
    await desktop.click("left", false, Number(x), Number(y));
    await sleep(120);
  }
  await desktop.pressKey("END", ["CTRL"]);
  let written = 0;
  for (const part of chunksOf(table)) {
    if (stopped()) throw new Error(STOPPED);
    const lines = part.map((r, i) => (first && written + i === 0 && table.length > 1 ? r.join(" | ") : r.length > 1 ? `${r[0]}: ${r.slice(1).filter(Boolean).join(", ")}` : r[0]));
    await desktop.paste(`${lines.join("\n")}\n`);
    await sleep(300);
    written += part.length;
    onRows?.(written);
  }
  return { ok: true, written, unchecked: true };
}

// ─── What the agent is told ────────────────────────────────────────────────

export const SHEET_INSTRUCTIONS = `A SPREADSHEET is filled in with one action, never cell by cell: {"action": "write_table", "x": 120, "y": 260, "rows": [["District", "Weather"], ["Salem", "Sunny, 31°C"]], "expect": "…"}. x and y are the centre of the EMPTY cell where the first value goes (A1 in a new sheet). Every row goes in below the one before, and is read back to check it. Don't type into cells one at a time, don't press CTRL+A, and don't scroll up to look for your place: what is written is listed under THE SHEET SO FAR.
- It never writes over a cell that holds something. To add more rows later, leave x and y out: the first empty cell below your last row is already selected. Give at most 12 rows in one reply, then the next ones in the next reply.
- Facts you would have to look up are fetched for you: {"action": "get_table", "about": "population of every state of India"}. Never make up a figure.
- In Excel's first window choose "Blank workbook". Close a tip or a sign-in box and go on.
- For one single cell (a title, a correction they asked for), click the cell, type, then ENTER.`;

/** The same for a document (Notepad, Word): what is written stays, and more goes at its end. */
export const DOC_INSTRUCTIONS = `WRITING A LIST OR A LONG TEXT in a document: give it in one piece, not line by line, and only ever add at the end (CTRL+END goes there). Never press CTRL+A and never use "clear" in a document that already has your text, and don't scroll up to look for your place. Rows of facts go in with {"action": "write_table", "x": 400, "y": 500, "rows": [["Salem", "Sunny, 31°C"]]} (x and y in the page; each row becomes a line, after everything already there). Facts you would have to look up are fetched for you: {"action": "get_table", "about": "population of every state of India"}. Never make up a figure.`;

const CELLS_BY_HAND = 6;
/** What is in the sheet, and which rows are ready, for a run's step prompt. */
export function sheetBook(goal = "") {
  const place = isSheetJob(goal) ? "sheet" : "document";
  let ready = null; // { rows, source, missing }
  let next = 0; // the first ready row that isn't in yet
  let typed = 0;
  let early = 0;
  const firsts = [];
  const done = new Set();
  const key = (row) => row.map(bareText).join("|");
  const waiting = () => Boolean(ready && next < ready.rows.length);
  return {
    give(table) { ready = table?.rows?.length ? { ...table, rows: tidyRows(table.rows) } : null; next = 0; },
    get waiting() { return waiting(); },
    /** The looked-up table once all of it is in. */
    get whole() { return ready && !waiting() ? { table: ready, written: next } : null; },
    /** The rows an action means: the fetched ones, or its own, less those at their start that are in already. */
    rowsFor(action) {
      const own = Array.isArray(action.rows) ? tidyRows(action.rows) : null;
      // (The model writing out the table it was told is ready: the fetched one is the right one.)
      if (waiting() && (!own || (own.length > 1 && bareText(own[0].join("")) === bareText(ready.rows[0].join(""))))) return { rows: ready.rows.slice(next), ready: true, again: 0 };
      if (!own) return { rows: [], ready: false, again: 0 };
      let again = 0;
      while (again < own.length && done.has(key(own[again]))) again++;
      return { rows: own.slice(again), ready: false, again };
    },
    wrote(rows, wasReady) {
      if (wasReady) next += rows.length;
      for (const r of rows) { done.add(key(r)); firsts.push(r[0] || r.find(Boolean)); }
    },
    get count() { return firsts.length; },
    /** Cell after cell typed by hand is how rows were written over: why it isn't done, or "". */
    byHand(chain) {
      if (place !== "sheet" || mayReplace(goal)) return "";
      const cells = chain.filter((a) => a.action === "type" && String(a.text || "").trim()).length;
      if (waiting() && cells) return "Not done: the whole table is ready. Write it with write_table and \"rows\": \"ready\", not by typing";
      if (cells < 4 && typed + cells <= CELLS_BY_HAND) { typed += cells; return ""; }
      return "Not done: don't fill the sheet cell by cell. Give the next rows together in one write_table";
    },
    text() {
      const parts = [];
      if (waiting()) {
        parts.push(`THE TABLE IS READY: ${ready.rows.length} rows with the heading row, looked up just now${ready.source ? ` (${ready.source})` : ""}: ${ready.rows.slice(0, 2).map((r) => r.join(" | ")).join(" // ")} … Open a new empty ${place} if it isn't open, then write all of it with {"action": "write_table", "x": …, "y": …, "rows": "ready"}, x and y at ${place === "sheet" ? "the first empty cell (the middle of A1 in a new sheet)" : "the page"}. Don't write the rows out yourself and don't look anything up.`);
      }
      if (firsts.length) {
        parts.push(`THE ${place.toUpperCase()} SO FAR: ${firsts.length} row${firsts.length > 1 ? "s" : ""} written and in place, first "${firsts[0]}", last "${firsts[firsts.length - 1]}" (${firsts.slice(-80).join(", ")}). Never write these again or over them, even when they have scrolled out of the picture.${ready && !waiting() ? ` That is the whole table: when the goal asks for nothing else, reply done.${ready.missing ? ` (${ready.missing} could not be found: say so in the summary.)` : ""}` : ""}`);
      }
      return parts.join("\n\n");
    },
    /** Why "done" can't be true yet, or "". Said twice at most. */
    unfinished: () => (waiting() && !mayReplace(goal) && early++ < 2 ? `Not finished: ${next ? "some rows of the table are" : "the table that is ready is"} not in the ${place} yet. Use write_table with "rows": "ready"` : ""),
  };
}

const MORE_TO_DO = /\b(?:save|send|mail|e-?mail|share|print|charts?|graphs?|plot|sort|filter|colou?r|bold|format|highlight|then|after that|total|sum|average|rename|close|download|upload|whats ?app|also|next)\b/i;
/** Every row read back from the sheet and nothing else asked for: that is the end, with no more looking. */
export function sheetDone(goal, { table, written }) {
  if (!isSheetJob(goal) || String(goal).includes(SINCE_SAID) || mayReplace(goal) || MORE_TO_DO.test(goalOnly(goal))) return "";
  const columns = table.rows[0] || [];
  const unfound = table.rows.filter((r) => r[1] === "not found").map((r) => r[0]);
  return [
    `${table.missing ? "The" : "All"} ${written - 1} rows are in the spreadsheet, and I read them back to check. Columns: ${columns.join(", ")}.`,
    table.source ? `Looked up from ${table.source}.` : "",
    unfound.length ? `I couldn't find it for ${unfound.join(", ")}.` : "",
    table.missing ? `That is ${written - 1} of ${written - 1 + table.missing}: I couldn't find the other ${table.missing}, and didn't make them up.` : "",
    "It isn't saved yet: say “save it as …” and I will.",
  ].filter(Boolean).join(" ");
}

/** What a write_table came to, for the log the agent reads. */
export function tableNote(result, rows, again = 0) {
  const left = again ? ` (${again} of them were in it already and were left out)` : "";
  if (result.ok) return result.unchecked ? ` — ${result.written} lines added at the end${left}` : ` — all ${result.written} rows are in the sheet, read back and right${left}. The first empty cell below them is selected now`;
  if (result.holds) return ` — NOT written: those cells already hold "${result.holds}". Nothing was replaced. Give x and y of an empty cell below or beside it, or open a new sheet`;
  return ` — ${result.written ? `only ${result.written} of ${rows.length} rows are in` : "not written"}: ${result.error}. Look at the picture: is an open spreadsheet in front? Close what covers it, click an empty cell${result.written ? " right below the last row" : ""} and do it again`;
}
