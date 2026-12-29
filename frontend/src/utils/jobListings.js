// Job search — turning raw JSearch listings into what the panel shows, and
// deciding which of them are still open.
//
// The API happily returns postings whose application window has closed, and
// many listings carry no expiry at all. A listing is treated as closed when:
//   • its own expiry date has passed, or
//   • its text says it has stopped taking applications, or
//   • it has no expiry and was posted longer ago than MAX_OPEN_DAYS — past
//     that, an undated posting is almost always filled or abandoned.

export const MAX_OPEN_DAYS = 45;
const DAY_MS = 24 * 60 * 60 * 1000;

const CLOSED_PHRASES = /\b(no longer accepting applications|applications? (?:are |is )?(?:now )?closed|position (?:has been|is) filled|this (?:job|position|posting|internship) (?:has )?(?:expired|closed)|job (?:has )?expired|not accepting applications)\b/i;

const TYPE_LABELS = { FULLTIME: "Full-time", PARTTIME: "Part-time", CONTRACTOR: "Contract", INTERN: "Internship", TEMPORARY: "Temporary" };

export const POSTED_OPTIONS = [
  { id: "all", label: "Any time" },
  { id: "month", label: "Past month" },
  { id: "week", label: "Past week" },
  { id: "3days", label: "Past 3 days" },
  { id: "today", label: "Today" },
];

export function isInternshipQuery(query = "") {
  return /\b(intern|interns|internship|internships|trainee|apprentice(?:ship)?)\b/i.test(query);
}

function toTime(iso, seconds) {
  const t = Date.parse(iso || "");
  if (!Number.isNaN(t)) return t;
  if (typeof seconds === "number" && seconds > 0) return seconds * 1000;
  return null;
}

function typeLabel(raw, title) {
  const first = String(raw || "").split(/[,\s]+/).find(Boolean)?.toUpperCase();
  if (first && TYPE_LABELS[first]) return TYPE_LABELS[first];
  if (/\bintern(ship)?\b/i.test(title || "")) return "Internship";
  return raw ? String(raw) : "Full-time";
}

// Seniority from what the listing actually says, instead of a fixed guess.
export function experienceFor(j) {
  const title = j.job_title || "";
  const types = String(j.job_employment_type || "") + " " + (j.job_employment_types || []).join(" ");
  if (/\bINTERN\b/i.test(types) || /\b(intern|internship|trainee|apprentice)\b/i.test(title)) return "Internship";
  if (/\b(senior|sr\.?|lead|principal|staff|head|director|manager)\b/i.test(title)) return "Senior";
  if (/\b(junior|jr\.?|entry|fresher|graduate|associate)\b/i.test(title)) return "Entry Level";
  const exp = j.job_required_experience || {};
  if (exp.no_experience_required) return "Entry Level";
  const months = exp.required_experience_in_months;
  if (typeof months === "number") {
    if (months < 12) return "Entry Level";
    if (months >= 60) return "Senior";
  }
  return "Mid-Level";
}

const CURRENCY_SYMBOLS = { USD: "$", INR: "₹", EUR: "€", GBP: "£", JPY: "¥", AUD: "A$", CAD: "C$", SGD: "S$", AED: "AED " };
const currencySymbol = (code) => (code ? CURRENCY_SYMBOLS[String(code).toUpperCase()] || (String(code).length === 3 ? `${code} ` : code) : "$");

const PERIOD_SUFFIX = { HOUR: "/hr", DAY: "/day", WEEK: "/wk", MONTH: "/mo", YEAR: "/yr" };
/** "/mo" etc. for a pay period, or "". */
export const payPeriodSuffix = (period) => PERIOD_SUFFIX[String(period || "").toUpperCase()] || "";

// Pay the listings API gets wrong. Some listings carry a figure in the wrong
// unit ("$8 – $9/hr" for a Java Software Engineer: really a yearly figure in
// thousands, or lakhs). A wrong number is worse than none, so pay that is far
// below what the job could pay, counted over a year, is not shown.
const HOURS_A_YEAR = { HOUR: 2080, DAY: 260, WEEK: 52, MONTH: 12, YEAR: 1 };
// The least a full-time job pays in a year, per currency (about the legal
// minimum wage). Skilled roles are held to twice that.
const YEARLY_FLOOR = { USD: 15000, CAD: 25000, GBP: 18000, EUR: 15000, AUD: 45000, NZD: 40000, SGD: 18000, AED: 24000, INR: 100000 };
const SKILLED_ROLE = /\b(engineer|developer|programmer|software|architect|scientist|analyst|manager|consultant|designer|devops|sre|data|lawyer|attorney|physician|doctor|nurse|pharmacist|accountant|director|lead)\b/i;

