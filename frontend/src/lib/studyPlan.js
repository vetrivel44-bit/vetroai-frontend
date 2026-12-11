// Study plans and progress: an exam date and a list of topics become a
// day-by-day plan, and finished quizzes and flashcard reviews become a streak
// and a list of weak topics.
//
// A plan spreads the topics over the days before the exam: one or more
// "learn" days per topic, "review" days in the gaps, and a "mock" test on the
// last day. Each task opens a chat with a ready prompt (taskPrompt), so the
// plan is a guide through the chat, not a separate course.
//
// Everything here is pure; App.jsx keeps the lists (plans, quiz results) on
// the device per user.

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_TOPICS = 60;
export const MAX_QUIZ_RESULTS = 300;
const WEAK_BELOW = 70; // percent

const newId = (prefix, now) => `${prefix}_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/** "2026-12-11" for a time, in the person's own time zone. */
export function dayKey(time = Date.now()) {
  const d = new Date(time);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of a "YYYY-MM-DD" day, or NaN. */
export function dayStart(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
  if (!m) return NaN;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}

/** The day `n` days after `key`. Uses calendar dates, so summer time can't skip a day. */
export function addDays(key, n) {
  const start = dayStart(key);
  const d = new Date(start);
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"). */
export function daysBetween(from, to) {
  return Math.round((dayStart(to) - dayStart(from)) / DAY_MS);
}

/** Topics typed one per line, or separated by commas or semicolons; duplicates dropped. */
export function parseTopics(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || "").split(/[\n,;]+/)) {
    const topic = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim().slice(0, 120);
    const key = topic.toLowerCase();
    if (!topic || seen.has(key)) continue;
    seen.add(key);
    out.push(topic);
  }
  return out.slice(0, MAX_TOPICS);
}

/**
 * A plan from { subject, examDate: "YYYY-MM-DD", topics: [..] }.
 * Throws with a message for the person when it can't be made.
 */
export function buildPlan({ subject, examDate, topics }, now = Date.now()) {
  const name = String(subject || "").trim().slice(0, 80);
  if (!name) throw new Error("Add the subject or exam name.");
  const list = Array.isArray(topics) ? topics.map((t) => String(t).trim()).filter(Boolean).slice(0, MAX_TOPICS) : parseTopics(topics);
  if (!list.length) throw new Error("Add at least one topic.");
  const today = dayKey(now);
  if (Number.isNaN(dayStart(examDate))) throw new Error("Pick the exam date.");
  const days = daysBetween(today, examDate); // study days: today … the day before the exam
  if (days < 1) throw new Error("The exam date has to be after today.");

  const tasks = [];
  const add = (offset, kind, taskTopics) => tasks.push({
    id: `t${tasks.length + 1}`,
    date: addDays(today, offset),
    kind,
    topics: taskTopics,
    done: false,
  });

  // The last study day is a mock test when there are at least two days.
  const mock = days >= 2;
  const learnDays = mock ? days - 1 : days;
  const n = list.length;

  if (n >= learnDays) {
    // More topics than days: several topics a day, spread evenly.
    for (let d = 0; d < learnDays; d++) {
      const slice = list.slice(Math.floor((d * n) / learnDays), Math.floor(((d + 1) * n) / learnDays));
      if (slice.length) add(d, "learn", slice);
    }
  } else {
    // More days than topics: learn days spread out, the gaps become reviews
    // of what has been learnt so far (the newest first).
    const learnAt = new Map();
    for (let i = 0; i < n; i++) learnAt.set(Math.floor((i * learnDays) / n), i);
    const learnt = [];
    for (let d = 0; d < learnDays; d++) {
      if (learnAt.has(d)) {
        const topic = list[learnAt.get(d)];
        add(d, "learn", [topic]);
        learnt.push(topic);
      } else if (learnt.length) {
        add(d, "review", learnt.slice(-3).reverse());
      }
    }
  }
  if (mock) add(days - 1, "mock", list.slice(0, 20));

  return {
    id: newId("plan", now),
    subject: name,
    examDate,
    topics: list,
    createdAt: now,
    updatedAt: now,
    tasks,
  };
}

/** The chat message a task opens with. */
export function taskPrompt(plan, task) {
  const subject = plan?.subject || "my exam";
  const topics = (task?.topics || []).join(", ");
  if (task?.kind === "mock") {
    return `Give me a mock test for my ${subject} exam covering: ${topics}. Make it a 10-question quiz, mixing easy and hard questions.`;
  }
  if (task?.kind === "review") {
    return `Quick revision for my ${subject} exam: ${topics}. Give me the key points of each in a few lines, then a 5-question quiz.`;
  }
  return `Teach me ${topics} for my ${subject} exam. Explain it simply first, then give the exam-ready version, then quiz me with 3 questions.`;
}

/** The plan with one task marked done (or not). */
export function setTaskDone(plan, taskId, done = true, now = Date.now()) {
  return {
    ...plan,
    updatedAt: now,
    tasks: plan.tasks.map((t) => (t.id === taskId ? { ...t, done: Boolean(done), doneAt: done ? now : undefined } : t)),
  };
}

/** { done, total, percent } for a plan. */
export function planProgress(plan) {
  const total = plan?.tasks?.length || 0;
  const done = (plan?.tasks || []).filter((t) => t.done).length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}

/** Tasks to do today: today's, and earlier ones not done yet (oldest first). */
export function tasksForToday(plans, now = Date.now()) {
  const today = dayKey(now);
  const out = [];
  for (const plan of plans || []) {
    if (!plan || daysBetween(today, plan.examDate) < 0) continue; // exam is over
    for (const task of plan.tasks || []) {
      if (task.date === today || (task.date < today && !task.done)) out.push({ plan, task, overdue: task.date < today });
    }
  }
  return out.sort((a, b) => a.task.date.localeCompare(b.task.date) || a.plan.examDate.localeCompare(b.plan.examDate));
}

/** "Photosynthesis quiz" → "Photosynthesis": a quiz's title as a topic. */
export function topicOfQuiz(title) {
  const t = String(title || "")
    .replace(/\b(quick|mini|practice|mock)\b/gi, " ")
    .replace(/\b(quiz|test|mcqs?|questions?)\b/gi, " ")
    .replace(/^[\s:–—-]+|[\s:–—-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return t || "General";
}

/** A finished quiz as a stored result. */
export function quizResult({ title, score, total }, now = Date.now()) {
  const t = Math.max(0, Math.round(Number(total) || 0));
  const s = Math.min(t, Math.max(0, Math.round(Number(score) || 0)));
  return { id: newId("qz", now), title: String(title || "Quiz").slice(0, 120), topic: topicOfQuiz(title), score: s, total: t, at: now };
}

/** Results with `result` added, newest last, capped. */
export function addQuizResult(results, result) {
  return [...(results || []), result].slice(-MAX_QUIZ_RESULTS);
}

/**
 * Topics scoring under 70% on average, weakest first:
 * [{ topic, percent, attempts, last }]. Only the last 3 attempts of a topic
 * count, so getting better shows.
 */
export function weakTopics(results, limit = 5) {
  const byTopic = new Map();
  for (const r of results || []) {
    if (!r?.total) continue;
    const key = String(r.topic || topicOfQuiz(r.title)).toLowerCase();
    const entry = byTopic.get(key) || { topic: r.topic || topicOfQuiz(r.title), runs: [] };
    entry.runs.push(r);
    byTopic.set(key, entry);
  }
  const out = [];
  for (const { topic, runs } of byTopic.values()) {
    const recent = runs.sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-3);
    const score = recent.reduce((sum, r) => sum + r.score, 0);
    const total = recent.reduce((sum, r) => sum + r.total, 0);
    const percent = Math.round((score / total) * 100);
    if (percent < WEAK_BELOW) out.push({ topic, percent, attempts: runs.length, last: recent[recent.length - 1].at || 0 });
  }
  return out.sort((a, b) => a.percent - b.percent || b.last - a.last).slice(0, limit);
}

/** Days with any study: quizzes, flashcard reviews, finished plan tasks. */
export function studyDays({ results = [], cards = [], plans = [] } = {}) {
  const days = new Set();
  for (const r of results) if (r?.at) days.add(dayKey(r.at));
  for (const c of cards) if (c?.lastReviewedAt) days.add(dayKey(c.lastReviewedAt));
  for (const p of plans) for (const t of p?.tasks || []) if (t.done && t.doneAt) days.add(dayKey(t.doneAt));
  return days;
}

/**
 * Days in a row with some study, ending today (or yesterday, so the streak
 * isn't shown as lost before today is over).
 */
export function streak(days, now = Date.now()) {
  const set = days instanceof Set ? days : new Set(days || []);
  let day = dayKey(now);
  if (!set.has(day)) day = addDays(day, -1);
  let count = 0;
  while (set.has(day)) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}

/** The last `n` days, oldest first, each { day, studied }. For a small calendar strip. */
export function recentDays(days, n = 14, now = Date.now()) {
  const set = days instanceof Set ? days : new Set(days || []);
  const today = dayKey(now);
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - (n - 1));
    return { day, studied: set.has(day) };
  });
}
