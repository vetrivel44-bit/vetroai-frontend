const test = require("node:test");
const assert = require("node:assert/strict");

const { unsupportedFigures, wrongSums, wrongTotals, unknownNames, unknownHolders, monthsAsDays, correctFigures } = require("../src/services/answerCheck");
const { asksForNow, withThisMonth } = require("../src/services/searchFreshness");
const { rankResults, resultDate } = require("../src/services/searchRelevance");
const { takeTurns } = require("../src/controllers/searchController");
const intent = require("../src/services/searchIntentService");

const NOW = new Date("2026-12-22T06:00:00Z");
const RESULTS = `[1] RBI raises repo rate (newest date on the page: 4 Dec 2026)
On December 4, 2026 the MPC raised the repo rate by 50 basis points to 6.00 per cent from 5.50%. It was raised to 5.50% from 5.25% on 7 October 2026.
[2] In December 2025 it was cut by 25 bps to 5.25% on 5 December 2025. Price ₹1,00,000.`;

// Both wrong answers VetroAI gave to "What is the RBI repo rate right now…".
test("a made-up rate and date are found", () => {
  const notes = unsupportedFigures("The repo rate is **6.50 %** as of **8 Dec 2026** [3].", RESULTS);
  assert.equal(notes.length, 2);
  assert.match(notes[0], /6\.50 %/);
  assert.match(notes[1], /8 Dec 2026/);
});

test("a rise that doesn't add up is found", () => {
  assert.deepEqual(unsupportedFigures("Last change: 7 Oct 2026 – the MPC raised it by 50 bps from 5.25 % to 5.50 %.", RESULTS), ['"from 5.25 % to 5.50 %" is 25 basis points, not 50']);
});

test("a wrong score is found; years, citations and small numbers aren't questioned", () => {
  const match = "[1] India beat Sri Lanka (274/6) by six wickets in 2011. Dhoni made 91.";
  assert.deepEqual(unsupportedFigures("Bowlers held Sri Lanka to 252 runs in 2011, and India, who last won in 1983, chased it [1].", match), ['"252" is not in the results']);
  assert.deepEqual(unsupportedFigures("Sri Lanka made 274 and lost by 6 wickets in 2011.", match), []);
});

test("a sum written out is checked, and a total worked out from the results is allowed for a team", () => {
  assert.deepEqual(wrongSums("Food: ₹400 × 4 × 3 = ₹4,800. Total 4,080 + 9,000 + 4,800 = 17,880. About ₹614 x 4 = ₹2,456."), []);
  assert.deepEqual(wrongSums("Meals ₹50 + ₹100 + ₹150 + ₹50 = ₹400/day."), ['"₹50 + ₹100 + ₹150 + ₹50 = ₹400" is wrong: it makes 350']);
  const found = "Bus ₹1,690 per person. Room ₹4,160 a night.";
  assert.deepEqual(unsupportedFigures("Bus ₹6,760 for 4, hotel ₹12,480, together ₹19,240.", found, { sums: found }), []);
  assert.equal(unsupportedFigures("Bus ₹6,777 for 4.", found, { sums: found }).length, 1);
  assert.equal(unsupportedFigures("Bus ₹6,760 for 4.", found).length, 1, "only for a team");
  assert.deepEqual(unsupportedFigures("A 600k-parameter model", "600,000 parameters"), []);
});

test("a named hotel with a price that no result mentions is found; real names and headings aren't questioned", () => {
  const found = "[1] Hotel Lakeview Ooty from ₹2,500. [2] The new Galaxy S26 costs ₹79,999. Take the Nilgiri Express.";
  const table = "| Hotel | Rate |\n|---|---|\n| **Hotel Green View** | 4\u202f000 |\n| Hotel Lakeview | ₹2,500 |\n| **Grand Total** | ₹2,500 |\n| Round Trip Bus | ₹614 |";
  assert.deepEqual(unknownNames(table, found), ['the name "Hotel Green View" is not in the results']);
  assert.deepEqual(unknownNames("- **Samsung Galaxy S26**: ₹79,999\n- **Nilgiri Express** – ₹200\nThe Botanical Garden is lovely.\n**Final Tips** book early", found), []);
});

test("a right answer passes, however its figures are written", () => {
  assert.deepEqual(unsupportedFigures("The rate is 6% [1], raised by **50 basis points** from 5.5 % to 6.0 % on 4 December 2026. A year earlier: 5.25% (cut on Dec 5, 2025). Costs Rs. 1,00,000.", RESULTS), []);
  assert.deepEqual(unsupportedFigures("See [12] and https://x.com/99%25\n```js\nconst a = '88%';\n```", RESULTS), []);
});

