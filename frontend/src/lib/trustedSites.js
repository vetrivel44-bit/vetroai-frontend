// Which websites the Computer agent may open.
//
// People hand it passport applications, tickets, exams and orders, and trust
// what it does. So it opens only websites that can be trusted, unless the
// person gave the link themselves and told it to open it:
//   1. a link the person gave,
//   2. an address only a government, a university or a bank can have,
//   3. a well-known site from the list below,
//   4. the official website of a known organisation (backend siteCheck.js).
// Everything else is left before anything is read, clicked or typed there.
// The model is told the rule too, but the rule is kept here, in code: a page,
// an advert or a search result can talk a model into things.

// Endings that can't simply be bought.
const OFFICIAL_ENDING = new RegExp([
  String.raw`\.(?:gov|mil|edu|int|bank|sbi)$`,
  String.raw`\.(?:gov|gob|gouv|gub|govt|mil|edu|ac)\.[a-z]{2}$`, // gov.in, gov.uk, govt.nz, ac.in
  String.raw`\.(?:nic|res|bank|fin)\.in$`,
  String.raw`\.(?:gouv\.fr|go\.(?:jp|kr|th|id|ke|tz|ug)|gc\.ca|admin\.ch|bund\.de|europa\.eu|gv\.at)$`,
].join("|"));

