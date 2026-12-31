import test from "node:test";
import assert from "node:assert/strict";
import { firstThatOpens, isSearchEngine, otherWww, pickTempleSite, templeName, templeSites, addressTyped, givenLinks, isKnownSite, isOfficialJob, isStrictJob, isTempleJob, leftForThem, officialStart, siteGate } from "../src/lib/trustedSites.js";
import { carriedOnGoal, decideInstructions, isOwnBrowserJob, startPage } from "../src/lib/ownBrowser.js";
import { wantsScreenControl } from "../src/lib/screenIntent.js";

test("official and well-known websites are trusted", () => {
  for (const url of [
    "https://www.passportindia.gov.in/", "https://indianvisaonline.gov.in/evisa/", "https://www.irctc.co.in/nget/train-search", "https://travel.state.gov/", "https://www.gov.uk/apply-uk-visa",
    "https://www.iitm.ac.in", "https://hdfc.bank.in/login", "https://www.redbus.in/bus-tickets", "https://in.bookmyshow.com/", "https://www.amazon.co.uk/s?k=pen", "https://www.google.co.in/search?q=x",
    "https://onlineservices.proteantech.in/paam/", "https://accounts.google.com/",
  ]) assert.equal(isKnownSite(url), true, url);
});

test("copies and pages anyone can make are not", () => {
  for (const url of [
    // Named as fake by the Ministry of External Affairs, IRCTC and Indian missions.
    "https://www.passport-seva.in", "https://www.passportindiaportal.in", "https://www.online-passportindia.com", "https://www.applypassport.org", "http://irctctour.com", "https://indianvisaonline.org.in", "https://e-visaindia.com",
    // Dressed up as the real one.
    "https://passportindia.gov.in.apply-now.com", "https://irctc.co.in@evil.com/login", "https://xn--irct-bdc.co.in", "https://redbus.in.offers.xyz", "https://amazon.xyz", "https://google.com.evil.io", "https://notredbus.in", "https://gov.in.com",
    "https://sites.google.com/view/passport", "https://docs.google.com/forms/d/e/1/viewform", "https://irctc-help.wordpress.com", "https://a.github.io", "http://103.21.4.9/login", "",
  ]) assert.equal(isKnownSite(url), false, url);
});

test("a link the person gave may be opened, and where it leads; a mail address is not a link", async () => {
  assert.deepEqual(givenLinks("open https://www.shree-travels.example.net/book?a=1, and book", "mail me at asha@fakesite.com"), ["shree-travels.example.net"]);
  const asked = [];
  const gate = siteGate({ words: ["open shreetravels.in and book, or bit.ly/abc12"], verify: async (h) => { asked.push(h); return false; } });
  assert.equal((await gate.check("https://www.shreetravels.in/x")).ok, true);
  assert.equal((await gate.check("https://pay.shreetravels.in/x")).ok, true);
  assert.equal((await gate.check("https://other-travels.in/")).ok, false);
  gate.opened("https://bit.ly/abc12");
  assert.equal((await gate.landed("https://somewhere-else.in/page")).ok, true, "their short link leads here");
  assert.equal((await gate.landed("https://third.in/")).ok, false);
  assert.deepEqual(asked, ["other-travels.in", "third.in"]);
});

test("other sites only when the server confirms whose they are; not knowing is a no", async () => {
  let n = 0;
  const gate = siteGate({ words: ["pay the bill"], verify: async (h) => { n++; if (h === "busy.org") throw new Error("no"); if (h === "null.org") return null; return h === "powerboard.org"; } });
  assert.equal((await gate.check("https://www.powerboard.org/pay")).ok, true);
  await gate.check("https://powerboard.org/bill");
  assert.equal(n, 1, "asked once");
  for (const u of ["https://power-board-pay.org", "https://busy.org", "https://null.org", "http://10.0.0.4/", "http://localhost:3000", "javascript:alert(1)", "file:///C:/x"]) assert.equal((await gate.check(u)).ok, false, u);
  for (const u of ["", "about:blank", "chrome-error://chromewebdata/"]) assert.equal((await gate.check(u)).ok, true, u);
});

