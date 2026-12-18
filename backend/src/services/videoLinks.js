"use strict";
// "Give me a YouTube video link to learn this in Tamil", with or without an
// attached picture. The message is a request for real links, so the app
// searches for them (even when a file is attached) and the answer is held to
// the links found, the way Gemini answers it.

const { config } = require("../config/env");
const logger = require("../utils/logger");

const VIDEO_WORD = /\b(?:yt|youtube|you\s*tube|videos?|vids?|tutorials?|lectures?|playlist)\b|வீடியோ|யூடியூப்/i;
const LINK_WORD = /\b(?:links?|urls?|suggest|recommend|share|give|send|find|show|where|watch|learn)\b|லிங்க்|இணைப்பு/i;

const LANGUAGES = [
  ["tamil", /\btamil\b|தமிழ்/i], ["hindi", /\bhindi\b|हिन्दी/i], ["telugu", /\btelugu\b|తెలుగు/i],
  ["malayalam", /\bmalayalam\b|മലയാളം/i], ["kannada", /\bkannada\b|ಕನ್ನಡ/i], ["bengali", /\bbengali\b|\bbangla\b/i],
  ["marathi", /\bmarathi\b/i], ["english", /\benglish\b/i],
];

/** The message asks for a video (YouTube) to watch or learn from. */
function asksForVideoLinks(text) {
  const q = String(text || "");
  if (!q.trim()) return false;
  return VIDEO_WORD.test(q) && LINK_WORD.test(q);
}

function languageOf(text) {
  const hit = LANGUAGES.find(([, rx]) => rx.test(String(text || "")));
  return hit ? hit[0] : "";
}

/** The query searched: the topic, the language asked for, and "youtube". */
function videoSearchQuery(topic, message) {
  const lang = languageOf(message);
  const base = String(topic || "").replace(/\s+/g, " ").trim().slice(0, 120);
  return [base, lang, "youtube video tutorial"].filter(Boolean).join(" ");
}

/** What an attached picture is about, in a few words (Gemini reads it). "" if it can't. */
async function imageTopic(images, message, { signal } = {}) {
  const parts = (images || []).filter((i) => i?.data && i?.mimeType).slice(0, 3)
    .map((i) => ({ inline_data: { mime_type: i.mimeType, data: i.data } }));
  if (!parts.length || !config.geminiApiKey) return "";
  const ask = `Name the subject of this picture as a short YouTube search phrase (under 12 words, in English: the exam/subject/topic, e.g. "TNPSC Group 4 general knowledge questions"). The user says: "${String(message || "").slice(0, 300)}". Reply with the phrase only.`;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent?key=${config.geminiApiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: ask }, ...parts] }], generationConfig: { maxOutputTokens: 200, temperature: 0.2 } }),
      signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(20000)]),
    });
    if (!res.ok) return "";
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
    return text.replace(/^["'\s]+|["'\s.]+$/g, "").split("\n")[0].slice(0, 120);
  } catch (err) {
    logger.warn("videoLinks.imageTopicFailed", { error: err.message });
    return "";
  }
}

const VIDEO_LINKS_NOTE = `

[VIDEO LINKS]
The user wants YouTube videos to learn from. Give 3-5 of them as markdown links "[Title](url)" with the channel and a few words on what each covers, using ONLY youtube.com / youtu.be addresses that appear in the search results below. Never invent or guess a video URL or title. Prefer videos in the language the user asked for. If the results hold no video link, say so and give the YouTube search link instead: https://www.youtube.com/results?search_query=<the topic, URL-encoded>.`;

module.exports = { asksForVideoLinks, videoSearchQuery, imageTopic, languageOf, VIDEO_LINKS_NOTE };
