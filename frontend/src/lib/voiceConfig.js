// Every voice-mode number in one place. Times are in milliseconds unless the
// name says otherwise. Tried by ear and measured on the live app: change one at
// a time, and read the "[voice timing]" line in the browser console after.
export const voiceConfig = {
  // Listening (voiceListener.js)
  endOfSpeechMs: 600,          // silence that ends what you said
  endOfShortSpeechMs: 700,     // the same after only a word or two ("Um, so…")
  earlyPauseMs: 250,           // silence after which it's already being written down
  maxEarlyTries: 2,            // early tries per utterance, for someone who pauses a lot
  maxEarlyMs: 20000,           // a longer recording isn't uploaded twice
  prerollMs: 450,              // sound kept from before speech is noticed
  onsetMs: 160,                // this much speech starts an utterance
  onsetWhileSpeakingMs: 320,   // the same while VetroAI is talking
  minSpeechMs: 280,            // shorter than this is a click or a cough
  maxUtteranceMs: 60000,
  calibrateMs: 300,            // the room's noise is measured first
  // Loudness counted as speech: this many dB over the room's noise, and never
  // below the floor. Stricter while VetroAI talks (its own voice comes back).
  speechOverNoiseDb: 12,
  speechFloorDb: -52,
  speechOverNoiseWhileSpeakingDb: 20,
  speechFloorWhileSpeakingDb: -44,

  reactAfterMs: 600,           // a "Hmm…" only after speaking at least this long

  // Interrupting
  cutInMs: 600,                // talking over VetroAI this long stops it
  duckedVolume: 0.18,          // how quiet it goes while it finds out

  // Speaking (voiceStream.js)
  firstPieceMinChars: 48,      // the first piece may end at a comma after this
  secondPieceChars: 220,       // kept short so it's ready when the first ends
  maxPieceChars: 180,          // characters per clip after that
  maxSpokenChars: 1500,        // a spoken reply doesn't read out an essay
  clipsAhead: 3,               // clips made ahead of the one playing
  clipRetries: 2,              // tries again when the voice is busy
  speakingRate: "+6%",         // a touch quicker than the voice's reading pace

  transcribeTimeoutMs: 30000,
};