test("typing an address counts as opening it; other text doesn't", () => {
  assert.equal(addressTyped("passport-seva.in"), "passport-seva.in");
  assert.equal(addressTyped("https://x.example/y"), "https://x.example/y");
  for (const t of ["hello how are you", "notes.txt", "asha@gmail.com", "12.5", "Chennai", ""]) assert.equal(addressTyped(t), "", t);
});

test("an official job goes to the browser and begins on the official website", () => {
  for (const [goal, start] of [
    ["apply for a new passport for me", "https://www.passportindia.gov.in/"],
    ["renew my driving licence", "https://parivahan.gov.in/"],
    ["apply for a PAN card", "https://www.incometaxindia.gov.in/en/tax-services/apply-for-pan"],
    ["download my aadhaar", "https://uidai.gov.in/"],
    ["apply for an indian visa for my friend from Japan", "https://www.google.com/"],
    ["apply for a US visa", "https://www.google.com/"],
    ["renew my UK passport", "https://www.google.com/"],
    ["pay my electricity bill", "https://www.google.com/"],
    ["register me for JEE main", "https://nta.ac.in/"],
    ["apply for admission at Anna University, my date of birth is 1 May 2005", "https://www.google.com/"],
  ]) {
    assert.equal(isOfficialJob(goal), true, goal);
    assert.equal(wantsScreenControl(goal), true, goal);
    assert.equal(isOwnBrowserJob(goal), true, goal);
    if (!/indian visa/.test(goal)) assert.equal(startPage(goal), start, goal);
  }
  assert.equal(officialStart("tell me a story"), "");
  assert.equal(startPage("apply for passport at https://example.gov.in/x"), "https://example.gov.in/x", "their link first");
});

test("asking about it, and ordinary jobs, are not applications", () => {
  for (const goal of [
    "how to apply for a passport", "what documents are needed for a US visa", "write a letter for passport renewal", "can I renew my licence online?", "book a bus to my college", "get a new pan on amazon",
    "book a bus ticket from Chennai to Madurai", "search for running shoes", "open calculator", "send hi to Kumar on whatsapp",
  ]) assert.equal(isOfficialJob(goal), false, goal);
});

test("saying submit carries the same application on", () => {
  const messages = [
    { id: "u", role: "user", content: "apply for a new passport for me" },
    { id: "a", role: "assistant", content: "x", finishedAt: Date.now(), screenRun: { outcome: "failed", summary: "Filled in", needs: "check it and say submit", steps: [], goal: "apply for a new passport for me" } },
  ];
  assert.match(carriedOnGoal({ messages }, "submit the passport application"), /apply for a new passport for me/);
});

test("paying is always left to the person", () => {
  const click = (item) => ({ action: "click", id: 1, item });
  for (const b of ["Pay ₹642", "Pay now", "PAY", "Confirm and pay", "Make payment", "Pay Rs. 500", "Place your order", "Proceed to Pay ₹1,200", "Pay using UPI"]) assert.match(leftForThem(click(b), "book a bus"), /NOT clicked/, b);
  for (const b of ["Continue to payment", "Proceed to payment", "Payment options", "View bill", "Pay later info", "Payal Sharma", "Search buses", "Book now", "Submit"]) assert.equal(leftForThem(click(b), "book a bus"), "", b);
  assert.equal(leftForThem({ action: "type", item: "Pay now", text: "x" }, "x"), "");
});

test("an application is submitted only after they saw it and said so", () => {
  const goal = "apply for a new passport for me";
  const since = (words) => `${goal}\n(They have since said: "${words}". Carry on from where it stopped.)`;
  for (const b of ["Submit application", "Final Submit", "I declare this is true", "Submit Form", "eSign"]) {
    const click = { action: "click", id: 1, item: b };
    assert.match(leftForThem(click, goal), /NOT clicked/, b);
    assert.match(leftForThem(click, since("Chennai, 9876500000")), /NOT clicked/, b);
    assert.match(leftForThem(click, since("don't submit it yet")), /NOT clicked/, b);
    assert.equal(leftForThem(click, since("yes, submit")), "", b);
  }
  assert.equal(leftForThem({ action: "click", id: 1, item: "Save and continue" }, goal), "");
});

