import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays, addQuizResult, buildPlan, dayKey, daysBetween, masteryLevel, nextSession, parseTopics, planProgress, quizResult,
  recentDays, sessionPrompt, setTaskDone, streak, studyDays, taskPrompt, tasksForToday, topicMastery, topicOfQuiz, weakTopics,
} from "../src/lib/studyPlan.js";

// Local noon, so the day doesn't depend on the test machine's time zone.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 12, 11);

test("days count by calendar date", () => {
  assert.equal(dayKey(NOW), "2026-12-11");
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(daysBetween("2026-12-11", "2026-12-21"), 10);
});

test("topics: lines, commas, bullets, duplicates dropped", () => {
  assert.deepEqual(parseTopics("1. Cells\n- Photosynthesis, respiration; cells\n\n• Genetics"), ["Cells", "Photosynthesis", "respiration", "Genetics"]);
});

test("more days than topics: learn days spread out, reviews in the gaps, mock test last", () => {
  const plan = buildPlan({ subject: "Biology", examDate: "2026-12-21", topics: "Cells\nGenetics\nEcology" }, NOW);
  assert.equal(plan.tasks[0].date, "2026-12-11");
  assert.equal(plan.tasks.at(-1).kind, "mock");
  assert.equal(plan.tasks.at(-1).date, "2026-12-20"); // the day before the exam
  const learnt = plan.tasks.filter((t) => t.kind === "learn").flatMap((t) => t.topics);
  assert.deepEqual(learnt, ["Cells", "Genetics", "Ecology"]);
  assert.ok(plan.tasks.some((t) => t.kind === "review"));
  // One task a day, no day twice.
  assert.equal(new Set(plan.tasks.map((t) => t.date)).size, plan.tasks.length);
  // A review only covers topics already learnt.
  for (const t of plan.tasks.filter((x) => x.kind === "review")) {
    const before = plan.tasks.filter((x) => x.kind === "learn" && x.date < t.date).flatMap((x) => x.topics);
    for (const topic of t.topics) assert.ok(before.includes(topic), `${topic} reviewed before it was learnt`);
  }
});

test("more topics than days: every topic is covered, several a day", () => {
  const topics = Array.from({ length: 10 }, (_, i) => `Topic ${i + 1}`);
  const plan = buildPlan({ subject: "History", examDate: "2026-12-15", topics }, NOW);
  const learnt = plan.tasks.filter((t) => t.kind === "learn").flatMap((t) => t.topics);
  assert.deepEqual(learnt, topics);
  assert.equal(plan.tasks.filter((t) => t.kind === "learn").length, 3); // 4 study days, the last is the mock
});

test("exam tomorrow: one day, no separate mock", () => {
  const plan = buildPlan({ subject: "Maths", examDate: "2026-12-12", topics: ["Algebra", "Geometry"] }, NOW);
  assert.equal(plan.tasks.length, 1);
  assert.deepEqual(plan.tasks[0].topics, ["Algebra", "Geometry"]);
});

test("a plan that can't be made says why", () => {
  assert.throws(() => buildPlan({ subject: "", examDate: "2026-12-20", topics: "a" }, NOW), /subject/);
  assert.throws(() => buildPlan({ subject: "X", examDate: "2026-12-20", topics: "" }, NOW), /topic/);
  assert.throws(() => buildPlan({ subject: "X", examDate: "2026-12-11", topics: "a" }, NOW), /after today/);
  assert.throws(() => buildPlan({ subject: "X", examDate: "soon", topics: "a" }, NOW), /exam date/);
});

test("today's tasks include ones missed earlier, and a done task leaves", () => {
  let plan = buildPlan({ subject: "Biology", examDate: "2026-12-21", topics: "Cells\nGenetics\nEcology" }, NOW);
  const later = at(2026, 12, 13);
  const today = tasksForToday([plan], later);
  assert.equal(today[0].task.date, "2026-12-11");
  assert.equal(today[0].overdue, true);
  assert.ok(today.some((x) => x.task.date === "2026-12-13"));
  plan = setTaskDone(plan, today[0].task.id, true, later);
  assert.ok(!tasksForToday([plan], later).some((x) => x.task.id === today[0].task.id));
  assert.equal(planProgress(plan).done, 1);
  // After the exam the plan has nothing to do.
  assert.deepEqual(tasksForToday([plan], at(2026, 12, 23)), []);
});

