const { config } = require("../config/env");
const logger = require("../utils/logger");
const ApiError = require("../utils/apiError");

// AI Router serves four models for VetroAI, picked by name in the model picker:
// DeepSeek V4.1 Flash (the default), Ling 3.0 Flash, Grok 4.20 Non-Reasoning, and
// Qwen 3.7 Flash (shown as "VetroAI"). AIROUTER_MODEL, AIROUTER_LING_MODEL,
// AIROUTER_GROK_MODEL and AIROUTER_QWEN_MODEL override the ids only if AI Router
// names them differently.
const MODEL = "deepseek/deepseek-v4.1-flash";
const LING_MODEL = "inclusionai/ling-3.0-flash";
const QWEN_MODEL = "alibaba/qwen3.7-flash";
const GROK_MODEL = "spacexai/grok-4.20-non-reasoning";
// Anthropic's Claude Haiku 5.5 on AI Router. Other Claude names stay on their own providers.
const HAIKU_MODEL = "anthropic/claude-haiku-5.5";
const HAIKU_55_RE = /claude[\s_-]*haiku[\s_-]*5\.5\b/i;
// Claude Sonnet 5.6 stays available when that name is picked. It is not the
// document reader: that is Gemini 2.5 Flash Lite (config.airouterDocModel),
// which sees pages and costs about $0.10 / $0.40 instead of $2 / $10.
const SONNET_MODEL = "anthropic/claude-sonnet-5.6";
const SONNET_56_RE = /claude[\s_-]*sonnet[\s_-]*5\.6\b/i;
const DOC_MODEL = "google/gemini-2.5-flash-lite";
const DOC_RE = /gemini[\s._-]*2\.5[\s._-]*flash[\s._-]*lite/i;
const GROK_420_RE = /grok[\s_-]*4\.20\b/i;

// AI Router (airouter.in) exposes an OpenAI-compatible /chat/completions endpoint,
// so the stream is handed back untouched and parsed by AIOrchestrator.pipeStream
// (which also routes any `delta.reasoning_content` into the thinking panel).
function endpoint() {
  const base = (config.airouterBaseUrl || "https://api.airouter.in/v1").replace(/\/+$/, "");
  return `${base}/chat/completions`;
}

// Time limits for AI Router's models. airouter.in can take 6–15s before the
// first word even for "hi", and longer under load or on a long prompt, so the
// general 30s start budget (and 45s mid-stream silence limit) cut replies off
// and handed them to another model. AIROUTER_START_TIMEOUT_MS and
// AIROUTER_IDLE_TIMEOUT_MS override these.
const START_TIMEOUT_MS = 180000;
const IDLE_TIMEOUT_MS = 180000;
const COMPLETE_TIMEOUT_MS = 30000;
const positive = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
function startTimeoutMs() {
  return positive(config.airouterStartTimeoutMs, START_TIMEOUT_MS);
}
function idleTimeoutMs() {
  return positive(config.airouterIdleTimeoutMs, IDLE_TIMEOUT_MS);
}

function defaultModel() {
  return config.airouterModel || MODEL;
}

/**
 * "Ling 3.0 Flash" → Ling, "Grok 4.20 Non-Reasoning" → Grok 4.20,
 * "Claude Haiku 5.5" → Claude Haiku 5.5,
 * "Claude Sonnet 5.6" → Claude Sonnet 5.6 (only when that name is picked),
 * "Gemini 2.5 Flash Lite" → the document reader,
 * "VetroAI" / "Qwen…" → Qwen 3.7 Flash,
 * "DeepSeek V4.1 Flash" / "AI Router" → DeepSeek, else null.
 */
function modelFor(label) {
  const text = String(label || "").trim();
  if (/\bling\b/i.test(text)) return config.airouterLingModel || LING_MODEL;
  if (GROK_420_RE.test(text)) return config.airouterGrokModel || GROK_MODEL;
  if (SONNET_56_RE.test(text)) return config.airouterSonnetModel || SONNET_MODEL;
  if (HAIKU_55_RE.test(text)) return config.airouterHaikuModel || HAIKU_MODEL;
  if (/gemini[\s._-]*3\.5[\s._-]*flash[\s._-]*lite/i.test(text)) return "google/gemini-3.5-flash-lite";
  if (DOC_RE.test(text)) return config.airouterDocModel || DOC_MODEL;
  if (/qwen|^vetro\s?ai$/i.test(text)) return config.airouterQwenModel || QWEN_MODEL;
  if (/deepseek|ai[\s_-]?router/i.test(text)) return defaultModel();
  return null;
}

