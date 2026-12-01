// Is this message easy enough for the cheapest model? Rules only, no model
// call: it runs before routing on every Auto message, so it must cost nothing.
//
//   "easy"    → small talk, thanks, "who are you", or a short, simple
//               question that starts a conversation. The cheapest healthy
//               model answers, and the routing decider call is skipped.
//   "hard"    → code, maths, a long or multi-part task, attached files, or a
//               mode built for heavy work. Routed as before (decider).
//   "unknown" → anything else. Also routed as before.
//
// Deliberately narrow: a wrong "easy" lowers answer quality, a wrong
// "unknown" only costs what every message cost before. Live facts don't
// depend on the model (search results and plugin data are fetched either
// way), so an easy question still gets up-to-date data.

const { isAboutSelf, isSmallTalk } = require("./liveInfoIntent");

// Modes made for heavy work never go to the cheap model.
const HEAVY_MODES = new Set([
  "debugger", "code", "coding", "analyst", "summarize", "deep_search", "research",
  "creative", "design", "computer_use",
]);

const EASY_MAX_CHARS = 90;
const EASY_MAX_WORDS = 14;
const HARD_MIN_CHARS = 400;

const HARD_SIGNALS = [
  /```|`[^`]+`/, // code
  /[{};]|=>|<\/?[a-z][^>]*>/i, // code-like punctuation or tags
  /\d\s*[-+*/^%=]\s*\d|\b\d+\s*(?:x|×)\s*\d+/i, // arithmetic
  /\b(?:solve|calculate|compute|integral|derivative|equation|proof|prove|probability|matrix|theorem)\b/i,
  /\b(?:code|program|script|function|algorithm|debug|bug|error|exception|regex|sql|api|compile|implement|refactor)\b/i,
  /\b(?:write|draft|compose|create|build|design|generate|make)\b.*\b(?:essay|story|poem|letter|email|report|article|blog|script|plan|website|app|page|resume|cv|proposal|speech|song|lyrics)\b/i,
  /\b(?:step[- ]by[- ]step|in detail|detailed|elaborate|comprehensive|in[- ]depth|thorough(?:ly)?)\b/i,
  /\b(?:compare|comparison|versus|vs\.?|pros and cons|advantages and disadvantages|analy[sz]e|analysis|evaluate|critique|review)\b/i,
  /\b(?:strategy|roadmap|business plan|architecture|optimi[sz]e)\b/i,
];

const words = (text) => text.split(/\s+/).filter(Boolean).length;

/**
 * @param {string} query  the user's latest message
 * @param {{ mode?: string, fileNames?: string[], hasImages?: boolean, priorTurns?: number }} ctx
 *   priorTurns: how many earlier messages the conversation has.
 * @returns {{ level: "easy" | "hard" | "unknown", reason: string }}
 */
function classifyComplexity(query, { mode, fileNames = [], hasImages = false, priorTurns = 0 } = {}) {
  const text = String(query || "").trim();
  if (!text) return { level: "unknown", reason: "empty" };

  if (HEAVY_MODES.has(String(mode || "").toLowerCase())) return { level: "hard", reason: `mode:${mode}` };
  if (hasImages || fileNames.length) return { level: "hard", reason: "attachments" };
  if (text.length >= HARD_MIN_CHARS) return { level: "hard", reason: "long" };
  if (HARD_SIGNALS.some((rx) => rx.test(text))) return { level: "hard", reason: "task" };

  // Small talk and questions about the assistant are easy at any point.
  if (isSmallTalk(text)) return { level: "easy", reason: "small-talk" };
  if (isAboutSelf(text)) return { level: "easy", reason: "about-self" };

  // A short message deep in a conversation ("and why?", "now for 2025")
  // leans on what came before, which may be hard: leave it to the decider.
  if (priorTurns > 0) return { level: "unknown", reason: "follow-up" };

  if (text.length <= EASY_MAX_CHARS && words(text) <= EASY_MAX_WORDS) {
    return { level: "easy", reason: "short-question" };
  }
  return { level: "unknown", reason: "default" };
}

module.exports = { classifyComplexity, HEAVY_MODES };
