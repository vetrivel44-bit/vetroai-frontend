"use strict";

// The agent team: a request with several real parts ("plan a 3 day Ooty trip
// with hotels, food and a budget") is split into tasks, each given to an agent
// of its own. The agents work at the same time, and the model that writes the
// reply checks and joins what they bring back.
//
// It differs from the council (councilService.js), where several models
// answer the same question. Here everyone has a different job.
//
// What an agent can do: search the web for its own task, search once more
// when something is missing, use a calculator for exact sums, and wait for other
// agents' results when its task needs them ("after"). An agent that fails is
// tried again on the next model.
//
// When (mayNeedTeam, then the planner): only on Auto, and only when the parts
// can be worked on separately. A cheap word check comes first, so an ordinary
// message never waits for the planner; the planner may still say no.

const { isMathsProblem, isQuestionBatch } = require("./councilService");
const { unsupportedFigures, sumProblems } = require("./answerCheck");
const { queryTerms } = require("./searchPassages");
const { FEELINGS_PATTERN, isOwnTalk } = require("./liveInfoIntent");
const { calculate } = require("../utils/calc");

const MAX_AGENTS = 5;
// GPT-OSS plans in 6 to 11 seconds and the limit was 9, so about half the big
// requests lost their team without a word. A second, quicker model starts when
// the first hasn't answered by PLAN_BACKUP_MS (or fails). The first one's plan is
// the better one, so it is waited for until PLAN_PREFER_MS.
const PLAN_TIMEOUT_MS = 16000;
const PLAN_BACKUP_MS = 6000;
const PLAN_PREFER_MS = 11000;
// One model call of an agent: a model that hangs is left for the next one,
// instead of taking all of the agent's time with it.
const CALL_TIMEOUT_MS = 28000;
const AGENT_TIMEOUT_MS = 60000;
// The whole team. What is finished by then is used; the rest is left out.
const TEAM_TOTAL_MS = 100000;
// Model calls one agent may make: its answer, one more search, its sums, and
// one correction when a check finds something wrong.
const MAX_ROUNDS = 5;
const REPORT_CHARS = 2600;
const CONTEXT_CHARS = 9000;

const SKIP_MODES = new Set(["computer_use", "research", "deep_search", "multi_ai", "code", "coding", "debugger", "design", "summarize", "analyst", "code_exec", "data_analysis", "creative"]);

const ASKED_FOR = /\b(?:use|create|make|start|launch|assign|with|send|spawn)\b.{0,40}\b(?:agents?|sub-?agents?|agent team)\b/i;
// Asking about agents ("how to create an AI agent") isn't asking for a team.
const ABOUT_AGENTS = /^\s*(?:what|how|why|who|explain|define|can i|tell me)\b|\b(?:travel|estate|insurance|booking|chemical|cleaning) agents?\b/i;
// One writer's work, however many parts it has: feelings, lessons, notes,
// recipes, letters, stories. Not when real planning or research is asked too.
const ONE_WRITER = /\b(?:explain|notes?|essay|exam|quiz|flashcards?|mcqs?|recipe|ingredients|how to|steps to|letter|email|poem|story|joke|song|caption|speech|dialogue|translate|summari[sz]e|meaning|definition|causes|effects)\b/i;
const TEAM_WORK = /\b(?:plan|itinerary|trip|compare|research|budget|business|market|shortlist)\b/i;
const TASK_WORDS = /\b(?:plan|research|compare|find|list|suggest|recommend|analy[sz]e|calculate|estimate|check|prepare|draft|write|create|make|design|build|give|explain|review|evaluate|summari[sz]e|include)\b/gi;
const QUESTION_WORDS = /\b(?:what|when|who|which|where|why|how)\b/gi;
// A result with totals in it, whose sums must come from the calculator.
const HAS_TOTALS = /\b(?:total|break-?even|monthly|per month|profit|overall|sum|budget)\b/i;
const amountsIn = (text) => (String(text).match(/(?:₹|\$|€|£|\brs\.?\s?)\s?\d/gi) || []).length;
const BREAK_EVEN = "For a break-even or a profit, take off what each sale itself costs (ingredients or materials, packaging, commission and the tax on it), then divide the fixed MONTHLY costs (rent, wages, power, marketing) by what is left, and that by 30 for a day. Never divide the one-time setup cost for it, and don't count ingredients again in the monthly costs; if a figure like the ingredient cost wasn't found, use a usual share (food: about 35% of the price) and call it an estimate.";
const DO_THE_SUMS = `Before this can be used, work out every total and result with the calculator. First think what belongs in it: every cost, once, in the right unit (1 lakh = 100000). ${BREAK_EVEN}
Reply with only CALC: and one sum per line, for example:
CALC:
fixed = 15000 + 80000 + 5000
left_per_sale = 220 - 220 * 0.35 - 15 - 220 * 0.25
sales_per_day = ceil(fixed / left_per_sale / 30)`;
const count = (rx, q) => new Set((q.match(rx) || []).map((w) => w.toLowerCase())).size;

