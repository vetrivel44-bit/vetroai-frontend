import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { OVERVIEW_LANGUAGES, OVERVIEW_LENGTHS, createExchangeLoader, exchangesOf, lineAt, startOf, overviewFileName, requestOverview } from "../src/lib/audioOverview.js";

const backend = createRequire(import.meta.url)("../../backend/src/services/audioOverview.js");
const script = { language: "ta", lines: Array.from({ length: 5 }, (_, i) => ({ host: i % 2 ? "B" : "A", text: `line ${i}` })) };
const streamed = (text) => new Response(new ReadableStream({ start(c) { for (const part of text.match(/[\s\S]{1,17}/g)) c.enqueue(new TextEncoder().encode(part)); c.close(); } }));

test("the app offers exactly the languages and lengths the server has", () => {
  assert.deepEqual(OVERVIEW_LANGUAGES.map((l) => l[0]).sort(), Object.keys(backend.LANGUAGES).sort());
  assert.deepEqual(OVERVIEW_LENGTHS.map((l) => l[0]), Object.keys(backend.LENGTHS));
});

test("the talk arrives after its status lines, however the stream is cut up", async () => {
  const said = [];
  const body = `: ping\n\ndata: ${JSON.stringify({ type: "status", data: "Writing…" })}\n\ndata: ${JSON.stringify({ type: "script", data: { title: "தலைப்பு", lines: [] } })}\n\n`;
  assert.equal((await requestOverview("", {}, { onStatus: (s) => said.push(s), fetchImpl: async () => streamed(body) })).title, "தலைப்பு");
  assert.deepEqual(said, ["Writing…"]);
  await assert.rejects(requestOverview("", {}, { fetchImpl: async () => streamed(`data: ${JSON.stringify({ type: "error", data: "No", code: "USAGE_LIMIT" })}\n\n`) }), { name: "UsageLimitError" });
  await assert.rejects(requestOverview("", {}, { fetchImpl: async () => streamed(": ping\n\n") }), /dropped/);
});

const long = { language: "ta", lines: Array.from({ length: 20 }, (_, i) => ({ host: i % 2 ? "B" : "A", text: `line ${i} `.repeat(8).trim(), said: `<laugh> line ${i}`, mood: "happy" })) };

test("the talk is cut into exchanges that cover every line once, the first one short", () => {
  const cut = exchangesOf(long.lines);
  assert.deepEqual(cut.flatMap(({ from, to }) => long.lines.slice(from, to)), long.lines);
  assert.ok(cut[0].to <= 3 && cut.every((e) => e.to - e.from >= 1 && e.to - e.from <= 6));
  assert.deepEqual(exchangesOf([{ text: "x".repeat(2000) }]), [{ from: 0, to: 1 }], "a very long line still goes");
  assert.deepEqual(exchangesOf([]), []);
});

test("the line being spoken follows how far the exchange has played", () => {
  const lines = [{ text: "a".repeat(86) }, { text: "b".repeat(286) }];
  const e = { from: 0, to: 2 };
  assert.equal(startOf(lines, e, 1), 0.25);
  assert.deepEqual([0, 0.2, 0.26, 1].map((x) => lineAt(lines, e, x)), [0, 0, 1, 1]);
});

test("exchanges are fetched once, in the first one's voices, with moods and laughs, and join into one MP3", async () => {
  const asked = [];
  const loader = createExchangeLoader("", long, { fetchImpl: async (_u, init) => { const b = JSON.parse(init.body); asked.push(b); return new Response(b.turns.map((x) => x.text).join(""), { headers: { "X-Overview-Engine": "gemini" } }); } });
  loader.ahead(0, 3);
  await loader.get(1);
  const whole = await loader.whole();
  assert.equal(await whole.text(), long.lines.map((l) => l.said).join(""));
  assert.equal(asked.length, loader.exchanges.length);
  assert.deepEqual(asked[0].turns[0], { host: "A", text: "<laugh> line 0", mood: "happy" });
  assert.equal(asked[0].engine, "");
  assert.ok(asked.slice(1).every((a) => a.engine === "gemini"));
  assert.equal(loader.exchangeOf(19), loader.exchanges.length - 1);
});

test("an exchange that failed can be asked for again", async () => {
  let calls = 0;
  const loader = createExchangeLoader("", script, { fetchImpl: async () => { if (++calls === 1) return new Response(JSON.stringify({ message: "busy" }), { status: 503 }); return new Response("ok"); } });
  await assert.rejects(loader.get(0), /busy/);
  assert.equal(await (await loader.get(0)).text(), "ok");
});

test("the file is named for the talk, in any language", () => {
  assert.equal(overviewFileName("Photosynthesis: how leaves eat light!"), "photosynthesis-how-leaves-eat-light.mp3");
  assert.equal(overviewFileName("ஒளிச்சேர்க்கை பற்றி"), "ஒளிச்சேர்க்கை-பற்றி.mp3");
  assert.equal(overviewFileName("!!"), "audio-overview.mp3");
});
