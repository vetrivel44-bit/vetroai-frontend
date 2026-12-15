// A ```compare block: one thing per line, its name and an optional emoji, and
// optionally "| what to search photos for" when the name alone is ambiguous:
//
//   ```compare
//   Lion 🦁
//   Tiger 🐅
//   ```
//
//   ```compare
//   Jaguar 🐆 | jaguar animal
//   Leopard 🐆
//   ```
//
// A short caption may follow the name after " — ": "iPhone 📱 — Small screen".

const EMOJI = /(?:\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*\s*)+$/u;

export function parseCompare(code = "") {
  const seen = new Set();
  const items = [];
  for (const raw of String(code).split("\n")) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
    if (!line) continue;
    const [first, search] = line.split("|").map((s) => s.trim());
    const [label, ...rest] = first.split(/\s+[—–-]\s+/);
    const note = rest.join(" — ").replace(/[*_`]/g, "").trim().slice(0, 50);
    const emoji = (label.match(EMOJI)?.[0] || "").trim();
    const name = label.replace(EMOJI, "").replace(/[*_`]/g, "").trim().slice(0, 60);
    if (!name) continue;
    const query = (search || name).replace(EMOJI, "").trim().slice(0, 120);
    const key = query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ name, emoji, search: query, ...(note ? { note } : {}) });
    if (items.length === 4) break;
  }
  return items;
}

// A ```ratings block: scores for each thing, feature by feature, drawn as
// pairs of bars (a "comparison in graph").
//
//   ```ratings
//   title: Feature comparison graph
//   note: Illustrative ratings out of 10
//   items: iPhone, iPad
//   max: 10
//   Portability: 10, 6
//   Calling: 10, 4
//   ```
const KEYS = new Set(["title", "note", "items", "max"]);

export function parseRatings(code = "") {
  const out = { title: "", note: "", items: [], max: 0, rows: [] };
  for (const raw of String(code).split("\n")) {
    const line = raw.replace(/^\s*(?:[-*•])\s*/, "").trim();
    const at = line.indexOf(":");
    if (at < 1) continue;
    const key = line.slice(0, at).replace(/[*_`]/g, "").trim();
    const value = line.slice(at + 1).trim();
    const lower = key.toLowerCase();
    if (KEYS.has(lower)) {
      if (lower === "items") out.items = value.split(/\s*[,|]\s*/).map((v) => v.trim()).filter(Boolean).slice(0, 4);
      else if (lower === "max") out.max = Number(value) || 0;
      else out[lower] = value.slice(0, 120);
      continue;
    }
    // "8/10, 6/10" is two scores out of 10.
    const scores = value.replace(/\/\s*(?:5|10|100)\b/g, "").split(/\s*[,|;]\s*/).filter((v) => /\d/.test(v)).map((v) => Number(String(v).replace(/[^\d.-]/g, "")));
    if (!scores.length || scores.some((n) => !Number.isFinite(n))) continue;
    out.rows.push({ label: key.slice(0, 40), scores: scores.slice(0, 4) });
    if (out.rows.length === 12) break;
  }
  const width = Math.max(0, ...out.rows.map((r) => r.scores.length));
  if (!out.items.length) out.items = Array.from({ length: width }, (_, i) => `Option ${i + 1}`);
  const highest = Math.max(0, ...out.rows.flatMap((r) => r.scores));
  if (!out.max || out.max < highest) out.max = highest <= 5 ? 5 : highest <= 10 ? 10 : highest <= 100 ? 100 : highest;
  return out;
}