// A report to read, not a job to get done: that is DeepSearch's work.
const WANTS_A_REPORT = /\b(?:reports?|comprehensive|in-?depth|deep (?:research|search|dive)|citations?|literature|white ?paper|thesis)\b/i;
/**
 * Is a request the mode picker calls research (or data analysis, with no file)
 * really a job in several parts? "Research the competitors, list the licences,
 * work out the break-even and make a plan" went to DeepSearch, which writes
 * one long report and has no calculator.
 */
const isTeamJob = (request) => mayNeedTeam({ ...request, mode: "normal" }) && !WANTS_A_REPORT.test(String(request.query || ""));

/** Could this request be worth a team? Words only, no model. */
function mayNeedTeam({ query = "", mode = "", effort = "balanced", enabled = true } = {}) {
  const q = String(query || "").trim();
  if (!enabled || SKIP_MODES.has(String(mode || "").toLowerCase()) || q.length < 30 || q.length > 6000) return false;
  if (/```/.test(q) || isQuestionBatch(q) || isMathsProblem(q)) return false;
  if (ASKED_FOR.test(q) && !ABOUT_AGENTS.test(q)) return true;
  if (String(effort).toLowerCase() === "quick") return false;
  const words = q.split(/\s+/).length;
  if (words < 9) return false;
  if (FEELINGS_PATTERN.test(q) || isOwnTalk(q) || (ONE_WRITER.test(q) && !TEAM_WORK.test(q))) return false;
  const tasks = count(TASK_WORDS, q);
  // (Two or three facts are searched separately anyway: searchQueryForTurn.)
  const questions = count(QUESTION_WORDS, q);
  // "hotels, food, transport and budget"
  const listed = (q.match(/,/g) || []).length >= 2 && /\b(?:and|with|plus|also|including)\b/i.test(q);
  return (listed && tasks >= 1) || tasks >= 3 || (tasks >= 2 && words >= 14) || questions >= 5;
}

const PLAN_INSTRUCTIONS = `You lead a team of AI agents. Decide whether the user's request should be split between agents who work at the same time, and if so give each its task.

Use NO agents when one person could answer in one go: a single question, a chat, one piece of writing, an opinion, a definition, or two quick facts. Most requests need none.
Use 2 to ${MAX_AGENTS} agents when the request has separate parts that each need their own looking up or working out: a trip plan (transport, stay, places, budget), comparing three or more products or options on current facts like price and specs (one agent for each), a business plan, a report with several sections.

For each agent:
- "name": what it does, 2 to 4 words ("Hotel finder").
- "task": a complete instruction that makes sense alone. Say exactly what to bring back, with every detail from the conversation it needs (place, dates, budget, number of people). Tasks must not overlap.
- "searches": 0 to 2 web searches, short, like something typed into a search engine; [] when it needs no current facts.
- Give the sums (a budget, a break-even, a profit) to one agent of their own that waits for the costs. The writer adds the plan of action and the final opinion, so they need no agent.
- "after": numbers (from 1) of the agents whose results it needs first, such as a budget, which waits for every agent that finds a price, and never guesses one. Usually [].

Reply with JSON only: {"agents":[{"name":"","task":"","searches":[],"after":[]}]}. No agents needed: {"agents":[]}`;

const textOf = (m) => (typeof m?.content === "string" ? m.content : "");
const tidy = (text) => String(text || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<\/?think>/gi, "").replace(/\n{3,}/g, "\n\n").trim();
const clean = (value, max) => String(typeof value === "string" ? value : "").replace(/\s+/g, " ").trim().slice(0, max);

const ADDS_UP = /\b(?:budget|costs?|total|expenses?|calculator|break.?even|profit|financ\w*)\b/i;

const NEEDS_FACTS = /\b(?:find|research|identify|list|compare|look up|gather|competitors?|market|demand|prices?|fees?|fares?|rates?|licen[cs]\w*|permits?|costs?|specs?|reviews?|requirements?|current|latest)\b/i;
const TASK_VERB = /^(?:find|research|identify|list|compare|gather|bring|back|provide|give|include|including|determine|calculate|estimate|each|exactly|report|details?)$/i;

/** The planner's reply as a checked list of agents; [] when there is no team to make. */
function readPlan(reply) {
  const body = tidy(reply);
  let data;
  try { data = JSON.parse(body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1)); } catch { return []; }
  const listed = (Array.isArray(data?.agents) ? data.agents : []).slice(0, MAX_AGENTS);
  if (listed.some((a) => clean(a?.task, 1200).length < 10)) return [];
  const agents = listed.map((a, i) => ({
    id: i + 1,
    name: clean(a.name, 40) || `Agent ${i + 1}`,
    task: clean(a.task, 1200),
    searches: (Array.isArray(a.searches) ? a.searches : []).map((s) => clean(s, 200)).filter((s) => s.length > 2).slice(0, 2),
    // Only on agents before it: nobody can wait for each other.
    after: [...new Set((Array.isArray(a.after) ? a.after : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= i))],
  }));
  // The last agent adds up the costs: it needs every price, whatever the
  // planner listed (one guessed the hotel instead of waiting for it).
  const last = agents[agents.length - 1];
  if (last && ADDS_UP.test(last.name)) last.after = agents.slice(0, -1).map((a) => a.id);
  // Facts come from a search. A quick planner forgot them, and the agents made
  // up competitors and fees: the task itself is searched then.
  for (const a of agents) {
    if (!a.searches.length && !a.after.length && NEEDS_FACTS.test(`${a.name} ${a.task}`)) a.searches = [queryTerms(a.task).filter((w) => !TASK_VERB.test(w)).slice(0, 12).join(" ")];
  }
  return agents.length >= 2 ? agents : [];
}

function conversation(history, chars = 700) {
  return (history || []).filter((m) => (m?.role === "user" || m?.role === "assistant") && textOf(m).trim()).slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${textOf(m).replace(/\s+/g, " ").slice(0, chars)}`).join("\n");
}

