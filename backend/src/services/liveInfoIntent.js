// Does a question need live information from the web?
//
// The models' own knowledge stops at their training date. The auto-search
// setting used to search only when one of LIVE_INFO_PATTERNS matched, so a
// question without a word like "2026", "latest" or "news" — "best phones
// under 30000", "tamil nadu cm", "zephyr x9 review" — was answered from that
// out-of-date memory. The rule is now the other way round: with auto-search
// on, a question is searched unless it is clearly timeless (code, maths,
// writing or translating, explaining a concept, something about this chat,
// small talk). In the modes made for those (coding, creative, design…) only
// the clearly-current patterns search.
//
// "Is TTV Vasan in Bigg Boss season 10?" once got a confident, out-of-date and
// partly invented answer because no pattern covered TV shows, public roles or
// "is X in …" questions; the patterns below still decide those at once.
//
// frontend/src/lib/liveInfoIntent.js carries the same rules for browser
// models; keep the two in step (a test compares them).

const LIVE_INFO_PATTERNS = [
  // Time words
  /\b(today|tonight|tomorrow|yesterday|now|current|currently|live|latest|recent|recently|breaking|news|update|updates)\b/i,
  /\b(20[2-9]\d|this (year|month|week|weekend|season)|last (week|month|night)|next (week|month|year|match|season|episode))\b/i,
  // Who holds / did what now
  /\bwho (is|are|was|were|won|leads|runs|hosts|plays|joined|left|replaced)\b/i,
  /\bwhat is the (score|price|rate|status|result)\b/i,
  // Markets, weather, sport, conflict
  /\b(stock|share price|crypto|bitcoin|market|weather|election|war|match|game|ipl|cricket|football|tournament|world cup|olympics)\b/i,
  /\bjust (happened|announced|released|launched)\b/i,
  /\b(trending|viral|happening)\b/i,
  // Shows, films and releases
  /\b(bigg ?boss|season \d+|s\d{1,2}e\d{1,2}|episodes?|contestants?|housemates?|evict(ed|ion)|eliminat(ed|ion)|finalists?|wild ?card|hosted by|cast of|box office|collections?|release date|released|trailer|ott|netflix|prime video|hotstar|jiohotstar|zee5|sun nxt)\b/i,
  // People in public roles
  /\b(chief minister|prime minister|minister|governor|president of|mla|mp|mayor|ceo of|captain of|coach of|political party|party (leader|president|chief)|alliance|elected|appointed|resigned|sworn in|arrested|passed away)\b/i,
  // "Is X in / still / currently …", "Did X win …"
  /^\s*(is|are|was|were|did|does|has|have|will)\b.{2,80}\b(in|on|still|currently|now|joining|participating|playing|contesting|alive|married|retired|winner|won|win)\b/i,
  /\b(when (is|will|does|did)|upcoming|schedule|fixtures?|results?|winners?|price of|cost of|how much (is|does))\b/i,
  // AI models, gadgets and products: new ones (and codenames) keep arriving
  // after training, so "tell about gemini argon" got "I'm not aware of it"
  /\b(gemini|gpt[- ]?\d[\w.]*|chatgpt|openai|claude|anthropic|llama|grok|deepseek|qwen|mistral|copilot|sora|veo|midjourney|perplexity|iphone|pixel \d+|galaxy [sza]\d+|ios \d+|android \d+|rtx ?\d+|playstation|ps[56]|xbox|nintendo|codename|announced|unveiled|leaked|launch(ed|es)?)\b/i,
  // "Tell me about X", "Have you heard of X": asking after something specific
  // the model may never have seen
  /\b(tell (me |us )?about|have you heard (of|about)|do you know (about|of|what|who)|what do you know about|(info|information|details|anything) (on|about))\b/i,
  // Statistics and rankings: figures that get revised every year, and an
  // answer with them needs sources (one without cited made-up [1]–[5])
  /\b(share of|percentage of|percent of|statistics|stats|data on|gdp|inflation|unemployment|literacy rate|population of|populous|growth rate|market share|rank(ed|ing|ings)?|top \d+|largest|biggest|richest|highest|lowest)\b/i,
];

// About this chat or something the user sent ("fix this code", "review my
// essay"): answered from the conversation, not the web.
const CHAT_REFERENCE_PATTERNS = [
  /\b(this|that|these|those|above|previous|your|my) (text|code|message|messages|answer|reply|response|paragraph|sentence|essay|story|poem|image|photo|picture|screenshot|file|files|document|pdf|chart|table|output|question|draft|resume|cv|letter|email|notes)\b/i,
];

