const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const providerManager = require("../src/services/ProviderManager");
const sarvam = require("../src/providers/sarvamAdapter");
const { loopCut, asksForRepeats } = require("../src/utils/loopGuard");

// What a small model wrote when asked to draw a brain: one <path> whose
// coordinates went round and round until its token limit.
const LOOP = " C 300 280, 340 260, 370 230 C 400 200, 410 160, 400 120 C 390 80, 360 50, 320 40";
const HEAD = 'Sure! Here is the brain.\n\n```sketch\n<svg viewBox="0 0 520 380"><title>Human Brain</title>\n<ellipse cx="260" cy="190" rx="200" ry="130" fill="#f6c6b0" stroke="#222"/>\n';

test("a drawing that loops is cut back to its last whole shape", () => {
  const text = `${HEAD}<path d="M 80 60${LOOP.repeat(12)}`;
  assert.equal(text.slice(0, loopCut(text)), HEAD);
});

test("a shape that never ends is cut, even without an exact repeat", () => {
  const text = `${HEAD}<path d="M 0 0${Array.from({ length: 900 }, (_, i) => ` C ${i} ${i * 2}, ${i + 1} 5, ${i} 9`).join("")}`;
  assert.equal(text.slice(0, loopCut(text)), HEAD);
});

test("ordinary text, a long table and a finished drawing are left alone", () => {
  const prose = "The heart has four chambers. Blood enters the right atrium, passes to the right ventricle and is pumped to the lungs. ".repeat(3);
  assert.equal(loopCut(prose), -1);
  const table = `| A | B |\n|---|---|\n${Array.from({ length: 60 }, (_, i) => `| row ${i} | value ${i * 3} |`).join("\n")}`;
  assert.equal(loopCut(table), -1);
  const drawing = `${HEAD}${Array.from({ length: 40 }, (_, i) => `<line x1="${i}" y1="0" x2="${i}" y2="10" stroke="#222"/>`).join("\n")}\n</svg>\n\`\`\``;
  assert.equal(loopCut(drawing), -1);
});

test("text that repeats itself for long is cut after its first copy", () => {
  const text = `Intro. ${"I will help you with that. ".repeat(80)}`;
  assert.match(text.slice(0, loopCut(text)), /^Intro\. I will help you with that\.? ?$/);
  assert.ok(asksForRepeats("write thank you 100 times"));
  assert.ok(!asksForRepeats("draw a brain"));
});

test("a model that loops while drawing is stopped, and the next model finishes the drawing", async (t) => {
  const orchestrator = require("../src/services/AIOrchestrator");
  const saved = {};
  for (const key of ["chatgptApiKey", "groqApiKey", "agnesApiKey", "airouterApiKey", "geminiApiKey", "fableRapidApiKey", "sarvamApiKey", "mistralApiKey"]) saved[key] = config[key];
  for (const key of Object.keys(saved)) config[key] = "";
  config.sarvamApiKey = "test-key";
  config.mistralApiKey = "test-key";
  sarvam.resetReplacements();
  const realFetch = global.fetch;
  const bodies = [];
  let cancelled = false;
  // The first model loops for ever (it would, until its token limit).
  const loops = () => new Response(new ReadableStream({
    start(controller) {
      const send = (text) => controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`));
      send(`${HEAD}<path d="M 80 60`);
      let n = 0;
      const timer = setInterval(() => {
        if (cancelled || n++ > 400) { clearInterval(timer); return; }
        try { send(LOOP); } catch { clearInterval(timer); }
      }, 1);
    },
    cancel() { cancelled = true; },
  }), { status: 200, headers: { "content-type": "text/event-stream" } });
  const finish = '<path d="M 120 300 C 160 330, 220 330, 260 300" stroke="#222"/>\n<text x="20" y="30" font-size="14">Frontal lobe</text>\n</svg>\n```\nThe frontal lobe plans movement.';
  global.fetch = async (url, init) => {
    const href = String(url);
    if (!/api\.sarvam\.ai|api\.mistral\.ai/.test(href)) throw new Error(`unexpected request to ${href}`);
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) return loops();
    return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: finish } }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  t.after(() => {
    cancelled = true;
    global.fetch = realFetch;
    Object.assign(config, saved);
    for (const name of ["sarvam", "mistral"]) {
      const p = providerManager.providers[name];
      if (p) { p.isSuspended = false; p.consecutiveErrors = 0; }
    }
  });

  const written = [];
  const res = { write: (chunk) => written.push(chunk), end: () => {}, writableEnded: false, locals: {} };
  const answered = await orchestrator.processRequest("test_loop", {
    messages: [{ role: "user", content: "Can you draw a brain" }],
    mode: "normal",
    options: { temperature: 0.7, maxTokens: 4000 },
  }, res);
  const events = written.join("").split("\n").filter((l) => l.startsWith("data:"))
    .map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);

  assert.equal(answered, true);
  // What the user sees after the last "clear": the good part, then the rest.
  const lastClear = events.map((e) => e.type).lastIndexOf("clear");
  assert.ok(lastClear >= 0, "the looping text is taken off the screen");
  const shown = events.slice(lastClear + 1).filter((e) => e.type === "content").map((e) => e.data).join("");
  assert.equal(shown, `${HEAD}${finish}`);
  assert.doesNotMatch(shown, /C 300 280/);
  // The next model was given the good part and told what happened.
  const [soFar, ask] = bodies[1].messages.slice(-2);
  assert.equal(soFar.content, HEAD);
  assert.match(ask.content, /started repeating itself/);
});

test("a table cell filled with spaces for ever is cut back to the start of its row", () => {
  const { loopCut } = require("../src/utils/loopGuard");
  const before = "Here is a comparison:\n\n";
  assert.equal(loopCut(`${before}| Feature | ChatGPT${" ".repeat(400)}`), before.length);
  assert.equal(loopCut(`${before}| Feature | ChatGPT${" ".repeat(60)}| VetroAI |`), -1);
});
