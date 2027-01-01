const test = require("node:test");
const assert = require("node:assert/strict");
const { currentHolders, holdersAsked, holdersTables, plainTable, rowsOf, setGetPage, setExtract, clearKept } = require("../src/services/currentHolders");
const { tableFacts, clearKept: clearLists } = require("../src/services/tableFacts");

const HTML = `<p>As of today</p><table class="navbox"><tr><td>menu</td></tr></table>
<table class="wikitable sortable"><tbody><tr><th>State</th><th>Portrait</th><th>Name<sup class="reference"><a>[1]</a></sup></th><th>Party</th></tr>
<tr><th scope="row"><a href="#">Assam</a><br />(list)</th><td><img src="x"></td><td><span style="display:none">Bose, A</span>A. Bose</td><td rowspan="2" data-mw='{"a":"<b>x</b>"}'>Red&#160;Party</td></tr>
<tr><th>Goa</th><td></td><td>B. Naik</td></tr><tr><th>Kerala</th><td></td><td>C. Nair</td><td>Blue &amp; Green</td></tr>
<tr><th>Manipur</th><td colspan="3">Vacant (president's rule)</td></tr><tr><th>Sikkim</th><td></td><td>D. Lepcha</td><td>Blue</td></tr></tbody></table>`;
const TITLE = "List of current Indian chief ministers";
const pageOf = (title) => `<html><title>${title} - Wikipedia</title>${HTML}</html>`;
test.beforeEach(() => { setExtract(async () => ""); clearKept(); clearLists(); });

test("a list of present holders is known from other questions about the post", () => {
  const title = (q) => holdersAsked(q)?.title;
  for (const q of ["all the cm of Indian states", "type all the CMs of indian states", "list all current chief ministers of Indian states in a table", "chief minister of each state"]) assert.equal(title(q), "List of current Indian chief ministers", q);
  assert.equal(title("names of the governors of all states in India"), "List of current Indian governors");
  assert.equal(title("list of us state governors"), "List of current United States governors");
  assert.equal(title("presidents and prime ministers of all countries"), "List of current heads of state and government");
  for (const q of ["all the presidents of India", "first chief ministers of all Indian states", "all the chief ministers of Tamil Nadu", "salary of chief ministers of all states", "states of india with capitals", "list cm to inches for all sizes", "what is the role of governors in states", "height of all students in cm", "rainfall in cm of all Indian states", "5 cm of rain in all states"]) assert.equal(title(q), undefined, q);
});

test("the table is read cell by cell, a shared cell in each of its rows", () => {
  const [rows] = rowsOf(HTML);
  assert.deepEqual(rows[1], ["Assam (list)", "", "A. Bose", "Red Party"]);
  assert.deepEqual(rows[2], ["Goa", "", "B. Naik", "Red Party"]);
  assert.equal(rows[3][3], "Blue & Green");
  assert.match(rows[4].join(" "), /Vacant/);
  rowsOf("<table class=wikitable><tr><td".repeat(20000));
});

test("the deputies on the same page are their own list", () => {
  const two = `<h2 id="a">Chief ministers</h2>${HTML}<h2>Deputy chief minister</h2><h3>Current list</h3>${HTML.replace("A. Bose", "Z. Deputy")}`;
  assert.deepEqual(holdersTables(two, "chief ministers").map((t) => t[1][1]), ["A. Bose"]);
  assert.deepEqual(holdersTables(two, "deputy chief ministers").map((t) => t[1][1]), ["Z. Deputy"]);
});

test("the page is asked for once in half an hour; a page about something else isn't used", async () => {
  let n = 0;
  setGetPage(async () => { n++; return pageOf(TITLE); });
  const page = await currentHolders("cm of all indian states");
  assert.match(page.text, /^State \| Name \| Party\nAssam \| A\. Bose \| Red Party\n/);
  assert.match(page.text, /Kerala \| C\. Nair \| Blue/);
  await currentHolders("all the chief ministers of india");
  assert.equal(n, 1);
  clearKept();
  setGetPage(async () => pageOf("Chief minister (India)"));
  assert.equal(await currentHolders("cm of all indian states"), null);
  // (The list may be a part of it, as it is now: then that part counts.)
  setGetPage(async () => pageOf("Chief minister (India)").replace("<p>As of today</p>", "<h2>Current list</h2><h3>Legend</h3>"));
  assert.match((await currentHolders("cm of all indian states")).text, /A\. Bose/);
  clearKept();
  setGetPage(async () => { throw new Error("HTTP 500"); });
  assert.equal(await currentHolders("cm of all indian states"), null);
});