test("a gender is never worked out from a name on an official form", () => {
  assert.match(decideInstructions("apply for a new passport, my name is Asha"), /does NOT tell you their gender/);
  assert.doesNotMatch(decideInstructions("apply for a new passport, my name is Asha"), /Priya/);
  assert.match(decideInstructions("book a bus to Madurai, my name is Asha"), /Priya, Asha/);
});

test("a temple booking begins on the temple's own website", () => {
  for (const [goal, start] of [
    ["book special entry darshan at Tirupati for 2 people", "https://ttdevasthanams.ap.gov.in/"],
    ["book darshan ticket for Palani murugan temple", "https://tntemples.hrce.tn.gov.in/"],
    ["book a room at Shirdi bhakta niwas", "https://online.sai.org.in/"],
    ["register for the sabarimala virtual queue", "https://sabarimalaonline.org/"],
    ["book pooja at Chottanikkara temple", "https://www.india.gov.in/"],
    // Said without "book", in other spellings, or by the temple's name alone.
    ["Tiruvannamalai temple ticket", "https://tntemples.hrce.tn.gov.in/"],
    ["shirdi sai baba darshan booking", "https://online.sai.org.in/"],
    ["thirupathi darshan ticket book pannu", "https://ttdevasthanams.ap.gov.in/"],
    ["Yadadri room booking", "https://yadadritemple.telangana.gov.in/"],
    ["book seva at Dwaraka Tirumala", "https://aptemples.ap.gov.in/"],
    ["Sabarimala room booking", "https://www.onlinetdb.com/"],
    ["char dham yatra registration", "https://registrationandtouristcare.uk.gov.in/"],
  ]) {
    assert.equal(isTempleJob(goal), true, goal);
    assert.equal(isOwnBrowserJob(goal), true, goal);
    assert.equal(startPage(goal), start, goal);
    if (!/google/.test(start)) assert.equal(isKnownSite(start), true, start);
  }
  for (const goal of ["book a bus to Tirupati temple", "what are the darshan timings at Palani", "tell me about the Meenakshi temple", "book a movie", "Palani temple ticket price", "passport seva kendra appointment booking", "book hotel in Shirdi", "book tickets on yatra"]) assert.equal(isTempleJob(goal), false, goal);
  assert.equal(startPage("book a bus from Chennai to Tirupati"), "https://www.redbus.in/");
});

test("fake temple websites are refused, however official they look", async () => {
  const gate = siteGate({ words: ["book darshan at Tirupati"], strict: true, verify: async () => true });
  // Reported by TTD, the temples' boards or the police.
  for (const h of ["tirupatibalaji-ap-gov.org", "ttddevasthanam.online", "kashivishwanath.in", "mookambika.co.in", "pujapariseva.com", "irctctour.com", "ttdevasthanams.ap.gov.in.booking-seva.com"]) assert.equal((await gate.check(`https://${h}/`)).ok, false, h);
  for (const h of ["ttdevasthanams.ap.gov.in", "tntemples.hrce.tn.gov.in", "somnath.org", "heliyatra.irctc.co.in"]) assert.equal((await gate.check(`https://${h}/`)).ok, true, h);
});

test("a website the government's own directory leads to is official", async () => {
  const gate = siteGate({ strict: true });
  assert.equal((await gate.landed("https://www.sometemple.org/")).ok, false);
  assert.equal((await gate.landed("https://www.india.gov.in/website-some-temple")).ok, true);
  assert.equal((await gate.landed("https://www.sometemple.org/")).ok, true);
  assert.equal((await gate.landed("https://ads-temple.xyz/")).ok, false, "but not where that one leads");
  await gate.landed("https://www.india.gov.in/");
  gate.opened("https://ads-temple.xyz/");
  assert.equal((await gate.landed("https://ads-temple.xyz/")).ok, false, "nor an address the model typed");
});

