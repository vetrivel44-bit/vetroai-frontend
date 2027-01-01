// The weather of many places at once (Open-Meteo, no key), for a spreadsheet:
// "the weather of all the districts of Tamil Nadu" is 38 rows, and looked up
// one page at a time it took the whole task, or was made up.

const logger = require("../utils/logger");
const { WEATHER_CODES } = require("./pluginLiveService");

const TIMEOUT_MS = 7000;
const MAX_PLACES = 120;
const AT_ONCE = 20;
const NORWAY_AT_ONCE = 12;
const PER_CALL = 50; // places in one weather request
const CACHE_MAX = 3000;
const spots = new Map(); // "town|region" -> { lat, lng, name, region }

let getJson = async (url) => {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "VetroAI/1.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

// The weather is one request for the whole table, and now and then it hangs: it
// is sent again at once when refused, and beside the first after some seconds
// without an answer. The first answer counts.
let askAgainMs = 2000;
async function surely(url, tries = 3) {
  const one = getJson(url);
  if (tries <= 1) return one;
  let timer;
  const wait = new Promise((resolve) => { timer = setTimeout(resolve, askAgainMs); });
  const refused = one.then(() => new Promise(() => {}), (err) => { logger.warn("weatherTable.failed", { error: err.message }); });
  try {
    return await Promise.any([one, Promise.race([wait, refused]).then(() => surely(url, tries - 1))]);
  } finally { clearTimeout(timer); }
}

const clean = (text, max = 60) => String(text || "").replace(/[^\p{L}\p{M}\p{N}\s.,'()-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
const bare = (text) => String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

const near = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos((a.lat * Math.PI) / 180));
// The position is a model's, and sometimes 80 km off (Coimbatore had Karur's
// weather): a town of that name in the same part of the country is the one.
const NEAR_KM = 250;
const FIND_MS = 2500; // how long the map may take for a place whose position is known roughly

/** The town of that name nearest to `at`, or `at` itself when the map writes it another way or is slow. */
async function spotBy(town, at) {
  const key = `${bare(town)}|${at.lat.toFixed(1)},${at.lng.toFixed(1)}`;
  if (spots.has(key)) return spots.get(key);
  let timer;
  const data = await Promise.race([
    getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(town)}&count=20&language=en&format=json`).catch(() => null),
    new Promise((resolve) => { timer = setTimeout(() => resolve(null), FIND_MS); }),
  ]);
  clearTimeout(timer);
  const found = (data?.results || []).map((r) => ({ lat: r.latitude, lng: r.longitude })).sort((a, b) => near(a, at) - near(b, at))[0];
  const spot = found && near(found, at) < NEAR_KM ? found : at;
  if (data) { if (spots.size >= CACHE_MAX) spots.delete(spots.keys().next().value); spots.set(key, spot); }
  return spot;
}

/** A town's place on the map, in the state or country it was named with. */
async function spotOf(town, region, also = []) {
  const key = `${bare(town)}|${bare(region)}`;
  if (spots.has(key)) return spots.get(key);
  const places = region.split(",").map(bare).filter(Boolean);
  const inRegion = (r) => places.length > 0 && places.some((p) => [r.admin1, r.admin2, r.country, r.state].some((a) => a && bare(a) === p));
  const names = [...new Set([town, town.replace(/\([^)]*\)/g, " ").split(",")[0].trim(), ...also])].filter((n) => n.length >= 2);
  let best = null;
  for (const name of names) {
    const data = await surely(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=en&format=json`, 2).catch(() => null);
    const list = (data?.results || []).map((r) => ({ ...r, lat: r.latitude, lng: r.longitude }));
    // In the state first, then in the country; another country's town of that name never.
    best = (places.length ? list.find((r) => bare(r.admin1) === places[0]) || list.find(inRegion) : list[0]) || null;
    if (best) break;
  }
  if (!best) {
    const data = await getJson(`https://photon.komoot.io/api/?limit=5&lang=en&q=${encodeURIComponent([town, region].filter(Boolean).join(", "))}`).catch(() => null);
    const list = (data?.features || []).map((f) => ({ lat: f.geometry?.coordinates?.[1], lng: f.geometry?.coordinates?.[0], ...f.properties }));
    best = list.find((r) => Number.isFinite(r.lat) && (!places.length || inRegion(r))) || null;
  }
  if (!best) return null;
  const spot = { lat: best.lat, lng: best.lng };
  if (spots.size >= CACHE_MAX) spots.delete(spots.keys().next().value);
  spots.set(key, spot);
  return spot;
}

async function eachOf(list, atOnce, work) {
  const out = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, async () => {
    while (next < list.length) { const i = next++; out[i] = await work(list[i], i).catch(() => null); }
  }));
  return out;
}

