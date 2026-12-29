const test = require("node:test");
const assert = require("node:assert/strict");

const { mayNeedTeam, planTeam, readPlan, runTeam, teamBrief, isTeamJob } = require("../src/services/agentTeam");
const { calculate } = require("../src/utils/calc");

const TRIP = "Plan a 3 day trip from Chennai to Ooty for 4 people with hotels, food, transport and a total budget under 25000";

test("only a request with several parts goes to the planner", () => {
  for (const query of [
    TRIP,
    "Use agents to find the best laptop for me",
    "Compare iPhone 17, Pixel 11 and Galaxy S26 on camera, battery and price, and recommend one for a student",
    "Research the EV market in India, list the top companies and write a short business plan for a charging station",
  ]) assert.equal(mayNeedTeam({ query }), true, query);
  for (const query of [
    "hi", "what is the rbi repo rate", "who is the cm of tamil nadu", "write a poem about rain and the sea",
    "how to create an AI agent in python for my college project", "find a travel agent in Chennai near me",
    "solve x^2 - 4 = 0 and find the roots, then explain each of the steps",
    "1. Define stress. 2. Define strain.\n1. What is force?\n2. What is mass?\n3. What is work?",
  ]) assert.equal(mayNeedTeam({ query }), false, query);
  assert.equal(mayNeedTeam({ query: TRIP, enabled: false }), false, "AGENT_TEAM=off");
  assert.equal(mayNeedTeam({ query: TRIP, mode: "deep_search" }), false);
  assert.equal(mayNeedTeam({ query: TRIP, effort: "quick" }), false);
  assert.equal(mayNeedTeam({ query: "Use agents to find the best laptop for me", effort: "quick" }), true, "asked for");
});

// The owner: "when it is needed, not always".
test("everyday messages never start a team, or wait for the planner", () => {
  const everyday = [
    "hi bro how are you doing today",
    "tell about the ai wedding",
    "what is the price of gold today in chennai",
    "who won the match yesterday and who was the man of the match",
    "explain photosynthesis with a diagram and give me an example",
    "write a leave letter to my principal because i have fever, cold and headache",
    "translate this to tamil: good morning, how are you, see you soon",
    "give me 5 tips to study well, sleep better and stay focused",
    "what is the RBI repo rate right now, when was it last changed and by how much, and who is the governor?",
    "i am feeling sad, lonely and tired, give me some advice",
    "difference between tcp and udp, with examples and a table",
    "make a quiz on the french revolution with 10 questions and explain the answers",
    "can you explain newton's laws, give examples and write short notes for my exam",
    "suggest a good movie to watch with family, something funny and light",
    "write an essay about pollution including causes, effects and solutions",
    "my old phone broke, i need a new one under 20000 with good battery, camera and display, which one should i buy",
    "what are the causes, effects and prevention of global warming",
    "create a caption for my photo with friends, beach and sunset",
    "how to make biryani, list the ingredients and give steps",
    "tell me a story about a lion, a mouse and a hunter",
  ];
  for (const query of everyday) assert.equal(mayNeedTeam({ query }), false, query);
});

test("the plan is read carefully: no team from one agent, bad JSON or a task that isn't there", () => {
  const plan = readPlan('<think>x</think>Sure:\n```json\n{"agents":[{"name":"Hotels","task":"Find hotels in Ooty for 4","searches":["ooty hotels price","b","c d e"],"after":[2]},{"name":"Budget","task":"Add up the total cost","after":[1,1,2,9,"1"]}]}\n```');
  assert.deepEqual(plan.map((a) => a.after), [[], [1]], "an agent waits only for those before it");
  assert.deepEqual(plan[0].searches, ["ooty hotels price", "c d e"]);
  assert.deepEqual(readPlan('{"agents":[]}'), []);
  assert.deepEqual(readPlan('{"agents":[{"name":"A","task":"Do the whole thing"}]}'), []);
  assert.deepEqual(readPlan('{"agents":[{"name":"A","task":"Do the whole thing"},{"name":"B","task":""}]}'), []);
  assert.deepEqual(readPlan("no idea"), []);
  const many = JSON.stringify({ agents: Array.from({ length: 9 }, (_, i) => ({ name: `A${i}`, task: `Task number ${i} here` })) });
  assert.equal(readPlan(many).length, 5);
});

test("a planner that fails or is slow means no team, not an error", async () => {
  assert.deepEqual(await planTeam({ query: TRIP, ask: async () => { throw new Error("busy"); } }), []);
  assert.deepEqual(await planTeam({ query: TRIP, ask: () => new Promise(() => {}), timeoutMs: 20 }), []);
});