test("thousands grouped with a thin space are read as one number", () => {
  assert.deepEqual(unsupportedFigures("About \u20b918\u202f999, with a 7\u202f000\u00a0mAh battery.", "Price \u20b918,999. Battery 7000mAh."), []);
  assert.deepEqual(unsupportedFigures("The Pro is \u20b91\u202f34\u202f900.", "Pro \u20b91,34,900"), []);
  assert.equal(unsupportedFigures("About \u20b917\u202f999.", "Price \u20b918,999.").length, 1);
});

test("only an answer with a problem is sent back, and only a better one is used", async () => {
  let asked = 0;
  const run = (answer, reply) => correctFigures({ question: "repo rate?", answer, evidence: RESULTS, now: "Today is Tuesday, 22 December 2026.", ask: async () => { asked++; return reply; } });
  assert.equal((await run("It is 6.00% [1]. A year ago (22 Dec 2025) it was 5.25% [2].", "x")).text, null);
  assert.equal(asked, 0, "nothing wrong: no model call");
  assert.equal((await run("It is 6.50% as of 8 Dec 2026.", "It is 6.00% as of 4 Dec 2026 [1].")).text, "It is 6.00% as of 4 Dec 2026 [1].");
  assert.equal((await run("It is 6.50% as of 8 Dec 2026.", "It is 7.10% as of 9 Dec 2026.")).text, null);
  assert.equal((await run("It is 6.50% as of 8 Dec 2026.", "")).text, null);
});

test("a question about now is searched with this month and year", () => {
  assert.equal(withThisMonth("RBI repo rate?", NOW, "Asia/Kolkata"), "RBI repo rate December 2026");
  assert.equal(withThisMonth("RBI repo rate December 2025", NOW), "RBI repo rate December 2025");
  for (const q of ["rbi repo rate", "who is the ceo of intel", "gold rate today", "What is it right now and what was it one year ago?"]) assert.equal(asksForNow(q, NOW), true, q);
  for (const q of ["who was the first president of india", "normal heart rate", "how does photosynthesis work", "ipl 2024 winner"]) assert.equal(asksForNow(q, NOW), false, q);
});

test("undated pages are placed by the newest past day they mention", () => {
  const now = NOW.getTime();
  const august = { url: "aug", score: 0.83, title: "Repo rate", content: "As of 6 August 2026 the current repo rate is 5.25%." };
  const december = { url: "dec", score: 0.8, title: "Repo rate", content: "Raised on December 4, 2026. Next meeting 5 February 2027." };
  assert.equal(new Date(resultDate(december, now).at).toISOString().slice(0, 10), "2026-12-04", "a coming date isn't the page's age");
  assert.deepEqual(rankResults([august, december], "repo rate", "year", now).map((r) => r.url), ["dec", "aug"]);
  assert.equal(resultDate({ title: "No dates" }, now), null);
});

test("each search of a question gets its turn, and a page is used once", () => {
  const list = (q, urls) => urls.map((url) => ({ q, r: { url } }));
  assert.deepEqual(takeTurns([list("a", ["1", "2", "3"]), list("b", ["2", "4"])], 4).map((x) => x.r.url), ["1", "2", "4", "3"]);
});

test("today's date in a rewrite doesn't throw the searches away; one bad line only loses itself", async (t) => {
  t.after(() => { intent.setModel(async () => { throw new Error("no model in tests"); }); intent.clearCache(); });
  const query = "What is the RBI repo rate right now, what was it one year ago, and who was the RBI governor?";
  intent.clearCache();
  intent.setModel(async () => "RBI repo rate 22 December 2026\nRBI repo rate 22 December 2025\nRBI governor 2026");
  assert.deepEqual((await intent.searchQueryForTurn({ query, clock: { now: NOW } })).queries, ["RBI repo rate 22 December 2026", "RBI repo rate 22 December 2025", "RBI governor 2026"]);
  intent.clearCache();
  intent.setModel(async () => "Taj Mahal December 2026\nRBI repo rate December 2026");
  assert.deepEqual(await intent.searchQueryForTurn({ query, clock: { now: NOW } }), { query: "RBI repo rate December 2026", by: "model" });
});

