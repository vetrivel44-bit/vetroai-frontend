// "Choose the nearest boarding point": which of the places listed on a booking
// page is closest to the person.
//
// The screen agent sees a list of names ("Koyambedu", "Perungalathur",
// "Guindy (Opp Metro)") and used to stop and ask which one to pick, because
// nothing told it where the person is or how far each one was. It now sends
// the names here; each is looked up on the map and measured, so the choice is
// a distance, not a guess.

const logger = require("../utils/logger");
const { distanceMeters, areaName } = require("./nearbyService");

const PHOTON_URL = "https://photon.komoot.io/api/";
const NOMINATIM_SEARCH = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "VetroAI-Maps/1.0";
const LOOKUP_TIMEOUT_MS = 4000;
const MAX_PLACES = 40;
const AT_ONCE = 6;
// A stop further than this from the city (or the person) is another place
// with the same name.
const SAME_CITY_METERS = 90_000;
const CACHE_MAX = 2000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const cache = new Map();

/** What to look up for a stop as a booking page writes it: the whole name, then its main part. */
function namesToTry(raw) {
  const text = String(raw || "")
    .replace(/\b\d{1,2}[:.]\d{2}\s*(?:am|pm)?\b/gi, " ") // the departure time beside it
    .replace(/\+?\d[\d\s-]{8,}\d/g, " ") // a phone number
    .replace(/\s+/g, " ").trim();
  const plain = text.replace(/\([^)]*\)?/g, " ").replace(/\s+/g, " ").trim();
  const main = plain.split(/\s*[,\-–|/]\s*|\s+(?:opp(?:osite)?|near|nr|behind|beside|next to|in front of|pick ?up|van|boarding)\b/i)[0].trim();
  const area = main.replace(/\b(?:omni|private|bus|stand|stop|station|terminus|terminal|depot|toll ?(?:gate|plaza)?|signal|junction|bypass|metro|bridge|flyover|petrol bunk)\b/gi, " ").replace(/\s+/g, " ").trim();
  return [...new Set([plain, main, area])].filter((n) => n.length >= 3).slice(0, 3);
}

/** Asks the map services for one name. Resolves to [{ lat, lng, name }]. Tests replace it. */
let lookUp = async (name, near) => {
  const url = new URL(PHOTON_URL);
  url.searchParams.set("q", name);
  url.searchParams.set("limit", "5");
  url.searchParams.set("lang", "en");
  if (near) { url.searchParams.set("lat", String(near.lat)); url.searchParams.set("lon", String(near.lng)); }
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    const found = ((await res.json()).features || []).map((f) => ({
      lat: Number(f.geometry?.coordinates?.[1]), lng: Number(f.geometry?.coordinates?.[0]), name: f.properties?.name || name,
    })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (found.length) return found;
  } catch (err) {
    logger.warn("nearest.photonFailed", { error: err.message });
  }
  const osm = new URL(NOMINATIM_SEARCH);
  osm.searchParams.set("format", "jsonv2");
  osm.searchParams.set("q", name);
  osm.searchParams.set("limit", "3");
  const res = await fetch(osm, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" }, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return (await res.json()).map((r) => ({ lat: Number(r.lat), lng: Number(r.lon), name: r.name || name }));
};

async function find(name, near) {
  const key = `${name.toLowerCase()}|${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.found;
  const found = await lookUp(name, near);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { found, at: Date.now() });
  return found;
}

const point = (p) => {
  const lat = Number(p?.lat);
  const lng = Number(p?.lng);
  const given = p && p.lat != null && p.lng != null && p.lat !== "" && p.lng !== "";
  return given && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

/** Where one stop is: the match closest to `center`, when it is in the same city. */
async function locate(raw, city, center) {
  for (const name of namesToTry(raw)) {
    let found = [];
    try {
      found = await find(city && !name.toLowerCase().includes(city.toLowerCase()) ? `${name}, ${city}` : name, center);
    } catch (err) {
      logger.warn("nearest.lookupFailed", { error: err.message });
    }
    const inCity = center
      ? found.map((p) => ({ ...p, off: distanceMeters(center, p) })).filter((p) => p.off <= SAME_CITY_METERS).sort((a, b) => a.off - b.off)
      : found;
    // The map's own first answer, not the closest one: several stops share a word.
    const best = inCity.length ? found.find((p) => inCity.some((q) => q.lat === p.lat && q.lng === p.lng)) : null;
    if (best) return { lat: best.lat, lng: best.lng };
  }
  return null;
}

/**
 * The places ordered from nearest to furthest from the person.
 * `from`: { lat, lng }, or null with `near` naming where they are
 * ("Velachery, Chennai"). `city`: the city the places are in.
 * Resolves to { from, area, places: [{ name, km }], unknown: [names] }.
 */
async function nearestPlaces({ places = [], from = null, near = "", city = "" } = {}) {
  const names = [...new Set((Array.isArray(places) ? places : []).map((p) => String(p || "").replace(/\s+/g, " ").trim().slice(0, 160)).filter(Boolean))].slice(0, MAX_PLACES);
  const town = String(city || "").replace(/\s+/g, " ").trim().slice(0, 60);
  let origin = point(from);
  let area = origin ? await areaOf(origin) : null;
  if (!origin && near) {
    const text = String(near).replace(/\s+/g, " ").trim().slice(0, 160);
    origin = await locate(text, town, null);
    if (origin) area = text;
  }
  if (!origin || !names.length) return { from: origin, area, places: [], unknown: names };

  // Where the city is, when the person isn't in it: the stops are looked for there.
  let center = origin;
  if (town) {
    const cityAt = (await find(town, origin).catch(() => []))[0];
    if (cityAt && distanceMeters(origin, cityAt) > SAME_CITY_METERS) center = { lat: cityAt.lat, lng: cityAt.lng };
  }

  const out = [];
  const unknown = [];
  const queue = [...names];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
    while (queue.length) {
      const name = queue.shift();
      const at = await locate(name, town, center);
      if (at) out.push({ name, km: Math.round(distanceMeters(origin, at) / 100) / 10 });
      else unknown.push(name);
    }
  }));
  out.sort((a, b) => a.km - b.km || names.indexOf(a.name) - names.indexOf(b.name));
  return { from: origin, area, places: out, unknown };
}

let areaOf = areaName;

module.exports = {
  nearestPlaces, namesToTry, MAX_PLACES,
  // Tests stand in for the map services, and start from an empty cache.
  setLookUp: (fn) => { lookUp = fn; },
  setAreaName: (fn) => { areaOf = fn; },
  clearCache: () => cache.clear(),
};
