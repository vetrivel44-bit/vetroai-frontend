// Which search results are safe to lean on.
//
// A search may use a page only when it is trusted: an official site
// (.gov, .edu, .mil, .nic.in, .ac.in) or a named outlet with an editor.
// A blog, a social post, a content farm and an unknown site are not searched
// as sources. A news-aggregator link is judged by the publisher it points at,
// not by Google or Yahoo.

const { subjectFor, subjectRole, domainsFor } = require("./sourceSubjects");

const TRUSTED_HOSTS = new Set([
  "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "theguardian.com",
  "nytimes.com", "washingtonpost.com", "wsj.com", "ft.com", "economist.com",
  "bloomberg.com", "nature.com", "science.org", "sciencemag.org", "nejm.org",
  "thelancet.com", "pnas.org", "cell.com", "who.int", "cdc.gov", "nih.gov",
  "nasa.gov", "noaa.gov", "wikipedia.org", "britannica.com", "merriam-webster.com",
  "thehindu.com", "indianexpress.com", "hindustantimes.com", "ndtv.com",
  "livemint.com", "business-standard.com", "pib.gov.in", "rbi.org.in",
  "sebi.gov.in", "worldbank.org", "imf.org", "un.org", "unicef.org", "oecd.org",
  "europa.eu", "gov.uk", "whitehouse.gov", "cbi.nic.in", "supremecourt.gov.in",
  "eci.gov.in", "mospi.gov.in", "data.gov.in", "npr.org", "pbs.org",
  "aljazeera.com", "dw.com", "snopes.com", "politifact.com", "factcheck.org",
  "arxiv.org", "developer.mozilla.org", "mozilla.org", "w3.org", "python.org",
  "rfc-editor.org", "ietf.org", "ourworldindata.org",
]);

// Second search, when the open web did not return enough trusted pages.
// Tavily's include_domains takes names, not ".gov", so official suffixes are
// still accepted by judgeSource on the first pass.
const TRUSTED_DOMAINS = [
  "wikipedia.org", "britannica.com", "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk",
  "theguardian.com", "nytimes.com", "nature.com", "science.org", "nejm.org", "thelancet.com",
  "who.int", "nih.gov", "cdc.gov", "nasa.gov", "arxiv.org", "thehindu.com", "indianexpress.com",
  "pib.gov.in", "rbi.org.in", "worldbank.org", "imf.org", "snopes.com", "developer.mozilla.org",
];

const TRUSTED_TAIL = /\.(?:gov|mil|int|edu)(?:\.[a-z]{2})?$|\.gov\.[a-z]{2}$|\.(?:nic|ac)\.in$|\.edu\.[a-z]{2}$/;

const WEAK_HOST = /(?:^|\.)(?:blogspot|wordpress|medium|substack|quora|reddit|facebook|instagram|tiktok|pinterest|telegram|t)\.(?:com|me|org)$|(?:^|\.)(?:x|twitter)\.com$|(?:^|\.)rumorfix\.com$/;

// Known misinformation and satire. A joke or a hoax site is not a source.
const WEAK_HOSTS = new Set([
  "beforeitsnews.com", "naturalnews.com", "infowars.com", "worldtruth.tv",
  "yournewswire.com", "newspunch.com", "theonion.com", "babylonbee.com",
]);

const CLICKBAIT = /\b(?:you won'?t believe|shocking|doctors hate|one weird|gone viral|miracle cure|secret they|exposed|100% guaranteed)\b/i;

// Google News and Yahoo wrap the real article. The publisher is what counts.
const WRAPPERS = new Set(["news.google.com", "news.yahoo.com"]);

const PUBLISHER_RULES = [
  [/reuters/, "reuters.com"],
  [/associated press|\bap news\b|^ap$/, "apnews.com"],
  [/\bbbc\b/, "bbc.com"],
  [/the guardian/, "theguardian.com"],
  [/new york times/, "nytimes.com"],
  [/washington post/, "washingtonpost.com"],
  [/wall street journal|\bwsj\b/, "wsj.com"],
  [/financial times/, "ft.com"],
  [/the economist|^economist$/, "economist.com"],
  [/bloomberg/, "bloomberg.com"],
  [/the hindu/, "thehindu.com"],
  [/indian express/, "indianexpress.com"],
  [/hindustan times/, "hindustantimes.com"],
  [/\bndtv\b/, "ndtv.com"],
  [/livemint/, "livemint.com"],
  [/business standard/, "business-standard.com"],
  [/al jazeera/, "aljazeera.com"],
  [/\bnpr\b/, "npr.org"],
  [/\bpbs\b/, "pbs.org"],
  [/deutsche welle/, "dw.com"],
  [/^nature$/, "nature.com"],
  [/wikipedia/, "wikipedia.org"],
  [/britannica/, "britannica.com"],
  [/world health organization/, "who.int"],
  [/press information bureau|^pib$/, "pib.gov.in"],
];

const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
};