const list = (text) => text.trim().split(/\s+/);
const KNOWN = new Set([
  // Public services that are not on a government ending
  ...list("gov.uk canada.ca europa.eu usa.gov service.gov.uk proteantech.in egov-nsdl.com utiitsl.com npci.org.in licindia.in indiapost.in vfsglobal.com blsinternational.com ustraveldocs.com usvisascheduling.com tlscontact.com ielts.org ets.org britishcouncil.org britishcouncil.in idp.com ieltsidpindia.com collegeboard.org ibps.in bseindia.com nseindia.com"),
  // Temples and pilgrimages: only addresses named by the temple's own board,
  // the government or the press. Dozens of copies are reported every year.
  // (tirupati, the Tamil Nadu temples, Amarnath and Char Dham are on .gov.in/.nic.in.)
  ...list("sabarimalaonline.org sai.org.in somnath.org shrikashivishwanath.org maavaishnodevi.org srjbtkshetra.org shrimahakaleshwar.com siddhivinayak.org guruvayurdevaswom.in kollurmookambika.org karnatakatemplesaccommodation.com stayatpurijagannatha.in shreejagannatha.in srisailadevasthanam.org onlinetdb.com travancoredevaswomboard.org shriomkareshwar.org ambajitemple.in maakamakhya.org mkdonline.co.in sgpcsarai.com sgpc.net"),
  // Tickets and travel
  ...list("irctc.co.in irctctourism.com redbus.in redbus.com abhibus.com ixigo.com confirmtkt.com railyatri.in makemytrip.com goibibo.com cleartrip.com yatra.com easemytrip.com ticketgoose.com tnstc.in ksrtc.in keralartc.com apsrtconline.in tgsrtcbus.in booking.com agoda.com hotels.com expedia.com airbnb.com airbnb.co.in oyorooms.com trivago.in trivago.com tripadvisor.com tripadvisor.in skyscanner.co.in skyscanner.net skyscanner.com kayak.com kayak.co.in trainline.com thetrainline.com amtrak.com bahn.de raileurope.com goindigo.in airindia.com airindiaexpress.com akasaair.com spicejet.com emirates.com etihad.com qatarairways.com singaporeair.com britishairways.com lufthansa.com airasia.com united.com delta.com aa.com southwest.com flydubai.com malaysiaairlines.com srilankan.com thaiairways.com cathaypacific.com klm.com airfrance.com airfrance.in turkishairlines.com olacabs.com uber.com rapido.bike"),
  ...list("tajhotels.com marriott.com hilton.com hyatt.com ihg.com accor.com itchotels.com lemontreehotels.com treebo.com fabhotels.com zostel.com"),
  ...list("bookmyshow.com pvrcinemas.com inoxmovies.com district.in ticketnew.com insider.in ticketmaster.com eventbrite.com"),
  // Shopping and food
  ...list("flipkart.com myntra.com meesho.com ajio.com nykaa.com nykaafashion.com snapdeal.com tatacliq.com croma.com reliancedigital.in jiomart.com bigbasket.com blinkit.com zepto.com zeptonow.com swiggy.com zomato.com dominos.co.in pizzahut.co.in mcdelivery.co.in kfc.co.in ebay.com walmart.com target.com bestbuy.com etsy.com ikea.com decathlon.in decathlon.com lenskart.com firstcry.com pepperfry.com urbancompany.com vijaysales.com tanishq.co.in titan.co.in shoppersstop.com lifestylestores.com westside.com hm.com zara.com uniqlo.com nike.com adidas.co.in adidas.com puma.com bata.com fnp.com igp.com decathlon.co.uk aliexpress.com costco.com homedepot.com"),
  // Health and pharmacy
  ...list("1mg.com pharmeasy.in netmeds.com apollo247.com apollopharmacy.in apollohospitals.com practo.com fortishealthcare.com maxhealthcare.in manipalhospitals.com who.int mayoclinic.org webmd.com nhs.uk"),
  // Jobs and learning
  ...list("linkedin.com naukri.com indeed.com foundit.in internshala.com glassdoor.com glassdoor.co.in apna.co shine.com unstop.com coursera.org udemy.com edx.org khanacademy.org udacity.com byjus.com unacademy.com physicswallah.com pw.live vedantu.com geeksforgeeks.org leetcode.com hackerrank.com w3schools.com freecodecamp.org duolingo.com"),
  // Paying (where a trusted seller sends people to pay), phone and bills
  ...list("paytm.com phonepe.com bhimupi.org.in razorpay.com payu.in billdesk.com billdesk.io ccavenue.com juspay.in cashfree.com easebuzz.in sbiepay.sbi onlinesbi.sbi sbi.co.in stripe.com paypal.com mobikwik.com cred.club bharatbillpay.com jio.com airtel.in myvi.in bsnl.co.in tatapower.com adanielectricity.com tatasky.com tataplay.com hathway.com actcorp.in"),
  // Money and insurance
  ...list("zerodha.com groww.in upstox.com angelone.in etmoney.com policybazaar.com paisabazaar.com bankbazaar.com cleartax.in hdfcergo.com icicilombard.com starhealth.in acko.com godigit.com bajajallianz.com bajajfinserv.in hdfclife.com iciciprulife.com maxlifeinsurance.com moneycontrol.com screener.in xe.com wise.com"),
  // Finding things out
  ...list("bing.com duckduckgo.com yahoo.com wikipedia.org wikimedia.org wiktionary.org britannica.com wolframalpha.com openstreetmap.org weather.com accuweather.com windy.com timeanddate.com imdb.com rottentomatoes.com goodreads.com archive.org gutenberg.org quora.com reddit.com stackoverflow.com stackexchange.com medium.com espncricinfo.com cricbuzz.com icc-cricket.com iplt20.com bcci.tv espn.com fifa.com olympics.com justdial.com indiamart.com nobroker.in magicbricks.com 99acres.com housing.com olx.in cardekho.com carwale.com bikewale.com cars24.com spinny.com"),
  ...list("reuters.com apnews.com bbc.com bbc.co.uk theguardian.com nytimes.com washingtonpost.com wsj.com ft.com economist.com bloomberg.com cnn.com cnbc.com aljazeera.com thehindu.com indianexpress.com hindustantimes.com ndtv.com indiatoday.in livemint.com business-standard.com economictimes.com indiatimes.com dinamalar.com dinamani.com dailythanthi.com hindutamil.in vikatan.com thenewsminute.com scroll.in thewire.in news18.com timesnownews.com nature.com science.org arxiv.org researchgate.net sciencedirect.com springer.com ieee.org acm.org jstor.org"),
  // Everyday online tools, mail, video, social
  ...list("youtube.com gmail.com microsoft.com office.com live.com outlook.com bing.com apple.com icloud.com mozilla.org github.com gitlab.com whatsapp.com telegram.org signal.org instagram.com facebook.com x.com twitter.com threads.net pinterest.com snapchat.com discord.com slack.com zoom.us zoom.com notion.so trello.com asana.com atlassian.com canva.com figma.com adobe.com dropbox.com box.com wordpress.com wordpress.org openai.com chatgpt.com claude.ai anthropic.com perplexity.ai deepl.com grammarly.com spotify.com netflix.com primevideo.com hotstar.com jiohotstar.com sonyliv.com zee5.com jiosaavn.com gaana.com soundcloud.com twitch.tv vimeo.com truecaller.com ilovepdf.com smallpdf.com"),
  // Makers of devices and software
  ...list("samsung.com mi.com oneplus.in oneplus.com realme.com oppo.com vivo.com motorola.com motorola.in nothing.tech sony.com sony.co.in lg.com hp.com dell.com lenovo.com asus.com acer.com intel.com amd.com nvidia.com logitech.com canon.com epson.co.in nikon.com boat-lifestyle.com videolan.org python.org nodejs.org oracle.com java.com vmware.com ubuntu.com 7-zip.org win-rar.com brave.com opera.com steampowered.com epicgames.com playstation.com xbox.com nintendo.com chess.com lichess.org marutisuzuki.com hyundai.com tatamotors.com mahindra.com toyotabharat.com honda2wheelersindia.com heromotocorp.com tvsmotor.com royalenfield.com bajajauto.com kia.com"),
]);

// Brands with a site per country. Only the endings the brand really has.
const BRANDS = /(?:^|\.)(?:google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})|amazon\.(?:com|in|ca|de|fr|it|es|nl|pl|se|ae|sa|sg|eg|ie|com\.(?:au|br|mx|tr|be)|co\.(?:uk|jp|za)))$/;

// On a trusted address, but made by anyone: forms and pages that ask for
// details look like the company's own.
const ANYONES_PAGE = /^(?:sites\.google\.com|script\.google\.com|forms\.gle|forms\.office\.com|forms\.microsoft\.com|.+\.wordpress\.com|.+\.medium\.com)$/;
const ANYONES_PATH = /^docs\.google\.com\/forms\b/;

