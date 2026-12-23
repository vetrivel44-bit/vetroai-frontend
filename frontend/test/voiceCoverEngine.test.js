import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWorker, coverOnWorker, coverTime, workerProblem } from "../src/lib/voiceCoverEngine.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const file = (name) => new File(["x"], name);

test("the reason Voice Cover can't be used is said in plain words", async () => {
  assert.match(workerProblem(0), /can't be reached/);
  assert.match(workerProblem(404, "modal-http: app not found"), /isn't running right now/);
  assert.match(workerProblem(500, "workspace billing cycle spend limit reached"), /free time .* used up/);
  assert.equal(workerProblem(429, "Today's limit of 10 covers is used up."), "Today's limit of 10 covers is used up.");
  assert.deepEqual(await checkWorker({ fetchImpl: async () => { throw new TypeError("Failed to fetch"); } }), { ok: false, reason: workerProblem(0) });
  assert.equal((await checkWorker({ fetchImpl: async () => new Response("not found", { status: 404 }) })).reason, workerProblem(404));
  assert.equal((await checkWorker({ fetchImpl: async () => json({ ok: true, leftToday: 0 }) })).ok, false);
  assert.deepEqual(await checkWorker({ fetchImpl: async () => json({ ok: true, device: "cpu", maxSeconds: 60, leftToday: 7 }) }), { ok: true, device: "cpu", maxSeconds: 60, leftToday: 7 });
});

test("the cover is sent, waited for through a dropped connection, and returned", async () => {
  const calls = [];
  const stages = [];
  const replies = [json({ job: "fc-1" }, 202), json({ status: "running" }, 202), new TypeError("dropped"), json({ status: "running" }, 202), new Response("MP3 bytes")];
  const blob = await coverOnWorker({
    clip: file("a.wav"), reference: file("me.wav"), format: "mp3", pollMs: 1, onStage: (s) => stages.push(s),
    fetchImpl: async (url, init) => { calls.push([url.replace(/^https:\/\/[^/]+/, ""), init?.method || "GET"]); const r = replies.shift(); if (r instanceof Error) throw r; return r; },
  });
  assert.equal(await blob.text(), "MP3 bytes");
  assert.deepEqual(calls[0], ["/cover", "POST"]);
  assert.deepEqual(calls.at(-1), ["/cover/fc-1", "GET"]);
  assert.deepEqual([stages[0], stages.at(-1)], ["Uploading", "Mixing"]);
});

test("a cover that fails says why, and cancelling stops the wait", async () => {
  const run = (replies, signal) => coverOnWorker({ clip: file("a.wav"), reference: file("me.wav"), format: "mp3", pollMs: 1, signal, fetchImpl: async () => replies.shift() || json({ status: "running" }, 202) });
  await assert.rejects(run([json({ detail: "Today's limit is used up." }, 429)]), /Today's limit is used up/);
  await assert.rejects(run([json({ job: "fc-1" }), json({ message: "Voice cover failed: no voice found" }, 500)]), /no voice found/);
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 20);
  await assert.rejects(run([json({ job: "fc-1" })], stop.signal), { name: "AbortError" });
});

test("a cover on an ordinary computer is said to take minutes", () => {
  assert.match(coverTime(30, "cpu"), /^about \d+ to \d+ minutes$/);
  assert.match(coverTime(30, "gpu"), /minute or two/);
});