/** The listing's pay, or null when it's missing or can't be right. */
export function plausibleSalary(salary, job = {}) {
  if (!salary || !(salary.min > 0)) return null;
  let { min, max } = salary;
  if (!(max > 0)) max = min;
  if (max < min) [min, max] = [max, min];
  const fixed = { ...salary, min, max };
  // Internships, part-time and temporary work can pay little.
  if (job.experienceLevel === "Internship" || /intern|part|temp/i.test(job.type || "")) return fixed;
  const code = String(salary.code || "").toUpperCase();
  const floor = YEARLY_FLOOR[code];
  const perYear = HOURS_A_YEAR[String(salary.period || "").toUpperCase()];
  if (!floor || !perYear) return fixed;
  const needed = SKILLED_ROLE.test(job.title || "") ? floor * 2 : floor;
  return max * perYear < needed ? null : fixed;
}

// "Arlington, Virginia, US", not "Arlington Virginia US".
export function placeOf(j) {
  const parts = [];
  for (const part of [j.job_city, j.job_state, j.job_country]) {
    const text = String(part || "").trim();
    if (text && !parts.some((p) => p.toLowerCase() === text.toLowerCase())) parts.push(text);
  }
  return parts.join(", ") || String(j.job_location || "").trim() || "Unknown";
}

// The country a search without a place looks in. The listings API looks in
// the US when it isn't told, so someone in India searching "Anywhere" got
// jobs around Washington DC, paid in dollars. The time zone says the
// country better than the browser's language (many set English (US)).
const ZONE_COUNTRY = {
  "Asia/Kolkata": "in", "Asia/Calcutta": "in", "Asia/Dubai": "ae", "Asia/Singapore": "sg", "Asia/Tokyo": "jp",
  "Asia/Shanghai": "cn", "Asia/Hong_Kong": "hk", "Asia/Karachi": "pk", "Asia/Dhaka": "bd", "Asia/Colombo": "lk",
  "Asia/Kathmandu": "np", "Asia/Manila": "ph", "Asia/Jakarta": "id", "Asia/Kuala_Lumpur": "my", "Asia/Bangkok": "th",
  "Asia/Seoul": "kr", "Asia/Riyadh": "sa", "Asia/Qatar": "qa", "Asia/Ho_Chi_Minh": "vn", "Asia/Jerusalem": "il",
  "Europe/London": "gb", "Europe/Dublin": "ie", "Europe/Paris": "fr", "Europe/Berlin": "de", "Europe/Madrid": "es",
  "Europe/Rome": "it", "Europe/Amsterdam": "nl", "Europe/Brussels": "be", "Europe/Zurich": "ch", "Europe/Vienna": "at",
  "Europe/Stockholm": "se", "Europe/Oslo": "no", "Europe/Copenhagen": "dk", "Europe/Helsinki": "fi", "Europe/Warsaw": "pl",
  "Europe/Lisbon": "pt", "Europe/Prague": "cz", "Europe/Athens": "gr", "Europe/Istanbul": "tr", "Europe/Bucharest": "ro",
  "Africa/Lagos": "ng", "Africa/Nairobi": "ke", "Africa/Johannesburg": "za", "Africa/Cairo": "eg",
  "Australia/Sydney": "au", "Australia/Melbourne": "au", "Australia/Brisbane": "au", "Australia/Perth": "au", "Australia/Adelaide": "au",
  "Pacific/Auckland": "nz", "America/Toronto": "ca", "America/Vancouver": "ca", "America/Edmonton": "ca", "America/Winnipeg": "ca", "America/Halifax": "ca",
  "America/New_York": "us", "America/Chicago": "us", "America/Denver": "us", "America/Los_Angeles": "us", "America/Phoenix": "us",
  "America/Anchorage": "us", "Pacific/Honolulu": "us", "America/Sao_Paulo": "br", "America/Mexico_City": "mx",
  "America/Argentina/Buenos_Aires": "ar", "America/Bogota": "co", "America/Lima": "pe", "America/Santiago": "cl",
};
export function homeCountry({ timeZone, language } = {}) {
  const zone = timeZone ?? (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ""; } })();
  if (ZONE_COUNTRY[zone]) return ZONE_COUNTRY[zone];
  const lang = language ?? (typeof navigator !== "undefined" ? navigator.language : "");
  const region = /^[a-z]{2,3}[-_]([A-Za-z]{2})\b/.exec(String(lang || ""))?.[1];
  return region ? region.toLowerCase() : "";
}
export function countryName(code) {
  if (!code) return "";
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) || code.toUpperCase(); } catch { return code.toUpperCase(); }
}
// Does the search already say where ("java developer in Pune", "… London")?
export const namesAPlace = (query = "") => /\b(?:in|near|around)\s+\S+/i.test(query) || /,\s*\S/.test(query);

