// The small sounds a person makes while they think what to say.
//
// The real reply takes a few seconds, and that silence is what made voice
// mode feel like a machine. So, as people do: a "Hmm…" the moment you stop,
// then a reaction that fits what you said ("Aww…", "Oh wow!", "Okay, so…"),
// picked from the recording by the server (services/voiceReaction.js), and
// then the reply. The clips are made once, when voice mode opens, in VetroAI's
// own voice and the language you speak.

// For each language: a hum, then what to say to bad news, good news, a
// question. Said by any of the voices, so nothing that's only "he" or "she".
const LINES = {
  en: { hum: ["Hmm...", "Mm..."], sympathy: ["Aww...", "Oh no..."], delight: ["Oh wow!", "Ooh, nice!"], thinking: ["Okay, so...", "Let me think..."] },
  ta: { hum: ["ம்ம்...", "ஹ்ம்..."], sympathy: ["அச்சோ...", "அய்யோ..."], delight: ["அட, சூப்பர்!", "வாவ்!"], thinking: ["சரி, சொல்றேன்...", "ஒரு நிமிஷம்..."] },
  hi: { hum: ["हम्म...", "हूँ..."], sympathy: ["ओह...", "अरे..."], delight: ["अरे वाह!", "वाह!"], thinking: ["अच्छा, तो...", "एक मिनट..."] },
  te: { hum: ["హ్మ్..."], sympathy: ["అయ్యో..."], delight: ["అరే వా!", "సూపర్!"], thinking: ["సరే, చెప్తాను..."] },
  kn: { hum: ["ಹ್ಮ್..."], sympathy: ["ಅಯ್ಯೋ..."], delight: ["ವಾವ್, ಸೂಪರ್!"], thinking: ["ಸರಿ, ಹೇಳ್ತೀನಿ..."] },
  ml: { hum: ["ഹ്മ്..."], sympathy: ["അയ്യോ..."], delight: ["ആഹാ, സൂപ്പർ!"], thinking: ["ശരി, പറയാം..."] },
  bn: { hum: ["হুম..."], sympathy: ["আহা..."], delight: ["আরে বাহ!"], thinking: ["আচ্ছা, বলছি..."] },
  mr: { hum: ["हम्म..."], sympathy: ["अरेरे..."], delight: ["अरे वा!"], thinking: ["बरं, तर..."] },
  gu: { hum: ["હમ્મ..."], sympathy: ["અરેરે..."], delight: ["અરે વાહ!"], thinking: ["સારું, કહું છું..."] },
  pa: { hum: ["ਹਮਮ..."], sympathy: ["ਓਹੋ..."], delight: ["ਵਾਹ!"], thinking: ["ਅੱਛਾ, ਤਾਂ..."] },
  ur: { hum: ["ہمم..."], sympathy: ["اوہ..."], delight: ["ارے واہ!"], thinking: ["اچھا، تو..."] },
};
// Any other language: only the hum, which is much the same everywhere.
const ANY = { hum: ["Hmm..."] };
export const reactionLines = (language) => LINES[String(language || "").toLowerCase().split("-")[0]] || ANY;

// A reaction later than this after they stopped would hold up the reply.
const LATEST_MS = 2600;
const JUST_SAID_MS = 4000;
const HUM_ONLY = /^[\s.…!,]*(?:h+m+|m+h*m*|(?:ஹ்)?(?:ம்)+|ह(?:म्)+म?|हूँ|హ్మ్|ಹ್ಮ್|ഹ്മ്|হুম|હમ્મ|ਹਮਮ|ہمم)[\s.…!,]*$/iu;
const plain = (text) => String(text || "").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "");

/**
 * fetchClip(text) → a clip; playClip(clip) → { done, stop() }.
 * Everything is best effort: a clip that isn't there yet is simply not said.
 */
export function createReactions({ fetchClip, playClip, now = () => performance.now(), pick = (list) => Math.floor(Math.random() * list.length) }) {
  const clips = new Map(); // text → clip, once it has arrived
  const asked = new Set();
  const lastSaid = {};     // kind → text: not the same one twice running
  let playing = null;
  let turn = 0;
  let said = [];           // [{ text, at }], to know its own voice again

  const fetchOne = async (text) => {
    asked.add(text);
    try { clips.set(text, await fetchClip(text)); } catch { asked.delete(text); }
  };
  // One of each first, so there's soon something for whatever is said, then
  // the second ones. A few at a time.
  const load = async (language) => {
    const lines = reactionLines(language);
    const kinds = ["hum", "sympathy", "thinking", "delight"].map((kind) => lines[kind] || []);
    const wanted = [0, 1].flatMap((i) => kinds.map((list) => list[i])).filter((text) => text && !asked.has(text));
    wanted.forEach((text) => asked.add(text));
    const next = async () => {
      for (let text = wanted.shift(); text; text = wanted.shift()) {
        await fetchOne(text);
      }
    };
    await Promise.all([next(), next(), next()]);
  };
  const say = (language, kind) => {
    const ready = (reactionLines(language)[kind] || []).filter((text) => clips.has(text));
    const fresh = ready.filter((text) => text !== lastSaid[kind]);
    const from = fresh.length ? fresh : ready;
    if (!from.length) return false;
    const text = from[pick(from)];
    lastSaid[kind] = text;
    said = [...said.filter((s) => now() - s.at < JUST_SAID_MS), { text, at: now() }];
    const handle = playClip(clips.get(text));
    playing = handle;
    handle.done.then(() => { if (playing === handle) playing = null; });
    return true;
  };

  return {
    load,
    get playing() { return Boolean(playing); },
    /** Resolves when nothing is being said (the reply waits its turn). */
    async quiet() { while (playing) await playing.done; },
    /**
     * They've stopped talking. `kind`: a promise of the reaction that fits;
     * `heard`: a promise of { text, language }: what they said ("" when it was
     * only noise), and the language it was in, which the reaction is said in.
     */
    async begin({ language, kind, heard }) {
      const mine = ++turn;
      const stoppedAt = now();
      say(language, "hum");
      const [fits, words] = await Promise.all([kind, heard].map((p) => Promise.resolve(p).catch(() => null)));
      while (playing && mine === turn) await playing.done;
      const inTime = () => mine === turn && now() - stoppedAt <= LATEST_MS;
      if (!inTime() || !fits || !words?.text) return;
      const spoken = words.language || language;
      if (say(spoken, fits)) return;
      // The first time this language is spoken: made now, said if it's in time.
      const line = reactionLines(spoken)[fits]?.[0];
      if (!line) return;
      await fetchOne(line);
      if (inTime()) say(spoken, fits);
    },
    /** The reply is about to be heard, they're talking again, or voice mode closed. */
    stop() { turn++; playing?.stop(); playing = null; },
    /** No more reactions this turn, but the one being said may finish. */
    settle() { turn++; },
    /** Is what the microphone heard only one of these, back from the speaker? */
    isOwn(heard) {
      const recent = said.filter((s) => now() - s.at < JUST_SAID_MS);
      if (!recent.length) return false;
      return HUM_ONLY.test(heard) || recent.some((s) => plain(s.text) === plain(heard));
    },
  };
}
