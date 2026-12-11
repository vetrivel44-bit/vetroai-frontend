const express = require("express");
const asyncHandler = require("../middleware/asyncHandler");
const { chatLimiter } = require("../middleware/rateLimiters");
const ApiError = require("../utils/apiError");
const logger = require("../utils/logger");
const { config } = require("../config/env");
const { readResume, explainFit } = require("../services/resumeService");

// Job Search.
//   GET  /api/jobs/search?query=…   JSearch listings, from OpenWeb Ninja or RapidAPI (the key stays on the server;
//                                    it used to be written into the browser code)
//   POST /api/jobs/resume { text }  → { profile }   the resume read into a profile
//   POST /api/jobs/fit { profile, job } → { fit }   advice on one job
const router = express.Router();

// JSearch is sold both by OpenWeb Ninja (keys start "ak_", sent as X-API-Key)
// and on RapidAPI; the key says which one to call.
const OPENWEBNINJA_BASE = "https://api.openwebninja.com/jsearch";
const RAPIDAPI_HOST = "jsearch.p.rapidapi.com";
// Plans differ in which search endpoint they include, so both are tried.
const SEARCH_PATHS = ["search-v2", "search"];
function jsearchRequest(key, params, path) {
  if (/^ak_/.test(key) || process.env.JSEARCH_PROVIDER === "openwebninja") {
    return { url: `${OPENWEBNINJA_BASE}/${path}?${params}`, headers: { "X-API-Key": key } };
  }
  return { url: `https://${RAPIDAPI_HOST}/${path}?${params}`, headers: { "x-rapidapi-key": key, "x-rapidapi-host": RAPIDAPI_HOST } };
}
const jobsIn = (body) => (Array.isArray(body?.data) ? body.data : Array.isArray(body?.data?.jobs) ? body.data.jobs : []);
const upstreamMessage = (body) => String(body?.message || body?.error?.message || body?.error || "").slice(0, 200).replace(/[.\s]+$/, "");
// Only these go on to JSearch.
const PASS_THROUGH = ["query", "page", "num_pages", "radius", "date_posted", "employment_types", "job_requirements", "remote_jobs_only", "country", "language"];

router.get("/search", chatLimiter, asyncHandler(async (req, res) => {
  const key = String(config.jsearchApiKey || process.env.JSEARCH_API_KEY || process.env.OPENWEBNINJA_API_KEY || "").trim();
  if (!key) throw new ApiError(503, "Job search isn't set up on the server (JSEARCH_API_KEY is missing).");
  const params = new URLSearchParams();
  for (const name of PASS_THROUGH) {
    const value = req.query[name];
    if (value != null && value !== "") params.set(name, String(value).slice(0, 300));
  }
  if (!params.get("query")) throw new ApiError(400, "query is required");
  let failure = null;
  let empty = null;
  for (const path of SEARCH_PATHS) {
    let upstream;
    try {
      const { url, headers } = jsearchRequest(key, params, path);
      upstream = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
    } catch (err) {
      logger.warn("jobs.search.unreachable", { path, error: err.message });
      failure = failure || { status: 502, message: "The job listings service could not be reached." };
      continue;
    }
    const body = await upstream.json().catch(() => null);
    if (upstream.ok && body && body.status !== "ERROR") {
      if (jobsIn(body).length) return res.json(body);
      empty = empty || body;
      continue;
    }
    const detail = upstreamMessage(body);
    logger.warn("jobs.search.failed", { path, status: upstream.status, detail });
    if (upstream.status === 429) failure = { status: 429, message: "Job search is busy right now. Try again in a minute." };
    else if (upstream.status === 401 || upstream.status === 403) failure = failure?.status === 429 ? failure : { status: 502, message: `The job listings key was refused${detail ? `: ${detail}` : ""}. Check JSEARCH_API_KEY and its subscription.` };
    else failure = failure || { status: 502, message: `Job listings could not be loaded${detail ? `: ${detail}` : ""}.` };
  }
  if (empty) return res.json(empty);
  throw new ApiError(failure.status, failure.message);
}));

router.post("/resume", chatLimiter, asyncHandler(async (req, res) => {
  const text = String(req.body?.text || "");
  if (text.trim().length < 80) throw new ApiError(400, "The resume has too little text to read.");
  res.json({ profile: await readResume(text) });
}));

router.post("/fit", chatLimiter, asyncHandler(async (req, res) => {
  const { profile, job } = req.body || {};
  if (!profile || !job?.title) throw new ApiError(400, "profile and job are required");
  res.json({ fit: await explainFit(profile, job) });
}));

module.exports = router;
