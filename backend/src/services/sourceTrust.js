// Which search results are safe to lean on.
//
// A page is trusted when it is an official site (.gov, .edu, .nic.in) or a
// named outlet with an editor. A social post, a content farm or a clickbait
// headline is weak: it can be shown, but a claim that appears only there is
// not stated as fact. Everything else is unverified.

const TRUSTED_HOSTS = new Set([
  "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "theguardian.com",
  "nytimes.com", "washingtonpost.com", "wsj.com", "ft.com", "economist.com",
  "bloomberg.com", "nature.com", "science.org", "sciencemag.org", "nejm.org",
  "thelancet.com", "who.int", "cdc.gov", "nih.gov", "nasa.gov", "noaa.gov",
  "wikipedia.org", "britannica.com", "thehindu.com", "indianexpress.com",
  "hindustantimes.com", "ndtv.com", "livemint.com", "business-standard.com",
  "pib.gov.in", "rbi.org.in", "sebi.gov.in", "worldbank.org", "imf.org",
  "un.org", "europa.eu", "gov.uk", "whitehouse.gov", "cbi.nic.in",
  "supremecourt.gov.in", "eci.gov.in", "mospi.gov.in", "data.gov.in",
  "npr.org", "pbs.org", "aljazeera.com", "dw.com", "snopes.com", "politifact.com",
  "factcheck.org",
]);

const TRUSTED_TAIL = /\.(?:gov|mil|int|edu)(?:\.[a-z]{2})?$|\.gov\.[a-z]{2}$|\.(?:nic|ac)\.in$|\.edu\.[a-z]{2}$/;

const WEAK_HOST = /(?:^|\.)(?:blogspot|wordpress|medium|substack|quora|reddit|facebook|instagram|tiktok|pinterest|telegram|t)\.(?:com|me|org)$|(?:^|\.)(?:x|twitter)\.com$|(?:^|\.)rumorfix\.com$/;

// Known misinformation and satire. A joke or a hoax site is not a source.
const WEAK_HOSTS = new Set([
  "beforeitsnews.com", "naturalnews.com", "infowars.com", "worldtruth.tv",
  "yournewswire.com", "newspunch.com", "theonion.com", "babylonbee.com",
]);

const CLICKBAIT = /\b(?:you won'?t believe|shocking|doctors hate|one weird|gone viral|miracle cure|secret they|exposed|100% guaranteed)\b/i;

const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
};

/** "trusted" | "weak" | "unverified", plus a small rank adjustment. */
function judgeSource(result) {
  const host = hostOf(result?.url || result?.domain || "");
  const title = `${result?.title || ""} ${result?.snippet || result?.content || result?.description || ""}`;
  if (!host) return { host: "", tier: "unverified", boost: 0 };
  if (TRUSTED_HOSTS.has(host) || [...TRUSTED_HOSTS].some((known) => host === known || host.endsWith(`.${known}`)) || TRUSTED_TAIL.test(host)) {
    return { host, tier: "trusted", boost: 0.16 };
  }
  if (WEAK_HOSTS.has(host) || [...WEAK_HOSTS].some((known) => host === known || host.endsWith(`.${known}`)) || WEAK_HOST.test(host) || CLICKBAIT.test(title)) return { host, tier: "weak", boost: -0.22 };
  return { host, tier: "unverified", boost: 0 };
}

function annotateTrust(results) {
  return (results || []).map((result) => ({ ...result, trust: judgeSource(result).tier }));
}

/** A note for the model: which numbered sources to believe. */
function trustNote(results, numbers = []) {
  const rows = (results || []).map((result, i) => ({ n: numbers[i] || i + 1, ...judgeSource(result) })).filter((row) => row.host);
  if (!rows.length) return "";
  const line = rows.map((row) => `[${row.n}] ${row.host} — ${row.tier}`).join("; ");
  return `**Source check** (use this when you decide what is real): ${line}. Trusted means an official site or an established outlet. Prefer those. A claim that appears only on an unverified or weak source is not a fact: say it is unverified, or leave it out. When a trusted source contradicts a weak one, follow the trusted source and do not repeat the weak claim. If the trusted sources disagree with each other, say so instead of picking one silently.`;
}

module.exports = { judgeSource, annotateTrust, trustNote };