function within(promise, ms, controller) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => { controller?.abort(new Error("took too long")); reject(new Error("took too long")); }, ms); }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * The agents for this request, or [] for none (also when the planner fails:
 * the reply is then written the usual way). `ask(messages, options)` runs a
 * model.
 */
async function planTeam({ query, history = [], clockText = "", ask, signal, timeoutMs = PLAN_TIMEOUT_MS, backupMs = PLAN_BACKUP_MS, preferMs = PLAN_PREFER_MS }) {
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("stopped"));
  signal?.addEventListener?.("abort", stop, { once: true });
  const earlier = conversation(history);
  const messages = [
    { role: "system", content: `${PLAN_INSTRUCTIONS}\n\n${clockText}` },
    { role: "user", content: `${earlier ? `Conversation so far:\n${earlier}\n\n` : ""}Request: ${String(query).slice(0, 4000)}` },
  ];
  // "No agents" is an answer; a reply that isn't a plan at all isn't.
  const planBy = async (n) => {
    const reply = await ask(messages, { try: n, signal: controller.signal });
    if (!/"agents"\s*:\s*\[/.test(String(reply))) throw new Error("not a plan");
    return readPlan(reply);
  };
  let waiting;
  let preferring;
  try {
    const first = planBy(0);
    const second = Promise.race([
      new Promise((resolve) => { waiting = setTimeout(resolve, backupMs); }),
      first.then(() => new Promise(() => {}), () => {}),
    ]).then(() => planBy(1));
    // The backup's plan counts once the first model has failed or had its time.
    const backup = Promise.all([second, Promise.race([
      first.then(() => new Promise(() => {}), () => {}),
      new Promise((resolve) => { preferring = setTimeout(resolve, preferMs); }),
    ])]).then(([plan]) => plan);
    return await within(Promise.any([first, backup]), timeoutMs, controller);
  } catch {
    return [];
  } finally {
    clearTimeout(waiting);
    clearTimeout(preferring);
    // Whichever model is still writing has lost the race.
    controller.abort(new Error("planned"));
    signal?.removeEventListener?.("abort", stop);
  }
}

