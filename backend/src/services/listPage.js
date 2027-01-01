// The page that holds a whole list ("List of districts of Tamil Nadu"), as
// text for a model to copy the names from. From memory two models both forgot
// Mayiladuthurai, the newest one but one, and agreed that there are 37.

const TIMEOUT_MS = 5000;
const PAGE_MAX = 16_000;
const ROW_MAX = 150;
const MIN_ROWS = 4;

let getJson = async (url) => {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "VetroAI/1.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

/** Wiki markup as plain words. */
function plain(text) {
  let out = String(text || "")
    .replace(/<!--[\s\S]{0,4000}?-->/g, " ").replace(/<ref[^<>]*\/>/gi, " ").replace(/<ref[^<>]*>[\s\S]{0,3000}?<\/ref>/gi, " ")
    .replace(/\[\[(?:file|image):[^[\]]*(?:\[\[[^[\]]*\]\][^[\]]*)*\]\]/gi, " ");
  // {{flag|India}} is India; the inner ones first.
  for (let i = 0; i < 4 && out.includes("{{"); i++) {
    out = out.replace(/\{\{([^{}]*)\}\}/g, (_m, inner) => {
      const parts = inner.split("|").slice(1).filter((p) => !p.includes("="));
      return /^\s*(?:cite|sfn|efn|main|see also|short desc|use |coord|legend|refn|citation)/i.test(inner) ? " " : ` ${parts[0] || ""} `;
    });
  }
  return out.replace(/\[\[(?:[^[\]|]*\|)?([^[\]]*)\]\]/g, "$1").replace(/\[https?:\S+\s*([^\]]*)\]/g, "$1").replace(/<[^<>]*>/g, " ").replace(/'{2,}/g, "");
}

/** The longest table of a page, a row to a line, after the page's first words; or the page's text. */
function listText(wikitext) {
  const words = plain(wikitext);
  const tables = [];
  for (let from = words.indexOf("{|"); from >= 0; from = words.indexOf("{|", from + 2)) {
    const end = words.indexOf("\n|}", from);
    const rows = words.slice(from, end < 0 ? undefined : end).split(/\n\|-[^\n]*/).slice(1)
      .map((row) => row.split(/\n\s*[|!]|\|\||!!/).map((c) => c.replace(/^(?:\s*[\w-]+\s*=\s*"?[^"|]*"?\s*)+\|/, "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" | ").slice(0, ROW_MAX))
      .filter((row) => /\p{L}{2}/u.test(row));
    tables.push(rows);
  }
  const best = tables.sort((a, b) => b.length - a.length)[0] || [];
  const numbers = (/\n\s*\|\s*(?:number|current_number)\s*=\s*([^\n]{1,60})/i.exec(String(wikitext)) || [])[1]?.replace(/[{<][\s\S]*/, "");
  const intro = words.replace(/\{\|[\s\S]*?\n\|\}/g, " ").replace(/^\s*[|{}!].*$/gm, " ").replace(/\s+/g, " ").trim();
  const head = `${numbers ? `Number: ${numbers.trim()}\n` : ""}${intro.slice(0, 900)}`;
  return best.length >= MIN_ROWS ? `${head}\n\nThe page's table:\n${best.join("\n")}`.slice(0, PAGE_MAX) : intro.slice(0, PAGE_MAX);
}

/** The Wikipedia page found for `title`: { title, text }, or null. */
async function listPage(title) {
  const wanted = String(title || "").replace(/[^\p{L}\p{M}\p{N}\s.,'()-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  if (wanted.length < 4) return null;
  const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", generator: "search", gsrsearch: wanted, gsrlimit: "1", gsrnamespace: "0", prop: "revisions", rvprop: "content", rvslots: "main" });
  const page = (await getJson(`https://en.wikipedia.org/w/api.php?${params}`))?.query?.pages?.[0];
  const text = listText(page?.revisions?.[0]?.slots?.main?.content || "");
  return text.length > 200 ? { title: page.title, text } : null;
}

module.exports = { listPage, listText, setGetJson: (fn) => { getJson = fn; } };
