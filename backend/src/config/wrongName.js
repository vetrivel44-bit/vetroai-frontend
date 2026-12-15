"use strict";

// "Hey ChatGPT, …", "thanks Gemini", "are you Claude?": the person calls
// VetroAI by another assistant's name. The model used to just answer, or
// even answer about ChatGPT as if it were itself. Like ChatGPT does when
// called by the wrong name, it now says lightly, with a bit of fun, that
// it is VetroAI, and then answers in full. A question *about* ChatGPT
// ("is ChatGPT free?", "compare ChatGPT and Gemini") isn't calling it that.

const NAMES = [
  ["ChatGPT", "chat\\s*-?\\s*gpt|chatgbt|chat\\s*gtp"],
  ["GPT", "gpt"],
  ["Claude", "claude"],
  ["Gemini", "gemini"],
  ["Bard", "bard"],
  ["Copilot", "co-?pilot"],
  ["Siri", "siri"],
  ["Alexa", "alexa"],
  ["Grok", "grok"],
  ["Perplexity", "perplexity"],
  ["Meta AI", "meta\\s*ai"],
  ["DeepSeek", "deep\\s*seek"],
];

const GREETING = "hey|hi|hii+|hello|helo|yo|ok|okay|thanks|thank\\s*you|thanku|thx|ty|dear|bro|buddy|good\\s*(?:morning|night|evening)";
// Words that start a request to it ("ChatGPT, can you…", "Gemini write…"),
// not a statement about it ("ChatGPT is down", "ChatGPT when launched").
const REQUEST = "can|could|would|will|please|pls|plz|tell|write|help|give|make|explain|solve|translate|summari[sz]e|create|show|find|list|generate";

function patternsFor(alt) {
  const name = `(?:${alt})`;
  return [
    new RegExp(`\\b(?:${GREETING})\\s*,?\\s+${name}\\b`, "i"),
    new RegExp(`^\\s*@?${name}\\s*[,:!?\\-]`, "i"),
    new RegExp(`^\\s*@?${name}\\s+(?:${REQUEST})\\b`, "i"),
    new RegExp(`\\b(?:you\\s+are|you'?re|ur|u\\s+r|are\\s+you|r\\s+u|aren'?t\\s+you|is\\s+this)\\s+(?:the\\s+)?${name}\\b`, "i"),
    new RegExp(`[,!]\\s*${name}\\s*[.!?]*\\s*$`, "i"),
  ];
}
const MATCHERS = NAMES.map(([label, alt]) => ({ label, patterns: patternsFor(alt) }));

/** The other assistant's name the message calls VetroAI by, or "". */
function wrongNameIn(text) {
  const s = String(text || "").slice(0, 600);
  for (const { label, patterns } of MATCHERS) {
    if (patterns.some((rx) => rx.test(s))) return label;
  }
  return "";
}

/**
 * The note for this message, or "". `earlier`: the person's earlier
 * messages, so the joke isn't made twice in one chat.
 */
function wrongNameNote(text, earlier = []) {
  const name = wrongNameIn(text);
  if (!name) return "";
  const again = earlier.some((m) => wrongNameIn(m));
  if (again) {
    return `[THEY CALLED YOU ${name} AGAIN]\nYou already told them you're VetroAI. Don't make the joke again: at most a quick playful nod ("still VetroAI 😄"), then answer their message fully as VetroAI.`;
  }
  return `[THEY CALLED YOU ${name}]\nThe person called you ${name}, but you are VetroAI. Begin with one short, light, friendly line that says so with a little humour, in their language and in your own words each time (e.g. "Ha, close, but I'm VetroAI, not ${name} 😄"), never offended or preachy. Then answer their message fully as VetroAI. Never answer as if you were ${name}, and never describe ${name}'s features, makers or limits as your own. If they only asked whether you are ${name}, that line (plus a word on what you can do) is the whole answer.`;
}

module.exports = { wrongNameIn, wrongNameNote };
