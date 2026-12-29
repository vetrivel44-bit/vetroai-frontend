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

export const QUESTION_TYPES = [
  { id: "both", label: "Both", hint: "MCQ + blanks" },
  { id: "mcq", label: "MCQ", hint: "Pick one of four" },
  { id: "blank", label: "Blanks", hint: "Exact spelling" },
];

// The type the message asks for, if it says.
export function askedType(text) {
  const s = String(text || "");
  const blanks = /\bfill(?:[-\s]+in)?(?:[-\s]+the)?[-\s]+blanks?\b|\bblanks\b|\bspellings?\b/i.test(s);
  const mcq = /\bmcqs?\b|\bmultiple[-\s]choice\b|\boptions\b/i.test(s);
  if (blanks && mcq) return "both";
  if (blanks) return "blank";
  if (mcq) return "mcq";
  return null;
}

// Room for the longest quiz (20 questions with explanations) to finish.
export const QUIZ_MAX_TOKENS = 16000;

export const MARK_CHOICES = [5, 10, 20, 25, 50, 100];
export const MAX_MARKS = 100;
// At most this many questions; bigger totals give each question more marks.
const MAX_QUESTIONS = 20;

const QUIZ_WORDS = /\b(quiz(?:zes)?|mcqs?|multiple[-\s]choice|test me|test paper|question paper|practice (?:questions|test)|mock test|fill(?:[-\s]+in)?(?:[-\s]+the)?[-\s]+blanks?)\b/i;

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

// The quiz has to come as the ```quiz card the app plays: a model once wrote
// it out as text with a marks table and an answer key at the end.
export const CARD_RULE = "Your whole reply is one short encouraging line and then one ```quiz block of strict JSON; the app shows the questions one at a time and scores them itself. Never write the questions, options, a marks table or an answer key as text, a list or a table, before or after the block.";

// Every answer must be right: a wrong key teaches the wrong fact.
export const ACCURACY_RULE = "Every answer must be correct by standard textbooks: check each one before writing it, and leave out any question you are not sure of. Every question must be different: never repeat a question, even reworded. A blank's sentence must not contain or give away its own answer, and a multiple-choice question has exactly one correct option.";

// Spelling has to be perfect: medical students lose marks for it.
export const SPELLING_RULE = "Spelling must be perfect: spell every term exactly as standard textbooks do (for medicine: Gray's Anatomy, Guyton, Robbins, KD Tripathi) and as the photos show; check each word before writing it. If a photo itself has a spelling mistake, use the correct spelling.";

// Shown with each wrong answer at the end, so a hard word or fact sticks.
export const REMEMBER_RULE = 'Every question whose answer is hard to remember or spell (a medical term, name, nerve, muscle, drug, dose, value, list or sequence) gets "remember": one short, easy way to never forget it — a well-known mnemonic (e.g. "C3, 4, 5 keeps the diaphragm alive"), a word-root or spelling trick (e.g. "PHRENic: phren = diaphragm, starts with PH"), a vivid picture or a rhyme. Only real, standard mnemonics, never one with a wrong fact; one sentence.';

const MCQ_FORMAT = '{"question":"...","options":["...","...","...","..."],"answer":"B","marks":1,"explanation":"...","remember":"..."}';
const BLANK_FORMAT = '{"type":"blank","question":"The ____ nerve supplies the diaphragm.","answer":"phrenic","accept":["phrenic nerve"],"marks":1,"explanation":"...","remember":"C3, 4, 5 keeps the diaphragm alive"}';

