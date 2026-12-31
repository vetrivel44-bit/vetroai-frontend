const DAY = 86400000;
const INDIA_OFFSET = 5.5 * 60 * 60 * 1000;

const rad = (degrees) => degrees * Math.PI / 180;
const sin = (degrees) => Math.sin(rad(degrees));
const dayNumber = (year, month, day) => Date.UTC(year, month, day) / DAY;
const localDayNumber = (date) => dayNumber(date.getFullYear(), date.getMonth(), date.getDate());
const isoDay = (day) => new Date(day * DAY).toISOString().slice(0, 10);

const fixedWindow = (year, startMonth, startDay, endMonth, endDay, peakMonth, peakDay) => ({
  start: dayNumber(year, startMonth, startDay),
  end: dayNumber(year, endMonth, endDay),
  peak: dayNumber(year, peakMonth, peakDay),
});

function newMoon(k) {
  const T = k / 1236.85;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T ** 2 - 0.000000150 * T ** 3 + 0.00000000073 * T ** 4;
  const E = 1 - 0.002516 * T - 0.0000074 * T ** 2;
  const M = 2.5534 + 29.10535670 * k - 0.0000014 * T ** 2 - 0.00000011 * T ** 3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T ** 2 + 0.00001238 * T ** 3 - 0.000000058 * T ** 4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T ** 2 - 0.00000227 * T ** 3 + 0.000000011 * T ** 4;
  const Omega = 124.7746 - 1.56375588 * k + 0.0020672 * T ** 2 + 0.00000215 * T ** 3;
  jde += -0.40720 * sin(Mp)
    + 0.17241 * E * sin(M)
    + 0.01608 * sin(2 * Mp)
    + 0.01039 * sin(2 * F)
    + 0.00739 * E * sin(Mp - M)
    - 0.00514 * E * sin(Mp + M)
    + 0.00208 * E ** 2 * sin(2 * M)
    - 0.00111 * sin(Mp - 2 * F)
    - 0.00057 * sin(Mp + 2 * F)
    + 0.00056 * E * sin(2 * Mp + M)
    - 0.00042 * sin(3 * Mp)
    + 0.00042 * E * sin(M + 2 * F)
    + 0.00038 * E * sin(M - 2 * F)
    - 0.00024 * E * sin(2 * Mp - M)
    - 0.00017 * sin(Omega)
    - 0.00007 * sin(Mp + 2 * M)
    + 0.00004 * sin(2 * Mp - 2 * F)
    + 0.00004 * sin(3 * M)
    + 0.00003 * sin(Mp + M - 2 * F)
    + 0.00003 * sin(2 * Mp + 2 * F)
    - 0.00003 * sin(Mp + M + 2 * F)
    + 0.00003 * sin(Mp - M + 2 * F)
    - 0.00002 * sin(Mp - M - 2 * F)
    - 0.00002 * sin(3 * Mp + M)
    + 0.00002 * sin(4 * Mp);
  return new Date((jde - 2440587.5) * DAY);
}

function diwaliPeak(year) {
  const boundary = dayNumber(year, 9, 17) * DAY;
  const last = dayNumber(year, 10, 20) * DAY;
  const approximate = Math.round((year - 2000) * 12.3685 + 9.5);
  for (let k = approximate - 4; k <= approximate + 4; k += 1) {
    const moon = newMoon(k);
    if (moon.getTime() < boundary) continue;
    if (moon.getTime() > last) break;
    const india = new Date(moon.getTime() + INDIA_OFFSET);
    let peak = dayNumber(india.getUTCFullYear(), india.getUTCMonth(), india.getUTCDate());
    if (india.getUTCHours() < 18) peak -= 1;
    return peak;
  }
  return null;
}

function easterPeak(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = (h + l - 7 * m + 114) % 31 + 1;
  return dayNumber(year, month, day);
}

function thanksgivingPeak(year) {
  const first = new Date(dayNumber(year, 10, 1) * DAY);
  const firstThursday = 1 + (4 - first.getUTCDay() + 7) % 7;
  return dayNumber(year, 10, firstThursday + 21);
}

export const diwaliDate = (year) => {
  const peak = diwaliPeak(year);
  return peak === null ? null : isoDay(peak);
};

export const easterDate = (year) => isoDay(easterPeak(year));

