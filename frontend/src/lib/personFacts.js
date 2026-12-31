// What goes into a form about the person has to come from the person.
//
// Booking darshan at Tirupati, the agent met "Native place", had no answer,
// and wrote "Tirupati". It was told not to make things up, and did all the
// same. So each value it wants to put in a field about the person is held
// against what they said (this chat, their memories). One they never said is
// not typed: the agent has to ask for it.

const PEOPLE_NAMED = String.raw`(?:pilgrim|passenger|devotee|full|first|last|middle|given|applicant|guest|visitor|traveller|traveler|customer|contact|patient|student|candidate|your|sur|family|person|member|primary|lead|billing|account\s*holder)`;
// What a field asks for, by its label. The first that fits.
const KINDS = [
  ["skip", /\b(?:user\s*name|login|password|otp|captcha|coupon|promo|voucher|card|cvv|upi|file|search|quantity|number of|no\.? of|how many|company|organi[sz]ation|bank|branch|temple|theatre|cinema|hotel|store|shop|centre|center|office|slot|product|exam|college|age\s*group)\b/i],
  ["birthplace", /\b(?:place|city|town|district|state|country)\s*of\s*birth\b|\bbirth\s*(?:place|city|town|district|state|country)\b/i],
  ["native", /\bnative\b|\bhome\s*town\b|\bhail(?:ing)?\s*from\b|\b(?:where|which place) (?:are|do) you\b[^?]*\bfrom\b/i],
  ["birthdate", /\b(?:date\s*of\s*birth|birth\s*(?:date|day)|d\.?o\.?b\.?)(?![a-z])/i],
  ["gender", /\b(?:gender|sex|salutation)\b|^\W*title\b/i],
  ["email", /\be-?mail\b/i],
  ["phone", /\b(?:mobile|phone|telephone|whats\s*app|contact\s*(?:no|num|number)|cell)\b/i],
  ["told", /\b(?:father|mother|husband|wife|spouse|guardian|parent|nominee|relative|emergency)(?:'?s)?\b|\bgoth?ra(?:m)?\b|\bnakshatra(?:m)?\b|\b(?:birth\s*)?star\b|\bra(?:a)?s[hi]?i\b|\bcaste\b|\breligion\b|\bcommunity\b|\boccupation\b|\bprofession\b|\bincome\b|\bblood\b|\bmarital\b|\bqualification\b|\bnationality\b|\bheight\b|\bweight\b/i],
  ["id", /\b(?:aadh?aar|passport|pan|voter|licen[cs]e|ration|id(?:entity)?(?:\s*(?:proof|card))?)\b[^a-z]*(?:card\s*)?(?:no\b|num|number|#)|^\W*aadh?aar\W*$|\bid\s*proof\s*(?:no|number)\b/i],
  ["age", /\bage\b/i],
  ["name", new RegExp(String.raw`\b${PEOPLE_NAMED}\s*'?s?\s*name\b|^\W*name\b|\bname\s*(?:of|as|\(|\*)|\bsurname\b`, "i")],
  ["home", /\b(?:address|house|door\s*no|flat|street|locality|village|taluk|pin\s*code|pincode|postal\s*code|post\s*code|zip)\b|\b(?:your|residen\w*|permanent|present|current|home)\s+(?:city|town|place|state|district|country)\b/i],
  // "City" alone may be where they live or what they are looking for.
  ["maybeHome", /^\W*(?:select\s+|enter\s+|choose\s+)?(?:city|town|place|state|district|country)(?:\s*\/\s*\w+)*\W*$/i],
];
const ABOUT_SOMEONE = new RegExp(String.raw`\b(?:${PEOPLE_NAMED}\s*name|age|aadh?aar|date\s*of\s*birth|gender|mobile|phone)\b|^\W*name\b`, "i");

/** What this field asks about the person, or "". */
export function factAsked(label, items = []) {
  const text = String(label || "").trim();
  const kind = KINDS.find(([, re]) => re.test(text))?.[0] || "";
  if (kind === "skip") return "";
  if (kind === "maybeHome") return (items || []).some((i) => ABOUT_SOMEONE.test(String(i.name || ""))) ? "home" : "";
  return kind;
}

const SINCE = /\(They have since said: "([\s\S]*?)"\. Carry on/g;
/**
 * Everything the person said. `answers`: what they wrote when asked for
 * something, which may be a bare "Salem, 28". `area`: where they are now.
 */
export function saidBy({ goal = "", messages = [], memories = [], area = "" } = {}) {
  const texts = [goal, ...messages, ...memories].map((t) => String(t || ""));
  return { all: texts.join("\n"), parts: texts.flatMap((t) => t.split(/[\n.;!?]+|,(?=\s*(?:i|my|and|we|from|native|live)\b)/i)), answers: [...texts.join("\n").matchAll(SINCE)].map((m) => m[1]).join("\n"), area: String(area || "") };
}

const plain = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const wordsIn = (s) => plain(s).match(/[\p{L}\p{N}]+/gu) || [];
const digits = (s) => String(s || "").replace(/\D/g, "");
const has = (text, value, share = 1) => {
  const known = wordsIn(text);
  const wanted = wordsIn(value).filter((w) => w.length > 1 || /\d/.test(w));
  if (!wanted.length) return true;
  const found = wanted.filter((w) => known.some((k) => k === w || (w.length >= 3 && k.startsWith(w)))).length;
  return found / wanted.length >= share;
};
const PLACE_SAID = {
  native: /\bnative\b|\bhome\s*town\b|\b(?:i\s*am|i'?m|we\s*are|we'?re|comes?|hails?|belongs?)\s+(?:from|to)\b/i,
  birthplace: /\bborn\b|\bbirth\b/i,
  home: /\b(?:live|lives|living|lived|reside|resides|residing|resident|stay|stays|staying|address|home|house|native|settled)\b|\bmy\s+(?:place|city|town|village|district|state|pin\s*code)\b|\b(?:i\s*am|i'?m)\s+from\b/i,
};
const GENDER_SAID = {
  female: /\b(?:female|woman|women|girl|lady|she|her|mrs|ms|miss|wife|mother|mom|mum|daughter|sister|aunt|grandmother|niece)\b/i,
  male: /\b(?:male|man|men|boy|gentleman|he|him|his|mr|husband|father|dad|son|brother|uncle|grandfather|nephew)\b/i,
};
const genderOf = (value) => (/\b(?:female|woman|mrs|ms|miss|smt|kumari|f)\b/i.test(value) ? "female" : /\b(?:male|man|mr|shri|master|m)\b/i.test(value) ? "male" : "");
const GENDER_CHOICE = /^\W*(?:male|female|mr|mrs|ms|miss|smt|shri)\W*$/i;

/** Did the person say this? */
export function wasSaid(kind, value, said) {
  const text = String(value || "").trim();
  if (!kind || !text || /^(?:-+|select|choose)\b/i.test(text)) return true;
  // Said in another script, it can't be compared with what is typed in English.
  if (/(?!\p{Script=Latin})\p{L}/u.test(said.all) && ["name", "native", "birthplace", "home", "told", "gender"].includes(kind)) return !namesTheGoal(text, said);
  if (kind === "phone") return digits(text).length < 4 || digits(said.all).includes(digits(text).slice(-10));
  if (kind === "id") return plain(said.all).replace(/[\s-]/g, "").includes(plain(text).replace(/[\s-]/g, ""));
  if (kind === "email") return plain(said.all).includes(plain(text));
  if (kind === "age") return (said.all.match(/\d+/g) || []).includes(digits(text)) || /\b(?:19|20)\d\d\b/.test(said.all);
  if (kind === "birthdate") {
    const known = (said.all.match(/\d+/g) || []).map(Number);
    const wanted = (text.match(/\d+/g) || []).map(Number);
    const year = wanted.find((n) => n > 1900);
    return year ? known.includes(year) || known.includes(year % 100) : wanted.every((n) => known.includes(n));
  }
  if (kind === "gender") return genderOf(text) ? GENDER_SAID[genderOf(text)].test(said.all) : has(said.all, text);
  if (kind === "name" || kind === "told") return has(said.all, text);
  // A place. Being named in the goal isn't enough: that is where they are going.
  const about = said.parts.filter((p) => PLACE_SAID[kind].test(p)).join("\n");
  const home = `${about}\n${said.answers}${kind === "home" ? `\n${said.area}` : ""}`;
  return has(home, text, kind === "home" ? 0.6 : 1);
}
const namesTheGoal = (value, said) => has(said.all, value) && !has(said.answers, value) && !said.parts.some((p) => (PLACE_SAID.home.test(p) || PLACE_SAID.native.test(p)) && has(p, value));

/**
 * The note for an action that would put in something the person never said,
 * or "". `mayGuessGender`: a bus seat may go by the name's usual gender, an
 * official form may not. The state and country follow from a city they gave.
 */
export function madeUp(action, { items = [], said, mayGuessGender = true } = {}) {
  if (!said || !action) return "";
  const label = String(action.item || action.field || "").trim();
  let kind = "";
  let value = "";
  if (["type", "paste"].includes(action.action)) { kind = factAsked(label, items); value = action.text; }
  else if (action.action === "select") { kind = factAsked(label, items); value = action.option; }
  else if (action.action === "click" && GENDER_CHOICE.test(label)) { kind = "gender"; value = label; }
  if (!kind || (kind === "gender" && mayGuessGender) || wasSaid(kind, value, said)) return "";
  const gaveHome = said.parts.some((p) => PLACE_SAID.home.test(p)) || Boolean(said.answers);
  if (/\b(?:state|country|district|pin\s*code|pincode|postal|zip|nationality)\b/i.test(label) && gaveHome) return "";
  const what = kind === "gender" ? "gender" : label.replace(/[*:]+/g, "").trim();
  return `"${what}" was NOT filled in with "${String(value).slice(0, 60)}": the person never said that about themselves${["native", "home", "birthplace"].includes(kind) ? " (where they are going is not where they are from)" : ""}. Leave it empty, fill in the rest, then ask for it in "needs" with everything else that is missing`;
}
/** What to ask for, in a few words. */
export const askFor = (action) => (GENDER_CHOICE.test(String(action?.item || "")) ? "your gender" : `your ${String(action?.item || action?.field || "details").replace(/[*:]+/g, "").trim().toLowerCase()}`);

export const FACTS_INSTRUCTIONS = `DETAILS ABOUT THE PERSON (name, age, gender, native place, address, city, phone, mail, father's name, gothram, star, ID number …) go into a form only if they told you. Not the place they are travelling to, not the temple's town, not an example, not the first choice in a list. If a field is required and you don't know it, leave it, fill in all the others, then stop once and ask for everything missing together in "needs". A field that isn't required and isn't known stays empty. When you type or choose something in a form, and you give x and y instead of a number, add "field": the field's label.`;
