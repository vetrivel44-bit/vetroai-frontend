const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const providerManager = require("../src/services/ProviderManager");
const sarvam = require("../src/providers/sarvamAdapter");

const QUESTION = "Find all positive integer triples (x, y, z) satisfying x^3 + y^3 + z^3 - 3xyz = 2026(x^2 + y^2 + z^2) + 2026^2(x + y + z) + 2026^3 with gcd(x, y, z) = 1";

function harness(t, replies) {
  const saved = {};
  for (const key of ["chatgptApiKey", "groqApiKey", "agnesApiKey", "airouterApiKey", "geminiApiKey", "fableRapidApiKey", "sarvamApiKey", "mistralApiKey"]) saved[key] = config[key];
  for (const key of Object.keys(saved)) config[key] = "";
  config.sarvamApiKey = "test-key";
  sarvam.resetReplacements();
  const realFetch = global.fetch;
  const bodies = [];
  const state = { cancelled: false, sentAfterCode: 0 };
  global.fetch = async (url, init) => {
    if (!/api\.sarvam\.ai/.test(String(url))) throw new Error(`unexpected request to ${url}`);
    const body = JSON.parse(init.body);
    bodies.push(body);
    const reply = replies[bodies.length - 1] ?? "Done.";
    if (typeof reply === "string") {
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } });
    }
    // { code, after }: the program, then a long stretch of guessing that should never be read.
    return new Response(new ReadableStream({
      start(controller) {
        const send = (text) => controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`));
        send("```run_code(python)\n");
        send(reply.code);
        send("\n```\n");
        let n = 0;
        const timer = setInterval(() => {
          if (state.cancelled || n++ > 200) { clearInterval(timer); try { controller.close(); } catch {} return; }
          try { state.sentAfterCode++; send(reply.after); } catch { clearInterval(timer); }
        }, 5);
      },
      cancel() { state.cancelled = true; },
    }), { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  t.after(() => {
    state.cancelled = true;
    global.fetch = realFetch;
    Object.assign(config, saved);
    const p = providerManager.providers.sarvam;
    if (p) { p.isSuspended = false; p.consecutiveErrors = 0; }
  });
  return { bodies, state };
}

async function ask(question) {
  const orchestrator = require("../src/services/AIOrchestrator");
  const written = [];
  const res = { write: (chunk) => written.push(chunk), end: () => {}, writableEnded: false, locals: {} };
  const answered = await orchestrator.processRequest("test_math", {
    messages: [{ role: "user", content: question }], mode: "normal", options: { temperature: 0.7, maxTokens: 4000 },
  }, res);
  const events = written.join("").split("\n").filter((l) => l.startsWith("data:"))
    .map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);
  const lastClear = events.map((e) => e.type).lastIndexOf("clear");
  return { answered, events, shown: events.slice(lastClear + 1).filter((e) => e.type === "content").map((e) => e.data).join("") };
}

// A hard maths question took minutes: the model reasoned by hand, then wrote
// a program, then kept writing guesses after it before the program ran.
test("a maths problem is solved with a program that runs the moment it is written", async (t) => {
  const { bodies, state } = harness(t, [
    { code: "print(sum(range(1, 101)))", after: "Now let me guess the answer by hand... " },
    "The program found **5050**.",
  ]);
  const started = Date.now();
  const { answered, shown, events } = await ask(QUESTION);
  assert.equal(answered, true);
  assert.ok(Date.now() - started < 8000, "no waiting for the guessing to finish");
  const system = (body) => body.messages.find((m) => m.role === "system").content;
  assert.match(system(bodies[0]), /SOLVE IT WITH CODE, FAST/);
  assert.ok(state.sentAfterCode < 100, `the stream was stopped at the program (${state.sentAfterCode} chunks after it)`);
  assert.match(system(bodies[1]), /5050/, "the answer is written from the program's output");
  assert.match(system(bodies[1]), /Don't redo the working in your head/);
  assert.doesNotMatch(system(bodies[1]), /SOLVE IT WITH CODE, FAST/);
  assert.equal(shown, "The program found **5050**.");
  assert.ok(events.some((e) => e.type === "status" && /Running code/.test(e.data)));
});

test("a program that fails gets one fixed try, not a switch to working it out by hand", async (t) => {
  const { bodies } = harness(t, [
    { code: "raise ValueError('too slow')", after: "guessing " },
    { code: "print(42)", after: "more guessing " },
    "The answer is **42**.",
  ]);
  const { answered, shown } = await ask(QUESTION);
  assert.equal(answered, true);
  const system = (body) => body.messages.find((m) => m.role === "system").content;
  assert.match(system(bodies[1]), /too slow/);
  assert.match(system(bodies[1]), /corrected, faster/);
  assert.match(system(bodies[2]), /42/);
  assert.equal(bodies.length, 3, "one fix, then the answer");
  assert.equal(shown, "The answer is **42**.");
});

test("an ordinary question isn't told to write code", async (t) => {
  const { bodies } = harness(t, ["Paris."]);
  await ask("What is the capital of France?");
  assert.doesNotMatch(bodies[0].messages.find((m) => m.role === "system").content, /SOLVE IT WITH CODE/);
});
