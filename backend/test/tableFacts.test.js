const test = require("node:test");
const assert = require("node:assert/strict");

const { clearKept, firstToAnswer, tableFacts, completeTable, readTable, withoutRepeats, isWeather, weatherDay } = require("../src/services/tableFacts");

const md = (total, names) => `TOTAL: ${total}\n| District | Town | Lat | Lng |\n|---|---|---|---|\n${names.map((n) => `| ${n} | ${n} | 11.66 | 78.15 |`).join("\n")}`;
test.beforeEach(clearKept);
const input = (messages) => messages[messages.length - 1].content;

test("a list with some left out and others twice is completed, by another model", async () => {
  const asked = [];
  const replies = [md(6, ["Ariyalur", "Salem", "Tirupattur", "Salem", "Tiruppattur", "Ariyalur"]), md(6, ["Erode", "Salem", "Karur"]), md(6, ["Theni"])];
  const got = await completeTable(async (text, n) => { asked.push([text, n]); return replies.shift(); }, "the districts");
  assert.deepEqual(got.rows.map((r) => r[0]), ["Ariyalur", "Salem", "Tirupattur", "Erode", "Karur", "Theni"]);
  assert.deepEqual(asked.map(([, n]) => n), [0, 1, 2]);
  assert.match(asked[1][0], /Already in the spreadsheet \(3 of 6\): Ariyalur, Salem, Tirupattur/);
});

test("for a whole list two models write it, and fill each other's gaps", async () => {
  const names = ["Ariyalur", "Salem", "Erode", "Karur", "Theni", "Thoothukudi", "Madurai"];
  const other = "TOTAL: 9\nDistrict | Town | Lat | Lng\n---|---|---|---\nThe Salem | Salem | 11.66 | 78.15\nMayiladuthurai | Mayiladuthurai | 11.1 | 79.65\nTuticorin | Thoothukudi | 8.8 | 78.1";
  const asked = [];
  const ask = async (text, n) => { asked.push(text); return [md(7, names), other, md(9, ["Karur", "Vellore"])][n]; };
  const got = await completeTable(ask, "all the districts", { whole: true });
  assert.deepEqual(got.rows.map((r) => r[0]), [...names, "Mayiladuthurai", "Vellore"]);
  assert.equal(got.total, 9);
  assert.match(asked[2], /Already in the spreadsheet \(8 of 9\)/);
  // Both the same: nothing more is asked. One that adds wrong names is not believed.
  // Written from A to Z: what was added goes in its place.
  const az = await completeTable(async (_t, k) => md(6, k ? ["Ariyalur", "Erode", "Karur", "Salem", "Chennai"] : ["Ariyalur", "Erode", "Karur", "Salem", "Theni"]), "all", { whole: true });
  assert.deepEqual(az.rows.map((r) => r[0]), ["Ariyalur", "Chennai", "Erode", "Karur", "Salem", "Theni"]);
  let n = 0;
  assert.equal((await completeTable(async () => { n++; return md(7, names); }, "all", { whole: true })).rows.length, 7);
  assert.equal(n, 2);
  assert.equal((await completeTable(async (_t, k) => (k ? md(7, [...names.slice(0, 5), "Mysuru"]) : md(7, names)), "all", { whole: true })).rows.length, 7);
  assert.equal((await completeTable(async (_t, k) => { if (!k) throw new Error("busy"); return md(7, names); }, "all", { whole: true })).rows.length, 7);
});

test("a model that fails is followed by the next, and nothing missing ends it", async () => {
  let n = 0;
  const got = await completeTable(async () => { n++; if (n === 1) throw new Error("busy"); return n === 2 ? md(4, ["Salem", "Erode", "Karur"]) : "TOTAL: 3\n| District | Town | Lat | Lng |\n|---|---|---|"; }, "x");
  assert.equal(got.rows.length, 3);
  assert.equal(got.total, 3);
  assert.equal(n, 3);
  assert.equal(await completeTable(async () => "I can't do that", "x"), null);
});

test("names that only look alike are kept apart, and equal numbers are not repeats", () => {
  assert.deepEqual(withoutRepeats([["India", "1"], ["Indiana", "2"], ["Kanchipuram", "a"], ["Kancheepuram", "a"], ["Chad", "1"]]).map((r) => r[0]), ["India", "Indiana", "Kanchipuram", "Chad"]);
  assert.equal(withoutRepeats([["1", "1"], ["2", "4"], ["11", "121"], ["1", "1"], ["1111", "x"], ["111", "y"]]).length, 5);
  assert.deepEqual(readTable("**TOTAL: 2**\n\n| A | B |\n|:--|--:|\n| **x** | [1](http://y) |\n| y | 2 [3] |\n\nThat is all"), { total: 2, rows: [["A", "B"], ["x", "1"], ["y", "2"]] });
});