function publisherHost(name) {
  const n = String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!n) return "";
  for (const [re, host] of PUBLISHER_RULES) if (re.test(n)) return host;
  return "";
}

/** The site that actually published the page, not the news wrapper around it. */
function sourceHost(result) {
  const direct = hostOf(result?.url || result?.domain || "");
  if (!WRAPPERS.has(direct)) return direct;
  return hostOf(result?.sourceUrl || result?.source_url || "") || publisherHost(result?.source) || direct;
}

function isKnownTrusted(host) {
  if (!host) return false;
  if (TRUSTED_HOSTS.has(host) || TRUSTED_TAIL.test(host)) return true;
  for (const known of TRUSTED_HOSTS) {
    if (host.endsWith(`.${known}`)) return true;
  }
  return false;
}

function isKnownWeak(host) {
  if (!host) return false;
  if (WEAK_HOSTS.has(host) || WEAK_HOST.test(host)) return true;
  for (const known of WEAK_HOSTS) {
    if (host.endsWith(`.${known}`)) return true;
  }
  return false;
}

/** "trusted" | "weak" | "unverified". A site that is the record for this question ranks above a general outlet. */
function judgeSource(result, query = "") {
  const host = sourceHost(result);
  const title = `${result?.title || ""} ${result?.snippet || result?.content || result?.description || ""}`;
  if (!host) return { host: "", tier: "unverified", boost: 0, role: "" };
  const role = subjectRole(host, query);
  if (role === "primary") return { host, tier: "trusted", boost: 0.75, role };
  if (role === "also") return { host, tier: "trusted", boost: 0.5, role };
  if (isKnownTrusted(host)) return { host, tier: "trusted", boost: 0.28, role: "trusted" };
  if (isKnownWeak(host) || CLICKBAIT.test(title)) return { host, tier: "weak", boost: -0.4, role: "" };
  return { host, tier: "unverified", boost: 0, role: "" };
}

/** Pages an answer is allowed to use. The sites for this subject count; other unknown sites do not. */
function onlyTrusted(results, query = "") {
  return (results || []).filter((result) => judgeSource(result, query).tier === "trusted");
}

function annotateTrust(results, query = "") {
  return (results || []).map((result) => ({ ...result, trust: judgeSource(result, query).tier }));
}

/** A note for the model: which numbered sources to believe, and which are the sites for this subject. */
function trustNote(results, numbers = [], query = "") {
  const rows = (results || []).map((result, i) => ({ n: numbers[i] || i + 1, ...judgeSource(result, query) })).filter((row) => row.host);
  if (!rows.length) return "";
  const line = rows.map((row) => `[${row.n}] ${row.host} — ${row.role === "primary" ? "primary for this" : row.tier}`).join("; ");
  const subject = subjectFor(query);
  const where = subject
    ? `This question is about ${subject.label}. Look it up on the sites that keep that record (${domainsFor(query).join(", ")}), and prefer a primary site over a general news page.`
    : "Only official sites and established outlets are included.";
  return `**Source check** (use this when you decide what is real): ${line}. ${where} A claim that is not on these pages is not a fact: leave it out. When two trusted sources disagree, say so instead of picking one silently.`;
}

module.exports = { judgeSource, annotateTrust, trustNote, onlyTrusted, sourceHost, TRUSTED_DOMAINS, subjectFor, domainsFor };
