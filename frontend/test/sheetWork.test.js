import test from "node:test";
import assert from "node:assert/strict";

import { chunksOf, isDocJob, isSheetJob, needsFacts, newSheetApp, sameTable, sheetBook, sheetDone, sheetReady, sheetSubject, tableNote, tidyRows, toTsv, writeFresh, writeLines, writeTable } from "../src/lib/sheetWork.js";
import { aboutWithWeather, lookUpTable } from "../src/lib/sheetFacts.js";
import { prepareTypeAction, scriptedDesktopPlan } from "../src/lib/screenAgent.js";
import { isOwnBrowserJob } from "../src/lib/ownBrowser.js";
import { wantsScreenControl } from "../src/lib/screenIntent.js";

const DISTRICTS = "open spreadsheet and note all the districts of tn weather";

// A spreadsheet with only some rows in view: it scrolls as the selection moves.
function pretendSheet({ cells = {}, rowsInView = 15, edge = "active", covered = false, unselected = false, asks = 0 } = {}) {
  const at = { row: 1, col: 1 }; // the active cell
  const end = { row: 1, col: 1 }; // the other corner of the selection
  let top = 1;
  let pressed = 0;
  let question = 0;
  let held = "";
  let clipboard = "the person's own words";
  const key = (r, c) => `${r},${c}`;
  const view = (r) => { if (r < top) top = r; if (r >= top + rowsInView) top = r - rowsInView + 1; };
  return {
    cells, at,
    get pressed() { return pressed; },
    get clipboard() { return clipboard; },
    column: (c) => Object.keys(cells).map((k) => k.split(",").map(Number)).filter(([, cc]) => cc === c).sort((a, b) => a[0] - b[0]).map(([r]) => cells[key(r, c)]),
    // 20 high rows under a 40 high heading, 100 wide columns.
    click: async (_b, _d, x, y) => { at.row = end.row = top + Math.floor((y - 40) / 20); at.col = end.col = 1 + Math.floor(x / 100); },
    pressKey: async (name, mods = []) => {
      pressed++;
      if (question) { if (name === "ENTER" && question === 1) { question = 0; put(held); } else if (name === "ESCAPE") question = 0; return; }
      const filled = Object.keys(cells).filter((k) => cells[k]).map((k) => k.split(",").map(Number));
      if (mods.includes("CTRL")) {
        if (name === "HOME") { at.row = at.col = end.row = end.col = 1; view(1); }
        if (name === "END") { end.row = Math.max(1, ...filled.map((f) => f[0])); end.col = Math.max(1, ...filled.map((f) => f[1])); view(end.row); }
        if (name === "DOWN") { let r = at.row; while (cells[key(r + 1, at.col)]) r++; at.row = end.row = r === at.row ? 1048576 : r; end.col = at.col; view(at.row); }
        return;
      }
      const step = { UP: [-1, 0], DOWN: [1, 0], LEFT: [0, -1], RIGHT: [0, 1] }[name];
      if (!step) return;
      if (mods.includes("SHIFT")) { end.row = Math.max(1, end.row + step[0]); end.col = Math.max(1, end.col + step[1]); view(end.row); return; }
      const from = edge === "active" ? at : end;
      at.row = end.row = Math.max(1, from.row + step[0]); at.col = end.col = Math.max(1, from.col + step[1]); view(at.row);
    },
    writeClipboard: async (text) => { clipboard = text; },
    readClipboard: async () => ({ text: clipboard }),
    copy: async () => {
      if (question === 1) return { text: clipboard };
      if (covered) return { text: clipboard };
      if (question > 1) question--; // the question is still on its way
      const rows = [];
      for (let r = Math.min(at.row, end.row); r <= Math.max(at.row, end.row); r++) {
        const row = [];
        for (let c = Math.min(at.col, end.col); c <= Math.max(at.col, end.col); c++) row.push(cells[key(r, c)] || "");
        rows.push(row.join("\t"));
      }
      clipboard = `${rows.join("\r\n")}\r\n`.slice(0, 2000);
      return { text: clipboard };
    },
    paste: async (text) => {
      assert.ok(text.length <= 2000, "the desktop app cuts a longer paste");
      if (covered) return;
      if (asks) { question = asks; held = text; return; }
      put(text);
    },
  };
  function put(text) {
    const rows = text.split("\n").map((l) => l.split("\t"));
    rows.forEach((row, i) => row.forEach((v, j) => { cells[key(at.row + i, at.col + j)] = v; }));
    if (!unselected) { end.row = at.row + rows.length - 1; end.col = at.col + rows[0].length - 1; }
  }
}
const quick = { sleep: async () => {} };
const table = (n, from = 1) => Array.from({ length: n }, (_, i) => [`District ${from + i}`, "Sunny", "31"]);