const CALC = /^[ \t]*CALC:([\s\S]+)/im;
const SEARCH_AGAIN = /^\s*SEARCH:\s*(.{3,200})\s*$/im;

function agentPrompt({ agent, agents, query, clockText, canSearch }) {
  return [
    `You are "${agent.name}", one of ${agents.length} agents working on parts of one request at the same time. Do only your own task; the others do theirs, and a lead joins the results into the reply.`,
    clockText,
    `YOUR TASK:\n${agent.task}`,
    `The whole request, for context only:\n${String(query).slice(0, 1500)}`,
    `How to work:
- Bring back exactly what the task asks, with specifics: names, figures, dates, places. Under 300 words, plain short points, no introduction and no closing.
- Current or specific facts (prices, timings, scores, who holds a role) come only from the search results. Cite them with their numbers, like [3]. The majority of the different sites wins, and the newest date breaks a tie.
- Never invent a name, price, date or link. Say in a few words what you couldn't confirm. An estimate of your own is labelled "estimate"; a price another agent found is used as it is, never replaced by a guess.
- Settled, well-known facts may come from what you know.
- A journey's times: departure and arrival of one and the same service, as the results give them. A list's first and last bus are departures, not an arrival.${/break.?even|profit/i.test(`${agent.name} ${agent.task}`) ? `\n- ${BREAK_EVEN}` : ""}`,
    `Instead of your result you may reply with only one of these, when you really need it:
${canSearch ? "- SEARCH: <one short web search>   (once, when the results lack a fact the task needs)\n" : ""}- CALC: and then one sum per line, like "stay = 3 * 2500" and "total = stay + 1800"   (once; always do this first when your result has a total, a cost for several people or days, or a budget: never add up in your head; + - * / and round, sum, min, max; plain numbers without units)`,
  ].filter(Boolean).join("\n\n");
}

/**
 * Runs the team.
 * `ask(messages, { try, signal })`: a model's reply (try 0, 1, 2: the next model).
 * `search({ queries, question, numberFor })`: { context, results }, or null when
 * searching isn't allowed.
 * `onUpdate(snapshot)`: { phase: "working" | "checking" | "done", agents: [{ name,
 * task, status: "waiting" | "searching" | "working" | "calculating" | "done" |
 * "failed", report, searches, sources, ms }], ms }.
 * Resolves to { agents, sources, context, check, ms }: `sources` in citation order.
 */
