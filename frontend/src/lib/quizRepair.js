// When a quiz was asked for but the model wrote it out as text (numbered
// questions, a marks table, an answer key) instead of the ```quiz card, the
// server turns that text into the card (POST /quiz-card), with wrong answers
// corrected, and the reply shows the playable quiz instead.

// Text that is a written-out quiz, not a card and not an ordinary answer.
export function looksLikeTextQuiz(content) {
  const s = String(content || "");
  if (/```\s*quiz\b/i.test(s) || s.length < 150) return false;
  const numbered = (s.match(/^\s*(?:\*\*)?(?:Q\s*)?\d{1,3}[.)]\s+\S/gim) || []).length;
  const options = (s.match(/^\s*[(]?[a-dA-D][).]\s+\S/gm) || []).length;
  const key = /\banswer\s*key\b|\banswers?\s*:/i.test(s);
  const blanks = /_{3,}|\(fill in|fill[-\s]in[-\s]the[-\s]blank/i.test(s);
  return numbered >= 3 && (options >= 4 || key || blanks);
}

export async function requestQuizCard(apiBase, { text, brief = "" }, { fetchImpl = globalThis.fetch, signal } = {}) {
  const res = await fetchImpl(`${apiBase}/quiz-card`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: String(text || "").slice(0, 14000), brief: String(brief || "").slice(0, 2500) }),
    signal,
  });
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new Error(body?.message || "Couldn't make the quiz playable.");
  const data = body?.data ?? body ?? {};
  if (!Array.isArray(data.questions) || !data.questions.length) throw new Error("No questions found.");
  return { title: String(data.title || "Quiz"), questions: data.questions };
}

// The reply as the card: one short line, then the quiz block.
export function quizCardReply(quiz) {
  return `Here's your quiz — answer one question at a time, and you'll get your score and the explanations at the end.\n\n\`\`\`quiz\n${JSON.stringify(quiz)}\n\`\`\``;
}