// Shopping, recommendations, comparisons and local lookups: what is best,
// cheapest, open or available changes all the time, whatever verb the request
// starts with ("make a list of the best phones under 30000").
const LOOKUP_PATTERNS = [
  /\b(best|top|cheapest|affordable|budget|recommend|recommended|recommendations?|suggest|suggestions?|alternatives? to|vs\.?|versus|reviews?|specs|specifications|where to buy|buy|available in|availability|in stock|near me|nearby|open now|timings?|opening hours|phone number|contact (number|details)|official website|helpline|admission|admissions|eligibility|cut-?off marks?|exam date|notification|vacancy|vacancies|job openings?)\b/i,
  /\b(price|prices|pricing|cost|costs|fee|fees|salary|salaries|tariff|charges|emi|mrp|discount|offers?|deals?)\b/i,
  /(₹|\$|€|£)\s?\d|\b(under|below|within|less than|around) (rs\.? ?|inr ?)?\d/i,
];

// Clearly timeless: no search needed.
const TIMELESS_PATTERNS = [
  // Code and errors
  /```|\b(code|coding|program|function|class|method|variable|loop|bug|debug|error|exception|traceback|stack ?trace|compile|compiler|syntax|regex|sql|script|algorithm|refactor|unit tests?|python|javascript|typescript|java|c\+\+|c#|golang|rust|kotlin|php|html|css|json|yaml|leetcode|dsa|data structures?)\b/i,
  // Maths
  /\b(solve|calculate|compute|simplify|evaluate|integrate|integral|differentiate|derivative|equation|prove|proof|theorem|factori[sz]e|probability|matrix|logarithm|square root|formula)\b/i,
  /^[\d\s+\-*/^().=x×÷%,]+\??$/,
  // Writing, editing, translating, making things
  /^(please |pls |can you |could you |would you |help me |i want you to |i need you to )?(write|draft|compose|rewrite|re-?word|rephrase|paraphrase|summari[sz]e|translate|proofread|correct|edit|improve|shorten|expand|create|make|design|build|draw|sketch|paint|generate|plan|brainstorm|outline|convert|format)\b/i,
  /\b(poem|poems|story|stories|essay|lyrics|song|joke|jokes|riddle|caption|slogan|tagline|bio|cover letter|speech|paragraph|shayari|kavithai)\b/i,
  // Concepts: explaining, defining, how something works
  /^(please |can you |could you )?(explain|define|describe|teach me|help me understand|elaborate)\b/i,
  /\b(meaning of|definition of|difference between|differences between|how (does|do) .{1,40} work|what does .{1,40} mean|stands? for|full form of|examples? of|types of|advantages|disadvantages|pros and cons)\b/i,
  // "What is DBMS", "what are enzymes": a short concept, no digits or versions
  /^(what|who) (is|are) (a |an |the )?[a-z][a-z-]*( [a-z][a-z-]*)?\s*\??$/i,
  // The user's own life, small talk
  /^(i|iam|i'm|im|i am|i've|ive|my|we|we're|our|me|let's|lets)\b/i,
  /^(hi|hii+|hello|hey|yo|thanks|thank you|thx|ok|okay|k|cool|nice|great|good|awesome|wow|yes|yeah|yep|no|nope|sure|continue|go on|more|again|why|how so|really|lol|haha|bye|good (morning|afternoon|evening|night)|love you|help me|are you there|you there)\b/i,
  /\b(how are you|what can you do|tell me a joke|motivate me|cheer me up|pretend|role ?play|let's play|let us play)\b/i,
];

// A short message about how the user feels ("iam happy", "i'm so tired
// today"): talk, not a lookup, even with a time word in it. Searching "I am
// happy" once answered with facts about Pharrell Williams' song.
const FEELINGS_PATTERN = /^(i|iam|i'm|im|i am|i feel|i'm feeling|im feeling|i am feeling|feeling|me|my mood is)\b.{0,40}\b(happy|sad|bored|tired|angry|upset|excited|lonely|stressed|depressed|anxious|nervous|hungry|sleepy|sick|fine|good|great|okay|ok|alright|better|worse|confused|scared|proud|grateful|in love|blessed|relaxed|calm|annoyed|frustrated|worried)\b/i;

// Modes for making or explaining things: only clearly-current questions search.
const TIMELESS_MODES = new Set(["code", "coding", "debugger", "creative", "design", "summarize", "analyst", "computer_use", "code_exec", "data_analysis"]);

// People write to the assistant the way they text: "Ur name", "who r u",
// "how r u", "thank u". Every pattern here is written for plain words, so a
// message is read through this first. It is only for deciding: the message
// itself, and anything searched for it, keeps the user's own words.
const CHAT_SPEAK = {
  u: "you", yu: "you", yoo: "you",
  ur: "your", urs: "yours", urself: "yourself", urslf: "yourself", yourslf: "yourself", yrself: "yourself",
  r: "are", ru: "are you", youre: "you are", ure: "you are",
  wat: "what", wht: "what", wut: "what", wot: "what", wats: "what is", whats: "what is", "what's": "what is", "wat's": "what is", whts: "what is", wuts: "what is",
  hw: "how", hws: "how is", hows: "how is", "how's": "how is",
  hu: "who", whos: "who is", "who's": "who is", wheres: "where is", "where's": "where is",
  wer: "where", whr: "where", wen: "when", frm: "from", abt: "about", abut: "about",
  pls: "please", plz: "please", plss: "please", plzz: "please",
  thx: "thanks", thnx: "thanks", thanx: "thanks", thnks: "thanks", tnx: "thanks", tq: "thanks", ty: "thanks", tqsm: "thanks so much", tysm: "thanks so much", tqu: "thank you", tku: "thank you",
  gud: "good", gd: "good", mrng: "morning", mrg: "morning", morng: "morning", mornin: "morning", nite: "night", nyt: "night", gn: "good night", gm: "good morning",
  luv: "love", wassup: "what is up", wazzup: "what is up", whatsup: "what is up", sup: "what is up",
  kk: "ok", okk: "ok", okie: "ok", okey: "ok", oki: "ok",
  dat: "that", dis: "this", bcz: "because", coz: "because", cuz: "because", ppl: "people",
  hv: "have", hav: "have", cn: "can", cud: "could", shud: "should", wud: "would", knw: "know", kno: "know",
  "2day": "today", tdy: "today", tmrw: "tomorrow", tmr: "tomorrow", "2moro": "tomorrow", b4: "before", rn: "right now",
  hru: "how are you", wbu: "what about you", hbu: "how about you", wyd: "what are you doing", idk: "i do not know", imo: "in my opinion",
  wdym: "what do you mean", lmk: "let me know", ofc: "of course", smth: "something", sth: "something", tho: "though", nd: "and", wid: "with",
  bcoz: "because", becoz: "because", becuz: "because", thnk: "thank", thnku: "thank you", thanku: "thank you", thankyou: "thank you",
  gudnyt: "good night", gdnyt: "good night", msg: "message", bday: "birthday",
};

// Shorthand made of symbols, or of more than one word, read before the words:
// "diff b/w tcp n udp" is "difference between tcp and udp".
const CHAT_SPEAK_PHRASES = [
  [/\bb\/w\b/gi, "between"],
  [/\bw\/o\b/gi, "without"],
  [/\bw\/(?=\s)/gi, "with"],
  [/\bdiff(?:erence)?\s+(?:btw|bw|betw|bet|between)\b/gi, "difference between"],
  [/\b(?:how|hw)\s+2\s+(?=[a-z])/gi, "how to "],
  [/(?<=\b[a-z]{2,})\s+n\s+(?=[a-z]{2,}\b)/gi, " and "],
];
const readPhrases = (text) => CHAT_SPEAK_PHRASES.reduce((out, [rx, plain]) => out.replace(rx, plain), String(text || "").replace(/[\u2018\u2019\u02bc]/g, "'"));

function normalizeChatSpeak(text) {
  return readPhrases(text)
    .replace(/[A-Za-z0-9']+/g, (word) => CHAT_SPEAK[word.toLowerCase()] ?? word)
    .replace(/\s+/g, " ")
    .trim();
}

// The shorthand that means one thing wherever it appears. "ur", "u", "r" and
// "d" are left alone here: "ancient city of ur" and "vitamin d" are not
// text-speak.
const PLAIN_SPEAK = new Set([
  "wat", "wht", "wut", "wot", "wats", "whats", "what's", "wat's", "whts", "wuts", "hows", "how's", "whos", "who's", "wheres", "where's",
  "wen", "whr", "frm", "abt", "abut", "pls", "plz", "plss", "plzz", "bcz", "coz", "cuz", "bcoz", "becoz", "becuz", "ppl",
  "2day", "tdy", "tmrw", "tmr", "2moro", "b4", "rn", "knw", "kno", "shud", "wud", "cud", "hav", "smth", "sth", "nd", "wid",
]);

/** The message in plain words for a web search: only unambiguous shorthand is read. */
function plainReading(text) {
  return readPhrases(text)
    .replace(/[A-Za-z0-9']+/g, (word) => (PLAIN_SPEAK.has(word.toLowerCase()) ? CHAT_SPEAK[word.toLowerCase()] : word))
    .replace(/\s+/g, " ")
    .trim();
}

// Questions to the assistant about itself: its name, who made it, what model
// it is, where it's from ("Ur name", "who r u", "r u chatgpt", "tera naam kya
// hai", "un peru enna"). They are answered from VetroAI's own facts
// (config/aboutVetroAI.js). Searched, "Ur name" came back as the history of
// the ancient city of Ur. Read after normalizeChatSpeak.
const ABOUT_SELF = new RegExp([
  String.raw`\bvetro ?ai\b`,
  String.raw`\byour (?:good |full |real |actual |official |nick ?)?name\b(?! (?:movie|film|anime|song|lyrics|ost|book|manga|novel|series))`,
  String.raw`\b(?:do|did) you (?:have|got) (?:a |any )?name\b`,
  String.raw`\b(?:what|how) (?:should|can|do|shall|may|must) (?:i|we) (?:call|address|name) you\b`,
  String.raw`\bwho are you\b`,
  String.raw`\bwho am i (?:talking|chatting|speaking) (?:to|with)\b`,
  String.raw`^(?:and |so |but )?what are you(?: exactly| really| actually)?[\s?!.]*$`,
  String.raw`\bwhat (?:kind|type|sort) of (?:an? )?(?:ai|bot|chatbot|assistant|model|program|thing) (?:are you|is this)\b`,
  String.raw`\b(?:introduce|describe|explain) (?:yourself|your self)\b`,
  String.raw`\b(?:about|of) yourself\b`,
  String.raw`\bwho (?:made|built|created|developed|designed|trained|programmed|coded|invented|founded|owns|runs|make|build|create|develop|design|train|program|own|run|owned|launched|started) you\b`,
  String.raw`\byour (?:creators?|makers?|developers?|devs?|owners?|founders?|co-?founders?|ceo|cto|parent company|inventors?|programmers?|author|architect)\b`,
  String.raw`\b(?:who|what|which) (?:is|are|was|were) your (?:company|team|boss|father|mother|dad|mom|daddy|mommy|parents?|family|origin|history|story)\b`,
  String.raw`\b(?:what|which) (?:ai |language |llm |gpt |base |underlying )?(?:model|llm|ai|version|engine|chatbot|bot|assistant|language model|ai model|technology|tech) (?:are you|is this|do you (?:use|run on|run)|powers you|runs you|is behind you|is powering you)\b`,
  String.raw`\byour (?:model|llm|ai model|language model|base model|architecture|parameters|training data|knowledge cut-?off|cut-?off date|system prompt)\b`,
  String.raw`\bare you (?:an? |the )?(?:chatgpt|chat gpt|gpt[\w.-]*|openai|gemini|bard|claude|anthropic|llama|meta ai|grok|deepseek|qwen|mistral|copilot|siri|alexa|cortana|perplexity|sarvam|human|real|robot|bot|ai|machine|computer|program|person|alive|sentient|conscious|self[- ]aware|male|female|boy|girl|man|woman|doctor|lawyer|teacher|god|single|married|free|paid|better than)\b`,
  String.raw`\b(?:is this|are you) (?:using|based on|built on|running on|powered by|made by|owned by|a product of|connected to)\b`,
  String.raw`\bhow old are you\b`,
  String.raw`\bwhen (?:were|was|are) you (?:made|born|created|built|launched|released|trained|founded|developed|updated)\b`,
  String.raw`\bwhere (?:are you|were you) (?:from|located|based|made|hosted|living|staying|running|born|created|built|developed)\b`,
  String.raw`\bwhere do you (?:live|come from|stay|run|work)\b`,
  String.raw`\b(?:what can you do|how do you work)\b`,
  String.raw`\bwhat are your (?:features|capabilities|abilities|skills|powers|limits|limitations|rules)\b`,
  // Hindi and Tamil, typed in English letters
  String.raw`\b(?:tera|tumhara|tumhra|tumara|aapka|apka|aapki|apki|tumhari|teri) (?:naam|name)\b`,
  String.raw`\b(?:tum|tu|aap|ap) (?:kaun|kon|koun) (?:ho|hai|he|h)\b`,
  String.raw`\b(?:tumhe|tujhe|aapko|apko) (?:kisne|kis ne) (?:banaya|bnaya|banaaya|create kiya)\b`,
  String.raw`\b(?:un|unga|ungal|ungaloda|unnoda|unoda|onga|onnoda|nee|mee) (?:per|peru|peyar|peyaru|pear|name)\b`,
  String.raw`\b(?:nee|ni|neenga|nenga|neengal|ninga) (?:yaaru|yaru|yaar|yar|yaarunga|yarunga)\b`,
  String.raw`\b(?:unna|unga|ungala|onna) (?:yaaru|yaru|yar|yaar) (?:create|uruvakkunathu|uruvaakkinathu|senjathu|senjanga|pannathu|pannanga|made|built)\b`,
].join("|"), "i");

// Short questions that are about the assistant only when that's all they say:
// "ur age" is, "how to change your language on instagram" isn't.
const ABOUT_SELF_SHORT = /\byour (?:age|birthday|birth ?date|gender|location|home|hometown|nationality|country|city|languages?|religion|health|favou?rite\b|purpose|job|work|features?|capabilities|abilities|skills|limits|limitations|rules|hobby|hobbies|personality|mood|feelings?|iq|salary|price|pricing|plans?)\b/i;

const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;

// "Compare VetroAI and ChatGPT Astra", "are you better than Gemini?": these
// name VetroAI, but half of the answer is about someone else. Taken as
// questions about VetroAI itself they were never searched, and the other
// side of the table came back as "Unknown" from top to bottom.
const SELF_SIDE = /^(?:you|your|yours|yourself|vetro ?ai|this (?:ai|app|bot|assistant)|vetro ?ai (?:app|ai))$/i;
const OTHER_ASSISTANTS = /^(?:(?:all |any |the )*(?:others?|rest|competitors?|rivals?|alternatives?)(?: (?:popular |top |big |famous |main )?(?:ai|ais|a\.i\.|chatbots?|assistants?|apps?|tools?|models?|companies)){0,2}|(?:popular|top|big|famous|main) (?:ais?|chatbots?|assistants?)(?: (?:apps?|tools?|models?))?)$/i;
const KNOWN_ASSISTANTS = ["ChatGPT", "Claude", "Gemini"];
const SIDE_START = /^(?:(?:the|a|an|both|between|of|me|us|please|my|our|is|are|why|how|and|or|to|with|features?|pricing|prices?|plans?|differences?|comparison)\s+)+(?=\S)/i;
const SIDE_END = /(?:\s+(?:in (?:a |the )?(?:table|tabular|graph|chart|detail|short|points?|terms|tamil|hindi|english|20\d\d)|for (?:me|students?|coding|a |my |daily|school|work)|on (?:price|features?|the basis)|based on|by (?:price|features?)|which|what|who|like|because|since|if|when|please|and tell|and give|and which|side by side|now|today|right now|features?|specs?|specifications?|pricing|prices?|plans?|costs?|performance|capabilities|difference|differences|comparison|table|better|best)\b.*)$/i;
const NOT_A_SIDE = /^(?:it|that|this|them|these|those|one|ones|each|other|both|two|three|all|everything|features?|plans?|pric(?:e|es|ing)|free|pro|team|me|i|we|us|things?|not|now|before|last time|others)$/i;
const JOINERS = /\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|with|to|or|vs\.?|versus|v\/s|against|over|&)\s+/i;
// "VetroAI or ChatGPT?" (only with VetroAI in it: "tea or coffee" is no comparison to look up).
const EITHER = /^(.+\sor\s.+)$/i;
const COMPARISONS = [
  /\b(?:differences?|comparisons?|comparing|compared?)\b(?:\s+(?:me|us|table|chart|graph|between|of|for|the|both|features?|pricing|plans?))*\s+(\S.*?(?:,|\s(?:and|with|to|vs\.?|versus|against|or|&)\s).+)$/i,
  /^(.+?\s(?:vs\.?|versus|v\/s)\s.+)$/i,
  /\b(?:is|are)\s+(.+?)\s+(?:(?:much|really|any|a lot|far)\s+)?(?:better|faster|cheaper|smarter|stronger|worse|safer|bigger|more \w+|different)\s+(?:than|from|to)\s+(.+)$/i,
  /^(.+?)\s+(?:is|are)\s+(?:(?:much|far)\s+)?(?:better|faster|cheaper|smarter|stronger|worse|safer|more \w+)\s+than\s+(.+)$/i,
  /\b(?:which|who|what)(?:\s+\w+){0,2}\s+(?:is|are)\s+(?:the\s+)?(?:better|best|faster|cheaper|smarter|stronger|safer)\b[\s,:-]*(.+?\sor\s.+)$/i,
  /\b(?:use|choose|pick|prefer|try|switch to|buy|get)\s+(.+?)\s+(?:instead of|over|rather than|or)\s+(.+)$/i,
  /\b(?:how|what)\b.*\b(?:makes?|are|is|do|does)\s+(.+?)\s+(?:different|differ|stand out|compare)\s+(?:from|to|with|against)\s+(.+)$/i,
  EITHER,
];

/**
 * The things a message compares: { self, names }. `self` when VetroAI is one
 * of them, `names` the others (four at most); no names when it compares nothing.
 */
function comparedThings(text) {
  const q = normalizeChatSpeak(text).replace(/[?.!\s]+$/, "").slice(0, 400).split(/[\n?!]|\.\s/)[0].trim();
  for (const pattern of COMPARISONS) {
    const m = q.match(pattern);
    if (!m) continue;
    let self = false;
    const names = [];
    for (const raw of m.slice(1).filter(Boolean).flatMap((part) => part.split(JOINERS))) {
      const side = raw.replace(/["'“”()]/g, " ").replace(/\s+/g, " ").trim().replace(SIDE_START, "").replace(/^(?:the|a|an)\s+/i, "");
      const cut = SELF_SIDE.test(side) || OTHER_ASSISTANTS.test(side) ? side : side.replace(SIDE_END, "").trim();
      if (SELF_SIDE.test(cut) || SELF_SIDE.test(side.split(" ").slice(0, 1).join(" "))) self = true;
      else if (OTHER_ASSISTANTS.test(cut)) names.push(...KNOWN_ASSISTANTS);
      else if (cut.length >= 2 && cut.split(" ").length <= 6 && !NOT_A_SIDE.test(cut)) names.push(cut);
    }
    const kept = names.filter((n, i) => names.findIndex((o) => o.toLowerCase() === n.toLowerCase()) === i).slice(0, 4);
    if (pattern === EITHER && !self) continue;
    if (kept.length + (self ? 1 : 0) >= 2 || (kept.length === 1 && /\b(?:it|that|this)\b/i.test(q))) return { self, names: kept };
  }
  return { self: false, names: [] };
}

// "Hey VetroAI, what's the weather in Chennai?" is spoken to VetroAI, not
// about it: without its name it is an ordinary question.
const CALLED_FIRST = /^(?:(?:hey|hi|hello|hai|ok|okay|dear|bro|so|please)[\s,]+)?vetro ?ai[\s,:!.-]+(?=(?:what|who|when|where|which|why|how|is|are|was|did|does|do|can|could|will|would|tell|search|find|give|show|get|check|look|explain|list|compare|i|my)\b)/i;
const CALLED_LAST = /(?<!\b(?:is|are|was|of|about|the|in|on|with|for|by|use|using|made|make|created|built|does|called|to|from|like|than|and|vs|versus|or|tell|explain|describe|define|introduce|has|own|owns|founded))[\s,]+vetro ?ai[\s?!.]*$/i;
const ABOUT_THE_MAKER = /\b(?:ceo|founder|owner|creator|maker|developer|company|plans?|pricing|features?)[\s?!.]*$/i;
/** The message without VetroAI's name where it is only being called by it. */
function withoutCalling(q) {
  const rest = q.replace(CALLED_FIRST, "");
  if (rest !== q) return ABOUT_THE_MAKER.test(rest) ? q : rest;
  const before = q.replace(CALLED_LAST, "");
  return before !== q && before.split(/\s+/).length >= 3 && !ABOUT_THE_MAKER.test(before) ? before : q;
}

/** Is the message a question to the assistant about itself? */
function isAboutSelf(text) {
  const q = withoutCalling(normalizeChatSpeak(text));
  if (!q) return false;
  const { self, names } = comparedThings(q);
  if (self && names.length) return false;
  return ABOUT_SELF.test(q) || (wordCount(q) <= 6 && ABOUT_SELF_SHORT.test(q));
}

// A message that is only small talk, start to end: "how r u", "thank u so
// much", "ok bye", "u r smart", "good morning bro". Searching those answered
// with whatever the web had for the words. Read after normalizeChatSpeak.
const SMALL_TALK_PHRASES = [
  String.raw`hi+`, String.raw`hello+`, String.raw`hey+`, String.raw`hai`, String.raw`helo`, String.raw`yo`, String.raw`hola`, String.raw`namaste`, String.raw`vanakkam`,
  String.raw`good (?:morning|afternoon|evening|night|day)`, String.raw`morning`,
  String.raw`thanks?(?: you)?(?: so much| very much| a lot)?`, String.raw`thank you`,
  String.raw`ok(?:ay)?`, String.raw`k`, String.raw`cool`, String.raw`nice`, String.raw`great`, String.raw`awesome`, String.raw`wow`,
  String.raw`yes`, String.raw`yeah`, String.raw`yep`, String.raw`no`, String.raw`nope`, String.raw`sure`, String.raw`fine`,
  String.raw`lol`, String.raw`lmao`, String.raw`(?:ha)+h?`, String.raw`(?:he)+`, String.raw`hm+`, String.raw`o+h+`, String.raw`a+h+`, String.raw`aw+`, String.raw`omg`,
  String.raw`bye`, String.raw`goodbye`, String.raw`see you(?: later| soon)?`, String.raw`take care`,
  String.raw`how are you(?: doing)?`, String.raw`how is it going`, String.raw`how is your day(?: going)?`, String.raw`how was your day`, String.raw`how do you do`, String.raw`how are things`,
  String.raw`what is up`, String.raw`what are you doing`, String.raw`what are you up to`, String.raw`nothing much`, String.raw`not much`, String.raw`same here`, String.raw`me too`,
  String.raw`nice to meet you`, String.raw`pleased to meet you`, String.raw`good to see you`, String.raw`long time no see`,
  String.raw`(?:i )?miss you`, String.raw`(?:i )?love you`, String.raw`are you there`, String.raw`you there`,
  String.raw`(?:and |what about |how about )you`,
  String.raw`(?:you are|you're|your|you) (?:so |very |really |too |the |a |an |such an? )?(?:best|smart|funny|cute|great|good|nice|awesome|amazing|helpful|sweet|kind|cool|genius|clever|wrong|right|correct|bad|slow|stupid|dumb|useless|boring|crazy|mad|liar|lying)`,
];
const SMALL_TALK_FILLERS = [
  "bro", "brother", "da", "dude", "buddy", "man", "machan", "macha", "mate", "anna", "bhai", "yaar", "sir", "madam", "mam", "maam",
  "friend", "dear", "ai", "bot", "vetro ?ai", "again", "too", "so much", "very much", "a lot", "today", "now", "tonight", "there", "please",
];
const SMALL_TALK = new RegExp(
  String.raw`^(?:${SMALL_TALK_PHRASES.join("|")})(?:[\s,.!?]+(?:${[...SMALL_TALK_PHRASES, ...SMALL_TALK_FILLERS].join("|")}))*(?:[\s,.!?~:)(]|\p{Extended_Pictographic}|‍|️)*$`,
  "iu",
);

/** Is the whole message small talk? */
function isSmallTalk(text) {
  return SMALL_TALK.test(normalizeChatSpeak(text));
}

// A request to redo the last answer another way, and nothing more: "in tamil",
// "in short", "in 2 lines", "explain in simple words", "give eg", "more",
// "y?". Searched, "in tamil" found pages about the Tamil language instead of
// translating the answer above it. Read after normalizeChatSpeak.
const REDO_FORMS = String.raw`(?:short|brief|briefly|detail|details|detailed|full|points|point form|bullets?|bullet points|a table|table|tabular form|a list|list|one line|a line|one word|one sentence|a paragraph|\d+ (?:lines?|points?|words?|marks?|sentences?|paragraphs?|steps?)|(?:simple|easy|plain|layman|layman's|basic) (?:words|terms|english|language)|simple|simpler|shorter|longer|easier|steps|step by step|tamil|hindi|english|telugu|kannada|malayalam|marathi|bengali|bangla|gujarati|punjabi|urdu|odia|tanglish|hinglish|french|spanish|german|arabic|japanese|chinese|korean|russian|italian|portuguese)`;
const REDO_VERBS = String.raw`(?:explain|say|write|tell|give|make|put|show|answer|translate|summari[sz]e|repeat|rewrite|reply|convert|list|present|do)`;
const REDO_OBJECTS = String.raw`(?: (?:it|this|that|the same|the above|again|me|them|those|the answer|that answer|this answer|the last one))*`;
const REDO_ALONE = String.raw`(?:more|again|continue|go on|elaborate|expand|tldr|tl;dr|eli5|summary|summari[sz]e(?: it)?|why|y|how|what do you mean|meaning|examples?|eg|e\.g\.?|really|sure|correct|wrong|shorter|simpler|longer|easier|explain|explain (?:more|again|simply|briefly|better|it|that|this|further)|tell (?:me )?more|more (?:details?|info|examples?)|in detail|(?:give|show|tell)(?: me)? (?:an? |some |more |another )?(?:examples?|eg|e\.g\.?|analogy|summary|tldr)|make it (?:shorter|simpler|longer|easier|better|more detailed|clearer|short|simple|brief))`;
const REDO_LEAD = String.raw`(?:(?:ok|okay|now|and|then|so|also|please|just|no|can you|could you|will you|pls) )*`;
const REDO_TAIL = String.raw`(?: (?:please|bro|da|again|too|also|now|for me))*(?:[\s?!.,]|\p{Extended_Pictographic})*$`;
const FOLLOW_UP_REQUEST = new RegExp(
  String.raw`^${REDO_LEAD}(?:${REDO_ALONE}|(?:${REDO_VERBS}${REDO_OBJECTS} )?(?:in|into|to|as) (?:a |an )?${REDO_FORMS}(?: (?:language|form|format|style|words))?|${REDO_VERBS}${REDO_OBJECTS} ${REDO_FORMS})${REDO_TAIL}`,
  "iu",
);

/** Is the whole message a request to redo the last answer another way? */
function isFollowUpRequest(text) {
  return FOLLOW_UP_REQUEST.test(normalizeChatSpeak(text));
}

// Someone talking about their own day, or asking for something to be written:
// a time word in it is no reason to search. "I had a really bad day today"
// and "write a poem about today's sunset" went straight to the web, and were
// answered with whatever it had for the words.
const TALK_START = /^(?:(?:so|well|and|but|ok|okay|hey|hi|bro|dude|today|yesterday|tonight|right now)[\s,]+)*(?:i|iam|i'm|im|i've|ive|i'll|my|we|we're|we've|our|me and|let's|lets)\b/i;
const TALK_LOOKUP = /\?|\b(?:what|who|whom|which|when|where|how (?:much|many|to)|is there|are there|tell me|find|search|look ?up|looking for|check|show|give|suggest|recommend|buy|book|prices?|cost|rates?|scores?|news|latest|newest|results?|weather|forecast|temperature|tickets?|versions?|released?|launched|announced|won|died|passed away|arrested|resigned|elected|retired)\b/i;
const WRITING_START = /^(?:(?:please|pls|can you|could you|would you|hey|bro)[\s,]+)*(?:write|compose|create|make|draft|give|tell|sing|suggest)\b.{0,60}\b(?:poems?|story|stories|jokes?|songs?|lyrics|shayari|kavithai|captions?|wish(?:es)?|greetings?|slogans?|riddles?|rap|haiku|quotes?)\b/i;
const WRITING_LOOKUP = /\b(?:news|latest|newest|current|prices?|scores?|results?|real|famous)\b/i;
const TRANSLATE_START = /^(?:(?:please|pls|can you|could you|would you|hey|bro)[\s,]+)*translate\b/i;

/** Starts like someone's own talk or a request to write: a time word alone doesn't make it a lookup. */
function isPersonalOrCreative(text) {
  const q = normalizeChatSpeak(text);
  return TALK_START.test(q) || WRITING_START.test(q) || TRANSLATE_START.test(q);
}

/** The same, with nothing in it to look up: never searched by the word rules. */
function isOwnTalk(text) {
  const q = normalizeChatSpeak(text);
  if (TRANSLATE_START.test(q)) return true;
  if (WRITING_START.test(q)) return !WRITING_LOOKUP.test(q);
  return TALK_START.test(q) && !TALK_LOOKUP.test(q);
}

const matches = (patterns, text) => patterns.some((rx) => rx.test(text));

/**
 * Whether a question should be searched on the web before it is answered.
 * `mode` is the chat mode; in TIMELESS_MODES only clearly-current questions
 * search.
 */
function needsLiveInfo(query, { mode } = {}) {
  const q = normalizeChatSpeak(query);
  if (!q || isAboutSelf(q) || isSmallTalk(q) || isFollowUpRequest(q)) return false;
  if (q.split(/\s+/).length <= 8 && FEELINGS_PATTERN.test(q)) return false;
  if (isOwnTalk(q)) return false;
  if (matches(LIVE_INFO_PATTERNS, q)) return true;
  if (TIMELESS_MODES.has(String(mode || "").toLowerCase())) return false;
  if (matches(CHAT_REFERENCE_PATTERNS, q)) return false;
  if (matches(LOOKUP_PATTERNS, q)) return true;
  if (matches(TIMELESS_PATTERNS, q)) return false;
  // Anything else that asks about the world. One word ("Kubernetes") is
  // usually a concept, not a lookup.
  return q.split(/\s+/).filter(Boolean).length >= 2;
}

module.exports = {
  FEELINGS_PATTERN, LIVE_INFO_PATTERNS, CHAT_REFERENCE_PATTERNS, LOOKUP_PATTERNS, TIMELESS_PATTERNS, TIMELESS_MODES,
  CHAT_SPEAK, PLAIN_SPEAK, ABOUT_SELF, ABOUT_SELF_SHORT, SMALL_TALK, FOLLOW_UP_REQUEST,
  normalizeChatSpeak, plainReading, comparedThings, isAboutSelf, isSmallTalk, isFollowUpRequest, isPersonalOrCreative, isOwnTalk, needsLiveInfo,
};
