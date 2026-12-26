// A head start on writing down what was said in voice mode.
//
// Speech-to-text takes a second or two, and it used to begin only after the
// whole pause that ends a turn. The listener now hands over the recording as
// soon as the person goes quiet (voiceListener.js onEarlyPause); if they were
// finished, its text is already on the way, and if they go on it's dropped.

/** `transcribe(wav, signal)` resolves to the server's { text, language }. */
export function createEarlyTranscript(transcribe) {
  let current = null;
  const drop = () => { current?.abort.abort(); current = null; };
  return {
    start(wav) {
      drop();
      const abort = new AbortController();
      const result = transcribe(wav, abort.signal);
      result.catch(() => {}); // dropped, or tried again in take()
      current = { abort, result };
    },
    drop,
    /** The text of `wav`: the early try's when it still stands, else asked for now. */
    async take(wav, early) {
      const head = early ? current : null;
      if (head) current = null; else drop();
      if (head) {
        // Asked again below, once; a busy server isn't pressed.
        try { return await head.result; } catch (err) { if (err?.status === 429) throw err; }
        return transcribe(wav);
      }
      // The connection dropped: once more, then the person is told.
      return transcribe(wav).catch((err) => { if (err?.code !== "network") throw err; return transcribe(wav); });
    },
  };
}