test("a question with several parts is searched once for each", async (t) => {
  intent.clearCache();
  intent.setModel(async () => "RBI repo rate December 2026\n2. RBI repo rate December 2025\n- RBI governor December 2026\nTaj Mahal history");
  t.after(() => { intent.setModel(async () => { throw new Error("no model in tests"); }); intent.clearCache(); });
  const query = "What is the RBI repo rate right now, what was it one year ago, and who was the RBI governor?";
  const turn = await intent.searchQueryForTurn({ query, clock: { now: NOW } });
  assert.deepEqual(turn.queries, ["RBI repo rate December 2026", "RBI repo rate December 2025", "RBI governor December 2026"]);
  assert.equal(turn.query, turn.queries[0]);
  assert.deepEqual((await intent.searchQueryForTurn({ query, clock: { now: NOW } })).queries, turn.queries, "kept in the cache too");

  // The live question that named the governor before: four parts, and the
  // rewriter left "who is the governor" out.
  const four = "What is the RBI repo rate right now, when was it last changed, what was it one year ago, and who is the RBI governor?";
  const rates = ["RBI repo rate current", "RBI repo rate last changed date", "RBI repo rate December 2025"];
  const ask = async (q, lines) => { intent.clearCache(); intent.setModel(async () => lines.join("\n")); return (await intent.searchQueryForTurn({ query: q, clock: { now: NOW } })).queries; };
  assert.deepEqual(await ask(four, rates), [...rates, "RBI governor December 2026"]);
  assert.deepEqual(await ask(four, [...rates, "RBI policy date"]), [...rates, "RBI governor December 2026"], "four at most");
  // "its governor" can't be searched by itself.
  assert.equal(await ask("what is the RBI repo rate now and who is its governor?", ["RBI repo rate December 2026"]), undefined);
});

test("sums with units, division and brackets are checked; percentages and ranges are left alone", () => {
  assert.deepEqual(wrongSums("Revenue ₹1.92 lakh ÷ 0.8 = ₹2.4 lakh. (₹1,92,000 ÷ 0.8) ÷ ₹220 ≈ 1,091 orders. Fee ₹14.90 per order + 18 % GST = ₹17.58. Rent ₹8,000 – 15,000 × 3 = ₹30,000."), []);
  assert.match(wrongSums("orders = (₹1,92,000 ÷ 0.8) ÷ ₹220 ≈ 109")[0], /it makes 1090\.91/);
  assert.match(wrongSums("- Staff wages (1 cook ₹50,000 + prep ₹30,000): ₹1,50,000")[0], /it makes 80000/);
  assert.deepEqual(wrongSums("x = 5\nSwiggy: 17 % – 25 % = high\nSection 2 = intro\n4 people × 3 days 2 rooms = ₹900"), []);
});

test("a total that doesn't match its own list or table is found", () => {
  const list = "**Setup (one‑time) – ₹41,06,000**  \n- Equipment: ₹2,50,000 (₹1.8–3 L for lean)[21]\n- Deposit (3 mo. of ₹15,000 / mo.): ₹45,000\n- Renovation (250 sq ft × ₹2,000 / sq ft): ₹5,00,000\n- POS: ₹55,000\n";
  assert.match(wrongTotals(list)[0], /which makes 850000/);
  assert.deepEqual(wrongTotals(list.replace("41,06,000", "8,50,000")), []);
  const ranges = "Costs:\n- Equipment: ₹2 – 3 lakh.\n- Build: ₹4 – 6 lakh (≈ ₹2,000 per sq ft).\n- Stock: ₹0.8 – 1.2 lakh.\n\n";
  assert.equal(wrongTotals(`${ranges}**Total one-time cost**: ₹4 – 6 lakh`).length, 1);
  assert.deepEqual(wrongTotals(`${ranges}**Total one-time cost**: ₹7 – 10 lakh`), []);
  const table = "| Item | Nights | Cost |\n|---|---|---|\n| Bus | - | ₹4,912 |\n| Hotel | 3 | ₹11,400 |\n| Food | - | ₹4,440 |\n| **Grand Total** | | **₹20,752** |";
  assert.deepEqual(wrongTotals(table), []);
  assert.equal(wrongTotals(table.replace("20,752", "25,752")).length, 1);
  assert.deepEqual(wrongTotals("Budget: total savings ₹8,00,000\n- Rent: ₹15,000\n- Wages: ₹80,000\n- Power: ₹5,000"), []);
});

