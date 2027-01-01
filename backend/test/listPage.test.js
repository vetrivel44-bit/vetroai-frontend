const test = require("node:test");
const assert = require("node:assert/strict");

const { listPage, listText, setGetJson } = require("../src/services/listPage");
const { tableFacts, completeTable, clearKept } = require("../src/services/tableFacts");

const WIKI = `{{Short description|Districts}}
{{Infobox subdivision type
| name = Districts of Tamil Nadu
| number = 38 {{As of|2026}}
}}
The state of '''[[Tamil Nadu]]''' has 38 districts. Each of them is led by a district collector, and is made up of revenue divisions, taluks and villages.<ref name="a">{{cite web|title=x|url=http://y}}</ref>
{| class="wikitable"
|-
! Year !! Event
|-
| 1956 || [[Madras State]]
|}
{| class="wikitable sortable"
! No. !! District !! Headquarters
|-
| 1 || '''[[Ariyalur district|Ariyalur]]''' || [[Ariyalur]] <ref>z</ref>
|-
| 2
| style="text-align:left" | [[Mayiladuthurai district|Mayiladuthurai]]
| [[Mayiladuthurai]]
|-
| 3 || {{flag|Salem}} || [[Salem, Tamil Nadu|Salem]]
|-
| 4 || [[Nilgiris]] || [[Ooty]]
|}
See also.`;

test("the list's own table is read from a wiki page, as plain rows", async () => {
  const text = listText(WIKI);
  assert.match(text, /^Number: 38/);
  assert.match(text, /The page's table:\n1 \| Ariyalur \| Ariyalur\n2 \| Mayiladuthurai \| Mayiladuthurai\n3 \| Salem \| Salem\n4 \| Nilgiris \| Ooty$/);
  assert.doesNotMatch(text, /cite|\[\[|Madras State/);
  let asked = "";
  setGetJson(async (url) => { asked = url; return { query: { pages: [{ title: "Districts of Tamil Nadu", revisions: [{ slots: { main: { content: WIKI } } }] }] } }; });
  assert.equal((await listPage("List of districts of Tamil Nadu")).title, "Districts of Tamil Nadu");
  assert.match(asked, /gsrsearch=List\+of\+districts/);
  assert.equal(await listPage("?"), null);
  const started = Date.now();
  listText("{{[[{|".repeat(20000));
  assert.ok(Date.now() - started < 3000);
});

const md = (total, names) => `TOTAL: ${total}\n| District | Town | Lat | Lng |\n|---|---|---|---|\n${names.map((n) => `| ${n} | | 11.66 | 78.15 |`).join("\n")}`;
test("the page's list is believed over what the models remember, and not waited for when there is none", async () => {
  clearKept();
  const ask = async (m) => (/^Which page/.test(m[0].content) ? '"List of districts"' : /This page has the list[\s\S]*Mayiladuthurai/.test(m[1].content) ? md(4, ["Ariyalur", "Mayiladuthurai", "Salem", "Nilgiris"]) : md(3, ["Ariyalur", "Salem", "Nilgiris"]));
  const weather = async ({ places }) => ({ at: "now", places: places.map((p) => ({ name: p.name, found: true, sky: "Fog" })) });
  const titles = [];
  const got = await tableFacts({ about: "all the districts weather" }, { ask, weather, findPage: async (t) => { titles.push(t); return { title: t, text: listText(WIKI) }; } });
  assert.deepEqual(titles, ["List of districts"]);
  assert.equal(got.rows.length, 5);
  assert.ok(got.rows.some((r) => r[0] === "Mayiladuthurai"));
  clearKept();
  assert.equal((await tableFacts({ about: "all the districts weather" }, { ask, weather, findPage: async () => { throw new Error("down"); } })).rows.length, 4);
  // The first model hangs: the page's list doesn't wait for it.
  const quick = await completeTable((text) => (/This page has/.test(text) ? Promise.resolve(md(2, ["A town", "B town"])) : new Promise(() => {})), "x", { whole: true, page: Promise.resolve({ title: "t", text: "y" }) });
  assert.equal(quick.rows.length, 2);
});