test("only a certainly official site will do wherever copies are common", () => {
  for (const goal of ["apply for a new passport for me", "apply for a US visa", "renew my driving licence", "book darshan at Palani temple", "donate 500 to the Kerala relief fund", "register me for JEE main", "download my aadhaar"]) assert.equal(isStrictJob(goal), true, goal);
  for (const goal of ["pay my electricity bill", "book a bus to Madurai", "apply for a job at Infosys", "search for shoes on amazon", "how do I donate to charity?"]) assert.equal(isStrictJob(goal), false, goal);
});

test("an order is only placed when they said how it's paid at the door, or said to place it", () => {
  const order = { action: "click", item: "Place Order" };
  for (const item of ["Place Order", "Place your order", "Confirm order", "Complete order"]) assert.match(leftForThem({ action: "click", item }, "order a phone cover on amazon"), /NOT clicked: it buys/, item);
  assert.equal(leftForThem(order, "order a phone cover on amazon, cash on delivery"), "");
  assert.equal(leftForThem(order, 'order a phone cover (They have since said: "yes, place the order". Carry on from where it stopped.)'), "");
  assert.equal(leftForThem({ action: "click", item: "Order summary" }, "order a phone cover"), "");
});

test("a temple's official address is known before anything is opened, never a search page", async () => {
  for (const goal of ["book darshan at Tirupati", "book abhishekam at Srisailam temple", "Jagannath puri temple room booking", "book pooja at Kamakhya temple", "Golden temple room booking", "book archanai at Palani temple"]) {
    const sites = templeSites(goal);
    assert.ok(sites.length, goal);
    for (const u of sites) assert.ok(isKnownSite(u) && !isSearchEngine(u), u);
  }
  assert.deepEqual(templeSites("book darshan at Salasar Balaji temple"), [], "another Balaji is not Tirupati");
  assert.equal(isSearchEngine("https://www.google.co.in/search?q=x"), true);
  assert.equal(isSearchEngine("https://ttdevasthanams.ap.gov.in/"), false);
});

test("an official address that doesn't answer gives way to the next one", async () => {
  const urls = ["https://a.gov.in/", "https://b.gov.in/"];
  assert.equal(await firstThatOpens(urls, async () => true), urls[0]);
  assert.equal(await firstThatOpens(urls, async (u) => { if (u === urls[0]) throw new Error("down"); return true; }), urls[1]);
  assert.equal(await firstThatOpens(urls, async () => { throw new Error("offline"); }), urls[0]);
  assert.equal(otherWww("https://www.a.in/"), "https://a.in/");
  assert.equal(otherWww("https://a.in/"), "https://www.a.in/");
});

test("only the temple's name is looked up, and only a certain address is taken", () => {
  assert.equal(templeName("book pooja at Attukal temple for Asha, 9876500000"), "Attukal temple");
  assert.equal(templeName("my name is Asha, book darshan for me at the Salasar Balaji temple"), "Salasar Balaji temple");
  const hit = (url, title = "", content = "") => ({ url, title, content });
  assert.equal(pickTempleSite("Attukal temple", [hit("https://attukal-booking.com/"), hit("https://gokshetra.com/attukal")]), "", "a blog or a copy");
  assert.equal(pickTempleSite("Tirupati temple", [hit("https://nccrd.iitm.ac.in/x/tirupati-ticket-booking")]), "", "a hacked page on a real college site");
  assert.equal(pickTempleSite("Bhadradri temple", [hit("https://x.com/"), hit("https://bhadradritemple.telangana.gov.in/a/b")]), "https://bhadradritemple.telangana.gov.in/");
  assert.equal(pickTempleSite("Vemulawada temple", [hit("https://services.india.gov.in/service/detail/seva-vemulawada")]), "https://services.india.gov.in/service/detail/seva-vemulawada");
  assert.equal(pickTempleSite("Oppiliappan temple", [hit("https://blog.in/", "Oppiliappan Temple, Tamil Nadu"), hit("https://b.in/", "Oppiliappan", "a temple in Tamil Nadu")]), "https://tntemples.hrce.tn.gov.in/", "its state's own portal");
  assert.equal(pickTempleSite("Oppiliappan temple", []), "");
});