test("38 districts all go in, downward, and nothing is written over", async () => {
  const sheet = pretendSheet();
  const rows = [["District", "Weather", "°C"], ...table(38)];
  const result = await writeTable(sheet, { x: 50, y: 50, rows }, quick);
  assert.deepEqual({ ok: result.ok, written: result.written }, { ok: true, written: 39 });
  assert.deepEqual(sheet.column(1), rows.map((r) => r[0]));
  assert.equal(sheet.at.row, 40, "the next empty cell is selected");
  assert.equal(sheet.clipboard, "the person's own words", "their clipboard is given back");
  // More rows, with no place given, go in below.
  await writeTable(sheet, { rows: table(12, 39) }, quick);
  assert.equal(sheet.column(1).length, 51);
  assert.equal(sheet.column(1)[50], "District 50");
});

test("a long table is pasted in pieces, each below the one before", async () => {
  {
    const sheet = pretendSheet();
    const rows = Array.from({ length: 160 }, (_, i) => [`A rather long place name ${i + 1}`, `Value number ${i + 1}`]);
    assert.ok(chunksOf(rows).length > 2);
    const result = await writeTable(sheet, { x: 50, y: 50, rows }, quick);
    assert.equal(result.written, 160);
    assert.deepEqual(sheet.column(2), rows.map((r) => r[1]));
  }
});

test("a new sheet is filled from A1 with a handful of keys, not one per row", async () => {
  for (const n of [1, 2, 39, 160]) {
    const sheet = pretendSheet();
    const rows = Array.from({ length: n }, (_, i) => [`A rather long place name ${i + 1}`, `Value number ${i + 1}`]);
    assert.equal(await sheetReady(sheet, quick), true);
    const ready = sheet.pressed;
    const got = await writeFresh(sheet, { rows }, quick);
    assert.deepEqual([got.ok, got.written], [true, n]);
    assert.deepEqual(sheet.column(2), rows.map((r) => r[1]));
    assert.equal(sheet.at.row, n + 1);
    assert.ok(sheet.pressed - ready <= 4 + 4 * chunksOf(rows).length, `${sheet.pressed - ready} keys`);
    assert.equal(sheet.clipboard, "the person's own words");
  }
  // LibreOffice doesn't leave the rows selected after its question.
  for (const n of [1, 39, 60]) {
    const rows = Array.from({ length: n }, (_, i) => [`A rather long place name ${i + 1}`, `Value number ${i + 1}`]);
    const loose = pretendSheet({ unselected: true });
    assert.equal((await writeFresh(loose, { rows }, quick)).written, n);
    assert.deepEqual(loose.column(2), rows.map((r) => r[1]));
  }
  // And while it is still opening, the question comes late: ESCAPE must not close it.
  for (const asks of [1, 2, 4]) {
    const late = pretendSheet({ unselected: true, asks });
    assert.equal((await writeFresh(late, { rows: table(60) }, quick)).written, 60, `late by ${asks}`);
    assert.equal(late.column(1).length, 60);
  }
  // Gaps in the first column: the next piece still goes below.
  const gaps = Array.from({ length: 90 }, (_, i) => [i % 7 ? `Name of a place ${i}` : "", `Value number ${i + 1}`]);
  const sheet = pretendSheet();
  assert.equal((await writeFresh(sheet, { rows: gaps }, quick)).written, 90);
  assert.deepEqual(sheet.column(2), gaps.map((r) => r[1]));
});