test("the spreadsheet's names come from that page, with no web search and nothing from memory", async () => {
  const asked = [];
  const ask = async (messages) => {
    const [{ content: rules }, { content }] = messages;
    asked.push(content);
    if (/read a request/.test(rules)) return '{"subject": "Chief ministers of all Indian states", "search": "", "private": false}';
    return "TOTAL: 5\n| State | Chief Minister |\n|---|---|\n| Assam | A. Bose |\n| Goa | B. Naik |\n| Kerala | C. Nair |\n| Manipur | Vacant |\n| Sikkim | D. Lepcha |";
  };
  const got = await tableFacts({ about: "cm of all indian states" }, { ask, search: async () => { throw new Error("searched"); }, holders: async () => ({ title: TITLE, text: "Kerala | C. Nair", rows: 6 }) });
  assert.equal(got.rows.length, 6);
  assert.match(got.source, /wikipedia/i);
  assert.ok(asked.filter((a) => /spreadsheet to fill/.test(a)).every((a) => a.includes("Kerala | C. Nair")), "never written from memory");
});

test("what changes is searched, even when the reading says it needn't be", async () => {
  const searched = [];
  const ask = async ([{ content: rules }]) => (/read a request/.test(rules) ? '{"subject": "Captains of the IPL teams", "search": "", "private": false}' : "TOTAL: 2\n| Team | Captain |\n|---|---|\n| A | X |\n| B | Y |");
  await tableFacts({ about: "captains of all ipl teams" }, { ask, search: async (q) => { searched.push(q); return { context: "A: X. B: Y.", results: [] }; }, holders: async () => null });
  assert.equal(searched.length, 1);
  await tableFacts({ about: "multiplication table of 7" }, { ask, search: async (q) => { searched.push(q); return null; }, holders: async () => null });
  assert.equal(searched.length, 1);
});

test("when Wikipedia refuses the server, the page is read another way", async () => {
  setGetPage(async () => { throw new Error("HTTP 403"); });
  setExtract(async () => `# List\n\n## Current list\n\n| State | List | Officeholder | Party |\n| --- | --- | --- | --- |\n${["Assam", "Goa", "Kerala", "Sikkim"].map((n, i) => `| [${n}](https://x/${n}_(state)) | [List](x) | ![a](https://x/a_(b).jpg) [${"ABCD"[i]}. Person](https://x/p "t") | BJP[[1]](#c) |`).join("\n")}\n\n## Deputy chief minister\n\n| State | Officeholder |\n|---|---|\n| Assam | No One |\n| Goa | No One |\n| Kerala | No One |\n| Sikkim | No One |\n`);
  const page = await currentHolders("cm of all indian states");
  assert.match(page.text, /^State \| Officeholder \| Party\nAssam \| A\. Person \| BJP\n/);
  assert.doesNotMatch(page.text, /No One/);
});

test("only the names are asked for: the sheet is filled from the page, without a model", async () => {
  setGetPage(async () => pageOf(TITLE));
  const page = await currentHolders("cm of all indian states");
  const { rows } = plainTable("cm of all indian states", page);
  assert.deepEqual(rows.slice(0, 2), [["State", "Chief Minister"], ["Assam", "A. Bose"]]);
  for (const q of ["cm of all indian states with their party", "all cms of indian states and since when", "cms of the south indian states"]) assert.equal(plainTable(q, page), null, q);
  const got = await tableFacts({ about: "cm of all indian states" }, { ask: async () => { throw new Error("a model was asked"); }, holders: async () => page });
  assert.equal(got.rows.length, 6);
});