test("a table's total is held against its own column, not a source number or a note", () => {
  const monthly = (total) => `| Expense | Monthly cost (₹) | Notes |\n|---|---|---|\n| Rent | 30\u202f000 | 1 k sq ft [16] |\n| Power | 10\u202f000 | |\n| Wages | 50\u202f000 | ₹15\u202f000 per cook, ₹10\u202f000 helper |\n| Ingredients | 80\u202f000 | 70 % of sales |\n| Marketing | 20\u202f000 | ads |\n| Commission | 18 % of sales | |\n| Other | 10\u202f000 | |\n| **Total (excluding commission)** | **≈ ₹${total}** | |`;
  assert.match(wrongTotals(monthly("250\u202f000"))[0], /makes 200000$/);
  assert.deepEqual(wrongTotals(monthly("200\u202f000")), []);
  const cited = "| Item | Cost (₹) | Source |\n|---|---|---|\n| Rent | 30\u202f000–50\u202f000 | [16] |\n| Equipment | 80\u202f000–120\u202f000 | [16] |\n| Fit-out | 20\u202f000–40\u202f000 | [16] |\n| Licences | 3\u202f000–8\u202f000 | [10][16] |\n| Contingency (10 %) | 20\u202f000 | — |\n| **Total** | **≈ ₹200\u202f000–₹300\u202f000** | — |";
  assert.deepEqual(wrongTotals(cited), [], "what the live server was told was wrong, and wasn't");
  assert.equal(wrongTotals(cited.replace("₹200\u202f000–₹300\u202f000", "₹5,00,000")).length, 1);
  // A row without a figure can make the total higher, and a rate isn't summed.
  assert.deepEqual(wrongTotals("| Item | Cost |\n|---|---|\n| A | ₹100 |\n| B | ₹200 |\n| C | ₹300 |\n| D | varies |\n| Total | ₹900 |"), []);
  assert.deepEqual(wrongTotals("| Leg | Fare per person | Total for 4 |\n|---|---|---|\n| Out | ₹614 | ₹2,456 |\n| Back | ₹1,076 | ₹4,304 |\n| Local | ₹50 | ₹200 |\n| Total | ₹99 | ₹6,960 |"), []);
  assert.deepEqual(wrongTotals("| Item | Cost |\n|---|---|\n| A | ₹100 |\n| B | ₹200 |\n| Subtotal | ₹300 |\n| Tax | ₹30 |\n| Total | ₹330 |"), []);
});

test("a post's holder that no result names is found, whichever way round it is said", () => {
  const results = "4 Dec 2026: RBI Governor Sanjay Malhotra said the repo rate rises to 6%.";
  assert.match(unknownHolders("The current governor of the Reserve Bank of India is **Shaktikanta Das**.", results)[0], /"Shaktikanta Das" as governor/);
  assert.equal(unknownHolders("Shaktikanta Das is the current RBI governor.", results).length, 1);
  for (const fine of [
    "The current governor of the Reserve Bank of India is **Sanjay Malhotra** [1].", "Sanjay Malhotra is the RBI governor.",
    "Raghuram Rajan was the governor until 2016.", "The governor is expected to speak on Friday.", "The CEO is not named in the results.",
  ]) assert.deepEqual(unknownHolders(fine, results), [], fine);
});

test("a researched report has only its own sums and totals checked", async () => {
  const table = "| Item | Cost |\n|---|---|\n| Rent | ₹30,000 |\n| Wages | ₹50,000 |\n| Food | ₹80,000 |\n| Total | ₹2,50,000 |";
  let asked = 0;
  const run = (answer) => correctFigures({ question: "q", answer, evidence: "nothing", sumsOnly: true, ask: async () => { asked += 1; return answer.replace("2,50,000", "1,60,000"); } });
  assert.equal((await run("Growth is 61% [2].")).text, null);
  assert.equal(asked, 0, "figures it cites itself aren't questioned");
  assert.match((await run(table)).text, /Total \| ₹1,60,000/);
});

test("a month's orders told as a day's are found", () => {
  const live = "**Contribution per order**: ₹110  \n- **Orders needed per day**: 636.4  \nWith the realistic monthly cost (~₹70 k), you'd need more.";
  assert.match(monthsAsDays(live)[0], /for a day it is about 22/);
  const agent = "- **Fixed monthly cost**: ₹68,000 (rent ₹5,000 + staff ₹45,000).\n- **Profit per order**: ₹220 – ₹66 – ₹55 – ₹9.9 = **₹89.1**.\n- **Break-even orders per day**: ceil(₹68,000 ÷ ₹89.1) = **764 orders/day**.";
  assert.match(monthsAsDays(agent)[0], /"764 orders\/day" is wrong.*about 26/);
  assert.deepEqual(monthsAsDays(agent.replace("ceil(₹68,000 ÷ ₹89.1) = **764 orders/day**", "₹68,000 ÷ ₹89.1 ÷ 30 = **26 orders/day**, 764 a month")), []);
  assert.deepEqual(monthsAsDays("Fixed monthly costs ₹2,00,000. Profit per order ₹80. You need 84 orders per day, or 2,500 a month."), []);
});