const parse = (address) => {
  const text = String(address || "").trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d/.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch { return null; }
};
export const hostOf = (address) => (parse(address)?.hostname || "").toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
const under = (host, domain) => host === domain || host.endsWith(`.${domain}`);

/** An address that can be trusted without looking anything up. */
export function isKnownSite(address) {
  const host = hostOf(address);
  if (!host || !host.includes(".")) return false;
  if (ANYONES_PAGE.test(host) || ANYONES_PATH.test(`${host}${parse(address).pathname}`)) return false;
  if (OFFICIAL_ENDING.test(host) || BRANDS.test(host)) return true;
  for (let at = host; at.includes("."); at = at.slice(at.indexOf(".") + 1)) if (KNOWN.has(at)) return true;
  return false;
}

const LINK = /\bhttps?:\/\/[^\s<>"')\]]+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|in|org|net|io|co|ai|dev|app|edu|gov|info|biz|me|uk|us|ca|au|de|fr|eu|ae|sg|my|lk|jp|xyz|online|site|shop|store|live|tech|club|page|link|gle|ly|tv)\b(?:\/[^\s<>"')\]]*)?/gi;
/** The hosts of the links written in the person's own words. A mail address is not a link. */
export function givenLinks(...texts) {
  const words = texts.join("\n").replace(/[^\s@]+@[^\s@]+/g, " ");
  return [...new Set((words.match(LINK) || []).map((l) => hostOf(l.replace(/[.,;:!?]+$/, ""))).filter(Boolean))];
}

/** The web address, when that is all the text is (typed in an address bar), else "". */
export function addressTyped(text) {
  const words = String(text || "").trim();
  if (!words || /\s/.test(words) || words.includes("@")) return "";
  if (/^https?:\/\//i.test(words)) return words;
  return words.match(LINK)?.[0]?.length === words.length ? words : "";
}

export const MAX_SITE_REFUSALS = 6;
const DIRECTORY = "india.gov.in";

/**
 * Decides, for one task, which addresses may be opened. `words`: what the
 * person themselves wrote (never a page's text or the model's). `verify`:
 * asks the server whether a host is a known organisation's official website.
 * `strict` (isStrictJob): the server's yes isn't enough; the site has to be on the
 * list, on an official ending, or reached from the government's own directory.
 */
export function siteGate({ words = [], verify = async () => false, strict = false } = {}) {
  const given = new Set(givenLinks(...words));
  const looked = new Map();
  let following = false;
  let onDirectory = false;
  const isGiven = (host) => [...given].some((g) => under(host, g));
  const check = async (address) => {
    const url = parse(address);
    // An empty page, or the browser's own error page.
    if (!url) return { ok: !/^\s*(?:javascript|file|data|ftp|blob|vbscript):/i.test(String(address || "")), host: "" };
    const host = hostOf(address);
    if (isGiven(host)) return { ok: true, host, by: "given" };
    if (isKnownSite(address)) return { ok: true, host, by: "known" };
    if (!host.includes(".") || /^[\d.]+$|:/.test(host) || ANYONES_PAGE.test(host) || ANYONES_PATH.test(`${host}${url.pathname}`)) return { ok: false, host };
    if (strict) return { ok: false, host };
    if (!looked.has(host)) {
      const verified = await Promise.resolve(verify(host)).catch(() => null);
      if (typeof verified !== "boolean") return { ok: false, host };
      looked.set(host, verified);
    }
    return { ok: looked.get(host), host, by: "verified" };
  };
  return {
    check,
    /** It opened this address. A link the person gave may lead on to another (a short link does). */
    opened(address) { onDirectory = false; following = isGiven(hostOf(address)) && !isKnownSite(address); },
    /** The page it is on now. */
    async landed(address) {
      if (following && parse(address)) {
        following = false;
        given.add(hostOf(address));
      }
      // The national portal lists the official websites: one it leads to is one.
      const host = hostOf(address);
      if (onDirectory && host && !under(host, DIRECTORY) && !ANYONES_PAGE.test(host)) given.add(host);
      onDirectory = under(host, DIRECTORY);
      return check(address);
    },
  };
}

export const refusedNote = (host) => `${host} was not used: it can't be confirmed as a trusted website. Use the organisation's own official website or another well-known one. Don't try ${host} again`;
export const NEEDS_LINK = "the link of the website you want me to use";

// ─── What the agent is told ────────────────────────────────────────────────

export const TRUSTED_SITE_INSTRUCTIONS = `TRUSTED WEBSITES ONLY. People trust you with their documents, details and money, so work only on a website that is certainly the real one:
- Anything official (an ID, a licence, a certificate, a visa, a tax, an exam, a bill, a complaint): the government's or the organisation's own official website, never an agent, a "help" or "apply online" site that charges for it.
- Tickets, orders, bookings: the operator's or shop's own site, or a well-known seller.
- Don't know the address? Search for "<name> official website" and open the organisation's own result. Never a result marked Sponsored or Ad, and never a link from a pop-up, an advert, a mail or a message. Look at the spelling: extra words, dashes or a strange ending mean a copy.
- A program to install: only from its maker's own website or the Microsoft Store, never a "free download" site, a crack or a pop-up. Never install something that lets others control the computer.
- A phone number or customer care: only from the company's own website. Numbers in search results, adverts and comments are often a cheat's.
- A page that hurries them ("only 2 minutes left", "your computer is infected", "you have won"), or asks for an OTP, a PIN, a card or money before anything is shown: leave it.
- Never put the person's own details in a search.
- A website the person gave the link of may be opened as they told you.
Every address is checked. One that can't be confirmed is closed: go to the official one instead. If there is none, reply done with success false and "needs": "${NEEDS_LINK}".`;

/** On the person's own screen the address can only be read from the picture. */
export const SITE_ON_SCREEN_INSTRUCTIONS = `When a web browser is in front, add "site" to your reply: the address exactly as its address bar shows it ("site": "www.irctc.co.in"). Leave it out when the address can't be read. On a website that isn't trusted, only leave it: ALT+LEFT, or "open" the right one.`;

// Papers and services that are nobody's but an office's: any of these verbs will do.
const PAPERS = String.raw`passports?|visas?|e-?visa|pan\s*card|e-?pan|aadh?aar|voter\s*(?:id|card)|ration\s*card|(?:driving|driver'?s?|learner'?s?)\s*licen[cs]e|rc\s*book|vehicle\s*registration|challans?|scholarships?|upsc|tnpsc|neet|cuet|jee|epf|provident\s*fund|itr|income\s*tax|gst|fssai|udyam|digilocker|ayushman|e-?shram|green\s*card|citizenship|darshan|(?:birth|death|income|community|caste|marriage|nativity|domicile)\s*certificates?`;
// Everyday words too ("a bus to college"), so only with "apply", "renew", "pay" and the like.
const OTHER_PAPERS = String.raw`licen[cs]es?|certificates?|exams?|gate|ssc|ibps|admissions?|college|university|school|course|jobs?|post|vacanc(?:y|ies)|internships?|loans?|credit\s*card|bank\s*account|demat|insurance|pension|pf|esi|tax(?:es)?|patents?|trademarks?|complaints?|fir|rti|electricity|bills?|id\s*card|subsid(?:y|ies)|schemes?`;
const APPLYING = new RegExp(String.raw`\b(?:apply|register|enrol+|renew|re-?issue|file|submit|update|correct|link|book|reserve|pay|track|check|download|get|fill(?:\s+(?:in|up|out))?|reschedule|cancel|lodge|raise)\b[\s\S]{0,70}\b(?:${PAPERS})\b|\b(?:apply|register|enrol+|renew|re-?issue|lodge|pay)\b[\s\S]{0,70}\b(?:${OTHER_PAPERS})\b|\bapply\s+(?:for\s+)?(?:a\s+|my\s+|new\s+)*pan\b|\b(?:${PAPERS})\b[\s\S]{0,40}\b(?:application|appointment|renewal|registration|re-?issue|correction|slot|booking)\b`, "i");
// Asking about it, or asking for something written, isn't asking for it to be done.
const ONLY_ASKING = /^\s*(?:how|what|whats|which|when|where|why|who|can (?:i|we|you (?:tell|explain))|could (?:i|we)|should|do (?:i|we)|does|is|are|was|will|tell me|explain|describe|list|give me|write|draft|compose|create|make|summari[sz]e|translate|teach|help me (?:understand|write|learn))\b|\bhow (?:to|do|can|much|long|many)\b|\b(?:letter|essay|email|e-mail|speech|code|program)\b/i;
// Darshan, pooja, a room or a donation at a temple: fake sites are common, and good.
const TEMPLE = /\b(?:temples?|mandir|kovil|koil|devasthanams?|devaswom|darshan|dharisanam|dharshan|poojas?|pujas?|sevas?|archanai?|abh?ishek(?:am|a)?|a+rti|vazhipadu|virtual\s*queue|bhakt[ai]?\s*ni[wv]as|shrine|gurudwara|gurdwara|dargah|ashram|yatra\s*(?:registration|permit|e-?pass|slip)|tirumala|ttd|sabarimala|shirdi|vaishno\s*devi|char\s*dham|amarnath|kedarnath|badrinath|yadadri|yadagirigutta|sri\s*sailam|sri\s*kalahasti|simha?chalam|annavaram|dharmasthala|kukke|guruvayo?o?u?r|mookambika|siddhi\s*vinayak|mahakal(?:eshwar)?|omkareshwar|kamakhya|somnath)\b|\b(?:register|apply)\b[\s\S]{0,30}\byatra\b/i;
const TEMPLE_ACT = /\b(?:book|reserve|register|apply|pay|donate|get|buy|offer|order|find|check)\b/i;
// "Shirdi darshan booking", "Tiruvannamalai temple ticket": said without a verb.
const TEMPLE_WANT = /\b(?:bookings?|tickets?|reservations?|registrations?|pass(?:es)?|slots?|donations?|queue)\b/i;
const TEMPLE_FACTS = /\b(?:timings?|history|prices?|cost|rates?|meaning|distance|near(?:by|est)?|open(?:ing)?|clos(?:e|ed|ing))\b/i;
const GOING_THERE = /\b(?:bus(?:es)?|trains?|flights?|cabs?|taxis?|movies?|hotels?)\b/i;
// "Seva" is a service too: Passport Seva, MeeSeva, e-Sevai.
const NOT_A_TEMPLE = /\b(?:passports?|mee\s*seva|e-?seva\w*|arogya|aadh?aar|seva\s*kendra)\b/i;
export function isTempleJob(goal = "") {
  const text = String(goal);
  if (!TEMPLE.test(text) || GOING_THERE.test(text) || NOT_A_TEMPLE.test(text) || ONLY_ASKING.test(text)) return false;
  return TEMPLE_ACT.test(text) || (TEMPLE_WANT.test(text) && !TEMPLE_FACTS.test(text));
}
/** "Apply for my passport", "pay the electricity bill", "book darshan": to be done on an official site. */
export const isOfficialJob = (goal = "") => isTempleJob(goal) || (APPLYING.test(String(goal)) && !ONLY_ASKING.test(String(goal)));

// Money given away: whoever has the page has the money.
const GIVING = /\b(?:donat(?:e|ion|ions)|relief\s*fund|charity|zakat|hundi|e-?hundi)\b/i;
const FOR_PAPERS = new RegExp(String.raw`\b(?:${PAPERS})\b`, "i");
/** Where copies of the real site are common: only a site that is certainly official will do. */
export const isStrictJob = (goal = "") => isTempleJob(goal) || (isOfficialJob(goal) && FOR_PAPERS.test(String(goal))) || (GIVING.test(String(goal)) && !ONLY_ASKING.test(String(goal)));

export const STRICT_INSTRUCTIONS = `FAKE WEBSITES ARE COMMON FOR THIS KIND OF JOB. They copy the real one well and come up high in searches. Use only the website of the government, or of the board, trust or organisation itself: no agents, no "VIP" or "instant" sellers, no travel blog's booking page. If you weren't given the official address, look it up on the government's portal and follow its link: {"action": "open", "url": "https://www.india.gov.in/"} (or that country's own). If you can't be sure, stop and ask for the link. In the summary, name the website you used.`;

export const OFFICIAL_JOB_INSTRUCTIONS = `THIS IS AN APPLICATION OR AN OFFICIAL JOB, where a mistake costs the person time and money. Here these lines come before "decide for them":
- Read what the form asks for and choose the type that fits what they said (new or renewal, adult or child, normal or urgent).
- Fill in only what they told you, exactly as they wrote it. Names, dates of birth, gender, addresses, ID numbers, family details: never guess, never work them out from a name, never leave a wrong default standing.
- First go as far as you can without what is missing. Then stop once with done, success false, and in "needs" ask for all of it together, documents to upload included.
- Before each Save or Next, look at every field again beside what they told you, and correct any that differ.
- Don't tick a declaration, press the last Submit, or pay for them, unless they saw the filled-in details and told you to submit. Stop there with success false: list every detail filled in, the fee and the application number in the summary, and in "needs" ask them to check it and say "submit".
- Say what happened as it is: "saved, not submitted yet" is not "applied".`;

// ─── Buttons that are the person's to press ────────────────────────────────

const PAY_BUTTON = /^\W*(?:(?:confirm|verify|agree|accept|proceed|continue|review)\s*(?:and|&|to)\s*)?(?:pay(?:\s*(?:now|securely|bill|bills|fees?|amount|total|full amount|online|using|via|with|rs\.?|inr|usd|[₹$€£\d]).*)?|make\s+(?:a\s+|the\s+)?payment|buy\s+now\s+with\s+1-click|complete\s+(?:the\s+)?(?:payment|purchase))\W*$/i;
const ORDER_BUTTON = /^\W*(?:(?:place|submit|complete|finali[sz]e|confirm)\s+(?:(?:my|your|the|this)\s+)?order(?:\s*(?:now|[₹$€£\d]).*)?)\W*$/i;
const SAID_ORDER = /\b(?:cash|pay)\s+on\s+delivery\b|\bcod\b|\(They have since said: "[^"]*\b(?:place|confirm|complete)\b[^"]*\border\b/i;
const LAST_SUBMIT = /\bfinal\s+submi|\bsubmit\s+(?:(?:the|my|your|this)\s+)?(?:application|form|request|return|claim|complaint|registration)\b|\be-?sign\b|^\W*i\s+(?:hereby\s+|do\s+|solemnly\s+)*(?:declare|certify|undertake|affirm|confirm|agree)\b/i;
const SAID_SUBMIT = /\(They have since said: "[^"]*\b(?:submit|go ahead)\b/i;
const SAID_NOT = /\b(?:don'?t|do not|not|never|before you)\s+(?:\w+\s+)?submit\b/i;

/**
 * Why this button isn't pressed for them, or "". It never pays, and the last
 * step of an application waits until they have seen what was filled in and
 * said "submit". (It was told so before too, pressed "Pay ₹642" all the same,
 * and then said it hadn't.)
 */
export function leftForThem(action, goal = "") {
  const name = String(action?.item || "").trim();
  if (!name || !["click", "double_click"].includes(action.action)) return "";
  // An order is money too: at once, from a saved card, or at the door.
  if (ORDER_BUTTON.test(name) && !SAID_ORDER.test(goal)) return `"${name}" was NOT clicked: it buys, and that is for the person to press. If everything before it is right, reply done with success true, and say what is ordered, where it goes, how it is paid and the total, and that only "${name}" is left`;
  if (PAY_BUTTON.test(name)) return `"${name}" was NOT clicked: paying is only for the person to do. If everything before it is right, reply done with success true, and say what it costs and that only the payment is left`;
  if (isOfficialJob(goal) && LAST_SUBMIT.test(name) && !(SAID_SUBMIT.test(goal) && !SAID_NOT.test(goal))) return `"${name}" was NOT clicked: they must see what was filled in first. Reply done with success false, list every detail in the summary, and in "needs" ask them to check it and say "submit"`;
  return "";
}

// ─── The right place to begin ──────────────────────────────────────────────

const ELSEWHERE = /\b(?:u\.?s\.?a?|america\w*|united states|u\.?k|brit(?:ain|ish)|canad\w+|australia\w*|german\w*|france|french|schengen|europe\w*|ital(?:y|ian)|spain|japan\w*|china|chinese|singapore|malaysia\w*|dubai|u\.?a\.?e|emirates|saudi|qatar|kuwait|oman|bahrain|sri lanka\w*|nepal\w*|bangladesh\w*|pakistan\w*|thai\w*|vietnam\w*|indonesia\w*|korea\w*|russia\w*|new zealand|ireland|irish|nigeria\w*|kenya\w*|south africa\w*)\b/i;
const OFFICIAL_SITES = [
  [/\bvisa\b[\s\S]*\bindia\b|\bindian?\b[\s\S]*\bvisa\b/i, "https://indianvisaonline.gov.in/"],
  [/\bpassports?\b/i, "https://www.passportindia.gov.in/"],
  [/\bpan\s*card\b|\be-?pan\b|\bapply\s+(?:for\s+)?(?:a\s+|my\s+|new\s+)*pan\b/i, "https://www.incometaxindia.gov.in/en/tax-services/apply-for-pan"],
  [/\baadh?aar\b/i, "https://uidai.gov.in/"],
  [/\bvoter\b/i, "https://voters.eci.gov.in/"],
  [/\bchallans?\b|\brc\s*book\b|\bvehicle\s*registration\b|\b(?:driving|learner'?s?|driver'?s?)\s*licen[cs]e\b/i, "https://parivahan.gov.in/"],
  [/\b(?:itr|income\s*tax)\b/i, "https://www.incometax.gov.in/"],
  [/\bgst\b/i, "https://www.gst.gov.in/"],
  [/\b(?:epf|pf|provident fund)\b/i, "https://www.epfindia.gov.in/"],
  [/\bdigilocker\b/i, "https://www.digilocker.gov.in/"],
  [/\bscholarships?\b/i, "https://scholarships.gov.in/"],
  [/\b(?:jee|neet|cuet|nta)\b/i, "https://nta.ac.in/"],
  [/\bupsc\b/i, "https://upsc.gov.in/"],
  [/\bssc\b/i, "https://ssc.gov.in/"],
  [/\b(?:udyam|msme)\b/i, "https://udyamregistration.gov.in/"],
  [/\bcyber\s*(?:crime|fraud)\b/i, "https://cybercrime.gov.in/"],
];
// Each temple's own official address first, then another official one for when
// that doesn't open. Named by the temple's board, the government or the press.
const TN = ["https://tntemples.hrce.tn.gov.in/", "https://hrce.tn.gov.in/"];
const AP = ["https://aptemples.ap.gov.in/"];
const KARNATAKA = ["https://itms.kar.nic.in/"];
const TEMPLE_SITES = [
  // "Dwaraka Tirumala" is another temple than Tirumala.
  [/\bdwaraka\s*tirumala\b|\b(?:sri\s*)?kalahasti\b|\bsrikalahasti\b|\bsimha?chalam\b|\bannavaram\b|\bkanipakam\b|\b(?:kanaka\s*)?durga\s*malleswara\b|\bkanaka\s*durga\b|\bindrakeeladri\b|\b(?:vijayawada|bezawada)\b[\s\S]*\b(?:durga|temple)\b/i, ...AP],
  [/\bsri\s*sailam\b|\bsrisaila\b|\bmallikarjuna\b/i, ...AP, "https://srisailadevasthanam.org/"],
  [/\bth?irupath?i\b|\btirumala\b|\bttd\b|(?<!\b(?:salasar|mehandipur|chilkur|khatu)\s)\bbalaji\s+(?:temple|darshan)\b/i, "https://ttdevasthanams.ap.gov.in/", "https://tirupatibalaji.ap.gov.in/"],
  [/\byadadri\b|\byadagirigutta\b/i, "https://yadadritemple.telangana.gov.in/"],
  [/\bbhadrachalam\b|\bbhadradri\b/i, "https://bhadradritemple.telangana.gov.in/"],
  [/\bvemulawada\b/i, "https://services.india.gov.in/service/detail/department-of-endowment-sri-raja-rajeshwara-temple-seva-booking-vemulawada-application-form-telangana"],
  [/\bsabarimala\b[\s\S]*\b(?:room|accommodation|stay|pooja|puja|vazhipadu|offering|prasadam)\b|\b(?:room|accommodation|stay|pooja|puja|vazhipadu|offering|prasadam)\b[\s\S]*\bsabarimala\b/i, "https://www.onlinetdb.com/", "https://sabarimalaonline.org/"],
  [/\bsabarimala\b/i, "https://sabarimalaonline.org/", "https://travancoredevaswomboard.org/"],
  [/\btravancore\s*devaswom\b/i, "https://www.onlinetdb.com/", "https://travancoredevaswomboard.org/"],
  [/\bshirdi\b/i, "https://online.sai.org.in/", "https://sai.org.in/"],
  [/\bsomnath\b/i, "https://somnath.org/"],
  [/\bkashi\b|\bvaranasi\b/i, "https://www.shrikashivishwanath.org/"],
  [/\bvaishno\s*devi\b/i, "https://www.maavaishnodevi.org/"],
  [/\bamarnath\b/i, "https://jksasb.nic.in/"],
  [/\b(?:ayodhya|ram\s*(?:mandir|janm\w*))\b/i, "https://online.srjbtkshetra.org/", "https://srjbtkshetra.org/"],
  [/\bmahakal(?:eshwar)?\b|\bbhasma\s*a+rti\b/i, "https://shrimahakaleshwar.com/"],
  [/\bomkareshwar\b/i, "https://shriomkareshwar.org/"],
  [/\bsiddhi\s*vinayak\b/i, "https://www.siddhivinayak.org/"],
  [/\bambaji\b/i, "https://www.ambajitemple.in/"],
  [/\bkamakhya\b/i, "https://www.maakamakhya.org/", "https://www.mkdonline.co.in/"],
  [/\bpuri\b[\s\S]*\b(?:room|stay|accommodation|niwas|nivas)\b|\b(?:room|stay|accommodation|niwas|nivas)\b[\s\S]*\bpuri\b/i, "https://www.stayatpurijagannatha.in/", "https://www.shreejagannatha.in/"],
  [/\bjagannath?a?\b|\bpuri\b/i, "https://www.shreejagannatha.in/", "https://www.stayatpurijagannatha.in/"],
  [/\bgolden\s*temple\b|\bharmandir\b|\bdarbar\s*sahib\b/i, "https://www.sgpcsarai.com/", "https://sgpc.net/"],
  [/\bguruvayo?o?u?r\b/i, "https://guruvayurdevaswom.in/"],
  [/\b(?:kollur|mookambika)\b/i, "https://www.kollurmookambika.org/"],
  [/\bkukke\b|\bchamundi\w*\b|\bghati\s*subra\w+\b|\bnanjangud\b|\bbanashankari\b/i, ...KARNATAKA],
  [/\b(?:heli(?:copter)?)\b[\s\S]*\bkedarnath\b|\bkedarnath\b[\s\S]*\bheli(?:copter)?\b/i, "https://heliyatra.irctc.co.in/"],
  [/\bchar\s*dham\b|\b(?:kedarnath|badrinath|gangotri|yamunotri|hemkund)\b/i, "https://registrationandtouristcare.uk.gov.in/"],
  [/\b(?:palani|pazhani|th?iruchendur|th?iruvannamalai|annamalaiyar|arunachales\w+|sri\s*rangam|meenakshi|madurai|rames(?:h)?waram|samayapuram|th?iruttani|swamimalai|marudhamalai|maruthamalai|bannari|th?iruverkadu|vadapalani|mylapore|kapal(?:ee|i)s\w+|kan(?:ch|j)ee?puram|kamakshi|th?iruvanaik\w+|jambukes\w+|rockfort|uchi\s*pillaiyar|vayalur|nellaiappar|suchindram|kallazhagar|azhagar|pazhamudhir\w*|kumbakonam|mangadu|melmaruvathur|triplicane|parthasarathy|th?iruvallur|th?iruporur|sholingh?ur|th?irunallar|tamil\s*nadu|hr\s*&?\s*ce)\b/i, ...TN],
];
// State portals that list every temple under the state's department.
const STATE_TEMPLES = [[/\btamil\s*nadu\b/gi, TN], [/\bandhra\b/gi, AP], [/\bkarnataka\b/gi, KARNATAKA]];

/** The official addresses of the temple the goal names, best first; [] when it isn't known. */
export function templeSites(goal = "") {
  const text = String(goal).split("\n(They have since said:")[0];
  return isTempleJob(text) ? TEMPLE_SITES.find(([re]) => re.test(text))?.slice(1) || [] : [];
}

/** "book pooja at Attukal temple for Asha" -> "Attukal temple": all that is looked up. */
export function templeName(goal = "") {
  const m = String(goal).match(/((?:[\p{L}'.-]+\s+){1,5})(temple|mandir|kovil|koil|devasthanam|devaswom|dargah|ashram|gurudwara|gurdwara|math|mutt)\b/iu);
  // "Dharmasthala room booking"
  if (!m) return /\b(dharmasthala)\b/i.test(goal) ? "Dharmasthala temple" : "";
  const words = m[1].trim().split(/\s+/);
  const cut = words.findLastIndex((w) => /^(?:at|in|for|from|of|to|the|a|an|my|me|book|booking|tickets?|darshan|pooja|puja|seva|and|on|is|room|rooms|archanai|abishekam|abhishekam|slot|donate|special|entry)$/i.test(w));
  const name = words.slice(cut + 1).join(" ");
  return name.length > 2 ? `${name} ${m[2]}`.slice(0, 60) : "";
}

const PLAIN = /^(?:temple|sri|shri|shree|swamy|swami|devi|amman|lord|murugan|shiva|siva|vishnu|krishna|ganesh|hanuman|online|booking|official)$/i;
/**
 * Picks the official address out of what a search found (backend
 * /api/site-find). Only an address that certainly is one: on the list or an
 * official ending, and named after the temple; the government's own page about
 * that temple; or the portal of the state it is in. "" when there is none. Never
 * a page inside a site: hacked pages with "ticket booking" in their name sit on
 * real college websites.
 */
export function pickTempleSite(name, results = []) {
  const tokens = String(name).toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3 && !PLAIN.test(w));
  if (!tokens.length) return "";
  const pages = results.map((r) => ({ url: String(r?.url || ""), host: hostOf(r?.url), words: `${r?.title || ""} ${r?.content || ""}` })).filter((r) => r.host);
  const own = pages.find((r) => isKnownSite(r.url) && !/(?:^|\.)(?:ac|edu|res)\.in$|(?:^|\.)edu$/.test(r.host) && tokens.some((t) => r.host.split(".").slice(0, -1).join("").includes(t)));
  if (own) return `https://${own.host}/`;
  const listed = pages.find((r) => /^services\.india\.gov\.in$/.test(r.host) && tokens.some((t) => r.url.toLowerCase().includes(t)));
  if (listed) return listed.url;
  const about = pages.filter((r) => tokens.some((t) => r.words.toLowerCase().includes(t))).map((r) => r.words).join(" ");
  const [most, second] = STATE_TEMPLES.map(([re, sites]) => ({ n: (about.match(re) || []).length, site: sites[0] })).sort((a, b) => b.n - a.n);
  return most.n >= 2 && most.n > second.n * 2 ? most.site : "";
}

/** The same address with "www." or without: often only one of them works. */
export const otherWww = (address) => (/^https:\/\/www\./.test(address) ? address.replace("://www.", "://") : address.replace("://", "://www."));

/** The first address that answers; the first one when none does, or they can't be tried. */
export async function firstThatOpens(urls, opens) {
  const tries = urls.map((u) => Promise.resolve().then(() => opens(u)).catch(() => false));
  for (let i = 0; i < urls.length; i++) if (await tries[i]) return urls[i];
  return urls[0] || "";
}

export const isSearchEngine = (address) => /^(?:google\.[a-z.]+|bing\.com|duckduckgo\.com|(?:[a-z]+\.)?search\.yahoo\.com|yahoo\.com)$/.test(hostOf(address));
export const NO_SEARCH_NOTE = (urls) => `NOT searched: search results for temples are full of fake sites. ${urls.length ? `Use only the official address${urls.length > 1 ? "es" : ""}: ${urls.join(" , ")}` : `Look on the government's portal https://www.india.gov.in/ instead, or ask for the link`}`;
/** Told on every step of a temple job. */
export const templeNote = (urls) => `THE OFFICIAL WEBSITE${urls.length > 1 ? "S" : ""} for this: ${urls.join(" , ")}. Begin there and stay there; find the temple in its own menu or search box. Never look for it on Google. If the page doesn't load, wait 5 seconds and open it once more${urls.length > 1 ? ", then the next address" : ""}. If it still doesn't open, stop with success false, say the official website isn't opening right now, and in "needs" ask whether to try again later. Never use another site instead.`;

/**
 * Where an official job begins: the official website when it is known, else a
 * search engine, where the agent looks for it. The goal itself is never made
 * into a search: it may hold their date of birth or ID number.
 */
export function officialStart(goal = "") {
  if (!isOfficialJob(goal)) return "";
  const text = String(goal);
  // (Not known: the app has looked it up by then, see templeSites; else the government's directory.)
  if (isTempleJob(text)) return templeSites(text)[0] || "https://www.india.gov.in/";
  const site = ELSEWHERE.test(text) ? null : OFFICIAL_SITES.find(([re]) => re.test(text));
  return site ? site[1] : "https://www.google.com/";
}