test("TN is read where the person is, and weather comes from the weather service only", async () => {
  assert.ok(isWeather("all the districts of tn weather"));
  assert.ok(!isWeather("average rainfall of every district"));
  assert.equal(weatherDay("weather tomorrow of all districts"), 1);
  const seen = [];
  let places;
  const got = await tableFacts({ about: "all the districts of tn weather", zone: "Asia/Kolkata" }, {
    ask: async (messages) => { seen.push(input(messages)); return md(3, ["Salem", "Ooty", "Nowhere"]); },
    search: async () => assert.fail("no web search for the weather"),
    weather: async (body) => { places ??= body; return { at: "2027-01-01 09:00", places: [{ name: "Salem", found: true, sky: "Clear sky", temp: 24, feels: 25, humidity: 70, wind: 6, low: 19, high: 30, rain: 0 }, { name: "Ooty", found: true, sky: "Fog", temp: 11, feels: 10, humidity: 90, wind: 4, low: 7, high: 18, rain: null }, { name: "Nowhere", found: false }] }; },
  });
  assert.match(seen[0], /clock is set to Asia\/Kolkata/);
  assert.match(seen[0], /TN is Tamil Nadu/);
  assert.deepEqual(places.places[0], { name: "Salem", town: "Salem", lat: 11.66, lng: 78.15 });
  assert.deepEqual(got.rows[1], ["Salem", "Clear sky", "24", "25", "70", "6", "19", "30", "0"]);
  assert.equal(got.rows[2][8], "");
  assert.deepEqual(got.rows[3], ["Nowhere", "not found"]);
  assert.match(got.source, /Open-Meteo/);
});

test("a place the map writes another way is looked up again, and a far-off position is not believed", async () => {
  const at = { Salem: 11.65, Erode: 11.34 };
  const calls = [];
  const weather = async ({ places }) => { calls.push(places); return { at: "now", places: places.map((p) => (at[p.name] ? { name: p.name, found: true, sky: "Fog", lat: at[p.name], lng: 78 } : p.also?.includes("Villupuram") || p.lat !== 11.66 ? { name: p.name, found: true, sky: "Clear sky" } : { name: p.name, found: false })) }; };
  const ask = async (m) => (/^You read/.test(m[0].content) ? "{}" : /^A map/.test(m[0].content)
    ? '[{"name": "Viluppuram", "spellings": ["Villupuram"]}, {"name": "Theni", "spellings": [], "lat": 10.5, "lng": 77.5}, {"name": "Lost", "lat": 51.5, "lng": 0.1}]' : md(5, ["Salem", "Erode", "Viluppuram", "Theni", "Lost"]));
  const got = await tableFacts({ about: "weather of five districts" }, { ask, weather });
  assert.deepEqual(got.rows.slice(1).map((r) => r[1]), ["Fog", "Fog", "Clear sky", "Clear sky", "not found"]);
  assert.deepEqual(calls[1].map((p) => p.name), ["Viluppuram", "Theni", "Lost"]);
});