test("a break-even worked out from the one-time setup cost is found", () => {
  const live = "| **Total setup** | **₹524,500** |\n\nBreak-even orders per month  \n* Swiggy: ₹524,500 ÷ ₹83.27 ≈ **6,300** orders";
  const { sumProblems } = require("../src/services/answerCheck");
  assert.match(sumProblems(live).join(), /one-time setup cost/);
  assert.deepEqual(sumProblems(live.replace("₹524,500 ÷ ₹83.27 ≈ **6,300**", "₹70,000 ÷ ₹83.27 ≈ **841**")), []);
  assert.deepEqual(sumProblems("Setup cost: ₹5,24,500. Payback: ₹5,24,500 ÷ ₹40,000 a month ≈ 13 months."), []);
});

test("a long answer is corrected in place, only where a passage is there once", async () => {
  const filler = "This sentence is only here to make the answer long enough to be corrected in place. ".repeat(40);
  const answer = `${filler}\nThe rate is 7.5% now.\nRent is due. Rent is due.`;
  const run = (reply) => correctFigures({ question: "rate?", answer, evidence: "The rate is 6% now.", ask: async (prompt) => { assert.match(prompt, /"edits"/); return reply; } });
  const good = await run('{"edits":[{"find":"The rate is 7.5% now.","replace":"The rate is 6% now."},{"find":"Rent is due.","replace":"X"},{"find":"not there","replace":"Y"}]}');
  assert.equal(good.text, answer.replace("7.5%", "6%"));
  assert.equal((await run("sorry")).text, null);
  assert.equal((await run('{"edits":[]}')).text, null);
});

test("a route, a table's own headings and a price for four aren't false alarms", () => {
  const evidence = "redBus: Chennai to Ooty from ₹614, Ooty to Chennai from ₹1,076.";
  const answer = "| Segment | Per person | Total for 4 |\n|---|---|---|\n| Chennai → Ooty | ₹614 | ₹2,456 |\n| Ooty → Chennai | ₹1,076 | ₹4,304 |\n| **Total Fixed** | | ₹6,760 |";
  assert.deepEqual(unsupportedFigures(answer, evidence, { sums: evidence }), []);
  assert.equal(unsupportedFigures(answer.replace("₹4,304", "₹4,999"), evidence, { sums: evidence }).some((n) => n.includes("4,999")), true);
});

test("a kitchen's break-even without the food is found; a complete one isn't", () => {
  const { foodLeftOut } = require("../src/services/answerCheck");
  const live = "## Break-Even Orders per Day (cloud kitchen)\nAverage order value: ₹220\nEffective deduction per order: ₹82.48 (23 % + GST)\nNet per order: ₹137.52\nOrders per day: 835 ÷ 30 ≈ **28 orders/day**";
  assert.equal(foodLeftOut(live).length, 1);
  assert.deepEqual(foodLeftOut(live.replace("(23 % + GST)", "(23 % + GST) and ingredients ₹77")), []);
  assert.deepEqual(foodLeftOut("A phone shop's break-even: profit per sale ₹900, 12 orders a day."), []);
  assert.deepEqual(foodLeftOut("Our kitchen takes 30 orders a day."), []);
});

test("a check that can't be finished says what it had found", async () => {
  const result = await correctFigures({ question: "rate?", answer: "It is 7.5%.", evidence: "It is 6%.", ask: async () => { throw new Error("too slow"); } });
  assert.deepEqual([result.text, result.error, result.notes.length], [null, "too slow", 1]);
});

test("a monthly total isn't held against a one-time cost in the same table", () => {
  const table = (total) => `| Item | Cost (₹) | Notes |\n|---|---|---|\n| **One-time setup** | 4.5–12 lakh | deposit |\n| Rent | 30 k | |\n| Utilities | 10 k | |\n| Staff | 40 k | 2 cooks + 1 manager |\n| Packaging | 15 k | |\n| Marketing | 20 k | |\n| **Fixed total** | ${total} | Sum of above |`;
  assert.deepEqual(wrongTotals(table("115 k")), []);
  assert.equal(wrongTotals(table("165 k")).length, 1);
});
