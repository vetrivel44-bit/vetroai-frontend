const test = require("node:test");
const assert = require("node:assert/strict");
const site = require("../src/services/siteCheck");

test.beforeEach(() => site.clearCache());

test("a site is confirmed only as a known organisation's official website", async () => {
  const asked = [];
  site.setAsk(async (hosts) => { asked.push(hosts); return hosts.includes("example.ac.in") ? { found: true, name: "Example University" } : { found: false }; });
  assert.deepEqual(await site.checkSite("apply.example.ac.in"), { host: "apply.example.ac.in", verified: true, of: "Example University" });
  assert.deepEqual(asked[0], ["apply.example.ac.in", "example.ac.in"]);
  assert.equal((await site.checkSite("passport-seva.in")).verified, false);
  await site.checkSite("www.passport-seva.in");
  assert.equal(asked.length, 2, "the answer is kept");
});

test("pages anyone can make, and things that aren't a site, are never looked up", async () => {
  site.setAsk(async () => { throw new Error("asked"); });
  for (const h of ["passport.github.io", "irctc-help.blogspot.com", "sites.google.com", "bit.ly", "192.168.1.1", "localhost", "a>b.com", "x.com> } #", ""]) assert.equal((await site.checkSite(h)).verified, false, h);
});

test("not being able to look it up is not a yes, and isn't kept", async () => {
  site.setAsk(async () => { throw new Error("busy"); });
  assert.equal((await site.checkSite("example.org")).verified, null);
  site.setAsk(async () => ({ found: true, name: "Example" }));
  assert.equal((await site.checkSite("example.org")).verified, true);
});

test("main domain and query", () => {
  assert.equal(site.mainDomain("a.b.example.co.uk"), "example.co.uk");
  assert.equal(site.mainDomain("shop.example.com"), "example.com");
  assert.match(site.queryFor(["example.com"]), /<https:\/\/www\.example\.com\/>/);
});