test("their own workbook in front, or no sheet at all, is not touched by the quick way", async () => {
  const theirs = pretendSheet({ cells: { "30,4": "Rent 9000" } });
  assert.equal(await sheetReady(theirs, quick), false);
  assert.deepEqual(await writeFresh(theirs, { rows: table(5) }, quick), { ok: false, fresh: false, written: 0 });
  assert.deepEqual(theirs.cells, { "30,4": "Rent 9000" });
  assert.equal((await writeFresh(pretendSheet({ covered: true }), { rows: table(5) }, quick)).fresh, false);
});

test("cells that hold something are left alone, even ones out of view", async () => {
  for (const edge of ["active", "end"]) {
    const sheet = pretendSheet({ edge, cells: { "30,1": "Rent 9000" } });
    const result = await writeTable(sheet, { x: 50, y: 50, rows: table(38) }, quick);
    assert.equal(result.ok, false);
    assert.equal(result.written, 0);
    assert.match(result.holds, /Rent 9000/);
    assert.deepEqual(sheet.cells, { "30,1": "Rent 9000" });
    assert.match(tableNote(result, table(38)), /NOT written.*Nothing was replaced/);
  }
  const sheet = pretendSheet({ cells: { "1,1": "old" } });
  assert.equal((await writeTable(sheet, { x: 50, y: 50, rows: [["new"]], replace: true }, quick)).ok, true, "only when asked to replace");
  assert.equal(sheet.cells["1,1"], "new");
});

test("LibreOffice's question about the columns is answered", async () => {
  const sheet = pretendSheet();
  let waitingText = "";
  const { paste, pressKey, copy } = sheet;
  sheet.paste = async (text) => { waitingText = text; };
  sheet.copy = async () => (waitingText ? { text: sheet.clipboard } : copy());
  sheet.pressKey = async (name, mods) => { if (waitingText && name === "ENTER") { const text = waitingText; waitingText = ""; return paste(text).then(() => pressKey("RIGHT")).then(() => pressKey("LEFT")); } return waitingText ? undefined : pressKey(name, mods); };
  const result = await writeTable(sheet, { x: 50, y: 50, rows: table(5) }, quick);
  assert.equal(result.ok, true);
  assert.equal(sheet.column(1).length, 5);
});

test("the same table sent twice is in the sheet once", async () => {
  const sheet = pretendSheet();
  await writeTable(sheet, { x: 50, y: 50, rows: table(5) }, quick);
  const again = await writeTable(sheet, { x: 50, y: 50, rows: table(5) }, quick);
  assert.equal(again.ok, true);
  assert.equal(sheet.column(1).length, 5);
  assert.equal(sheet.at.row, 6);
});

test("with something over the sheet it says the rows are not in", async () => {
  const sheet = pretendSheet({ covered: true });
  const result = await writeTable(sheet, { x: 50, y: 50, rows: table(5) }, quick);
  assert.equal(result.ok, false);
  assert.equal(result.written, 0);
  assert.match(tableNote(result, table(5)), /not written/);
});

test("Stop is obeyed in the middle of a table", async () => {
  let keys = 0;
  const sheet = pretendSheet();
  await assert.rejects(writeTable(sheet, { x: 50, y: 50, rows: table(38) }, { ...quick, stopped: () => ++keys > 10 }), /control is disabled/);
});

test("what was read back is the table, numbers written another way too", () => {
  assert.ok(sameTable("Salem\tSunny\t31\r\nErode\tCloudy\t30\r\n", [["Salem", "Sunny", "31"], ["Erode", "Cloudy", "30"]]));
  assert.ok(sameTable("Salem\t₹1,200.00\t31", [["Salem", "1200.00", "31"]]));
  assert.ok(!sameTable("Salem\tSunny\t31", [["Erode", "Cloudy", "30"]]));
});

