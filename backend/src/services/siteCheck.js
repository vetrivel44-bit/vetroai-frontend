// "Is this really the official website of someone known?"
//
// The Computer agent opens only websites it can trust (frontend
// src/lib/trustedSites.js). Its list can't name every university, hospital,
// electricity board and airline, so a site it doesn't know is looked up here:
// Wikidata records the official website of each organisation, and only an
// organisation that also has a Wikipedia article counts. A lookalike
// ("passport-seva.in") is nobody's official website, so it stays unknown.

const logger = require("../utils/logger");

const SPARQL_URL = "https://query.wikidata.org/sparql";
const USER_AGENT = "VetroAI-SiteCheck/1.0";
const TIMEOUT_MS = 6000;
const CACHE_MAX = 5000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const cache = new Map(); // host -> { at, result }

// Anyone can have a page under these: the address says nothing about who made it.
const SHARED = /(?:^|\.)(?:github\.io|gitlab\.io|pages\.dev|workers\.dev|netlify\.app|vercel\.app|web\.app|firebaseapp\.com|herokuapp\.com|onrender\.com|blogspot\.[a-z.]+|wordpress\.com|wixsite\.com|weebly\.com|webflow\.io|myshopify\.com|square\.site|godaddysites\.com|glitch\.me|surge\.sh|replit\.app|carrd\.co|notion\.site|sites\.google\.com|forms\.gle|bit\.ly|tinyurl\.com|t\.co|linktr\.ee|cutt\.ly)$/i;
const TWO_PART = /\.(?:co|com|org|net|gov|ac|edu|res|gen|firm|ind|nic|bank|or|ne|go)\.[a-z]{2}$/i;

/** A host name, or "" when it isn't one (an IP address, a file, something odd). */
function cleanHost(raw) {
  const host = String(raw || "").trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  if (host.length > 120 || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host)) return "";
  return host;
}

/** "apply.example.ac.in" -> "example.ac.in" */
function mainDomain(host) {
  return host.split(".").slice(TWO_PART.test(`.${host}`) ? -3 : -2).join(".");
}

const queryFor = (hosts) => {
  const urls = hosts.flatMap((h) => ["https", "http"].flatMap((p) => ["www.", ""].flatMap((w) => ["/", "", "/en/", "/en"].map((e) => `<${p}://${w}${h}${e}>`))));
  return `SELECT ?name WHERE { VALUES ?url { ${urls.join(" ")} } ?item wdt:P856 ?url . ?page schema:about ?item ; schema:isPartOf ?wiki . ?wiki wikibase:wikiGroup "wikipedia" . OPTIONAL { ?item rdfs:label ?name . FILTER(LANG(?name) = "en") } } LIMIT 1`;
};

/** Asks Wikidata. Resolves to { found, name }. Tests replace it. */
let ask = async (hosts) => {
  const url = new URL(SPARQL_URL);
  url.searchParams.set("format", "json");
  url.searchParams.set("query", queryFor(hosts));
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/sparql-results+json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Wikidata ${res.status}`);
  const rows = (await res.json())?.results?.bindings || [];
  return { found: rows.length > 0, name: rows[0]?.name?.value || "" };
};

/**
 * { host, verified, of }: verified when the site is the recorded official
 * website of a known organisation; `of` is its name. When it can't be looked
 * up, `verified` is null: not known, which is not a yes.
 */
async function checkSite(raw) {
  const host = cleanHost(raw);
  if (!host || SHARED.test(host)) return { host, verified: false, of: "" };
  const kept = cache.get(host);
  if (kept && Date.now() - kept.at < CACHE_TTL_MS) return kept.result;
  try {
    const { found, name } = await ask([...new Set([host, mainDomain(host)])]);
    const result = { host, verified: Boolean(found), of: String(name || "").slice(0, 120) };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(host, { at: Date.now(), result });
    return result;
  } catch (err) {
    logger.warn("siteCheck.failed", { error: err.message });
    return { host, verified: null, of: "" };
  }
}

module.exports = { checkSite, cleanHost, mainDomain, queryFor, setAsk: (fn) => { ask = fn; }, clearCache: () => cache.clear() };
