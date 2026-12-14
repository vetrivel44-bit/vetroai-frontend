"use strict";

// A quiz the chat model wrote out as text (numbered questions, a marks table,
// an answer key at the end) instead of the ```quiz card the app plays: it is
// turned into the card's JSON here, with any wrong answer corrected, so the
// person still gets a quiz they can take (frontend: lib/quizRepair.js).

const MAX_SOURCE_CHARS = 14000;

function buildPrompt({ text, brief = "" }) {
  const system = [
    "You turn a quiz written out as text into the JSON an app plays as an interactive quiz.",
    "Rules:",
    "- Keep every question, in order, with its marks. Use the answer key in the text, but check every answer against standard textbooks and correct any that is wrong.",
    "- Multiple choice: {\"question\":\"...\",\"options\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"B\",\"marks\":2,\"explanation\":\"...\",\"remember\":\"...\"}; \"answer\" is the letter of the one correct option.",
    "- Fill in the blank: {\"type\":\"blank\",\"question\":\"... ____ ...\",\"answer\":\"...\",\"accept\":[\"...\"],\"marks\":3,\"explanation\":\"...\",\"remember\":\"...\"}. The question shows ____ where the answer goes and must not contain or give away the answer: if the text wrote the answer into the sentence, rewrite the sentence with ____ in its place. \"answer\" is 1-3 words spelt exactly right; \"accept\" only other standard spellings, or left out.",
    "- \"explanation\": one short simple sentence on why the answer is right. \"remember\": for an answer that is hard to remember or spell, one short real mnemonic or spelling trick (never one with a wrong fact); otherwise leave it out.",
    "- Spelling must be perfect, as in standard textbooks.",
    "Reply with only JSON: {\"title\":\"...\",\"questions\":[...]}",
  ].join("\n");
  const user = `${brief ? `What was asked for: ${String(brief).slice(0, 2500)}\n\n` : ""}The quiz as text:\n${String(text).slice(0, MAX_SOURCE_CHARS)}`;
  return { system, user };
}

/** The JSON object in a model reply, even inside a ```json fence or after a sentence. */
function jsonIn(raw) {
  const text = String(raw || "").replace(/```(?:json|quiz)?/gi, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

// Only questions the app can play: a question, and either 2+ options with a
// valid answer, or a typed answer.
function usable(q) {
  if (!q || typeof q.question !== "string" || !q.question.trim()) return false;
  if (q.type === "blank" || !Array.isArray(q.options) || !q.options.length) {
    return typeof q.answer === "string" && q.answer.trim().length > 0;
  }
  return q.options.length >= 2 && q.answer != null && String(q.answer).trim() !== "";
}

function parseQuizCard(raw) {
  const data = jsonIn(raw);
  const list = Array.isArray(data?.questions) ? data.questions : Array.isArray(data) ? data : [];
  const questions = list.filter(usable);
  return { title: String(data?.title || "Quiz").trim().slice(0, 120), questions };
}

async function textToQuizCard({ text, brief, callModel }) {
  const { system, user } = buildPrompt({ text, brief });
  const raw = await callModel({ system, user, maxTokens: 9000, temperature: 0.2 });
  return parseQuizCard(raw);
}

module.exports = { buildPrompt, parseQuizCard, textToQuizCard };
