// Voice Mode answers fast: no web search unless the question is about
// something live (services/searchIntentService.js, fast: true).
const test = require("node:test");
const assert = require("node:assert/strict");
const { decideSearch } = require("../src/services/searchIntentService");

test("voice doesn't search everyday knowledge", async () => {
  for (const query of ["What's the capital of France?", "explain black holes", "how tall is mount everest", "tell me a joke about cats"]) {
    const d = await decideSearch({ query, fast: true });
    assert.equal(d.search, false, query);
  }
});

test("voice still searches what is live", async () => {
  for (const query of ["who won the match yesterday", "weather in chennai", "bitcoin price now", "latest news about tesla", "who is the current prime minister of uk"]) {
    const d = await decideSearch({ query, fast: true });
    assert.equal(d.search, true, query);
  }
});

// What a voice turn sends the model: a short prompt, the recent conversation,
// a small reply budget, and no web search for everyday knowledge.
async function voiceTurn(question, { history = 40, maxTokens = 2048 } = {}) {
  const orchestrator = require("../src/services/AIOrchestrator");
  const providerManager = require("../src/services/ProviderManager");
  const seen = [];
  const original = {};
  const patch = (target, name, fn) => { original[name] = [target, target[name]]; target[name] = fn; };
  patch(providerManager, "isConfigured", (name) => name === "airouter");
  patch(providerManager, "getAdapter", () => ({
    reasoningAlwaysOn: () => true,
    generateStream: async (messages, options) => {
      seen.push({ messages, options });
      return (async function* () { yield 'data: {"choices":[{"delta":{"content":"Paris! Ever been?"}}]}\n'; })();
    },
  }));
  patch(providerManager, "updateMetrics", () => {});
  const realFetch = global.fetch;
  const fetched = [];
  global.fetch = async (url) => { fetched.push(String(url)); return new Response("{}", { status: 500 }); };
  try {
    const messages = [];
    for (let i = 0; i < history; i++) messages.push({ role: i % 2 ? "assistant" : "user", content: `Earlier message ${i} about something we talked about.` });
    messages.push({ role: "user", content: question });
    const res = { write: () => {}, end: () => {}, writableEnded: false, locals: {} };
    await orchestrator.processRequest("test_voice_speed", {
      messages, mode: "normal", voiceMode: true, webSearch: true,
      systemPrompt: "[VOICE MODE: A LIVE CONVERSATION]\nKeep each turn short.",
      options: { temperature: 0.7, maxTokens },
    }, res);
  } finally {
    global.fetch = realFetch;
    for (const [name, [target, fn]] of Object.entries(original)) target[name] = fn;
  }
  return { sent: seen[0], fetched };
}

test("a voice turn sends a short prompt, the last 20 messages and a small reply budget", async () => {
  const { sent, fetched } = await voiceTurn("What's the capital of France?");
  const system = sent.messages[0];
  assert.equal(system.role, "system");
  assert.ok(system.content.length < 6000, `voice system prompt is ${system.content.length} chars`);
  assert.ok(!/CHOOSING THE FORMAT|```chartjs|mermaid/i.test(system.content), "no typed-chat layout rules");
  assert.match(system.content, /one to three short spoken sentences/);
  assert.match(system.content, /Keep each turn short/, "the app's voice instructions are kept");
  assert.equal(sent.messages.length, 1 + 20, "system prompt + the last 20 messages");
  assert.equal(sent.messages.at(-1).content, "What's the capital of France?");
  assert.equal(sent.options.maxTokens, 300);
  assert.deepEqual(fetched, [], "nothing looked up before answering");
});

test("voice replies are asked for in the language just spoken, in its own script", async () => {
  const orchestrator = require("../src/services/AIOrchestrator");
  const promptFor = (userQuery) => orchestrator.buildSystemPrompt("normal", { voice: true, userQuery });
  assert.match(await promptFor("நாளைக்கு எனக்கு பரீட்சை இருக்கு"), /latest message is in Tamil/);
  assert.match(await promptFor("నాకు బోర్ కొడుతోంది"), /latest message is in Telugu/);
  assert.match(await promptFor("मला कंटाळा आला आहे"), /Hindi, Marathi or another/, "the script can't tell these apart");
  assert.doesNotMatch(await promptFor("How are you?"), /# THIS MESSAGE/);
  assert.match(await promptFor("How are you?"), /never in English letters/);
});
