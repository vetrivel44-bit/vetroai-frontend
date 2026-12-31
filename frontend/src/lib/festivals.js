// Which festival the home screen dresses up for today, if any. The look comes
// on by itself at the start of the festival (by the clock of the person's own
// device) and goes away by itself after it; useFestival.js re-checks at
// midnight, so a tab left open changes too.
//
// Holi and Diwali follow the moon, so their main days are listed. They were
// worked out from the moon's position over India (Holi: the day after the
// evening of Phalguna's full moon; Diwali: the evening of Kartik's new moon)
// and checked against published calendars. Calendars sometimes differ by a day,
// so both looks run from the day before to the day after.

const HOLI = {
  2027: "03-22", 2028: "03-11", 2029: "03-01", 2030: "03-20", 2031: "03-09", 2032: "03-27",
  2033: "03-16", 2034: "03-05", 2035: "03-24", 2036: "03-12", 2037: "03-02", 2038: "03-21",
  2039: "03-11", 2040: "03-29", 2041: "03-18", 2042: "03-07", 2043: "03-25", 2044: "03-14",
  2045: "03-03", 2046: "03-22", 2047: "03-12", 2048: "03-01", 2049: "03-19", 2050: "03-09",
};

const DIWALI = {
  2027: "10-29", 2028: "10-17", 2029: "11-05", 2030: "10-26", 2031: "11-14", 2032: "11-02",
  2033: "10-22", 2034: "11-10", 2035: "10-30", 2036: "10-19", 2037: "11-07", 2038: "10-27",
  2039: "11-15", 2040: "11-04", 2041: "10-24", 2042: "11-12", 2043: "11-01", 2044: "10-20",
  2045: "11-08", 2046: "10-29", 2047: "10-18", 2048: "11-05", 2049: "10-26", 2050: "11-14",
};

const fixed = (from, to = from) => () => [from, to];
const around = (table) => (year) => {
  if (!table[year]) return null;
  const [month, day] = table[year].split("-").map(Number);
  return [new Date(year, month - 1, day - 1), new Date(year, month - 1, day + 1)].map(monthDay);
};
const monthDay = (date) => `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// `days(year)` gives the first and last day as "MM-DD", both included.
// `tone` is the painting's own brightness: it decides the colour of the words
// and icons on it, whatever theme the app is in.
export const FESTIVALS = [
  {
    id: "new-year", tone: "dark", days: fixed("01-01", "01-02"),
    title: "Happy New Year!",
    message: "Wishing you a bright, peaceful, and joyful year ahead.",
  },
  {
    id: "pongal", tone: "light", days: fixed("01-14", "01-17"),
    title: "Happy Pongal!",
    message: "Wishing you abundance, prosperity, and a bountiful harvest.",
  },
  {
    id: "holi", tone: "light", days: around(HOLI),
    title: "Happy Holi!",
    native: "होली की हार्दिक शुभकामनाएं!", lang: "hi",
    message: "Wishing you a festival filled with vibrant colors, joy, and laughter.",
  },
  {
    id: "tamil-new-year", tone: "light", days: fixed("04-14"),
    title: "Happy Tamil New Year!",
    native: "இனிய தமிழ்ப் புத்தாண்டு வாழ்த்துகள்!", lang: "ta",
    message: "Iniya Puthandu Vazhthukkal • Wishing you a year of abundance, joy, and peace.",
  },
  {
    id: "diwali", tone: "dark", days: around(DIWALI),
    title: "Happy Diwali!",
    message: "Wishing you a festival filled with light, joy, and prosperity.",
  },
  {
    id: "christmas", tone: "light", days: fixed("12-24", "12-26"),
    title: "Merry Christmas!",
    message: "Wishing you peace, warmth, and joy this holiday season.",
  },
  {
    id: "new-year-eve", tone: "dark", days: fixed("12-31"),
    title: "Happy New Year's Eve!",
    message: "One last evening of the year. Make it a warm one.",
    countdown: true,
  },
];

export const festivalById = (id) => FESTIVALS.find((festival) => festival.id === id) || null;

/** The festival being celebrated on `date` (the device's local day), or null. */
export function festivalFor(date = new Date()) {
  const today = monthDay(date);
  return FESTIVALS.find(({ days }) => {
    const span = days(date.getFullYear());
    return span && today >= span[0] && today <= span[1];
  }) || null;
}

/** `?festival=holi` shows a look on any day, to check it before its time. */
export function festivalFromUrl(search = "") {
  return festivalById(new URLSearchParams(search).get("festival"));
}

/** Milliseconds from `date` until its next local midnight. */
export function msToMidnight(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1) - date;
}

/** Time left in the year, for New Year's Eve: { hours, minutes, seconds, year }. */
export function untilNewYear(date = new Date()) {
  const year = date.getFullYear() + 1;
  const left = Math.max(0, Math.ceil((new Date(year, 0, 1) - date) / 1000));
  return { hours: Math.floor(left / 3600), minutes: Math.floor(left / 60) % 60, seconds: left % 60, year };
}