/** What to call the pay line when there is none: interns get a stipend. */
export const missingPayLabel = (job) => (job.experienceLevel === "Internship" || job.type === "Internship" ? "Stipend TBD" : "Salary TBD");

export function normalizeJob(j, i = 0) {
  const title = j.job_title || "Untitled role";
  const type = typeLabel(j.job_employment_type, title);
  const experienceLevel = experienceFor(j);
  return {
    id: j.job_id || String(i),
    title,
    company: j.employer_name || "Company",
    location: placeOf(j),
    description: j.job_description || "",
    remote: !!j.job_is_remote,
    type,
    experienceLevel,
    salary: plausibleSalary(j.job_min_salary ? { min: j.job_min_salary, max: j.job_max_salary || j.job_min_salary, currency: currencySymbol(j.job_salary_currency), code: j.job_salary_currency || "USD", period: j.job_salary_period || null } : null, { title, type, experienceLevel }),
    // No date means we don't know it — not "posted just now".
    postedAt: (() => { const t = toTime(j.job_posted_at_datetime_utc, j.job_posted_at_timestamp); return t ? new Date(t).toISOString() : null; })(),
    expiresAt: (() => { const t = toTime(j.job_offer_expiration_datetime_utc, j.job_offer_expiration_timestamp); return t ? new Date(t).toISOString() : null; })(),
    // Every place the job can be applied to — one is often the employer's own careers site.
    applyLinks: (j.apply_options || []).map((o) => o && o.apply_link).filter(Boolean),
    applyUrl: j.job_apply_link || `https://www.google.com/search?q=${encodeURIComponent(title + " " + (j.employer_name || ""))}`,
    skills: j.job_required_skills || [],
    color: null,
    tags: [],
    logo: j.employer_logo || null,
    industry: j.employer_company_type || null,
    website: j.employer_website || null,
    lat: typeof j.job_latitude === "number" ? j.job_latitude : null,
    lng: typeof j.job_longitude === "number" ? j.job_longitude : null,
  };
}

/** Why a listing is closed, or null while it is still open. */
export function closedReason(job, now = Date.now()) {
  const expires = Date.parse(job.expiresAt || "");
  if (!Number.isNaN(expires) && expires < now) return "expired";
  if (CLOSED_PHRASES.test(job.description || "")) return "closed";
  if (Number.isNaN(expires)) {
    const posted = Date.parse(job.postedAt || "");
    if (!Number.isNaN(posted) && now - posted > MAX_OPEN_DAYS * DAY_MS) return "stale";
  }
  return null;
}

export const isOpen = (job, now = Date.now()) => closedReason(job, now) === null;

/**
 * Work-arrangement filters. Any switched on widens the match (Remote OR
 * Hybrid …); none switched on means everything. Hybrid is read from the
 * listing's text, since the API only flags fully remote roles.
 */
export function matchesWorkType(job, { remote = false, hybrid = false, onsite = false } = {}) {
  if (!remote && !hybrid && !onsite) return true;
  const isHybrid = /\bhybrid\b/i.test(`${job.title || ""} ${job.description || ""}`);
  if (remote && job.remote) return true;
  if (hybrid && isHybrid) return true;
  if (onsite && !job.remote && !isHybrid) return true;
  return false;
}

/** "Closes today" / "Closes in 5 days" / "Apply by 12 Oct", or null. */
export function deadlineLabel(job, now = Date.now()) {
  const expires = Date.parse(job.expiresAt || "");
  if (Number.isNaN(expires) || expires < now) return null;
  const days = Math.floor((expires - now) / DAY_MS);
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  if (days <= 14) return `Closes in ${days} days`;
  return `Apply by ${new Date(expires).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}

/**
 * Query-string additions for the JSearch request: internships as their own
 * employment type, and a posting-date window so old listings aren't fetched
 * in the first place.
 */
export function searchParams({ internships = false, posted = "month" } = {}) {
  let params = "";
  if (internships) params += "&employment_types=INTERN";
  if (posted && posted !== "all") params += `&date_posted=${encodeURIComponent(posted)}`;
  return params;
}