/** The picker name of an AI Router model id, for labelling the reply. */
function displayName(modelId) {
  const id = String(modelId || defaultModel());
  if (/(^|\/)ling-/i.test(id)) return "Ling 3.0 Flash";
  if (/grok/i.test(id)) return "Grok 4.20 Non-Reasoning";
  if (/haiku/i.test(id)) return "Claude Haiku 5.5";
  if (/sonnet/i.test(id)) return "Claude Sonnet 5.6";
  if (/qwen/i.test(id)) return "VetroAI";
  if (/gemini-2\.5-flash-lite/i.test(id)) return "Gemini 2.5 Flash Lite";
  if (/gemini-3\.5-flash-lite/i.test(id)) return "Gemini 3.5 Flash Lite";
  if (/gpt-oss-20b/i.test(id)) return "GPT-OSS 20B";
  if (/glm-4\.7-flashx/i.test(id)) return "GLM-4.7 FlashX";
  if (/gpt-4\.1-nano/i.test(id)) return "GPT-4.1 Nano";
  if (/mistral/i.test(id)) return "Mistral Small";
  return "DeepSeek V4.1 Flash";
}

// A short-lived 429 is retried after a pause (Retry-After when sent, capped)
// rather than failing over on the first one. A spend or credit limit won't
// clear in seconds and is left to the orchestrator's fallback.
let rateLimitDelaysMs = [1500, 3000];
const MAX_RETRY_AFTER_MS = 6000;

function isTransientRateLimit(status, detail) {
  return status === 429 && !/per day|daily|quota|plan|billing|credit|spend/i.test(detail);
}

function retryDelay(res, fallbackMs) {
  const seconds = Number(res.headers?.get?.("retry-after"));
  const ms = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : fallbackMs;
  return Math.min(ms, MAX_RETRY_AFTER_MS);
}

// Last 4 characters and length only, so the logs can confirm which key is
// loaded without exposing it.
function keyFingerprint() {
  const key = String(config.airouterApiKey || "").trim().replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "").trim();
  return key ? `…${key.slice(-4)} (${key.length} chars)` : "";
}

// Tolerates the usual paste mistakes in the env var: whitespace, quotes, "Bearer ".
function apiKey() {
  const key = String(config.airouterApiKey || "").trim().replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "").trim();
  if (!key) {
    throw new ApiError(500, "AI Router API key not configured.");
  }
  return key;
}

function isUnknownModelError(status, detail) {
  return [400, 404, 422].includes(status) && /model/i.test(detail);
}

// The model ids above are VetroAI's best guess at AI Router's names. When AI
// Router rejects one, its model list (/v1/models) is fetched once and the
// closest match is used from then on, so a differently named id ("ling-3.0-flash",
// "qwen3.7-flash", "inclusionai/ling-3-0-flash"…) still works without a config change.
const resolvedModels = new Map();
let modelListCache = null;

const squash = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const lastSegment = (id) => String(id || "").split("/").pop();

