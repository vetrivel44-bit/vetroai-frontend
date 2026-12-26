const test = require("node:test");
const assert = require("node:assert/strict");

const dictation = require("../src/services/dictationService");

const AUDIO = { buffer: Buffer.from("RIFF....WAVE"), mimetype: "audio/wav" };

test("GPT Transcribe types it out first, in one request, with the person's languages as a hint", async (t) => {
  const calls = [];
  dictation.setGptRecogniser(async (input) => { calls.push(input); return { text: "நாளைக்கு meeting இருக்கு" }; });
  dictation.setRecogniser(async () => { throw new Error("Whisper should not be needed"); });
  t.after(() => dictation.setGptRecogniser(null));
  const out = await dictation.transcribeDictation({ ...AUDIO, hints: "ta,en" });
  assert.equal(out.text, "நாளைக்கு meeting இருக்கு");
  assert.equal(out.language, "ta", "Tamil script is remembered as Tamil");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].hints, ["ta", "en"]);
});

test("when GPT Transcribe fails, Whisper still types it out", async (t) => {
  dictation.setGptRecogniser(async () => { const e = new Error("down"); e.status = 503; throw e; });
  dictation.setRecogniser(async () => ({ text: "hello there", language: "english", duration: 1.2, segments: [{ avg_logprob: -0.1, no_speech_prob: 0.01, text: "hello there" }] }));
  t.after(() => dictation.setGptRecogniser(null));
  const out = await dictation.transcribeDictation({ ...AUDIO, hints: "en" });
  assert.equal(out.text, "hello there");
  assert.equal(out.language, "en");
});

test("the language of a transcript comes from its script, or the person's languages", () => {
  assert.equal(dictation.languageOfText("こんにちは"), "ja");
  assert.equal(dictation.languageOfText("मला उद्या जायचं आहे", ["mr", "en"]), "mr", "Marathi shares Hindi's script");
  assert.equal(dictation.languageOfText("Hola, ¿cómo estás?", ["es"]), "es");
  assert.equal(dictation.languageOfText("hello", []), "en");
  assert.match(dictation.languageHint(["ta", "en"]), /Tamil and English/);
});

// Voice mode (fast): GPT Transcribe and Whisper are asked at once.
const wait = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));
const whisper = (text, language = "english", logprob = -0.1, noSpeech = 0.01) => async () => ({ text, language, duration: 1.2, segments: [{ avg_logprob: logprob, no_speech_prob: noSpeech, text }] });

test("voice mode takes Whisper's reading of clear English without waiting for the slower one", async (t) => {
  dictation.setGptRecogniser(async () => wait(300, { text: "from gpt" }));
  dictation.setRecogniser(whisper("what's the weather like"));
  t.after(() => dictation.setGptRecogniser(null));
  const out = await dictation.transcribeDictation({ ...AUDIO, hints: "en,fr", fast: true });
  assert.equal(out.text, "what's the weather like");
  assert.equal(out.language, "en");
  assert.equal((await dictation.transcribeDictation({ ...AUDIO, hints: "en,fr" })).text, "from gpt", "typing by voice is unchanged");
});

test("voice mode waits for GPT Transcribe whenever Whisper could be wrong", async (t) => {
  t.after(() => dictation.setGptRecogniser(null));
  dictation.setGptRecogniser(async () => wait(20, { text: "from gpt" }));
  const cases = [
    ["a Tamil speaker, even when it sounds like English", "en,ta", whisper("there is a meeting tomorrow")],
    ["languages not known", "", whisper("hello there")],
    ["another language", "en", whisper("hola que tal", "spanish")],
    ["unsure", "en", whisper("hello there", "english", -0.7)],
    ["a cough written as words", "en", whisper("Thank you.")],
    ["mostly noise", "en", whisper("hello there", "english", -0.1, 0.5)],
    ["Whisper is down", "en", async () => { throw new Error("busy"); }],
  ];
  for (const [why, hints, recogniser] of cases) {
    dictation.setRecogniser(recogniser);
    assert.equal((await dictation.transcribeDictation({ ...AUDIO, hints, fast: true })).text, "from gpt", why);
  }
});
