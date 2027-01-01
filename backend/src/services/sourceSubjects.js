// The sites a question should actually be looked up on.
//
// "Trusted" is not one list for every question. A film is on IMDb, a cricket
// score is on ESPNcricinfo, a share price is on the exchange. Those sites are
// trusted for that subject and are searched first. They are not trusted for a
// different subject. Anything that matches no subject is looked up on the whole
// web, official sites and established outlets first (sourceTrust.js).

const { knownIn } = require("./ownSite");

/** @type {{ id: string, label: string, test: RegExp | ((q: string) => boolean), primary: string[], also?: string[] }[]} */
const SUBJECTS = [
  {
    // Each assistant's own website first, then the technology press.
    id: "ai",
    label: "an AI product",
    test: (q) => knownIn(q).length > 0,
    primaryFor: (q) => knownIn(q).flatMap((k) => k.sites),
    primary: [],
    also: ["wikipedia.org", "techcrunch.com", "theverge.com", "cnbc.com", "arstechnica.com", "reuters.com", "9to5mac.com", "macrumors.com"],
  },
  {
    id: "cricket",
    label: "cricket",
    test: /\b(cricket|cricbuzz|espncricinfo|bcci|iplt20|\bipl\b|t20|odi\b|test match|wicket)\b/i,
    primary: ["espncricinfo.com", "cricbuzz.com", "icc-cricket.com"],
    also: ["iplt20.com", "bcci.tv", "wikipedia.org"],
  },
  {
    id: "football",
    label: "football",
    test: /\b(football|soccer|fifa|uefa|premier league|la liga|bundesliga|serie a|champions league|world cup)\b/i,
    primary: ["fifa.com", "uefa.com", "premierleague.com"],
    also: ["espn.com", "bbc.com", "wikipedia.org"],
  },
  {
    id: "sports",
    label: "sport",
    test: /\b(nba|nfl|mlb|nhl|olympics|formula\s?1|\bf1\b|grand prix|wimbledon|atp\b|badminton|kabaddi|hockey score)\b/i,
    primary: ["espn.com", "olympics.com", "nba.com", "formula1.com"],
    also: ["atptour.com", "wikipedia.org"],
  },
  {
    id: "markets",
    label: "markets",
    test: /\b(share price|stock price|nse\b|bse\b|sensex|nifty|moneycontrol|screener\.in|intraday|\bipo\b|mutual fund|nasdaq|dow jones|market cap|gold price|silver price)\b/i,
    primary: ["nseindia.com", "bseindia.com", "moneycontrol.com", "screener.in"],
    also: ["finance.yahoo.com", "bloomberg.com", "reuters.com", "rbi.org.in"],
  },
  {
    id: "crypto",
    label: "crypto prices",
    test: /\b(bitcoin|ethereum|crypto|coinmarketcap|coingecko|dogecoin)\b/i,
    primary: ["coinmarketcap.com", "coingecko.com"],
    also: ["reuters.com"],
  },
  {
    id: "tax",
    label: "tax",
    test: /\b(income tax|\bgst\b|\bitr\b|insolvency and bankruptcy|cbic)\b/i,
    primary: ["incometax.gov.in", "gst.gov.in", "cbic.gov.in"],
    also: ["india.gov.in"],
  },
  {
    id: "schemes",
    label: "government schemes",
    test: /\b(yojana|govt scheme|government scheme|pm-?kisan|aadhaar|uidai|myscheme)\b/i,
    primary: ["myscheme.gov.in", "india.gov.in", "uidai.gov.in"],
    also: ["pib.gov.in"],
  },
  {
    id: "exams",
    label: "exams and the syllabus",
    test: /\b(\bjee\b|\bneet\b|\bupsc\b|\bcbse\b|\bncert\b|nta\.ac|admit card|board result|gate exam)\b/i,
    primary: ["nta.ac.in", "cbse.gov.in", "ncert.nic.in", "upsc.gov.in"],
    also: ["jeemain.nta.nic.in"],
  },
  {
    id: "law",
    label: "the law",
    test: /\b(indiankanoon|bare act|indian penal|\bipc\b|supreme court|high court judgment|high court judgement)\b/i,
    primary: ["indiankanoon.org", "indiacode.nic.in", "supremecourt.gov.in"],
    also: ["legislative.gov.in", "sci.gov.in"],
  },
  {
    id: "weather",
    label: "the weather",
    test: /\b(weather|forecast|rainfall|imd\b|cyclone|temperature today)\b/i,
    primary: ["mausam.imd.gov.in", "imd.gov.in", "weather.gov", "metoffice.gov.uk"],
    also: ["accuweather.com", "bbc.com"],
  },
  {
    id: "nutrition",
    label: "nutrition",
    test: /\b(calories in|nutrition facts|protein in|glycemic)\b/i,
    primary: ["fdc.nal.usda.gov"],
    also: ["nih.gov", "mayoclinic.org"],
  },
  {
    id: "health",
    label: "health",
    test: /\b(symptom|symptoms|disease|diagnosis|dosage|vaccine|cancer|diabetes|side effect|medlineplus|mayoclinic)\b/i,
    primary: ["mayoclinic.org", "medlineplus.gov", "nhs.uk", "who.int"],
    also: ["cdc.gov", "nih.gov", "icmr.gov.in"],
  },
  {
    id: "papers",
    label: "research papers",
    test: /\b(pubmed|clinical trial|peer-reviewed|peer reviewed|doi\.org|\barxiv\b)\b/i,
    primary: ["pubmed.ncbi.nlm.nih.gov", "arxiv.org", "nature.com"],
    also: ["science.org", "nih.gov"],
  },
  {
    id: "trains",
    label: "trains",
    test: /\b(irctc|pnr status|train number|tatkal|indian railway)\b/i,
    primary: ["enquiry.indianrail.gov.in", "indianrail.gov.in", "irctc.co.in"],
    also: [],
  },
  {
    id: "flights",
    label: "flights",
    test: /\b(flight status|airfare|flightradar)\b/i,
    primary: ["flightradar24.com"],
    also: ["airindia.com", "goindigo.in", "makemytrip.com"],
  },
  {
    id: "visa",
    label: "visas and passports",
    test: /\b(visa (?:for|requirement|requirements|fee)|passport status|indian visa)\b/i,
    primary: ["indianvisaonline.gov.in", "mea.gov.in", "passportindia.gov.in"],
    also: ["travel.state.gov"],
  },
  {
    id: "property",
    label: "property",
    test: /\b(99acres|magicbricks|\bbhk\b|flat for (?:sale|rent)|property in)\b/i,
    primary: ["99acres.com", "magicbricks.com", "housing.com"],
    also: [],
  },
  {
    id: "cars",
    label: "cars",
    test: /\b(cardekho|carwale|on[- ]road price|ex-showroom|car price|mileage of)\b/i,
    primary: ["cardekho.com", "carwale.com"],
    also: ["edmunds.com", "kbb.com"],
  },
  {
    id: "phones",
    label: "phones",
    test: /\b(gsmarena|iphone|smartphone|samsung galaxy|phone specs|mobile specs|pixel \d)\b/i,
    primary: ["gsmarena.com"],
    also: ["apple.com", "samsung.com", "wikipedia.org"],
  },
  {
    id: "code",
    label: "programming",
    test: (q) => /\b(stackoverflow|javascript|typescript|\bnpm\b|github|nodejs|react|vue|angular|django|leetcode)\b/i.test(q)
      || (/\b(python|java|css|html|sql|c\+\+)\b/i.test(q) && /\b(code|function|error|install|library|syntax|script|example|docs|loop|array|class)\b/i.test(q)),
    primary: ["developer.mozilla.org", "stackoverflow.com"],
    also: ["docs.python.org", "react.dev", "nodejs.org", "learn.microsoft.com"],
  },
  {
    id: "anime",
    label: "anime and manga",
    test: /\b(anime|manga|myanimelist|anilist)\b/i,
    primary: ["myanimelist.net", "anilist.co"],
    also: ["imdb.com", "wikipedia.org"],
  },
  {
    id: "boxoffice",
    label: "box office",
    test: /\b(box office|box-office|sacnilk|collection day|day \d+ collection)\b|\b(?<!data |garbage |stamp |tax |debt |museum |coin |art |trash |waste )collection\b/i,
    primary: ["sacnilk.com", "boxofficeindia.com", "boxofficemojo.com", "the-numbers.com", "bollywoodhungama.com"],
    also: ["imdb.com", "hindustantimes.com", "indianexpress.com"],
  },
  {
    id: "movies",
    label: "films",
    test: /\b(imdb|letterboxd|rottentomatoes|box office|filmography|\bmovies?\b|\bfilms?\b|bollywood|kollywood|tollywood|hollywood|web series|ott release|cast of|director of|\bcast\b|\bdirector\b|\bruntime\b)\b/i,
    primary: ["imdb.com", "rottentomatoes.com", "boxofficemojo.com", "metacritic.com"],
    also: ["letterboxd.com", "justwatch.com", "wikipedia.org"],
  },
  {
    id: "games",
    label: "video games",
    test: /\b(video game|playstation|xbox|nintendo|\bsteam\b|ign\.com)\b/i,
    primary: ["metacritic.com", "ign.com", "store.steampowered.com"],
    also: ["nintendo.com", "wikipedia.org"],
  },
  {
    id: "music",
    label: "music",
    test: /\b(billboard|song lyrics|lyrics of|album by|discography|official charts)\b/i,
    primary: ["billboard.com", "genius.com", "officialcharts.com"],
    also: ["wikipedia.org"],
  },
  {
    id: "books",
    label: "books",
    test: /\b(goodreads|\bisbn\b|novel by|book by)\b/i,
    primary: ["openlibrary.org", "goodreads.com"],
    also: ["wikipedia.org"],
  },
  {
    id: "recipes",
    label: "recipes",
    test: /\b(recipe|recipes|how to cook|ingredients for)\b/i,
    primary: ["seriouseats.com", "bbcgoodfood.com", "allrecipes.com"],
    also: [],
  },
  {
    id: "dictionary",
    label: "the meaning of a word",
    test: (q) => {
      const t = String(q || "").trim();
      if (/\b(synonym|pronunciation|how do you spell)\b/i.test(t)) return true;
      return /^(?:what is the meaning of|meaning of|define|definition of)\s+\w+[?.!]*$/i.test(t);
    },
    primary: ["merriam-webster.com", "dictionary.cambridge.org", "oed.com"],
    also: ["oxfordlearnersdictionaries.com", "britannica.com"],
  },
  {
    id: "jobs",
    label: "jobs",
    test: /\b(naukri|job vacancy|jobs in|hiring for|walk-?in interview)\b/i,
    primary: ["naukri.com", "ncs.gov.in"],
    also: [],
  },
  {
    id: "worth",
    label: "someone's wealth",
    test: /\b(net worth)\b/i,
    primary: ["forbes.com"],
    also: ["wikipedia.org", "reuters.com"],
  },
  {
    id: "gadgets",
    label: "gadgets",
    test: /\b(laptops?|headphones?|earbuds|earphones|smart ?watch(?:es)?|tablets?|\bipad\b|macbook|monitors?|graphics card|\bgpu\b|smart ?tv|soundbar|power ?bank|phones? under|best phones?)\b/i,
    primary: ["gadgets360.com", "gsmarena.com", "rtings.com", "notebookcheck.net"],
    also: ["91mobiles.com", "techradar.com", "pcmag.com", "digit.in"],
  },
  {
    id: "shopping",
    label: "a product price",
    test: /\b(flipkart|amazon\.in|buy online|best price|under ₹|under rs\.?)\b/i,
    primary: ["amazon.in", "amazon.com", "flipkart.com"],
    also: [],
  },
];

function subjectFor(query) {
  const q = String(query || "");
  if (!q.trim()) return null;
  for (const subject of SUBJECTS) {
    const hit = typeof subject.test === "function" ? subject.test(q) : subject.test.test(q);
    if (hit) return subject.primaryFor ? { ...subject, primary: subject.primaryFor(q) } : subject;
  }
  return null;
}

function hostOn(host, domains) {
  if (!host) return false;
  return (domains || []).some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** "primary" | "also" | "" for this question. */
function subjectRole(host, query) {
  const subject = subjectFor(query);
  if (!subject || !host) return "";
  if (hostOn(host, subject.primary)) return "primary";
  if (hostOn(host, subject.also)) return "also";
  return "";
}

/** Domains to search first for this question. Empty when it has no special sites. */
function domainsFor(query) {
  const subject = subjectFor(query);
  if (!subject) return [];
  return [...subject.primary, ...(subject.also || [])].slice(0, 8);
}

module.exports = { SUBJECTS, subjectFor, subjectRole, domainsFor, hostOn };
