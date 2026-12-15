// Names and abstracts as scholarly indexes give them (paperSearch, paperService).

/** "Alice B. Smith" -> { given: "Alice B.", family: "Smith" }. */

// ── Sources ──────────────────────────────────────────────────────────────

/** "Alice B. Smith" -> { given: "Alice B.", family: "Smith" }. */
function splitName(name) {
  const clean = String(name || "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (clean.includes(",")) {
    const [family, given] = clean.split(",").map((s) => s.trim());
    return { given: given || "", family: family || clean };
  }
  const parts = clean.split(" ");
  if (parts.length === 1) return { given: "", family: parts[0] };
  // "van der Berg", "de la Cruz": the particle stays with the family name.
  let i = parts.length - 1;
  while (i > 1 && /^(van|von|der|den|de|del|della|da|di|la|le|du|bin|al)$/i.test(parts[i - 1])) i--;
  return { given: parts.slice(0, i).join(" "), family: parts.slice(i).join(" ") };
}

/** OpenAlex keeps abstracts as word -> positions; this puts them back in order. */
function abstractFromIndex(index) {
  if (!index || typeof index !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const p of Array.isArray(positions) ? positions : []) if (Number.isInteger(p) && p < 5000) words[p] = word;
  }
  return words.filter(Boolean).join(" ");
}

module.exports = { splitName, abstractFromIndex };