function formatText(type, questions) {
  const kinds = {
    mcq: `Every question is multiple choice: ${MCQ_FORMAT} with exactly 4 options and "answer" the letter of the correct one (vary it).`,
    blank: `Every question is fill in the blank: ${BLANK_FORMAT}. The question is a sentence from the material with ____ where one key term goes (1-3 words: a name, structure, drug, value or term, never an obvious word); "answer" is that term spelt exactly right; "accept" lists only other standard spellings or forms (e.g. "haemoglobin" for "hemoglobin"), or is left out. The person types the answer and is marked on spelling, so there must be only one correct term.`,
    both: `Mix the two kinds about half and half. Multiple choice: ${MCQ_FORMAT} with exactly 4 options and "answer" the letter of the correct one (vary it). Fill in the blank: ${BLANK_FORMAT}: a sentence from the material with ____ where one key term goes (1-3 words, never an obvious word), "answer" that term spelt exactly right, "accept" only other standard spellings (or left out); the person types it and is marked on spelling.`,
  }[type] || "";
  // A long quiz has to finish: short explanations, no examples.
  const brief = questions > 10
    ? '"explanation": one short simple sentence on why. Leave out "example" so the whole quiz fits.'
    : '"explanation": why it is right, in simple words; "example" (optional): an everyday example that makes it click.';
  return `${kinds} ${brief} ${REMEMBER_RULE}`;
}

export function quizSettingsText({ difficulty, marks, type = "both", photoCount = 0 }) {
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
    + (photoCount > 0
      ? `Make exactly ${plan.questions} questions, based only on what is in the attached photos/files. ${coverageText(photoCount, plan.questions)} `
      : `Make exactly ${plan.questions} questions on the topic asked (or what was just discussed), covering its most important, exam-relevant points without repeating one. `)
    + `${ACCURACY_RULE} ${SPELLING_RULE} ${CARD_RULE} `
    + `{"title":"...","questions":[...]}, where each question gives its marks in "marks". ${formatText(type, plan.questions)}`;
}

// The settings typed in a message ("hard quiz, 25 marks, fill in the
// blanks"), with defaults for what it doesn't say.
export function typedSettings(text) {
  const s = String(text || "");
  const level = /\b(hard|harder|tough|tougher|difficult|challenging|advanced|exam)\b/i.test(s) ? "hard"
    : /\b(easy|easier|simple|basic)\b/i.test(s) ? "easy"
      : /\bmixed\b/i.test(s) ? "mixed" : "medium";
  const number = Number((s.match(/\b(\d{1,3})\s*(?:-\s*)?(?:marks?|points?|questions?|qs?|mcqs?)\b/i)
    || s.match(/\b(?:out of|total(?: of)?)\s*(\d{1,3})\b/i) || [])[1]) || 0;
  return { difficulty: level, marks: Math.min(MAX_MARKS, number || 10), type: askedType(s) || "both" };
}

// A quiz asked for without the panel (settings typed, or no photos): the
// model still gets the settings, the exact card format and every rule.
export function typedQuizBrief(text, photoCount = 0) {
  return quizSettingsText({ ...typedSettings(text), photoCount });
}

// A message that asks for a quiz to be made now, not one that only
// mentions the word ("what is a quiz bowl?").
const MAKE_WORDS = /\b(make|create|generate|give|prepare|set|write|build|conduct|take|start|another|new)\b|\b(quiz|test) me\b|\bi want (a|an|some)\b/i;
// Written output, not a quiz card: an answer key, solutions or a marking
// scheme, or a layout spelled out (headings, a table, a numbered list). The
// card's rules forbid writing an answer key as text, so "give the answer key
// for this question paper, with a table" could never be honoured.
const WRITTEN_OUTPUT = /\b(answer[-\s]?keys?|answers?\s+(?:to|for|of)|solutions?|solve[ds]?|marking\s+scheme|model\s+answers?|explain\s+(?:the\s+)?answers?|as\s+(?:plain\s+)?text|in\s+(?:a\s+)?table|table\s+format|headings?|sections?|numbered\s+list|bullet(?:s|\s+points?)?|pdf|docx?|word\s+(?:file|document)|printable)\b|#{2,}/i;
export function wantsWrittenOutput(text) {
  return WRITTEN_OUTPUT.test(String(text || ""));
}

export function asksForQuiz(text, plugins = []) {
  const s = String(text || "").trim();
  if (plugins.includes("quiz-master")) return true;
  if (!wantsQuiz(s)) return false;
  if (wantsWrittenOutput(s)) return false;
  return MAKE_WORDS.test(s) || /^\s*(quiz|mcqs?|fill)/i.test(s) || /\b\d{1,3}\s*(marks?|questions?|mcqs?)\b/i.test(s);
}