async function runTeam({ agents, query, clockText = "", ask, search = null, onUpdate, signal, check = false, tries = 2, timeoutMs = AGENT_TIMEOUT_MS, callMs = CALL_TIMEOUT_MS, totalMs = TEAM_TOTAL_MS }) {
  const started = Date.now();
  const sources = [];
  const numberFor = (r) => {
    const at = sources.findIndex((s) => s.url === r.url);
    return at >= 0 ? at + 1 : sources.push(r);
  };
  const team = agents.map((a) => ({ ...a, status: "waiting", report: "", draft: "", context: "", sums: "", searched: [], used: 0, flags: [], ms: null }));
  let phase = "working";
  const snapshot = () => ({
    phase,
    agents: team.map(({ name, task, status, report, searched, used, ms }) => ({ name, task: task.slice(0, 300), status, report, searches: searched, sources: used, ms })),
    ms: Date.now() - started,
  });
  const tell = () => { if (!signal?.aborted) onUpdate?.(snapshot()); };
  const left = () => totalMs - (Date.now() - started);
  let over = false;
  const set = (agent, status) => { if (over) return; agent.status = status; tell(); };

  const look = async (agent, queries, control) => {
    set(agent, "searching");
    const found = await search({ queries, question: agent.task, numberFor, signal: control.signal }).catch(() => null);
    agent.searched.push(...queries);
    if (!found?.results?.length) return "No results were found for this search.";
    agent.used += found.results.length;
    agent.context += `${agent.context ? "\n\n" : ""}${found.context}`;
    return found.context;
  };

  // Figures and names its sources don't have, and sums that are wrong.
  const problemsIn = (agent, report) => {
    if (!agent.context) return sumProblems(report);
    const evidence = `${agent.context}\n${agent.sums}\n${query}\n${agent.task}\n${clockText}\n${agent.after.map((id) => team[id - 1].report).join("\n")}`;
    return unsupportedFigures(report, evidence, { sums: evidence });
  };

  // One model call, with its own limit inside the agent's.
  const call = async (messages, n, control) => {
    const own = new AbortController();
    const stop = () => own.abort(new Error("stopped"));
    if (control.signal.aborted) stop();
    control.signal.addEventListener("abort", stop, { once: true });
    try { return await within(ask(messages, { try: n, signal: own.signal }), callMs, own); } finally { control.signal.removeEventListener("abort", stop); }
  };

  // One try at the task, by one model.
  const attempt = async (agent, n, control) => {
    const needed = agent.after.map((id) => team[id - 1]);
    const messages = [
      { role: "system", content: agentPrompt({ agent, agents, query, clockText, canSearch: !!search }) },
      { role: "user", content: [
        needed.length ? `RESULTS FROM OTHER AGENTS:\n${needed.map((a) => `## ${a.name}\n${a.report || `(It didn't finish. Don't guess its part: use only what its search results say, or leave it out of the total and say so.)\n${a.context.slice(0, 4000)}`}`).join("\n\n")}` : "",
        agent.context ? `SEARCH RESULTS:\n${agent.context.slice(0, CONTEXT_CHARS * 1.5)}` : "",
        "Do your task now.",
      ].filter(Boolean).join("\n\n") },
    ];
    let searchedAgain = false;
    let calculated = false;
    let corrected = false;
    let kept = null;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      set(agent, "working");
      const reply = tidy(await call(messages, n, control));
      if (control.signal.aborted) throw new Error("stopped");
      const last = round === MAX_ROUNDS - 1;
      const sums = reply.match(CALC);
      const again = !sums && reply.length < 400 ? reply.match(SEARCH_AGAIN) : null;
      let next = "";
      if (!last && sums && !calculated) {
        calculated = true;
        set(agent, "calculating");
        const output = calculate(sums[1]).output.slice(0, 3000);
        next = `Worked out:\n${output}\n\nNow write your whole result with exactly these figures, showing briefly how the main ones come about.`;
        agent.sums = `${agent.sums}\n${output}`;
      } else if (!last && again && search && !searchedAgain) {
        searchedAgain = true;
        next = `SEARCH RESULTS:\n${(await look(agent, [again[1].trim()], control)).slice(0, CONTEXT_CHARS)}\n\nNow write your result.`;
      } else if (!last && (sums || again)) {
        next = "That isn't available now. Write your result with what you have.";
      }
      if (!next) {
        const report = reply.replace(CALC, "").replace(SEARCH_AGAIN, "").trim().slice(0, REPORT_CHARS);
        if (!report && !kept) throw new Error("no answer");
        const problems = report ? problemsIn(agent, report) : [];
        // The best version so far (the later of two as good, which has the
        // calculator's figures), in case a correction goes wrong or time runs out.
        if (report && (!kept || problems.length <= kept.problems.length)) { kept = { problems }; agent.draft = report; agent.flags = problems; }
        if (last || !report) return agent.draft;
        if (!calculated && amountsIn(report) >= 3 && HAS_TOTALS.test(`${agent.task}\n${report}`)) next = DO_THE_SUMS;
        else if (problems.length && !corrected) {
          corrected = true;
          next = `A check found problems in your result:\n${problems.map((x) => `- ${x}`).join("\n")}\n\nCorrect them from the search results and the calculator's figures. Take out a figure, price or name the results don't have, or say it couldn't be confirmed; an estimate of your own must be called one. Reply with your whole corrected result only.`;
        } else return agent.draft;
      }
      messages.push({ role: "assistant", content: reply }, { role: "user", content: next });
    }
    throw new Error("no answer");
  };

  const work = async (agent) => {
    const t0 = Date.now();
    const control = new AbortController();
    const stop = () => control.abort(new Error("stopped"));
    if (signal?.aborted) stop();
    signal?.addEventListener?.("abort", stop, { once: true });
    try {
      await within((async () => {
        if (search && agent.searches.length) await look(agent, agent.searches, control);
        for (let n = 0; n < tries && !agent.report && !control.signal.aborted; n++) {
          try { agent.report = await attempt(agent, n, control); } catch (err) { if (n === tries - 1) throw err; }
        }
      })(), Math.max(1000, Math.min(timeoutMs, left())), control);
    } catch { agent.report = agent.draft; } finally {
      signal?.removeEventListener?.("abort", stop);
    }
    agent.ms = Date.now() - t0;
    set(agent, agent.report ? "done" : "failed");
  };

  tell();
  // Everyone starts at once, except an agent that needs others' results.
  const jobs = [];
  for (const agent of team) jobs.push(Promise.all(agent.after.map((id) => jobs[id - 1])).then(() => work(agent)));
  await Promise.all(jobs);

  // A checker reads all the results together: contradictions and wrong figures.
  let review = "";
  const done = team.filter((a) => a.report);
  if (check && done.length > 1 && left() > 8000 && !signal?.aborted) {
    phase = "checking";
    tell();
    const control = new AbortController();
    review = await within(ask([
      { role: "system", content: `You check the work of ${done.length} agents before it is used. ${clockText}\nList only real problems: figures or names their search results don't support, results that contradict each other, sums that don't add up, parts of the request nobody covered. One short line each, with the right value when the search results give it. No problems: reply OK.` },
      { role: "user", content: `REQUEST:\n${String(query).slice(0, 2000)}\n\n${done.map((a) => `## ${a.name}\nRESULT:\n${a.report}\n\nITS SEARCH RESULTS:\n${a.context.slice(0, 5000) || "(none)"}`).join("\n\n")}` },
    ], { try: 0, signal: control.signal }), Math.min(25000, left()), control).then(tidy).catch(() => "");
    if (/^ok\b[.!]?$/i.test(review)) review = "";
  }
  over = true;
  phase = "done";
  const last = snapshot();
  tell();
  return {
    agents: team.map(({ name, task, status, report, flags, sums }) => ({ name, task, status, report, flags, sums: sums.trim() })),
    sources,
    // An agent that didn't finish still leaves what it had found.
    context: team.filter((a) => a.context).map((a) => `# Found for "${a.name}"\n${a.context.slice(0, CONTEXT_CHARS)}`).join("\n\n"),
    check: review.slice(0, 2000),
    snapshot: last,
    ms: last.ms,
  };
}