test("figures that change are searched, a private list is never made up", async () => {
  const replies = ['{"subject": "petrol price in each metro city of India today", "search": "petrol price today metro cities India"}', "TOTAL: 2\n| City | Price |\n|---|---|\n| Delhi | 94.77 |\n| Chennai | 100.80 |\n| Kochi | N/A |"];
  const asked = [];
  const got = await tableFacts({ about: "petrol price in all metro cities" }, { ask: async (m) => { asked.push(input(m)); return replies.shift(); }, search: async (q) => ({ context: `prices for ${q}`, results: [{ url: "https://www.ndtv.com/a" }] }) });
  assert.match(asked[1], /RESULTS of a web search.*\nprices for petrol price today/);
  assert.deepEqual(got.rows, [["City", "Price"], ["Delhi", "94.77"], ["Chennai", "100.80"], ["Kochi", ""]]);
  assert.match(asked[1], /only from RESULTS/);
  assert.equal(got.source, "ndtv.com");
  // "Top 4" and the pages had two: two it is, and what is missing is told.
  let searches = 0;
  const ask = (odd) => async (m) => (/^You read/.test(m[0].content) ? '{"subject": "top 5 richest people", "search": "richest people"}' : /^A table was/.test(m[0].content) ? odd
    : "TOTAL: 5\n| Name | Worth |\n|---|---|\n| Asha | 90 |\n| Banu | 80 |\n| Chitra | 7 |");
  const search = async () => { searches++; return { context: "a page", results: [] }; };
  const top = await tableFacts({ about: "top 5 richest people" }, { ask: ask("[3]"), search });
  assert.equal(searches, 1);
  assert.deepEqual(top.rows.map((r) => r[0]), ["Name", "Asha", "Banu"], "a row from an older page is taken out");
  assert.equal(top.missing, 3);
  assert.equal((await tableFacts({ about: "top 5 richest people" }, { ask: ask("[1, 2, 3]"), search })).rows.length, 4, "a check that refuses everything isn't believed");
  // The page itself has the whole list: it is opened and read from where the ranking begins.
  const whole = await tableFacts({ about: "top 5 richest people" }, {
    ask: async (m) => (/RESULTS of a web search[\s\S]*Menu[\s\S]*Divya/.test(input(m)) ? "TOTAL: 5\n| Name | Worth |\n|---|---|\n| Asha | 90 |\n| Banu | 80 |\n| Chitra | 70 |\n| Divya | 60 |\n| Esha | 50 |" : ask("[]")(m)),
    search: async () => ({ context: "a page", results: [{ url: "https://a.example/old" }, { url: "https://a.example/list" }] }),
    read: async (url) => (url.endsWith("list") ? { status: "read", title: "The list", text: "Menu. 1. Asha 90 2. Banu 80 3. Chitra 70 4. Divya 60 5. Esha 50" } : { status: "read", text: "nothing of it" }),
  });
  assert.equal(whole.rows.length, 6);
  assert.equal(whole.missing, 0);
  clearKept();
  // Nothing found for figures that change: no table, rather than one from memory.
  assert.equal(await tableFacts({ about: "top 5 richest people" }, { ask: ask("[]"), search: async () => null }), null);
  clearKept();
  const unplanned = [];
  await tableFacts({ about: "top 5 richest people" }, { ask: async (m) => (/^You read/.test(m[0].content) ? "sorry" : ask("[]")(m)), search: async (q) => { unplanned.push(q); return { context: "a page", results: [] }; } });
  assert.deepEqual(unplanned, ["top 5 richest people"]);
  assert.equal(await tableFacts({ about: "names of all my classmates" }, { ask: async () => '{"subject": "classmates", "search": "", "private": true}' }), null);
  assert.equal(await tableFacts({ about: "" }, {}), null);
});

test("names in only one of two lists are judged when there are too many", async () => {
  const names = ["Bidar", "Gadag", "Hassan", "Kolar"];
  const ask = async (_t, n) => md(5, [...names, n ? "Vijayanagara" : "Chikkodi"]);
  let doubted;
  const got = await completeTable(ask, "all the districts", { whole: true, judge: async (_i, list, room) => { doubted = [list, room]; return ["Vijayanagara"]; } });
  assert.deepEqual(doubted, [["Chikkodi", "Vijayanagara"], 1]);
  assert.deepEqual(got.rows.map((r) => r[0]), [...names, "Vijayanagara"]);
  const unjudged = await completeTable(ask, "all the districts", { whole: true, judge: async () => { throw new Error("slow"); } });
  assert.equal(unjudged.rows.length, 5);
});

test("a model that is quiet has another asked beside it, and the first answer counts", async () => {
  const asked = [];
  const text = await firstToAnswer((_m, n) => { asked.push(n); return n === 0 ? new Promise(() => {}) : Promise.resolve("second"); }, [], 0, 20);
  assert.equal(text, "second");
  assert.deepEqual(asked, [0, 2]);
  await assert.rejects(firstToAnswer(async () => { throw new Error("refused"); }, [], 0, 20), /refused/);
});

test("a list made once is not asked for again, but its weather is", async () => {
  let asks = 0;
  let looks = 0;
  const tools = { ask: async () => { asks++; return md(3, ["Salem", "Erode", "Karur"]); }, weather: async ({ places }) => { looks++; return { at: "now", places: places.map((p) => ({ name: p.name, found: true, sky: "Fog" })) }; } };
  await tableFacts({ about: "weather of all the three towns", zone: "Asia/Kolkata" }, tools);
  const before = asks;
  const got = await tableFacts({ about: "all the three towns weather tomorrow", zone: "Asia/Kolkata" }, tools);
  assert.equal(asks, before);
  assert.equal(looks, 2);
  assert.equal(got.rows.length, 4);
});

test("a model that hangs doesn't hold up the sheet: what was found goes back", async () => {
  const before = Date.now();
  const got = await tableFacts({ about: "capitals of 5 countries" }, {
    budgetMs: 300,
    ask: async (m) => (/^You read/.test(m[0].content) ? '{"subject": "capitals of 5 countries", "search": ""}' : /Already in/.test(m[1].content) ? new Promise(() => {}) : "TOTAL: 5\n| Country | Capital |\n|---|---|\n| France | Paris |\n| Japan | Tokyo |"),
  });
  assert.equal(got.rows.length, 3);
  assert.equal(got.missing, 3);
  assert.ok(Date.now() - before < 2000);
});