const agent = (id, name, extra = {}) => ({ id, name, task: `${name} task to do`, searches: [], after: [], ...extra });
const pages = { "ooty hotels": [{ url: "h", title: "Hotel" }, { url: "shared", title: "Guide" }], "ooty bus": [{ url: "shared", title: "Guide" }, { url: "b", title: "Bus" }] };
const search = async ({ queries, numberFor }) => {
  const results = pages[queries[0]] || [];
  return { results, context: results.map((r) => `[${numberFor(r)}] ${r.title} price ₹2,500`).join("\n") };
};
const who = (messages) => messages[0].content.match(/You are "([^"]+)"/)?.[1];

test("agents work at the same time, share one list of sources, and a waiting agent gets the others' results", async () => {
  const log = [];
  const result = await runTeam({
    agents: [agent(1, "Hotels", { searches: ["ooty hotels"] }), agent(2, "Bus", { searches: ["ooty bus"] }), agent(3, "Budget", { after: [1, 2] })],
    query: "trip", search,
    ask: async (messages) => {
      const name = who(messages);
      log.push(`${name} starts`);
      if (name === "Budget") {
        assert.match(messages[1].content, /## Hotels\nRoom ₹2,500 \[1\]/);
        if (messages.length === 2) return "CALC:\nstay = 3 * 2,500\ntotal = stay + 1800";
        assert.match(messages[3].content, /total = 9300/);
        return "Total ₹9,300";
      }
      await new Promise((r) => setTimeout(r, 20));
      log.push(`${name} ends`);
      return name === "Hotels" ? "Room ₹2,500 [1]" : "Bus ₹9,999 [3]";
    },
  });
  assert.deepEqual(log.slice(0, 2).sort(), ["Bus starts", "Hotels starts"]);
  assert.ok(log.indexOf("Budget starts") > log.lastIndexOf("Bus ends"), "the budget waits");
  assert.deepEqual(result.sources.map((s) => s.url), ["h", "shared", "b"], "a page two agents found has one number");
  assert.deepEqual(result.agents.map((a) => a.status), ["done", "done", "done"]);
  assert.match(result.agents[1].flags[0], /9,999/, "a price its sources don't have is pointed out");
  assert.deepEqual(result.agents[2].flags, [], "a sum that was worked out is fine");
  assert.match(teamBrief(result), /Careful, not found in its sources: "₹9,999"/);
});

test("an agent can search once more, and one that fails is tried on the next model", async () => {
  const searched = [];
  const tries = [];
  const result = await runTeam({
    agents: [agent(1, "Bus"), agent(2, "Food")], query: "trip",
    search: async (s) => { searched.push(s.queries[0]); return search(s); },
    ask: async (messages, { try: n }) => {
      if (who(messages) === "Food") { tries.push(n); if (n === 0) throw new Error("busy"); return "Eat dosa"; }
      return messages.length === 2 ? "SEARCH: ooty bus" : messages.length === 4 ? "SEARCH: again" : "Bus found [1]";
    },
  });
  assert.deepEqual(searched, ["ooty bus"], "one more search, not two");
  assert.deepEqual(tries, [0, 1]);
  assert.deepEqual(result.agents.map((a) => a.report), ["Bus found [1]", "Eat dosa"]);
});

test("a stuck agent is left behind, the rest is used, and nobody finishing means no brief", async () => {
  const updates = [];
  const run = (ask) => runTeam({ agents: [agent(1, "Fast"), agent(2, "Stuck")], query: "q", ask, timeoutMs: 40, tries: 1, onUpdate: (s) => updates.push(s) });
  const result = await run(async (m) => (who(m) === "Fast" ? "Done." : new Promise(() => {})));
  assert.deepEqual(result.agents.map((a) => a.status), ["done", "failed"]);
  assert.match(teamBrief(result), /Not finished in time.*Stuck task/s);
  assert.equal(updates.at(-1).phase, "done");
  assert.equal(teamBrief(await run(async () => "")), "");
});

test("at Deep and Max a checker reads all the results", async () => {
  const run = (reply) => runTeam({
    agents: [agent(1, "A"), agent(2, "B")], query: "q", check: true,
    ask: async (m) => (/You check the work/.test(m[0].content) ? reply : "Result."),
  });
  assert.match(teamBrief(await run("A says 5, B says 6: 6 is right")), /Problems a checker found[\s\S]*6 is right/);
  assert.doesNotMatch(teamBrief(await run("OK.")), /checker found/);
});

test("the calculator does sums and nothing else", () => {
  assert.equal(calculate("a = 1,20,000 / 4\nroom rent = 2 * 3\nb = round(a * 0.18, 2) + room_rent\n(2+3)*4^2").output, "a = 30000\nroom rent = 6\nb = 5406\n(2+3)*4^2 = 80");
  assert.equal(calculate("sum(1, 2, 3) - -2").output, "sum(1, 2, 3) - -2 = 8");
  for (const bad of ["process.exit()", "x = constructor(1)", "1/0", "2 +", "require('fs')", "x = __proto__", "(".repeat(5000)]) assert.equal(calculate(bad).error, true, bad.slice(0, 20));
});

test("the agent that adds up the budget waits for everyone's prices", () => {
  const plan = readPlan(JSON.stringify({ agents: [{ name: "Bus", task: "Find the bus fare" }, { name: "Hotels", task: "Find hotel prices" }, { name: "Food & Budget Calculator", task: "Add up all the costs", after: [1] }] }));
  assert.deepEqual(plan[2].after, [1, 2]);
});

test("what an unfinished agent had found still reaches the writer and the agents waiting for it", async () => {
  let budgetSaw = "";
  const result = await runTeam({
    agents: [agent(1, "Hotels", { searches: ["ooty hotels"] }), agent(2, "Budget", { after: [1] })], query: "q", search, timeoutMs: 40, tries: 1,
    ask: async (m) => { if (who(m) === "Hotels") return new Promise(() => {}); budgetSaw = m[1].content; return "Hotel cost not confirmed."; },
  });
  assert.match(budgetSaw, /It didn't finish\. Don't guess[\s\S]*Hotel price ₹2,500/);
  assert.match(result.context, /Hotel price ₹2,500/);
  assert.match(teamBrief(result), /make up nothing: Hotels task/);
});

test("a very complex request with sums in it is team work, not a maths problem", () => {
  const { isMathsProblem } = require("../src/services/councilService");
  const query = "I have 8 lakh rupees savings and want to open a cloud kitchen in Coimbatore selling healthy South Indian food. Research the local demand and competitors, list every licence I need with its fees, compare Swiggy and Zomato commission rates, estimate setup cost and monthly expenses, calculate the break-even orders per day if the average order is 220 rupees, make a 90 day launch plan, and tell me honestly whether I should do it.";
  assert.equal(isMathsProblem(query), false);
  assert.equal(mayNeedTeam({ query }), true);
  assert.equal(isMathsProblem("solve x^2 - 5x + 6 = 0"), true);
  assert.equal(isMathsProblem("find cos 60 and sin(30)"), true);
  assert.equal(isMathsProblem("find the cost of a bus since last year"), false, "cos in cost, sin in since");
});

test("an agent that added up in its head is sent to the calculator, then corrects what a check finds", async () => {
  const seen = [];
  const replies = ["Total cost ₹41,000:\n- Rent: ₹15,000\n- Wages: ₹80,000\n- Power: ₹5,000", "CALC:\ntotal = 15000 + 80000 + 5000", "Total ₹1,00,000. Rent ₹15,000, wages ₹80,000, power ₹5,000. Hall ₹7,777.", "Total ₹1,00,000. Rent ₹15,000, wages ₹80,000, power ₹5,000."];
  const result = await runTeam({
    agents: [agent(1, "Costs", { searches: ["costs"] }), agent(2, "Other")], query: "q",
    search: async ({ numberFor }) => ({ results: [{ url: "c" }], context: `[${numberFor({ url: "c" })}] rent ₹15,000 wages ₹80,000 power ₹5,000` }),
    ask: async (m) => { if (who(m) === "Other") return "Fine."; seen.push(m.at(-1).content); return replies[seen.length - 1]; },
  });
  assert.match(seen[1], /work out every total and result with the calculator/);
  assert.match(seen[2], /total = 100000/);
  assert.match(seen[3], /A check found problems[\s\S]*7,777/);
  assert.equal(result.agents[0].report, replies[3]);
  assert.deepEqual(result.agents[0].flags, []);
  assert.match(teamBrief(result), /Worked out:\ntotal = 100000/);
});

test("the result written with the calculator's figures replaces the one before it", async () => {
  const replies = ["Total cost about ₹20,000. Bus ₹4,912, hotel ₹11,400, food ₹4,440.", "CALC:\ntotal = 4912 + 11400 + 4440", "Total ₹20,752. Bus ₹4,912, hotel ₹11,400, food ₹4,440."];
  const result = await runTeam({ agents: [agent(1, "Budget"), agent(2, "Other")], query: "q", ask: async (m) => (who(m) === "Other" ? "Fine." : replies.shift()) });
  assert.match(result.agents[0].report, /^Total ₹20,752/);
});

test("a job in several parts goes to the agents even when it says research; a report goes to DeepSearch", () => {
  const job = "I have 8 lakh rupees savings and want to open a cloud kitchen in Coimbatore selling healthy South Indian food. Research the local demand and competitors, list every licence I need with its fees, compare Swiggy and Zomato commission rates, estimate setup cost and monthly expenses, calculate the break-even orders per day if the average order is 220 rupees, make a 90 day launch plan, and tell me honestly whether I should do it.";
  assert.equal(isTeamJob({ query: job }), true);
  for (const report of [
    "Write a research report on electric vehicles in India with market size, key players, policy and charging",
    "Give me a comprehensive analysis of the smartphone market, compare the brands, list trends and estimate growth",
    "do research on black holes",
  ]) assert.equal(isTeamJob({ query: report }), false, report);
  assert.equal(isTeamJob({ query: job, enabled: false }), false);
});

test("a slow or broken planner is overtaken by a second one; its \"no agents\" is final", async () => {
  const plan = JSON.stringify({ agents: [{ name: "Cost finder", task: "Find the costs of opening", searches: [], after: [] }, { name: "Break‑even analysis", task: "Work out the break-even orders", searches: [], after: [] }] });
  const wait = (ms, value) => new Promise((r) => { setTimeout(() => r(value), ms); });
  const run = async (byTry, extra = {}) => {
    const asked = [];
    const team = await planTeam({ query: "q", backupMs: 20, timeoutMs: 400, ask: (_m, { try: n }) => { asked.push(n); return byTry[n](); }, ...extra });
    return { asked, names: team.map((a) => a.name), after: team.at(-1)?.after };
  };
  // Too slow: the second one's plan is used.
  assert.deepEqual(await run([() => wait(2000, plan), async () => plan], { preferMs: 60 }), { asked: [0, 1], names: ["Cost finder", "Break‑even analysis"], after: [1] });
  // A little late: still the first one's plan, which is the better one.
  const better = plan.replace("Cost finder", "Better finder");
  assert.equal((await run([() => wait(60, better), async () => plan], { preferMs: 300 })).names[0], "Better finder");
  // Broken: the second starts at once.
  assert.deepEqual((await run([async () => { throw new Error("down"); }, async () => plan], { backupMs: 100000 })).asked, [0, 1]);
  assert.equal((await run([async () => "Sure! Here is a plan.", async () => plan], { backupMs: 100000 })).names.length, 2);
  // Answered in time: nobody else is asked.
  assert.deepEqual((await run([async () => plan, async () => plan])).asked, [0]);
  assert.deepEqual(await run([async () => '{"agents":[]}', async () => plan]), { asked: [0], names: [], after: undefined });
  // Neither: the reply is written the usual way.
  assert.deepEqual((await run([() => wait(2000, plan), () => wait(2000, plan)], { timeoutMs: 60 })).names, []);
});

test("an agent whose model hangs goes on with the next model", async () => {
  const tried = [];
  const result = await runTeam({
    agents: [agent(1, "Slow"), agent(2, "Fine")], query: "q", callMs: 40,
    ask: (m, { try: n }) => { if (who(m) === "Fine") return Promise.resolve("Done."); tried.push(n); return n === 0 ? new Promise(() => {}) : Promise.resolve("Found it."); },
  });
  assert.deepEqual(tried, [0, 1]);
  assert.deepEqual(result.agents.map((a) => [a.status, a.report]), [["done", "Found it."], ["done", "Done."]]);
});

test("an agent that has to find facts always gets a search", () => {
  const agents = readPlan(JSON.stringify({ agents: [
    { name: "Market research", task: "Research the local demand for healthy South Indian food in Coimbatore and identify key competitors", searches: [] },
    { name: "Tips writer", task: "Suggest a friendly name and a slogan for the kitchen", searches: [] },
    { name: "Break-even analysis", task: "Calculate the break-even orders per day from the costs", searches: [] },
  ] }));
  assert.equal(agents[0].searches.length, 1);
  assert.match(agents[0].searches[0], /demand healthy south indian food coimbatore/);
  assert.deepEqual(agents.slice(1).map((a) => a.searches), [[], []]);
});
