const test = require("node:test");
const assert = require("node:assert/strict");

const w = require("../src/services/weatherTable");

const TOWNS = {
  salem: [{ name: "Salem", latitude: 44.9, longitude: -123, admin1: "Oregon", country: "United States" }, { name: "Salem", latitude: 11.65, longitude: 78.16, admin1: "Tamil Nadu", country: "India" }],
  erode: [{ name: "Erode", latitude: 11.34, longitude: 77.72, admin1: "Tamil Nadu", country: "India" }],
  nagercoil: [{ name: "Nagercoil", latitude: 8.17, longitude: 77.43, admin1: "Tamil Nadu", country: "India" }],
  springfield: [{ name: "Springfield", latitude: 39.8, longitude: -89.6, admin1: "Illinois", country: "United States" }],
};
let calls = [];
test.beforeEach(() => {
  calls = [];
  w.clearCache();
  w.setGetJson(async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.host.startsWith("geocoding")) return { results: TOWNS[u.searchParams.get("name").toLowerCase()] };
    if (u.host.startsWith("photon")) return { features: [] };
    const lats = u.searchParams.get("latitude").split(",");
    const one = (lat) => ({ current: { time: "2027-01-01T09:00", temperature_2m: Number(lat), apparent_temperature: 30.4, relative_humidity_2m: 60, weather_code: 0, wind_speed_10m: 5.5 }, daily: { time: ["2027-01-01", "2027-01-02", "2027-01-03"], weather_code: [0, 61, 3], temperature_2m_max: [31, 29.6, 30], temperature_2m_min: [20, 21, 22], precipitation_probability_max: [0, 80, 10] } });
    return lats.length === 1 ? one(lats[0]) : lats.map(one);
  });
});

test("every place gets its own weather, in order, from its own state", async () => {
  const r = await w.weatherTable({ places: [{ name: "Salem", town: "Salem", region: "Tamil Nadu, India" }, { name: "Kanniyakumari", town: "Nagercoil", region: "Tamil Nadu" }, { name: "Springfield", town: "Springfield", region: "Tamil Nadu, India" }, { name: "Erode", region: "Tamil Nadu" }] });
  assert.deepEqual(r.places.map((p) => [p.name, p.found]), [["Salem", true], ["Kanniyakumari", true], ["Springfield", false], ["Erode", true]]);
  assert.equal(r.places[0].temp, 12, "Salem in Tamil Nadu, not in Oregon");
  assert.deepEqual([r.places[0].sky, r.places[0].low, r.places[0].high, r.places[0].rain], ["Clear sky", 20, 31, 0]);
  assert.equal(r.at, "2027-01-01 09:00");
  assert.equal(calls.filter((c) => c.includes("/forecast")).length, 1, "one request for all of them");
});

test("tomorrow is tomorrow's forecast, one place works, and nothing asked is nothing", async () => {
  const r = await w.weatherTable({ day: 1, places: [{ name: "Erode", region: "Tamil Nadu" }] });
  assert.deepEqual(r.places[0], { name: "Erode", found: true, lat: 11.34, lng: 77.72, sky: "Light rain", low: 21, high: 30, rain: 80 });
  assert.equal(r.at, "2027-01-02");
  assert.deepEqual((await w.weatherTable({})).places, []);
});

test("another spelling, or else a position, finds a place the map writes another way", async () => {
  const r = await w.weatherTable({ places: [{ name: "Erodu", region: "Tamil Nadu", also: ["Erode"] }, { name: "Viluppuram", region: "Tamil Nadu", lat: 11.94, lng: 79.49 }, { name: "Nowhere", region: "Tamil Nadu", lat: 999, lng: 0 }] });
  assert.deepEqual(r.places.map((p) => [p.found, p.lat]), [[true, 11.34], [true, 11.94], [false, undefined]]);
});

