const fixedFestival = (id, name, emoji, greeting, message, startMonth, startDay, endMonth, endDay) => ({
  id,
  name,
  emoji,
  greeting,
  message,
  matches(date) {
    const today = date.getMonth() * 100 + date.getDate();
    const start = (startMonth - 1) * 100 + startDay;
    const end = (endMonth - 1) * 100 + endDay;
    return start <= end ? today >= start && today <= end : today >= start || today <= end;
  },
});

const FESTIVALS = [
  fixedFestival("new-year", "New Year", "✦", "Here's to a brilliant new year.", "A fresh chapter is ready — what shall we create?", 12, 31, 1, 2),
  fixedFestival("pongal", "Pongal", "☀", "Iniya Pongal Nalvazhthukkal.", "A season of gratitude, sunshine and fresh beginnings.", 1, 14, 1, 17),
  fixedFestival("tamil-new-year", "Tamil New Year", "✦", "Happy Tamil New Year!", "Iniya Puthandu Vazhtukkal — wishing you a year of abundance, joy and peace.", 4, 14, 4, 14),
  fixedFestival("holi", "Holi", "✦", "Happy Holi.", "A festival filled with vibrant colours, joy and laughter.", 3, 1, 3, 31),
];

export function festiveThemeFor(date = new Date()) {
  const year = date.getFullYear();
  const diwaliByYear = {
    2025: [10, 20],
    2026: [11, 8],
    2027: [10, 29],
  };
  const diwali = diwaliByYear[year];
  const themes = FESTIVALS.filter((theme) => theme.matches(date));

  if (diwali) {
    const [month, day] = diwali;
    const diwaliDate = new Date(year, month - 1, day);
    const start = new Date(diwaliDate);
    start.setDate(start.getDate() - 3);
    const end = new Date(diwaliDate);
    end.setDate(end.getDate() + 1);
    const today = new Date(year, date.getMonth(), date.getDate());
    if (today >= start && today <= end) {
      themes.push({
        id: "diwali",
        name: "Diwali",
        emoji: "✦",
        greeting: "Happy Diwali.",
        message: "May this Festival of Lights brighten every idea.",
      });
    }
  }

  const priority = ["new-year", "pongal", "diwali", "tamil-new-year", "holi"];
  return themes.sort((a, b) => priority.indexOf(a.id) - priority.indexOf(b.id))[0] || null;
}
