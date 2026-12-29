// Speak a reply while it is still streaming, a few sentences at a time.
//
// Voice mode used to wait for the whole reply (and any extra lookups), then
// turn up to 800 characters into speech in one request, so the first word was
// heard many seconds after the answer started. Here the first sentence is
// sent to /api/tts as soon as it has streamed in, the next ones are fetched
// while it plays, and playback stays in order: speech starts about a second
// after the model starts answering.