const EVENT_CONTENT = {
  "new-year": {
    name: "New Year",
    greeting: "Happy New Year",
    subtitle: "A fresh year, a fresh start — welcome to what’s next.",
    suggestions: [
      "Help me set meaningful goals for the new year",
      "Plan a fresh start for my habits this week",
      "Write an optimistic letter to my future self",
      "Suggest a fun New Year celebration at home",
      "Help me reflect on this year and plan next year",
    ],
  },
  christmas: {
    name: "Christmas",
    greeting: "Merry Christmas",
    subtitle: "Wishing you warmth, wonder, and a little Christmas magic.",
    suggestions: [
      "Help me plan a cozy Christmas evening",
      "Write a warm Christmas card for my family",
      "Suggest Christmas activities for kids",
      "Help me make a festive Christmas dessert",
      "Tell me the story and meaning of Christmas",
    ],
  },
  pongal: {
    name: "Pongal",
    greeting: "Happy Pongal",
    subtitle: "May your home be filled with prosperity, health, and joy.",
    suggestions: [
      "Help me plan a traditional Pongal celebration",
      "Suggest Pongal recipes and sweet dishes",
      "Tell me the story and meaning of Pongal",
      "Help me create a Pongal greeting for my family",
      "Plan a joyful Pongal day with family",
    ],
  },
  diwali: {
    name: "Diwali",
    greeting: "Happy Diwali",
    subtitle: "May your home glow with light, love, and new beginnings.",
    suggestions: [
      "Help me plan a safe and joyful Diwali evening",
      "Suggest Diwali sweets and snacks to make",
      "Tell me the story and meaning of Diwali",
      "Help me create a Diwali rangoli design",
      "Plan a family Diwali celebration at home",
    ],
  },
  halloween: {
    name: "Halloween",
    greeting: "Happy Halloween",
    subtitle: "A little spooky, a lot of fun — have a wonderful Halloween.",
    suggestions: [
      "Help me plan a fun Halloween night",
      "Suggest not-too-scary Halloween stories for kids",
      "Help me make a Halloween-themed party menu",
      "Create a playful Halloween card",
      "Tell me spooky folklore from around the world",
    ],
  },
  thanksgiving: {
    name: "Thanksgiving",
    greeting: "Happy Thanksgiving",
    subtitle: "Wishing you a table full of gratitude, food, and togetherness.",
    suggestions: [
      "Help me plan a Thanksgiving dinner menu",
      "Suggest a gratitude journal activity for family",
      "Tell me the history of Thanksgiving",
      "Help me write a Thanksgiving message",
      "Plan a cozy Thanksgiving gathering at home",
    ],
  },
  easter: {
    name: "Easter",
    greeting: "Happy Easter",
    subtitle: "Wishing you hope, renewal, and bright moments together.",
    suggestions: [
      "Help me plan a joyful Easter day",
      "Suggest Easter activities for kids",
      "Tell me the story and meaning of Easter",
      "Help me decorate Easter eggs",
      "Plan a family Easter brunch menu",
    ],
  },
};

const EVENT_DEFINITIONS = [
  { id: "new-year", priority: 30, window: (year) => ({
    start: dayNumber(year, 11, 27),
    end: dayNumber(year + 1, 0, 2),
    peak: dayNumber(year + 1, 0, 1),
  }) },
  { id: "christmas", priority: 20, window: (year) => fixedWindow(year, 11, 20, 11, 26, 11, 25) },
  { id: "pongal", priority: 20, window: (year) => fixedWindow(year, 0, 13, 0, 17, 0, 14) },
  { id: "diwali", priority: 10, window: (year) => {
    const peak = diwaliPeak(year);
    return peak === null ? null : { start: peak - 2, end: peak + 2, peak };
  } },
  { id: "halloween", priority: 20, window: (year) => fixedWindow(year, 9, 25, 9, 31, 9, 31) },
  { id: "thanksgiving", priority: 20, window: (year) => {
    const peak = thanksgivingPeak(year);
    return { start: peak - 1, peak, end: peak + 2 };
  } },
  { id: "easter", priority: 20, window: (year) => {
    const peak = easterPeak(year);
    return { start: peak - 2, end: peak + 1, peak };
  } },
];

export function getSeasonalEvent(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const today = localDayNumber(date);
  const year = date.getFullYear();
  const matches = [];
  for (let y = year - 1; y <= year + 1; y += 1) {
    for (const definition of EVENT_DEFINITIONS) {
      const window = definition.window(y);
      if (!window || today < window.start || today > window.end) continue;
      matches.push({
        id: definition.id,
        peak: window.peak,
        distance: Math.abs(today - window.peak),
        priority: definition.priority,
      });
    }
  }
  matches.sort((a, b) => a.distance - b.distance || a.priority - b.priority);
  const match = matches[0];
  if (!match) return null;
  return { id: match.id, ...EVENT_CONTENT[match.id], peak: isoDay(match.peak) };
}