test("with a rough position, the town of that name near it is taken, or the position itself", async () => {
  const r = await w.weatherTable({ places: [{ name: "Salem", lat: 10.9, lng: 79.1 }, { name: "Viluppuram", lat: 11.94, lng: 79.49 }, { name: "Springfield", lat: 11, lng: 78 }] });
  assert.deepEqual(r.places.map((p) => p.lat), [11.65, 11.94, 11]);
  assert.equal(calls.filter((c) => c.includes("photon")).length, 0);
});

test("a weather service that doesn't answer gives no made-up weather", async () => {
  w.setGetJson(async (url) => { if (url.includes("/forecast")) throw new Error("HTTP 500"); return { results: TOWNS.erode }; });
  assert.deepEqual((await w.weatherTable({ places: [{ name: "Erode" }] })).places, [{ name: "Erode", found: false }]);
});

test("a request that hangs is sent again beside it, a refused one at once", async () => {
  for (const first of [() => new Promise(() => {}), () => Promise.reject(new Error("HTTP 503"))]) {
    w.clearCache(); // (weather is kept for half an hour)
    let asked = 0;
    w.setGetJson(async (url) => {
      if (!url.includes("/forecast")) return { results: TOWNS.erode };
      return ++asked === 1 ? first() : { current: { time: "2027-01-01T09:00", temperature_2m: 28, weather_code: 0 }, daily: {} };
    }, 30);
    assert.equal((await w.weatherTable({ places: [{ name: "Erode" }] })).places[0].temp, 28);
    assert.equal(asked, 2);
  }
});

const norway = (start, temps) => ({ properties: { timeseries: temps.map((t, i) => ({ time: new Date(Date.parse(start) + i * 3600e3).toISOString(), data: { instant: { details: { air_temperature: t, relative_humidity: 60, wind_speed: 2 } }, next_1_hours: { summary: { symbol_code: "partlycloudy_day" }, details: { probability_of_precipitation: i } } } })) } });
const PLACES = [{ name: "Erode", town: "Erode", lat: 11.34, lng: 77.72 }, { name: "Salem", town: "Salem", lat: 11.65, lng: 78.16 }];

test("with the first weather service out of calls, the second one fills the table", async () => {
  let asked = 0;
  w.setGetJson(async (url) => {
    const { host } = new URL(url);
    if (host === "api.met.no") { asked++; return norway("2027-01-01T00:00:00Z", Array.from({ length: 48 }, (_, i) => 20 + (i % 24 < 12 ? i % 24 : 24 - (i % 24)))); }
    if (host.startsWith("api.open-meteo")) throw new Error("HTTP 429");
    return { results: [], features: [] };
  }, 5);
  const r = await w.weatherTable({ places: PLACES });
  assert.equal(r.source, "MET Norway");
  const erode = r.places[0];
  assert.deepEqual([erode.name, erode.found, erode.sky, erode.temp, erode.wind, erode.low, erode.high], ["Erode", true, "Partly cloudy", 20, 7, 20, 32]);
  assert.ok(erode.feels > 15 && erode.feels < 25);
  assert.equal((await w.weatherTable({ places: PLACES })).source, "MET Norway");
  assert.equal(asked, 2, "kept for half an hour, not asked again");
});

test("late in the day, today's high and low aren't guessed from what is left of it", async () => {
  w.setGetJson(async (url) => {
    const { host } = new URL(url);
    if (host === "api.met.no") return norway("2027-01-01T13:00:00Z", Array(40).fill(22)); // (after six in the evening there)
    if (host.startsWith("api.open-meteo")) throw new Error("HTTP 429");
    return { results: [], features: [] };
  }, 5);
  const now = (await w.weatherTable({ places: PLACES })).places[0];
  assert.deepEqual([now.temp, now.low, now.high], [22, null, null]);
  const tomorrow = (await w.weatherTable({ places: PLACES, day: 1 })).places[0];
  assert.deepEqual([tomorrow.temp, tomorrow.low, tomorrow.high], [undefined, 22, 22]);
});