const round = (n) => (Number.isFinite(n) ? Math.round(n) : null);

// ── When Open-Meteo doesn't answer ──
// Its free limit is counted per place and per server address, and Render's
// address is shared: on 1 January 2027 every table came back empty. The
// Norwegian weather service (free, no key, the whole world) fills in then.
const SKIES = [[/thunder/, "Thunderstorm"], [/heavyrainshowers/, "Heavy rain showers"], [/lightrainshowers/, "Light rain showers"], [/rainshowers/, "Rain showers"], [/heavyrain/, "Heavy rain"], [/lightrain/, "Light rain"], [/rain/, "Rain"], [/sleet/, "Sleet"], [/snow/, "Snow"], [/fog/, "Fog"], [/clearsky/, "Clear sky"], [/fair/, "Mainly clear"], [/partlycloudy/, "Partly cloudy"], [/cloudy/, "Overcast"]];
const skyOf = (code) => SKIES.find(([re]) => re.test(String(code || "")))?.[1] || "";
const feelsLike = (temp, humidity, wind) => temp + 0.33 * (humidity / 100) * 6.105 * Math.exp((17.27 * temp) / (237.7 + temp)) - 0.7 * wind - 4; // (wind in m/s)

/** One place's answer from MET Norway as a row, or null. Days go by the sun's time there, close enough for a day's high and low. */
function fromNorway(data, lng, which) {
  const hours = (data?.properties?.timeseries || []).map((t) => ({ ...t.data, when: new Date(Date.parse(t.time) + (lng / 15) * 3600e3) })).filter((h) => h.instant?.details && !Number.isNaN(+h.when));
  if (!hours.length) return null;
  const dayOf = (h) => Math.floor(+h.when / 864e5);
  const ofDay = hours.filter((h) => dayOf(h) === dayOf(hours[0]) + which);
  const temps = ofDay.map((h) => h.instant.details.air_temperature).filter(Number.isFinite);
  if (!temps.length) return null;
  const from = which ? 0 : hours[0].when.getUTCHours(); // (today's hours before now aren't in it)
  const rains = ofDay.map((h) => h.next_1_hours?.details?.probability_of_precipitation ?? h.next_6_hours?.details?.probability_of_precipitation).filter(Number.isFinite);
  const noon = ofDay.find((h) => h.when.getUTCHours() >= 12) || ofDay[0];
  const c = (which ? noon : hours[0]);
  const now = c.instant.details;
  return {
    found: true, sky: skyOf((c.next_1_hours || c.next_6_hours || c.next_12_hours)?.summary?.symbol_code),
    ...(which ? {} : { temp: round(now.air_temperature), feels: round(feelsLike(now.air_temperature, now.relative_humidity, now.wind_speed)), humidity: round(now.relative_humidity), wind: round(now.wind_speed * 3.6) }),
    low: from <= 6 ? round(Math.min(...temps)) : null, high: from <= 13 ? round(Math.max(...temps)) : null, rain: rains.length ? round(Math.max(...rains)) : null,
  };
}

// Asked again within half an hour, the weather is the same.
const KEPT_MS = 30 * 60_000;
const keptRows = new Map(); // "lat,lng|day" -> { until, row, at }
const rowKey = (spot, which) => `${Number(spot.lat).toFixed(2)},${Number(spot.lng).toFixed(2)}|${which}`;

/**
 * `places`: [{ name, town, region }]; `day`: 0 today and now, 1 tomorrow, 2 the
 * day after; a place may bring `also`, other spellings, and lat and lng for when
 * the map has none of them. Resolves to { at, places: [{ name, found, sky, temp, … }] }, in the same order.
 */
