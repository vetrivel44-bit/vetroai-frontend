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
