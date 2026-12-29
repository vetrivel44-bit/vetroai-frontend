// A stopwatch for one voice turn, to see where the wait goes.
//
// Every time is measured from the moment the person stopped talking (the
// silence the listener waited for is counted in, because they waited for it
// too). When the turn's first sound has played and the whole reply is in,
// one line is printed in the browser console:
//
//   [voice timing] heard 0.62s · text 1.40s · first word 1.95s · first sentence 2.05s · full reply 2.80s · first sound 2.35s
//
// and every turn is kept in window.__vetroVoiceTimings (the last 20).

const STEPS = [
  ["silence", "heard"],        // the listener decided they'd finished
  ["hum", "hmm"],              // the first small sound (voiceReactions.js)
  ["stt", "text"],             // the server wrote down what they said
  ["sent", "sent"],            // the question left for /api/chat
  ["firstToken", "first word"],// the model's first words arrived
  ["firstSentence", "first sentence"], // enough of it to start making the voice
  ["react", "reaction"],       // "Aww…", "Oh wow!": what fits what they said
  ["replyDone", "full reply"], // the whole reply had arrived
  ["firstAudio", "first sound"], // the first speech started playing
];

let turn = null;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Starts a turn: they stopped talking `silenceMs` ago (the pause waited for). */
export function startVoiceTurn({ silenceMs = 0, at = now() } = {}) {
  turn = { t0: at - Math.max(0, Number(silenceMs) || 0), marks: { silence: at }, reported: false };
  return turn;
}

/** Notes when a step happened (only its first time in a turn). */
export function voiceMark(step, at = now()) {
  if (!turn || turn.marks[step] != null) return;
  turn.marks[step] = at;
  if (turn.marks.firstAudio != null && turn.marks.replyDone != null) report();
}

/** Seconds after they stopped talking for each step there is, in order. */
export function voiceTimingSummary(t = turn) {
  if (!t) return null;
  const out = {};
  for (const [key] of STEPS) {
    if (t.marks[key] != null) out[key] = Math.round(t.marks[key] - t.t0);
  }
  return out;
}

/** The console line for a summary ({ silence: 620, stt: 1400, … } in ms). */
export function formatVoiceTiming(summary) {
  if (!summary) return "";
  const parts = STEPS.filter(([key]) => summary[key] != null).map(([key, label]) => `${label} ${(summary[key] / 1000).toFixed(2)}s`);
  return `[voice timing] ${parts.join(" · ")}`;
}

function report() {
  if (!turn || turn.reported) return;
  turn.reported = true;
  const summary = voiceTimingSummary(turn);
  try {
    console.info(formatVoiceTiming(summary));
    if (typeof window !== "undefined") {
      window.__vetroVoiceTimings = [...(window.__vetroVoiceTimings || []), summary].slice(-20);
    }
  } catch { /* nowhere to log */ }
}

/** Ends the turn without a report (stopped, failed, cut in). */
export function endVoiceTurn() { turn = null; }