test("a cell can't carry a formula from a web page, and sums still work", () => {
  assert.deepEqual(tidyRows([["=HYPERLINK(\"http://x\")", "=SUM(B2:B9)", "=B2*C2", "-5", "+91 98", "a\tb\nc"], ["", ""], ["x"]]),
    [["'=HYPERLINK(\"http://x\")", "=SUM(B2:B9)", "=B2*C2", "-5", "+91 98", "a b c"], ["x", "", "", "", "", ""]]);
  assert.equal(toTsv([["a", "b"], ["c", "d"]]), "a\tb\nc\td");
});

test("the run is told what is in the sheet, and can't finish without the table", () => {
  const book = sheetBook(DISTRICTS);
  const rows = [["District", "Weather"], ...Array.from({ length: 38 }, (_, i) => [`District ${i + 1}`, "Sunny"])];
  book.give({ rows, source: "Open-Meteo, now" });
  assert.match(book.text(), /THE TABLE IS READY: 39 rows/);
  assert.match(book.unfinished(), /Not finished/);
  assert.match(book.byHand([{ action: "type", text: "Salem" }]), /write_table/);
  // Pasted as far as row 20: the rest comes next, not the beginning.
  const first = book.rowsFor({ rows: "ready" });
  assert.equal(first.rows.length, 39);
  book.wrote(first.rows.slice(0, 20), true);
  assert.equal(book.rowsFor({ rows: "ready" }).rows[0][0], "District 20");
  book.wrote(book.rowsFor({}).rows, true);
  assert.equal(book.unfinished(), "");
  assert.match(book.text(), /39 rows written and in place, first "District", last "District 38"/);
  // Its own rows: those at the start that are in already are left out.
  const more = book.rowsFor({ rows: [["District 37", "Sunny"], ["District 38", "Sunny"], ["Total", "38"]] });
  assert.deepEqual(more.rows, [["Total", "38"]]);
  assert.equal(more.again, 2);
});

