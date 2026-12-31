// "Book the 7 pm show of X, seats F7 and F8": what they named is what they
// get. The agent decides what was left open, never what was asked for. A
// different pooja, show or seat, chosen quietly because the right one was
// harder to find, is worse than no booking.

const BOOKS = /\b(?:book|reserve|buy|order|get)\b/i;
const ONLY_ASKING = /^\s*(?:how|what|which|when|where|why|who|can i|should|is|are|tell me|explain)\b/i;
export const isBookingJob = (goal = "") => BOOKS.test(String(goal)) && !ONLY_ASKING.test(String(goal));

const SEAT = String.raw`(?:[A-Z]{1,2}\s?-?\s?\d{1,3}|\d{1,3}(?:-?[A-Z]{1,2}\b)?)`;
const SEATS = new RegExp(String.raw`\b(?:seats?|berths?)\s*(?:(?:nos?|numbers?|num)\b\.?)?\s*[:#-]?\s*(${SEAT}\b(?:\s*(?:,|and|&|or)\s*(?:seat\s*)?${SEAT}\b(?!\s*(?:am|pm|people|persons?|adults?|tickets?|:)))*)(?!\s*(?:am|pm|people|persons?|adults?|members?|tickets?|:\d))`, "gi");
const tidy = (s) => String(s || "").toUpperCase().replace(/[\s-]/g, "");
/** The seats they named: ["F7", "F8"]. "2 seats" and "seats for 4" name none. */
export function seatsAsked(goal = "") {
  const out = [];
  for (const m of String(goal).matchAll(SEATS)) for (const one of m[1].match(new RegExp(SEAT, "gi")) || []) if (!/^(?:AM|PM)$/i.test(one)) out.push(tidy(one));
  return [...new Set(out)];
}
/** The seat this button is, or "": "Seat F7, ₹190", "F7". A bare number may be a date. */
export function seatOf(name = "") {
  const text = String(name).trim();
  const said = text.match(new RegExp(String.raw`\b(?:seat|berth)\s*(?:(?:no|number)\b\.?)?\s*[:#-]?\s*(${SEAT})\b`, "i"))?.[1];
  const bare = text.match(/^([A-Z]{1,2}\s?-?\s?\d{1,3})(?=$|[\s,(₹])/i)?.[1];
  return tidy(said || bare || "");
}
/** Why this seat isn't chosen, or "". */
export function wrongSeat(action, goal = "") {
  if (action?.action !== "click") return "";
  const asked = seatsAsked(goal);
  const seat = seatOf(action.item);
  if (!asked.length || !seat || asked.includes(seat)) return "";
  return `Seat ${seat} was NOT chosen: they asked for ${asked.join(" and ")}. Choose exactly that. If it's taken or isn't there, reply done with success false, say so, and give the nearest free seats in "needs" for them to pick from`;
}

export const EXACT_INSTRUCTIONS = `EXACTLY WHAT THEY ASKED FOR. First pick out of the goal everything they named: which pooja, seva or darshan; which film, its language and format; which theatre, bus, train or class; the date; the time; the seat numbers; how many people; any price limit. Those are fixed:
- Read the whole list before choosing: names can be alike ("Archanai" and "Sahasranama Archanai", a film and its sequel, 7:00 AM and 7:00 PM). Scroll or use the search or filter if theirs isn't on screen.
- The date: count "tomorrow" or "Saturday" from today's date, and check that the page shows that day.
- The number of people or tickets: set it, and don't leave the page's own number.
- Seats: choose the seats they named by their number. Seats taken are grey or crossed out. After choosing, check that the page says those seats.
- If what they named is sold out, closed or not there, don't take another in its place: reply done with success false, say what isn't available, and give the closest choices in "needs". Only if they said "any" or "or similar" may you choose.
- What they did not name is yours to decide.`;

/** Added to the check of a finished booking. */
export const BOOKING_CHECK = `Before you say it's done, go through the goal once more, one thing at a time (what, which, date, time, seats, how many, whose name), and compare each with what this page shows. If one is different, correct it now. If one can't be seen here, look for a summary or "details" on this page, else go by what your notes and the action log say you chose. Never go back from a payment page only to look: the seats are held for this visit, and could be lost. In the final summary give each of them as the page shows it, and the total price.`;
