const test = require("node:test");
const assert = require("node:assert/strict");

const searchController = require("../src/controllers/searchController");
const searched = [];
let results = [{ title: "Ooty hotels", url: "https://example.com/hotels" }];
searchController.searchWeb = async (query, { numberFor = (_r, i) => i + 1, queries = [] } = {}) => {
  searched.push(queries.length ? queries.join("|") : query);
  return { context: results.map((r, i) => `[${numberFor(r, i)}] ${r.title}: room ₹2,500`).join("\n"), results };
};

const { config } = require("../src/config/env");
const orchestrator = require("../src/services/AIOrchestrator");
const providerManager = require("../src/services/ProviderManager");
const intent = require("../src/services/searchIntentService");

const say = (text) => (async function* () {
  yield `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n`;
  yield "data: [DONE]\n";
})();
const PLAN = JSON.stringify({ agents: [{ name: "Hotel finder", task: "Find hotels in Ooty for 4 people", searches: ["ooty hotels"] }, { name: "Food guide", task: "Suggest food to eat in Ooty", searches: [] }] });
const TRIP = "Plan a 3 day trip from Chennai to Ooty for 4 people with hotels, food, transport and a total budget";

async function chat(t, reply, extra = {}) {
  searched.length = 0;
  const undo = [];
  const patch = (target, name, value) => { const was = target[name]; undo.push(() => { target[name] = was; }); target[name] = value; };
  const calls = [];
  patch(config, "airouterApiKey", "");
  patch(providerManager, "isConfigured", (name) => ["airouter", "groq"].includes(name));
  patch(providerManager, "getAvailableProviders", () => []);
  patch(providerManager, "getAdapter", () => ({ reasonsNatively: () => true, generateStream: async (messages) => { const all = messages.map((m) => m.content).join("\n"); calls.push(all); return say(reply(all)); } }));
  patch(providerManager, "updateMetrics", () => {});
  intent.clearCache();
  intent.setModel(async () => "SEARCH");
  t.after(() => { undo.reverse().forEach((f) => f()); intent.setModel(async () => { throw new Error("no model in tests"); }); intent.clearCache(); });
  const written = [];
  await orchestrator.processRequest("t", { messages: [{ role: "user", content: TRIP }], mode: "normal", provider: "Auto", webSearch: "true", clock: { now: new Date(), timeZone: "Asia/Kolkata", known: true }, options: {}, ...extra },
    { write: (c) => written.push(c), end() {}, writableEnded: false, locals: {} });
  const events = written.join("").split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  return { calls, events, shown: events.filter((e) => e.type === "content").map((e) => e.data).join("") };
}
const model = (plan) => (all) => (/You lead a team/.test(all) ? plan : /You are "Hotel finder"/.test(all) ? "Room ₹2,500 [1]" : /You are "Food guide"/.test(all) ? "Try varkey" : "Stay for ₹2,500 [1] and try varkey.");

test("a request with several parts is split between agents and answered from their results", async (t) => {
  const { calls, events, shown } = await chat(t, model(PLAN));
  assert.equal(shown, "Stay for ₹2,500 [1] and try varkey.");
  assert.deepEqual(searched, ["ooty hotels"], "only the agent's own search");
  const last = events.filter((e) => e.type === "agents").at(-1).data;
  assert.equal(last.phase, "done");
  assert.deepEqual(last.agents.map((a) => [a.name, a.status, a.sources]), [["Hotel finder", "done", 1], ["Food guide", "done", 0]]);
  assert.equal(events.find((e) => e.type === "sources").data[0].url, "https://example.com/hotels");
  const writer = calls.at(-1);
  assert.match(writer, /RESULTS FROM YOUR AGENTS/);
  assert.match(writer, /Try varkey/);
  assert.equal(events.some((e) => e.type === "council"), false, "no council on top of a team");
});

test("when the planner says no, or no agent finishes, the request is answered the usual way", async (t) => {
  for (const reply of [model('{"agents":[]}'), (all) => (/You are "/.test(all) ? "" : model(PLAN)(all))]) {
    const { calls, shown } = await chat(t, reply);
    assert.ok(shown.includes("varkey"));
    assert.doesNotMatch(calls.at(-1), /RESULTS FROM YOUR AGENTS/);
    assert.ok(searched.length >= 1, "searched once for the whole request");
  }
});

test("a model the person picked, Voice Mode and AGENT_TEAM=off never start a team", async (t) => {
  const planned = ({ calls }) => calls.some((c) => /You lead a team/.test(c));
  assert.equal(planned(await chat(t, model(PLAN), { provider: "groq" })), false);
  assert.equal(planned(await chat(t, model(PLAN), { voiceMode: true })), false);
  config.agentTeamEnabled = false;
  t.after(() => { config.agentTeamEnabled = true; });
  assert.equal(planned(await chat(t, model(PLAN))), false);
});

test("a model that only thought is asked once more to write the answer, before any other model", async (t) => {
  const written = [];
  let tries = 0;
  const thoughtOnly = (async function* () {
    yield `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: "I should list the hotels and then the food." } }] })}\n`;
    yield `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n`;
    yield "data: [DONE]\n";
  })();
  const models = [];
  const undo = [["isConfigured", (name) => name === "airouter"], ["getAvailableProviders", () => []], ["updateMetrics", () => {}],
    ["getAdapter", () => ({ reasonsNatively: () => true, reasoningAlwaysOn: () => true, generateStream: async (messages, o = {}) => { models.push(o.airouterModel); written.push(messages.at(-1).content); tries += 1; return tries === 1 ? thoughtOnly : say("Here is the answer."); } })],
  ].map(([name, value]) => { const was = providerManager[name]; providerManager[name] = value; return () => { providerManager[name] = was; }; });
  t.after(() => undo.forEach((f) => f()));
  const out = [];
  await orchestrator.processRequest("w", { messages: [{ role: "user", content: "write a short note about rain" }], mode: "normal", provider: "Auto", webSearch: "false" }, { write: (c) => out.push(c), end() {}, writableEnded: false, locals: {} });
  assert.match(out.join(""), /Here is the answer\./);
  assert.equal(tries, 2);
  assert.match(written[1], /You thought about this but wrote no answer/);
  assert.equal(models[0], models[1], "the same model, not the slow next one");
});