test("task prompts name the subject and topics", () => {
  const plan = { subject: "Physics" };
  assert.match(taskPrompt(plan, { kind: "learn", topics: ["Optics"] }), /Teach me Optics for my Physics exam.*quiz me/);
  assert.match(taskPrompt(plan, { kind: "mock", topics: ["Optics", "Waves"] }), /mock test.*Optics, Waves/);
});

test("quiz titles become topics", () => {
  assert.equal(topicOfQuiz("Photosynthesis Quiz"), "Photosynthesis");
  assert.equal(topicOfQuiz("Quiz: World War II"), "World War II");
  assert.equal(topicOfQuiz("Quiz"), "General");
});

test("weak topics: under 70% over the last three tries, weakest first", () => {
  let results = [];
  const add = (title, score, total, t) => { results = addQuizResult(results, quizResult({ title, score, total }, t)); };
  add("Cells quiz", 2, 5, at(2026, 12, 1));
  add("Genetics quiz", 1, 5, at(2026, 12, 2));
  add("Ecology quiz", 5, 5, at(2026, 12, 3));
  assert.deepEqual(weakTopics(results).map((w) => w.topic), ["Genetics", "Cells"]);
  // Getting better takes a topic off the list.
  add("Cells quiz", 5, 5, at(2026, 12, 4));
  add("Cells quiz", 5, 5, at(2026, 12, 5));
  add("Cells quiz", 5, 5, at(2026, 12, 6));
  assert.deepEqual(weakTopics(results).map((w) => w.topic), ["Genetics"]);
});

test("streak counts days in a row, and survives until today ends", () => {
  const days = studyDays({
    results: [quizResult({ title: "a", score: 1, total: 1 }, at(2026, 12, 9))],
    cards: [{ lastReviewedAt: at(2026, 12, 10) }],
    plans: [{ tasks: [{ done: true, doneAt: at(2026, 12, 8) }] }],
  });
  assert.equal(streak(days, NOW), 3); // 8, 9, 10; today not studied yet
  days.add("2026-12-11");
  assert.equal(streak(days, NOW), 4);
  assert.equal(streak(new Set(["2026-12-05"]), NOW), 0);
  const strip = recentDays(days, 7, NOW);
  assert.equal(strip.length, 7);
  assert.equal(strip.at(-1).day, "2026-12-11");
  assert.equal(strip.filter((d) => d.studied).length, 4);
});

test("a session is recall, an exam answer, traps, a sheet or a mock — not one generic lesson", () => {
  const recall = sessionPrompt({ subject: "Biology", topics: ["Cells"], mode: "recall" });
  const exam = sessionPrompt({ subject: "Biology", topics: ["Cells"], mode: "exam" });
  assert.match(recall, /from memory|Do not explain first/);
  assert.match(exam, /mark scheme/);
  assert.match(sessionPrompt({ subject: "Biology", topics: ["Cells"], mode: "traps" }), /lose marks/);
  assert.match(sessionPrompt({ subject: "Biology", topics: ["Cells"], mode: "sheet" }), /One-page/);
  assert.match(sessionPrompt({ subject: "Biology", topics: ["Cells"], mode: "mock" }), /score out of 8/);
  assert.notEqual(recall, exam);
});

test("an exam within three days is a cram mock, otherwise the missed task comes first", () => {
  const soon = buildPlan({ subject: "Biology", examDate: "2026-12-13", topics: "Cells\nGenetics" }, NOW);
  const cram = nextSession({ plans: [soon], results: [], now: NOW });
  assert.equal(cram.urgent, true);
  assert.equal(cram.mode, "mock");
  assert.match(cram.title, /cram/);

  const later = buildPlan({ subject: "Biology", examDate: "2026-12-21", topics: "Cells\nGenetics\nEcology" }, NOW);
  const missed = nextSession({ plans: [later], results: [], now: at(2026, 12, 13) });
  assert.equal(missed.urgent, true);
  assert.match(missed.reason, /Missed/);
  assert.equal(missed.topics[0], "Cells");
});

test("mastery puts the weak topic first and names the level", () => {
  let results = [];
  const add = (title, score, total, t) => { results = addQuizResult(results, quizResult({ title, score, total }, t)); };
  add("Cells quiz", 1, 5, at(2026, 12, 2));
  add("Genetics quiz", 5, 5, at(2026, 12, 3));
  const board = topicMastery(results);
  assert.deepEqual(board.map((t) => t.topic), ["Cells", "Genetics"]);
  assert.equal(board[0].level, "shaky");
  assert.equal(masteryLevel(90).id, "solid");
  assert.equal(board[1].label, "Solid");
});
