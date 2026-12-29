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

// How a study session is actually run. The old "Start" button only asked the
// chat to teach the topic, which is why a plan felt like a to-do list.
export const SESSION_MODES = [
  { id: "recall", label: "Recall", hint: "Answer from memory before any notes." },
  { id: "exam", label: "Exam", hint: "Marked the way the paper marks it." },
  { id: "traps", label: "Traps", hint: "The mistakes that lose the marks." },
  { id: "sheet", label: "Sheet", hint: "One page, only what is worth marks." },
  { id: "mock", label: "Mock", hint: "Timed questions, then only what to redo." },
];

/** The chat message for one way of studying a topic. */
export function sessionPrompt({ subject = "this subject", topics = [], mode = "recall" } = {}) {
  const name = String(subject || "this subject").trim() || "this subject";
  const list = (Array.isArray(topics) ? topics : [topics]).map((t) => String(t || "").trim()).filter(Boolean);
  const what = list.join(", ") || name;
  const prompts = {
    recall: `Active recall for ${name}: ${what}. Do not explain first. Ask me 6 questions, one at a time, and wait for my answer. After each, say only right, partial or wrong, then the missing point in one sentence. Give the full notes only after all 6.`,
    exam: `Exam practice for ${name}: ${what}. Ask one question the way the paper asks it. After I answer, mark it on a mark scheme: the points that score, what I missed, and a model answer at full-mark length. Then the next. 4 questions.`,
    traps: `Trap drill for ${name}: ${what}. Give the 5 mistakes that lose marks. For each: the trap, the answer people write, the right one, and a 10-second way to remember the difference. Then ask one question that uses the trap.`,
    sheet: `One-page revision sheet for ${name} covering ${what}. Only what is worth marks: definitions, the rules or formulas, the exceptions, and five lines called "if you remember nothing else". No filler.`,
    mock: `Timed mock for ${name} covering ${what}. 8 questions, say how many minutes it should take, and mix easy and hard. When I finish or say I am done, mark every question, give the score out of 8, and list only the topics to redo.`,
  };
  return prompts[mode] || prompts.recall;
}

const MASTERY = [
  { id: "shaky", below: 50, label: "Shaky" },
  { id: "learning", below: 70, label: "Learning" },
  { id: "steady", below: 85, label: "Steady" },
  { id: "solid", below: 101, label: "Solid" },
];

/** "Shaky" … "Solid" from a percent. */
export function masteryLevel(percent) {
  return MASTERY.find((level) => percent < level.below) || MASTERY[MASTERY.length - 1];
}

/**
 * Every quizzed topic, weakest first. The last 3 tries count, same as weak topics,
 * so a topic you have fixed is not stuck at the bottom.
 * [{ topic, percent, attempts, level, label }]
 */
export function topicMastery(results, limit = 8) {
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
    const level = masteryLevel(percent);
    out.push({ topic, percent, attempts: runs.length, level: level.id, label: level.label });
  }
  return out.sort((a, b) => a.percent - b.percent || b.attempts - a.attempts).slice(0, limit);
}

/**
 * The one session worth doing now. An exam within 3 days becomes a cram mock.
 * Otherwise an overdue task, then today's task, then the weakest topic.
 * Null when there is nothing to go on.
 */
export function nextSession({ plans = [], results = [], now = Date.now() } = {}) {
  const today = dayKey(now);
  const active = (plans || []).filter((plan) => plan && daysBetween(today, plan.examDate) >= 0);
  const soonest = [...active].sort((a, b) => a.examDate.localeCompare(b.examDate))[0];
  const examIn = soonest ? daysBetween(today, soonest.examDate) : null;
  const weak = weakTopics(results, 3);

  if (soonest && examIn !== null && examIn <= 3) {
    const topics = [...new Set([...weak.map((w) => w.topic), ...soonest.topics])].slice(0, 8);
    const when = examIn === 0 ? "The exam is today." : examIn === 1 ? "The exam is tomorrow." : `${examIn} days left.`;
    return {
      urgent: true,
      mode: "mock",
      subject: soonest.subject,
      title: `${soonest.subject} cram`,
      reason: `${when} A short mock of the weak spots, then only what you miss.`,
      topics,
      prompt: sessionPrompt({ subject: soonest.subject, topics, mode: "mock" }),
    };
  }

  const todo = tasksForToday(active, now);
  const item = todo.find((row) => row.overdue) || todo[0];
  if (item) {
    const mode = item.task.kind === "mock" ? "mock" : item.task.kind === "review" ? "exam" : "recall";
    return {
      urgent: Boolean(item.overdue),
      mode,
      subject: item.plan.subject,
      title: item.task.topics.join(", "),
      reason: item.overdue
        ? `Missed on ${item.task.date}. Recall it before starting anything new.`
        : `Today's ${item.task.kind} for ${item.plan.subject}.`,
      topics: item.task.topics,
      prompt: sessionPrompt({ subject: item.plan.subject, topics: item.task.topics, mode }),
      planId: item.plan.id,
      taskId: item.task.id,
    };
  }

  if (weak[0]) {
    return {
      urgent: true,
      mode: "traps",
      subject: weak[0].topic,
      title: weak[0].topic,
      reason: `${weak[0].percent}% over the last tries. Drill the traps, not the notes you already know.`,
      topics: [weak[0].topic],
      prompt: sessionPrompt({ subject: weak[0].topic, topics: [weak[0].topic], mode: "traps" }),
    };
  }
  return null;
}