async function weatherTable({ places, day } = {}) {
  const asked = (Array.isArray(places) ? places : []).slice(0, MAX_PLACES)
    .map((p) => ({ name: clean(p?.name), town: clean(p?.town) || clean(p?.name), region: clean(p?.region, 80), also: (Array.isArray(p?.also) ? p.also : []).slice(0, 4).map((n) => clean(n)), at: Math.abs(p?.lat) <= 90 && Math.abs(p?.lng) <= 180 ? { lat: Number(p.lat), lng: Number(p.lng) } : null })).filter((p) => p.name);
  const which = [1, 2].includes(Number(day)) ? Number(day) : 0;
  const where = await eachOf(asked, AT_ONCE, async (p) => (p.at && !p.region ? spotBy(p.town, p.at) : await spotOf(p.town, p.region, p.also)) || (bare(p.town) !== bare(p.name) ? await spotOf(p.name, p.region) : null) || p.at);
  const known = where.map((spot, i) => ({ spot, i })).filter((w) => w.spot);
  const out = asked.map((p) => ({ name: p.name, found: false }));
  let at = "";
  const from = new Set(); // which services
  const give = ({ spot, i }, row) => Object.assign(out[i], { lat: spot.lat, lng: spot.lng, ...row });
  for (const w of known) {
    const was = keptRows.get(rowKey(w.spot, which));
    if (was?.until > Date.now()) { give(w, was.row); at ||= was.at; from.add(was.source); }
  }
  const toAsk = known.filter((w) => !out[w.i].found);
  for (let first = 0; first < toAsk.length; first += PER_CALL) {
    const part = toAsk.slice(first, first + PER_CALL);
    const params = new URLSearchParams({
      latitude: part.map((w) => Number(w.spot.lat).toFixed(4)).join(","), longitude: part.map((w) => Number(w.spot.lng).toFixed(4)).join(","),
      timezone: "auto", forecast_days: "3",
      current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    });
    const data = await surely(`https://api.open-meteo.com/v1/forecast?${params}`).catch(() => null);
    if (!data) continue;
    [].concat(data).forEach((wx, n) => {
      const c = wx?.current || {};
      const d = wx?.daily || {};
      const code = which ? d.weather_code?.[which] : c.weather_code;
      if (!part[n] || (which ? d.temperature_2m_max?.[which] : c.temperature_2m) === undefined) return;
      at ||= which ? d.time?.[which] || "" : String(c.time || "").replace("T", " ");
      const sky = WEATHER_CODES[code] || "";
      give(part[n], {
        found: true, sky: sky.charAt(0).toUpperCase() + sky.slice(1),
        ...(which ? {} : { temp: round(c.temperature_2m), feels: round(c.apparent_temperature), humidity: round(c.relative_humidity_2m), wind: round(c.wind_speed_10m) }),
        low: round(d.temperature_2m_min?.[which]), high: round(d.temperature_2m_max?.[which]), rain: round(d.precipitation_probability_max?.[which]),
      });
    });
  }
  const missed = toAsk.filter((w) => !out[w.i].found);
  if (missed.length) {
    await eachOf(missed, NORWAY_AT_ONCE, async (w) => {
      const row = fromNorway(await getJson(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${Number(w.spot.lat).toFixed(4)}&lon=${Number(w.spot.lng).toFixed(4)}`), w.spot.lng, which);
      if (row) give(w, row);
    });
    logger.warn("weatherTable.secondSource", { missed: missed.length, found: missed.filter((w) => out[w.i].found).length });
  }
  if (keptRows.size > CACHE_MAX) keptRows.clear();
  for (const w of toAsk) {
    const { name: _name, lat: _lat, lng: _lng, ...row } = out[w.i];
    if (!row.found) continue;
    const source = missed.includes(w) ? "MET Norway" : "Open-Meteo";
    from.add(source);
    keptRows.set(rowKey(w.spot, which), { until: Date.now() + KEPT_MS, row, at, source });
  }
  return { at, source: [...from].sort().reverse().join(" and ") || "Open-Meteo", places: out };
}

module.exports = { weatherTable, setGetJson: (fn, again = 2000) => { getJson = fn; askAgainMs = again; }, clearCache: () => { spots.clear(); keptRows.clear(); } };