test("it ends when every row was read back, unless more was asked for", () => {
  const whole = { table: { rows: [["District", "Weather"], ["Salem", "Sunny"], ["Ooty", "not found"]], source: "Open-Meteo, 09:00", missing: 0 }, written: 3 };
  assert.match(sheetDone(DISTRICTS, whole), /^All 2 rows are in the spreadsheet.*Open-Meteo.*couldn't find it for Ooty/);
  assert.match(sheetDone(DISTRICTS, { ...whole, table: { ...whole.table, missing: 3 } }), /^The 2 rows are in.*2 of 5: I couldn't find the other 3/);
  for (const q of [`${DISTRICTS} and save it`, `${DISTRICTS} then make a chart`, "open my excel sheet and update all the prices"]) assert.equal(sheetDone(q, whole), "", q);
});

test("filling in cell by cell is turned into a table, a few single cells are not", () => {
  const book = sheetBook("open excel and write my marks");
  assert.equal(book.byHand([{ action: "type", text: "Marks" }]), "");
  assert.match(book.byHand(Array.from({ length: 4 }, () => ({ action: "type", text: "x" }))), /write_table/);
  for (let i = 0; i < 5; i++) book.byHand([{ action: "type", text: "x" }]);
  assert.match(book.byHand([{ action: "type", text: "x" }]), /write_table/);
  const fix = sheetBook("open my excel sheet and update the prices");
  for (let i = 0; i < 20; i++) assert.equal(fix.byHand([{ action: "type", text: "x" }]), "");
});

test("the same value typed again in a sheet doesn't select the whole table", () => {
  const recent = [{ action: "type", text: "31°C" }];
  assert.equal(prepareTypeAction({ action: "type", text: "31°C" }, recent, { keep: true }).clear, undefined);
  assert.equal(prepareTypeAction({ action: "type", text: "31°C", clear: true }, recent, { keep: true }).clear, undefined);
  assert.equal(prepareTypeAction({ action: "type", text: "weather.xlsx", clear: true, field: "File name" }, [], { keep: true }).clear, true);
  assert.equal(prepareTypeAction({ action: "type", text: "31°C" }, recent).clear, true, "a search box still gets it once");
});

test("which goals are work in a spreadsheet, and what is looked up", () => {
  for (const q of [DISTRICTS, "open excel and write the population of every state of india", "open a new google sheet and list top 20 movies of 2026", "open my expenses sheet and add tea 10",
    "note all countries and capitals in excel", "pls open spread sheet and type 1 to 50"]) assert.equal(isSheetJob(q), true, q);
  for (const q of ["what is excel used for", "open the excel file I attached and summarize it", "research electric scooters and make a spreadsheet", "best open source spreadsheet apps",
    "open whatsapp and send the excel sheet to Ravi", "open notepad and write hello", "write a poem about rain", "make a spreadsheet of laptops under 50000"]) assert.equal(isSheetJob(q), false, q);
  assert.equal(wantsScreenControl(DISTRICTS), true);
  assert.equal(isOwnBrowserJob("open a spreadsheet and note bus ticket prices from chennai to madurai"), false);
  assert.equal(sheetSubject(DISTRICTS), "all the districts of tn weather");
  assert.equal(sheetSubject("note all countries and capitals in excel"), "all countries and capitals");
  for (const q of [DISTRICTS, "open excel and list the top 10 richest countries", "open notepad and write all the states of india with capitals"]) assert.equal(needsFacts(q), true, q);
  for (const q of ["open excel and write milk, 20, 30, 40", "open excel and add my expenses: tea 10, bus 30", "open excel and type hello", "open my sheet"]) assert.equal(needsFacts(q), false, q);
  assert.deepEqual(newSheetApp(DISTRICTS), { app: "Excel" });
  assert.match(newSheetApp("open google sheets and list all states").url, /docs\.google\.com/);
  assert.equal(newSheetApp("open my expenses sheet and add all prices"), null);
  assert.equal(newSheetApp("open notepad and write all the states").app, "Notepad");
});

test("a list for Notepad is looked up, not typed as the words of the goal", async () => {
  assert.equal(scriptedDesktopPlan("open notepad and write all the districts of tamil nadu"), null);
  assert.equal(scriptedDesktopPlan("open notepad and write hello")[1].text, "hello");
  assert.equal(isDocJob("open notepad and write all the districts of tamil nadu"), true);
  assert.equal(isDocJob("what is a word document"), false);
  const pasted = [];
  const pad = { click: async () => {}, pressKey: async (k, m) => pasted.push(`[${[...m, k].join("+")}]`), paste: async (t) => pasted.push(t) };
  const result = await writeLines(pad, { x: 5, y: 5, rows: [["District", "Weather", "°C"], ["Salem", "Sunny", "31"]] }, quick);
  assert.equal(result.written, 2);
  assert.deepEqual(pasted, ["[CTRL+END]", "District | Weather | °C\nSalem: Sunny, 31\n"]);
});

test("the facts come from the server as rows, and weather is never lost on the way", async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ data: { rows: [["District", "Weather"], ["Salem", "Clear sky"]], source: "Open-Meteo, now", missing: 1 } }) }; };
  const got = await lookUpTable("/api", "all the districts of tn weather", { zone: "Asia/Kolkata", fetchImpl });
  assert.deepEqual(sent, { url: "/api/table-facts", body: { about: "all the districts of tn weather", zone: "Asia/Kolkata" } });
  assert.deepEqual(got, { rows: [["District", "Weather"], ["Salem", "Clear sky"]], source: "Open-Meteo, now", missing: 1 });
  assert.equal(await lookUpTable("/api", "my friends", { fetchImpl: async () => ({ ok: true, json: async () => ({ data: null }) }) }), null);
  assert.equal(await lookUpTable("/api", "x", { fetchImpl: async () => { throw new TypeError("offline"); } }), null);
  assert.equal(aboutWithWeather("all 38 districts of Tamil Nadu", "all the districts of tn weather"), "all 38 districts of Tamil Nadu, weather");
});
