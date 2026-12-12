// "Make a quiz from these photos": before the quiz is made, the app asks how
// hard it should be and how many marks it is out of (QuizSetupSheet), unless
// the message already says both. The answers are added to the message, so
// every model makes the quiz the person asked for.

export const DIFFICULTIES = [
  { id: "easy", label: "Easy", hint: "Basic recall" },
  { id: "medium", label: "Medium", hint: "Understanding" },
  { id: "hard", label: "Hard", hint: "Tricky, exam level" },
  { id: "mixed", label: "Mixed", hint: "Easy to hard" },
];

export const MARK_CHOICES = [5, 10, 20, 25, 50, 100];
export const MAX_MARKS = 100;
// At most this many questions; bigger totals give each question more marks.
const MAX_QUESTIONS = 20;

const QUIZ_WORDS = /\b(quiz(?:zes)?|mcqs?|multiple[-\s]choice|test me|test paper|question paper|practice (?:questions|test)|mock test)\b/i;

// The message asks for a quiz (by word, or with the Quiz Me plugin).
export function wantsQuiz(text, plugins = []) {
  return plugins.includes("quiz-master") || QUIZ_WORDS.test(String(text || ""));
}

const SAYS_DIFFICULTY = /\b(easy|easier|simple|basic|medium|moderate|hard|harder|tough|tougher|difficult|challenging|advanced|mixed)\b|\bdifficulty\b/i;
const SAYS_MARKS = /\b\d{1,3}\s*(?:-\s*)?(?:marks?|points?|questions?|qs?|mcqs?)\b|\b(?:out of|total(?: of)?)\s*\d{1,3}\b/i;

// The message already says how hard and how many marks: nothing to ask.
export function hasQuizSettings(text) {
  const s = String(text || "");
  return SAYS_DIFFICULTY.test(s) && SAYS_MARKS.test(s);
}

// Ask only when there's an attachment to build the quiz from, it's a quiz
// request, and the person hasn't said both already.
export function shouldAskQuizSettings({ text, plugins = [], fileCount = 0 }) {
  return fileCount > 0 && wantsQuiz(text, plugins) && !hasQuizSettings(text);
}

// How the marks are split: equal marks per question, at most MAX_QUESTIONS
// questions, and one smaller last question when it doesn't divide evenly.
export function marksPlan(marks) {
  const total = Math.max(1, Math.min(MAX_MARKS, Math.round(Number(marks) || 0)));
  const each = Math.ceil(total / MAX_QUESTIONS);
  const full = Math.floor(total / each);
  const rest = total - full * each;
  return { total, each, full, rest, questions: full + (rest ? 1 : 0) };
}

// What the quiz must cover: every photo/file and everything in them.
export function coverageText(photoCount = 0, questions = 0) {
  const n = Math.max(0, Math.round(Number(photoCount) || 0));
  const spread = n > 1
    ? `There are ${n} attached photos/files: read every one of them, and spread the questions over all ${n} in order, at least one from each${questions && questions < n ? " (put two photos' points in one question where needed)" : ""}. `
    : "";
  return `${spread}Cover each and everything in them: every topic, heading, definition, key fact, number, date, formula, diagram and example shown. Don't miss any part, don't repeat a point while another part is still untested, and never ask about something they don't show.`;
}

export function quizSettingsText({ difficulty, marks, photoCount = 0 }) {
  const level = DIFFICULTIES.find((d) => d.id === difficulty) || DIFFICULTIES[1];
  const plan = marksPlan(marks);
  const split = plan.rest
    ? `${plan.full} questions worth ${plan.each} marks each and 1 last question worth ${plan.rest} mark${plan.rest === 1 ? "" : "s"}`
    : `${plan.full} question${plan.full === 1 ? "" : "s"} worth ${plan.each} mark${plan.each === 1 ? "" : "s"} each`;
  const how = {
    easy: "easy: direct recall of what is shown",
    medium: "medium: understanding, not just recall",
    hard: "hard: exam level, application and close distractors",
    mixed: "mixed: start easy and get harder",
  }[level.id];
  return `Quiz settings: difficulty ${level.label} (${how}); total ${plan.total} marks = ${split}. `
    + `Make exactly ${plan.questions} questions, based only on what is in the attached photos/files. ${coverageText(photoCount, plan.questions)} `
    + "Reply with one short line, then one ```quiz block of strict JSON (the app plays and scores it; never show the questions or answers outside it): "
    + '{"title":"...","questions":[{"question":"...","options":["...","...","...","..."],"answer":"B","marks":2,"explanation":"...","example":"..."}]} '
    + '— exactly 4 options, "answer" is the letter of the correct one (vary it), "marks" is that question\'s marks, "explanation" says simply why it is right.';
}