/** What the writer is given: every agent's result, and what to be careful with. "" when nobody finished. */
function teamBrief(result) {
  const done = (result?.agents || []).filter((a) => a.report);
  if (!done.length) return "";
  const missing = result.agents.filter((a) => !a.report);
  return `

# RESULTS FROM YOUR AGENTS (internal: never mention agents or these notes)
Your agents each worked on one part of the user's latest message. Write the one complete reply it asks for, in your own voice and following every rule above:
- Open with the answer itself in two or three sentences: the decision, recommendation or main result, with its key figures. If they asked for your honest opinion, that comes first, and it follows from the figures: don't call something viable when the numbers say it isn't.
- Then every part that was asked, in the order asked, each under a short ## heading. A table for things compared on several points, a list for steps, a sentence or two for the rest. Say each thing once; no filler, no closing summary.
- Copy totals and results from "Worked out" exactly as they are, with the same assumptions; don't work them out again or change a figure on the way (1.5 lakh is 1,50,000, not 15,00,000). A total you show equals the rows you show above it.
- Where two results disagree, or one differs from the search results, use the best-supported, newest value.
- Say which figures are estimates.
- If they said how much money they have, hold the total against it: say plainly if it is enough, and what is left or missing. A total above their money is NOT covered by it.
- Keep the [n] citation numbers exactly as given, each on the claim it supports.
- Never fill a gap with a guess: say briefly what couldn't be confirmed. Name a hotel, shop, product or service with a price only when an agent's result or the search results name it.
- A sum of what you show must be right; an extra like "contingency" is what is left, not a new cost.

${done.map((a) => `## ${a.name}: ${a.task.slice(0, 300)}\n${a.report}${a.sums ? `\nWorked out:\n${a.sums}` : ""}${a.flags.length ? `\n(Careful, not found in its sources: ${a.flags.join("; ")})` : ""}`).join("\n\n")}${missing.length ? `\n\nNot finished in time. Answer these only from the search results; what they don't have, say it couldn't be confirmed and make up nothing: ${missing.map((a) => a.task.slice(0, 200)).join(" | ")}` : ""}${result.check ? `\n\n## Problems a checker found (fix them)\n${result.check}` : ""}
# END OF AGENT RESULTS`;
}

module.exports = { mayNeedTeam, isTeamJob, planTeam, readPlan, runTeam, teamBrief, MAX_AGENTS, PLAN_INSTRUCTIONS };