/** The id in `available` that names the same model as `wanted`, or null. */
function matchModel(wanted, available) {
  const target = squash(lastSegment(wanted));
  if (!target) return null;
  const ids = available.filter(Boolean);
  const exact = ids.find((id) => squash(lastSegment(id)) === target);
  if (exact) return exact;
  const containing = ids.filter((id) => squash(id).includes(target));
  if (containing.length) return containing.sort((a, b) => a.length - b.length)[0];
  // Every word and version number of the wanted name, in any form.
  const tokens = lastSegment(wanted).toLowerCase().split(/[^a-z0-9]+|(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/).filter(Boolean);
  const all = ids.filter((id) => {
    const s = squash(id);
    return tokens.every((t) => s.includes(t));
  });
  return all.length ? all.sort((a, b) => a.length - b.length)[0] : null;
}

async function listModels(key) {
  if (modelListCache) return modelListCache;
  const res = await fetch(endpoint().replace(/\/chat\/completions$/, "/models"), {
    headers: { Authorization: `Bearer ${key}`, "x-api-key": key },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`model list ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : data.data || data.models || [];
  modelListCache = list.map((m) => (typeof m === "string" ? m : m?.id || m?.name)).filter(Boolean);
  return modelListCache;
}

async function resolveRejectedModel(key, model) {
  try {
    const available = await listModels(key);
    const match = matchModel(model, available);
    logger.warn("airouterAdapter.modelRejected", {
      model,
      useInstead: match || "(no match)",
      available: available.join(", "),
    });
    return match && match !== model ? match : null;
  } catch (err) {
    logger.warn("airouterAdapter.modelListFailed", { model, error: err.message });
    return null;
  }
}

// Sends one request, retrying a short-lived rate limit. Returns the ok Response.
// For a stream, timeoutMs bounds only the wait for the reply to start: a long
// answer may keep streaming past it (the orchestrator's idle watchdog guards a
// stalled stream). It used to abort the whole reply at 30s.
// No reasoning_effort is sent: with it, airouter.in held DeepSeek and Qwen
// requests for over 30s without answering (without it they answer in seconds).
// `signal` (optional) cancels the request and its stream, e.g. a council
// member that ran out of time.
async function send(body, { stream, timeoutMs, model: wantedModel = defaultModel(), signal, patient = true } = {}) {
  const key = apiKey();
  let model = resolvedModels.get(wantedModel) || wantedModel;
  const request = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`AI Router did not respond within ${timeoutMs / 1000}s`)), timeoutMs);
    if (signal?.aborted) controller.abort(signal.reason);
    else signal?.addEventListener?.("abort", () => controller.abort(signal.reason), { once: true });
    try {
      return await fetch(endpoint(), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          // Some routers read the key from x-api-key instead of Authorization.
          "x-api-key": key,
          "Content-Type": "application/json",
          ...(stream ? { Accept: "text/event-stream" } : {}),
        },
        body: JSON.stringify({ ...body, model, stream }),
        signal: controller.signal,
      });
    } finally {
      if (stream) clearTimeout(timer);
      else timer.unref?.();
    }
  };

  logger.info("airouterAdapter.request", { model, stream });
  let res = await request();
  let detail = res.ok ? "" : await res.text();
  if (!res.ok && isUnknownModelError(res.status, detail)) {
    const match = await resolveRejectedModel(key, model);
    if (match) {
      model = match;
      res = await request();
      detail = res.ok ? "" : await res.text();
      if (res.ok) resolvedModels.set(wantedModel, match);
    }
  }
  for (const fallbackMs of patient ? rateLimitDelaysMs : []) {
    if (res.ok || !isTransientRateLimit(res.status, detail)) break;
    const waitMs = retryDelay(res, fallbackMs);
    logger.warn("airouterAdapter.rateLimited", { model, retryInMs: waitMs });
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    res = await request();
    detail = res.ok ? "" : await res.text();
  }
  if (!res.ok) {
    if (res.status === 401) logger.warn("airouterAdapter.keyRejected", { key: keyFingerprint(), url: endpoint() });
    throw new ApiError(res.status, `AI Router service error: ${res.status} ${detail.slice(0, 300)}`);
  }
  return res;
}

// Pictures attached to a message (`images: [{ mimeType, data }]`).
const imagesOf = (m) => (Array.isArray(m?.images) ? m.images.filter((img) => img?.data && img?.mimeType) : []);
const carriesImages = (messages) => messages.some((m) => imagesOf(m).length > 0);
function visionModel() {
  return config.airouterVisionModel || config.airouterHaikuModel || HAIKU_MODEL;
}
// The models that may read a picture, the usual one first. One that was just
// rate limited or down goes to the back for a minute, so the next step of a
// task doesn't knock there again.
const VISION_REST_MS = 60_000;
const visionResting = new Map(); // model -> until
function visionModels() {
  const all = [...new Set([visionModel(), ...String(config.airouterVisionFallback || "").split(",").map((m) => m.trim())].filter(Boolean))];
  const rests = (m) => (visionResting.get(m) || 0) > Date.now();
  return [...all.filter((m) => !rests(m)), ...all.filter(rests)];
}
// Worth asking another model: busy, down, slow or not offered. A refused key isn't.
const otherModelMayAnswer = (error) => ![401, 402, 403].includes(Number(error?.statusCode || error?.status)) && !/service error: 40[123]\b/.test(String(error?.message));

// Models that can see a picture themselves. A text-only id (DeepSeek) still
// goes to the vision model. Flash Lite is the document reader, so a scanned
// page stays on it instead of being handed to Haiku.
function holdsItsPictures(modelId) {
  return /gemini-(?:2\.5|3\.1|3\.5)-flash-lite\b|claude-(?:haiku-5\.5|sonnet-5\.6)\b/i.test(String(modelId || ""));
}
// The OpenAI-style message AI Router reads: text plus image_url parts. The
// custom `images` key never goes upstream.
// `steady`: how many characters of a user message are the same on every
// request of a task (a screen step's rules). Claude reads what is marked that
// way once and keeps it for some minutes, so the next step starts sooner.
const KEEP = { cache_control: { type: "ephemeral" } };
const MIN_STEADY = 2000;
let marksRefused = false; // AI Router didn't take the marks: never sent again
const mayMark = (model, steady) => !marksRefused && steady >= MIN_STEADY && /claude/i.test(String(model));
function toMarkedMessage(m, steady) {
  const plainOne = toOpenAIMessage(m);
  if (m.role !== "user" || typeof m.content !== "string" || m.content.length <= steady) return plainOne;
  const pictures = Array.isArray(plainOne.content) ? plainOne.content.filter((part) => part.type !== "text") : [];
  return { role: m.role, content: [{ type: "text", text: m.content.slice(0, steady), ...KEEP }, { type: "text", text: m.content.slice(steady) }, ...pictures] };
}
function toOpenAIMessage(m) {
  const images = imagesOf(m);
  if (!images.length) {
    const { images: _drop, ...rest } = m;
    return rest;
  }
  const parts = [];
  if (m.content) parts.push({ type: "text", text: String(m.content) });
  for (const img of images) parts.push({ type: "image_url", image_url: { url: `data:${img.mimeType};base64,${img.data}` } });
  return { role: m.role, content: parts };
}

async function generateStream(messages, options = {}) {
  // airouterModel is set only when this provider was picked by name; a
  // fallback from another provider gets the default model. A turn with
  // pictures always goes to the vision model: the others are text-only.
  // `keepModel`, or a model that can see (holdsItsPictures), reads the
  // pictures itself.
  const { temperature, maxTokens, airouterModel, signal, keepModel, onVisionModel, steadyChars = 0, screenStep } = options;
  try {
    const startedAt = Date.now();
    const vision = carriesImages(messages);
    const hold = Boolean(airouterModel) && (keepModel || holdsItsPictures(airouterModel));
    // A plain step goes to the quick model; the usual ones are there when it can't.
    const first = screenStep === "quick" && config.airouterStepModel && !((visionResting.get(config.airouterStepModel) || 0) > Date.now()) ? [config.airouterStepModel] : [];
    const models = vision && !hold ? [...new Set([...first, ...visionModels()])] : [airouterModel || defaultModel()];
    const ask = async (model, patient) => {
      const marked = mayMark(model, steadyChars);
      const request = (list) => send({
        messages: list,
        temperature: temperature ?? config.airouterTemperature ?? 0.7,
        max_tokens: maxTokens ?? config.airouterMaxTokens ?? 8192,
      }, { stream: true, timeoutMs: startTimeoutMs(), model, signal, patient });
      if (!marked) return request(messages.map(toOpenAIMessage));
      try {
        return await request(messages.map((m) => toMarkedMessage(m, steadyChars)));
      } catch (err) {
        if (![400, 422].includes(Number(err?.statusCode || err?.status))) throw err;
        const res = await request(messages.map(toOpenAIMessage));
        marksRefused = true; // (it was the marks: without them it went through)
        logger.warn("airouterAdapter.marksRefused", { model, error: String(err.message).slice(0, 200) });
        return res;
      }
    };
    for (let i = 0; ; i++) {
      const model = models[i];
      const last = i === models.length - 1;
      try {
        const res = await ask(model, last);
        if (vision && !hold) { onVisionModel?.(model); visionResting.delete(model); }
        return timed(res.body, model, startedAt, Date.now() - startedAt);
      } catch (err) {
        if (last || signal?.aborted || !otherModelMayAnswer(err)) throw err;
        visionResting.set(model, Date.now() + VISION_REST_MS);
        logger.warn("airouterAdapter.visionFallback", { from: model, to: models[i + 1], error: String(err.message).slice(0, 200) });
      }
    }
  } catch (err) {
    logger.error("airouterAdapter.generateStream", { error: err.message });
    throw err;
  }
}

// Logs where a reply's time goes: until AI Router answered, until the first
// streamed bytes, and until the end — so a slow reply shows whether the wait
// was before the model started or while it wrote.
function timed(body, model, startedAt, headersMs) {
  if (!body?.pipeThrough) return body;
  let firstChunkMs = null;
  let bytes = 0;
  return body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      if (firstChunkMs === null) firstChunkMs = Date.now() - startedAt;
      bytes += chunk?.byteLength || 0;
      controller.enqueue(chunk);
    },
    flush() {
      logger.info("airouterAdapter.timing", { model, headersMs, firstChunkMs, totalMs: Date.now() - startedAt, bytes });
    },
  }));
}

// Non-streaming completion for short side tasks (chat titles, follow-ups,
// research planning, testing the code in an answer). `model` picks one of
// AI Router's models; the default model otherwise.
async function complete(messages, options) {
  return (await completeWithUsage(messages, options)).text;
}

// The same, with how much the model was given to read: { text, promptTokens }.
async function completeWithUsage(messages, { temperature = 0.4, maxTokens = 120, timeoutMs = COMPLETE_TIMEOUT_MS, model } = {}) {
  const res = await send({ messages, temperature, max_tokens: maxTokens }, { stream: false, timeoutMs, ...(model ? { model } : {}) });
  const data = await res.json();
  return { text: data.choices?.[0]?.message?.content || "", promptTokens: Number(data.usage?.prompt_tokens) || 0 };
}

// DeepSeek V4.1 Flash reasons on its own before answering. Asking it for a
// <think> block as well (the orchestrator does for models that don't) made it
// deliberate twice and held up every longer answer, so AI Router's models
// are never asked for one.
function reasonsNatively() {
  return true;
}

// Models that write the answer straight away. Treating every AI Router model
// as always-thinking made a short question wait out a large thinking budget,
// and a model that only thought was asked to think again. GPT-OSS, DeepSeek
// and GLM still think first, so they keep the room.
function reasoningAlwaysOn(modelId) {
  const id = String(modelId || "");
  if (!id) return true;
  if (/gemini-(?:2\.5|3\.1|3\.5)-flash-lite|gpt-4\.1-nano|claude-haiku-5\.5|qwen3\.7-flash|ling-3\.0-flash/i.test(id)) return false;
  return true;
}

module.exports = {
  visionModel,
  wakeVisionModels: () => visionResting.clear(),
  allowMarks: () => { marksRefused = false; },
  holdsItsPictures,
  toOpenAIMessage,
  generateStream,
  // How long the orchestrator waits for a reply to start, and for the next
  // chunk once it has (see above). Same as this adapter's own start limit.
  startTimeoutMs,
  idleTimeoutMs,
  reasonsNatively,
  reasoningAlwaysOn,
  complete,
  completeWithUsage,
  MODEL,
  LING_MODEL,
  GROK_MODEL,
  HAIKU_MODEL,
  SONNET_MODEL,
  DOC_MODEL,
  QWEN_MODEL,
  modelFor,
  displayName,
  matchModel,
  keyFingerprint,
  resetResolvedModels: () => { resolvedModels.clear(); modelListCache = null; },
  // Tests shorten the pauses between rate-limit retries.
  setRateLimitDelays: (delays) => { rateLimitDelaysMs = delays; },
};
