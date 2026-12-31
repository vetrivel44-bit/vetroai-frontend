const test = require("node:test");
const assert = require("node:assert/strict");

const nearest = require("../src/services/nearestPlaces");

// Chennai, as the map has it. "Guindy" also exists far away.
const MAP = {
  "koyambedu, chennai": [{ lat: 13.0694, lng: 80.1948 }],
  "guindy, chennai": [{ lat: 28.6, lng: 77.2 }, { lat: 13.0067, lng: 80.2206 }],
  "tambaram, chennai": [{ lat: 12.9249, lng: 80.1 }],
  "perungalathur, chennai": [{ lat: 12.9048, lng: 80.0957 }],
  "velachery, chennai": [{ lat: 12.9815, lng: 80.218 }],
  chennai: [{ lat: 13.0827, lng: 80.2707 }],
};
test.beforeEach(() => {
  nearest.clearCache();
  nearest.setLookUp(async (name) => MAP[name.toLowerCase()] || []);
  nearest.setAreaName(async () => "Velachery");
});

test("stops are ordered by distance from the person, and one that isn't on the map is named", async () => {
  const r = await nearest.nearestPlaces({
    places: ["Koyambedu Omni Bus Stand", "Tambaram (Opp Railway Station) 21:45", "Guindy - Near Metro", "Zzyzx Point"],
    from: { lat: 12.9815, lng: 80.218 }, city: "Chennai",
  });
  assert.equal(r.area, "Velachery");
  assert.deepEqual(r.places.map((p) => p.name), ["Guindy - Near Metro", "Koyambedu Omni Bus Stand", "Tambaram (Opp Railway Station) 21:45"]);
  assert.ok(r.places[0].km < 4, "the Guindy in Chennai, not the one 1,700 km away");
  assert.deepEqual(r.unknown, ["Zzyzx Point"]);
});

test("without a position, the area they named is where it measures from", async () => {
  const r = await nearest.nearestPlaces({ places: ["Koyambedu", "Perungalathur"], near: "Tambaram", city: "Chennai" });
  assert.equal(r.places[0].name, "Perungalathur");
  assert.equal(r.area, "Tambaram");
  const none = await nearest.nearestPlaces({ places: ["Koyambedu"], city: "Chennai" });
  assert.deepEqual([none.from, none.places, none.unknown], [null, [], ["Koyambedu"]]);
});

test("a stop's time, phone number and landmark don't get in the way of finding it", () => {
  assert.deepEqual(nearest.namesToTry("Tambaram (Opp Railway Station) 21:45"), ["Tambaram"]);
  assert.deepEqual(nearest.namesToTry("Koyambedu Omni Bus Stand 9876543210"), ["Koyambedu Omni Bus Stand", "Koyambedu"]);
  assert.equal(nearest.namesToTry("Guindy opp Olympia Tech Park").includes("Guindy"), true);
});

test("the map being down is not an error: the stops come back as unknown", async () => {
  nearest.setLookUp(async () => { throw new Error("down"); });
  const r = await nearest.nearestPlaces({ places: ["Guindy"], from: { lat: 13, lng: 80.2 }, city: "Chennai" });
  assert.deepEqual(r.unknown, ["Guindy"]);
});

test("POST /api/maps/nearest", async (t) => {
  const server = require("../src/app").listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/maps/nearest`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ places: ["Koyambedu", "Guindy"], lat: 12.9815, lng: 80.218, city: "Chennai" }),
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.places[0].name, "Guindy");
});
