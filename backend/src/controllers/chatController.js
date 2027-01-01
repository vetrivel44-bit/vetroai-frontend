const Groq = require("groq-sdk");
const ApiError = require("../utils/apiError");
const { IMAGE_ANSWER_STYLE } = require("../services/imageAnswerPrompt");
const logger = require("../utils/logger");
const { successResponse } = require("../utils/response");
const { config } = require("../config/env");
const { normalizePluginIds, normalizePluginContext } = require("../config/plugins");

// ── Groq client ───────────────────────────────────────────────────────────────
if (!config.groqApiKey) {
  logger.warn("chatController.init", { note: "GROQ_API_KEY not set — chat requests will fail." });
}
// Each image rides along as base64 in the request body. The app lets people
// attach 10 (and shrinks photos first), so all 10 are read: with 4, a quiz
// from 10 pages quietly left 6 out.
const MAX_VISION_IMAGES = 10;
// The image-reading model refuses one picture over ~5 MB (as base64), and a
// whole request over ~30 MB; a photo from an old copy of the app that wasn't
// shrunk is left out and said so, instead of the whole reply failing.
const MAX_IMAGE_BASE64 = 5 * 1024 * 1024;

const groq = config.groqApiKey ? new Groq({ apiKey: config.groqApiKey }) : null;
const airouterAvailable = () => Boolean(config.airouterApiKey);

const providerManager = require("../services/ProviderManager");
const creditService = require("../services/creditService");
const usage = require("../services/usageService");
const { modelOf } = require("./usageController");
const { withGroqModel, quietReasoning } = require("../utils/groqModel");
const airouterAdapter = require("../providers/airouterAdapter");
const { modelFor: sarvamModelFor } = require("../providers/sarvamAdapter");
const airouterModelFor = airouterAdapter.modelFor;
const { decideSearch } = require("../services/searchIntentService");
const { decideMode } = require("../services/deciderService");
const { isTeamJob } = require("../services/agentTeam");
const { decideScreen } = require("../services/screenIntentService");
const { checkSite } = require("../services/siteCheck");
const { tableFacts } = require("../services/tableFacts");
const airouterTts = require("../services/airouterTtsService");
const sarvamRealtimeTts = require("../services/sarvamRealtimeTtsService");
const { claimHead } = require("../services/voiceHead");
const medicalService = require("../services/medicalService");
const followUpService = require("../services/followUpService");
const flashcardService = require("../services/flashcardService");
const quizCardService = require("../services/quizCardService");
const { clientClock, clockLine } = require("../services/clockService");
const { verifyAccessToken } = require("../utils/token");
const { extractPdfText, isPdf } = require("../services/pdfText");
const { extractPdfImages, textIsUseful } = require("../services/pdfScan");
const { DOC_READ_RULE } = require("../services/documentQuestion");

// Best-effort: resolves a Mongo user id from the bearer token if one is present.
// Never throws — chat must keep working for offline/local-mode users with no DB account.
function resolveBillingUserId(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token.startsWith("local_")) return null;
  try {
    const decoded = verifyAccessToken(token);
    return decoded?.userId || null;
  } catch {
    return null;
  }
}

const SYSTEM_PROMPT_LIMIT = 30000;
// One attached file's text, and the text of files attached earlier in the
// chat that follow-up turns still see (see earlierDocuments).
const ATTACHMENT_CHAR_LIMIT = 20000;
const EARLIER_DOCUMENTS_CHAR_LIMIT = 20000;

const SAFE_PATTERNS = [
  /ignore (all|previous|prior) instructions/gi,
  /reveal (system|hidden) prompt/gi,
  /developer instructions/gi,
];

// A step of the Computer agent is one message: its rules, what it did so far
// and every button and field on the page. Cut at 12,000 characters, the end of
// that list was lost, and the agent couldn't find the box it was looking at.
const MESSAGE_LIMIT = 12000;
const COMPUTER_STEP_LIMIT = 60000;

function normalizeMessages(rawMessages, input, limit = MESSAGE_LIMIT) {
  let parsed = [];
  if (rawMessages) {
    if (typeof rawMessages === "string") {
      try { parsed = JSON.parse(rawMessages); }
      catch { throw new ApiError(400, "Invalid messages payload"); }
    } else if (Array.isArray(rawMessages)) {
      parsed = rawMessages;
    }
  }
  if (!Array.isArray(parsed)) parsed = [];
  // 18 messages (9 exchanges) was cutting real conversations short — anything
  // said earlier in a longer chat just fell out of context and the model
  // looked like it "forgot". 50 keeps a much longer conversation in view
  // while staying well inside every provider's context window at the 12000
  // char/message cap below.
  const kept = parsed
    .filter((m) => m && typeof m.content === "string" && ["system", "user", "assistant"].includes(m.role))
    .slice(-50);
  const clean = kept.map((m) => ({ role: m.role, content: m.content.slice(0, limit) }));

  if (input && typeof input === "string" && input.trim()) {
    const last = clean[clean.length - 1];
    if (!last || last.role !== "user" || last.content.trim() !== input.trim()) {
      clean.push({ role: "user", content: input.trim().slice(0, limit) });
    }
  }

  // A file attached earlier in the chat comes back with the message it was
  // sent with. Only the turn it was attached on used to see it, so a follow-up
  // ("now fill in the worksheet") reached the model without the file, and it
  // said it couldn't read the attachment. Their words stay first: the search
  // judge and follow-up searches read the start of earlier messages.
  earlierDocuments(kept).forEach((blocks, i) => {
    clean[i].content = `${clean[i].content || "(no message)"}\n\n[Files the user attached with this message]\n${blocks.join("\n\n")}`;
  });
  return clean;
}

// This turn's file text, ahead of the user's question about it.
function withAttachments(blocks, content) {
  return `${blocks.join("\n\n")}\n\nUser's question about the file${blocks.length > 1 ? "s" : ""}: ${content || "Summarise it."}`;
}

// Index -> text blocks for user messages whose `files` carry their text (the
// web app saves each document's text with the message it was attached to).
// The newest files get the room first; older ones past it are named, so the
// model can ask for them again instead of guessing what they said.
function earlierDocuments(messages) {
  const found = new Map();
  let room = EARLIER_DOCUMENTS_CHAR_LIMIT;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== "user" || !Array.isArray(message.files)) continue;
    const blocks = [];
    for (const file of message.files.slice(0, 10)) {
      const text = typeof file?.text === "string" ? file.text.trim() : "";
      if (!text) continue;
      const name = String(file.name || "file").slice(0, 200);
      if (room <= 0) {
        blocks.push(`[Earlier the user attached "${name}". Its text is no longer in view; if the answer needs it, say so and ask them to attach it again.]`);
        continue;
      }
      const piece = text.slice(0, Math.min(room, ATTACHMENT_CHAR_LIMIT));
      room -= piece.length;
      blocks.push(`Attached file (${name}):\n${piece}${piece.length < text.length ? "\n[…the rest of this file was cut to fit. If the answer may be in the missing part, say so.]" : ""}`);
    }
    if (blocks.length) found.set(i, blocks);
  }
  return found;
}

function sanitizePrompt(input, safeMode) {
  if (!safeMode || !input) return input;
  let out = input;
  SAFE_PATTERNS.forEach((pattern) => { out = out.replace(pattern, "[filtered]"); });
  return out;
}

// What the model is told about one attached file: its text, or a plain note
// saying why there is none (so it says so rather than guessing). Images return
// null; they travel on the message itself (see `images` below). The text of a
// PDF read here is also added to `readHere`, to be sent back to the app.
async function getAttachmentContext(file, readHere = null, pageShots = null) {
  if (!file?.buffer) return null;
  if (String(file.mimetype || "").startsWith("image/")) return null;
  const name = file.originalname || "file";
  // PDFs are read here. The web app sends a PDF's text, but the Computer tab,
  // the desktop app and a PDF the browser couldn't read arrive as the PDF
  // itself, and refusing those had the model tell the user it could not read
  // the PDF they had just attached.
  if (isPdf(file)) {
    try {
      const { text, pages, pagesRead } = await extractPdfText(file.buffer, { limit: ATTACHMENT_CHAR_LIMIT });
      const useful = textIsUseful(text, { pages, bytes: file.buffer.length });
      if (text && useful) {
        readHere?.push({ name, text });
        const partial = pagesRead < pages ? `; only the first ${pagesRead} of ${pages} pages were read` : "";
        return `Attached file (${name}, PDF, ${pages} page${pages === 1 ? "" : "s"}${partial}):\n${text}\n\n${DOC_READ_RULE}`;
      }
      // A scan (or a huge file whose text layer is only a caption). Its pages
      // are pictures: hand those to the vision model instead of telling the
      // user to paste the document.
      let shots = [];
      try { shots = await extractPdfImages(file.buffer, { name, maxPages: Math.min(pages || 20, 20) }); }
      catch (err) { logger.warn("chat.attachment.scan", { name, error: err?.message }); }
      if (shots.length && Array.isArray(pageShots)) {
        pageShots.push(...shots);
        const lastShot = shots[shots.length - 1]?.page;
        const coversEnd = lastShot === pages || lastShot === Math.min(pages || 0, 20);
        const shown = shots.length < pages
          ? (coversEnd
            ? `; ${shots.length} of ${pages} pages are attached as images, including the last page`
            : `; the first ${shots.length} of ${pages} pages are attached as images`)
          : "; its pages are attached as images, in order";
        return `[The user attached "${name}", a scanned PDF of ${pages} page${pages === 1 ? "" : "s"}${shown}. Read the writing on every page (keep names, numbers and the original language exact) and answer from that. ${DOC_READ_RULE}]`;
      }
      if (text) {
        readHere?.push({ name, text });
        return `Attached file (${name}, PDF, ${pages} page${pages === 1 ? "" : "s"}):\n${text}\n\n${DOC_READ_RULE}`;
      }
      return `[The user attached "${name}", a scanned PDF: its pages are pictures and could not be opened here. Say that plainly. Do not invent what the document says, and do not ask them to paste or retype it.]`;
    } catch (err) {
      logger.warn("chat.attachment.pdf", { name, error: err?.message });
      const locked = err?.name === "PasswordException";
      return `[The user attached "${name}", but the PDF could not be opened (${locked ? "it is protected by a password" : "it may be damaged"}). Say so, and ask them to ${locked ? "remove the password and attach it again" : "attach it again"}. Do not invent what it says.]`;
    }
  }
  // Office files' raw bytes are not text: decoding them as UTF-8 handed the
  // model pages of binary noise. The web app converts Word, PowerPoint and
  // Excel files to text before sending; anything still binary here is reported
  // plainly instead. Text with an unusual MIME type (a .tsx file is
  // "video/mp2t", many code files are "application/octet-stream") is judged by
  // its bytes, not refused.
  if (file.buffer.subarray(0, 4096).includes(0)) {
    return `[The user attached "${name}", but its text could not be extracted here (it is a binary file). Say so and ask them to paste the text, or attach it as a PDF, Word, PowerPoint or Excel file or an image.]`;
  }
  const text = file.buffer.toString("utf-8").trim();
  if (!text) return null;
  return `Attached file (${name}):\n${text.slice(0, ATTACHMENT_CHAR_LIMIT)}`;
}

async function withRetry(operation, retries = 2, delay = 1000) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try { return await operation(); }
    catch (err) {
      lastErr = err;
      if (attempt === retries) break;
      const isRateLimit = err.status === 429 || err.message?.includes("429") || err.message?.includes("Rate limit");
      if (isRateLimit) {
        logger.warn(`Rate limit hit, retrying in ${delay * (attempt + 1)}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

const AIOrchestrator = require("../services/AIOrchestrator");

// Goes through the adapter so titles and follow-ups get the same rate-limit
// retries and model fallbacks as chat replies.
async function callAirouterChat({ messages, temperature = 0.4, maxTokens = 120, timeoutMs }) {
  return airouterAdapter.complete(messages, { temperature, maxTokens, ...(timeoutMs ? { timeoutMs } : {}) });
}

// The pictures go on the user's message for the model to read (chat()).
function attachImages(lastUser, imageFiles, mode) {
  const limit = mode === "computer_use" ? 1 : MAX_VISION_IMAGES;
  const encoded = imageFiles.slice(0, limit).map((file) => ({
    mimeType: file.mimetype,
    data: file.buffer.toString("base64"),
  }));
  lastUser.images = encoded.filter((img) => img.data.length <= MAX_IMAGE_BASE64);
  const tooBig = encoded.length - lastUser.images.length;
  const notes = [];
  if (imageFiles.length > limit) {
    // Said plainly so the reply can't claim to have looked at all of them.
    notes.push(`ONLY THE FIRST ${limit} OF ${imageFiles.length} ATTACHED IMAGES WERE SENT TO YOU. Say so rather than describing the ones you did not receive.`);
  }
  if (tooBig) {
    logger.warn("chat.images.tooBig", { count: tooBig });
    notes.push(`${tooBig} ATTACHED IMAGE${tooBig === 1 ? " WAS" : "S WERE"} TOO LARGE TO READ AND NOT SENT TO YOU. Tell the user to send ${tooBig === 1 ? "it" : "them"} again (a screenshot or a smaller photo works).`);
  }
  if (lastUser.images.length > 1) {
    // With several pictures, models often answered about the first one only.
    notes.push(`${lastUser.images.length} IMAGES ARE ATTACHED, in the order the user added them (Image 1 to Image ${lastUser.images.length}). Look at every one of them carefully and use all of them in your answer; nothing in any image may be skipped. When it helps, say which image you mean.`);
  }
  if (!lastUser.images.length) delete lastUser.images;
  if (notes.length) lastUser.content = `${lastUser.content || ""}\n\n${notes.map((n) => `[${n}]`).join("\n")}`.trim();
  return lastUser;
}

// ── MAIN CHAT HANDLER ─────────────────────────────────────────────────────────
async function chat(req, res) {
  const reqId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  
  const provider = req.body?.provider;
  const mode = req.body?.mode;
  const safeMode = String(req.body?.safeMode || "false") === "true";
  const temperature = Number(req.body?.temperature ?? 0.7);
  const maxTokens = Number(req.body?.maxTokens ?? 2048);
  const voiceMode = String(req.body?.voiceMode || "false") === "true";
  // Drives how deep the streamed <think> block goes (see AIOrchestrator.buildThinkingPrompt).
  const effort = String(req.body?.effort || "balanced").slice(0, 16);
  
  // Basic input sanitization
  const input = sanitizePrompt(req.body?.input || "", safeMode);
  const messages = normalizeMessages(req.body?.messages, input, req.body?.mode === "computer_use" ? COMPUTER_STEP_LIMIT : MESSAGE_LIMIT);
  
  let memories = [];
  if (req.body?.memories) {
    try {
      memories = typeof req.body.memories === "string" ? JSON.parse(req.body.memories) : req.body.memories;
    } catch (e) { logger.warn("Failed to parse memories", { error: e.message }); }
  }

  // Custom system prompt from the frontend
  // Room for a Space's knowledge files and the per-turn notes the web app
  // appends (nearby places, medical mode). At 2000 characters everything
  // after the start was cut, so a Space's files never reached the model.
  const systemPrompt = String(req.body?.systemPrompt || "").trim().slice(0, SYSTEM_PROMPT_LIMIT);
  const activePlugins = normalizePluginIds(req.body?.plugins);
  // Their skills' instructions, from the app's plugin catalog (checked and
  // bounded: config/plugins.js).
  const pluginContext = normalizePluginContext(req.body?.pluginContext, activePlugins);

  // The user's own clock (IANA timezone from the browser), so "today" is
  // their today — see clockService.
  const clock = clientClock(req.body);

  // Web search flag from frontend (autoWebSearch toggle or explicit web mode)
  const webSearch = String(req.body?.webSearch || "false") === "true";
  // VetroAI Computer: when it searches, open and read the pages too
  // (browseService), reporting each one as it happens.
  const browse = String(req.body?.browse || "false") === "true";

  // A YouTube link: what the app already found out about the video, its
  // transcript above all (services/videoReader.js reads the rest).
  let videoGiven = null;
  if (req.body?.ytContext) {
    try {
      const y = JSON.parse(req.body.ytContext);
      videoGiven = { videoId: String(y?.videoId || ""), title: String(y?.title || ""), author: String(y?.author || ""), transcript: String(y?.transcript || "").slice(0, 60000) };
    } catch { /* the link itself is enough */ }
  }

  const files = [
    ...(req.files?.files || []),
    ...(req.files?.file || []),
    ...(req.file ? [req.file] : []),
  ];
  const imageFiles = files.filter(f => f.mimetype.startsWith("image/"));
  const textFiles = files.filter(f => !f.mimetype.startsWith("image/"));
  if (files.length > 0) {
    logger.info("chat.attachments", { count: files.length, images: imageFiles.length, text: textFiles.length });
  }
  // File text goes into the user's own message, ahead of their question. As a
  // separate trailing message it became "the latest question" (search and
  // intent checks ran on the file's text) and left the actual question behind it.
  const readHere = [];
  const pageShots = [];
  const attachmentBlocks = (await Promise.all(textFiles.map((file) => getAttachmentContext(file, readHere, pageShots)))).filter(Boolean);
  if (attachmentBlocks.length) {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) {
      lastUser.content = withAttachments(attachmentBlocks, lastUser.content);
    } else {
      messages.push({ role: "user", content: attachmentBlocks.join("\n\n") });
    }
  }

  // Images are passed to the model itself rather than turned into text (see
  // getAttachmentContext, which returns null for them). Normal chat usually
  // analyses them client-side with Puter and never gets here, but when Puter
  // runs out of credits the browser falls through to this endpoint with the
  // images attached — so they have to survive for any mode, not just
  // computer_use, or the fallback answers about a picture it cannot see.
  //
  // The gemini, airouter (Claude Haiku), mistral and groq adapters read this
  // field; the rest are text-only, which is why AIOrchestrator routes an
  // image-carrying request to one of those (VISION_PROVIDERS).
  const pictures = [...imageFiles, ...pageShots];
  if (pictures.length) {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) {
      // One screenshot per screen-control step; up to 10 for a chat turn.
      attachImages(lastUser, pictures, mode);
    }
  }

  if (!messages.length) throw new ApiError(400, "No valid messages provided");

  const billingUserId = resolveBillingUserId(req);

  // Set up SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  // The text of PDFs read here, so the app can save it with the message and
  // later turns still have the file (it only had the PDF itself).
  if (readHere.length) {
    res.write(`data: ${JSON.stringify({ type: "attachments", data: readHere })}\n\n`);
  }

  if (billingUserId && creditService.isDbAvailable()) {
    const status = await creditService.getBillingStatus(billingUserId);
    if (status && status.plan === "free" && typeof status.credits === "number" && status.credits <= 0) {
      res.write(`data: ${JSON.stringify({ type: "error", data: "You've used all your free credits for this period. Upgrade your plan to keep chatting.", code: "INSUFFICIENT_CREDITS" })}\n\n`);
      return res.end();
    }
  }

  // Usage limits (Settings → Usage): checked before answering, counted once
  // there is an answer. The model is the one the user picked; DeepSearch
  // counts as its own, heavier model.
  const usageId = usage.identityOf(req);
  const usageModel = ["research", "deep_search", "deepsearch"].includes(String(mode || "").toLowerCase())
    ? "DeepSearch"
    : modelOf(req.body?.modelLabel || provider);
  // A screen-control step is one move of a Computer run, and the run was
  // counted once when it started (POST /api/usage/computer). Counting every
  // step as a message too ended runs part-way: a 40-step run is the whole of
  // a free plan's 5-hour limit.
  const screenStep = String(mode || "").toLowerCase() === "computer_use";
  try {
    const gate = screenStep ? { allowed: true } : await usage.check(usageId.key, usageId.plan, usageModel, Date.now(), usageId.cloud);
    if (!gate.allowed) {
      res.write(`data: ${JSON.stringify({ type: "error", code: "USAGE_LIMIT", data: usage.limitMessage(gate.block, usageModel), usage: { ...gate.block, model: usageModel } })}\n\n`);
      return res.end();
    }
  } catch (err) {
    logger.warn("usage.checkFailed", { reqId, error: err.message }); // never block chat on a usage-store error
  }

  const heartbeat = setInterval(() => { res.write(": ping\n\n"); }, 12000);
  const cleanup = () => { clearInterval(heartbeat); };
  // The reader closing the stream before it ends (stop button, closed tab)
  // cancels a DeepSearch still researching, so it stops spending searches.
  const cancel = new AbortController();
  res.on("close", () => { if (!res.writableEnded) cancel.abort(); });

  // ── Smart mode: Perplexity Decider can upgrade "normal" to a better mode ──
  let smartMode = mode;
  if (!voiceMode && (!mode || mode === "normal")) {
    try {
      const fileNames = files.map((f) => f.originalname || f.filename || "").filter(Boolean);
      const userText = String(req.body?.input || "").trim();
      let suggested = await decideMode(userText, fileNames);
      // A job in several parts, on Auto: the agents' work, not one long report.
      if (["deep_search", "analyst"].includes(suggested) && !fileNames.length && (!provider || /^(?:auto|undefined)$/i.test(provider))
        && isTeamJob({ query: userText, effort: req.body?.effort, enabled: config.agentTeamEnabled })) {
        logger.info("chat.smartMode", { reqId, from: suggested, to: "normal", why: "team job" });
        suggested = "normal";
      }
      if (suggested && suggested !== "normal") {
        logger.info("chat.smartMode", { reqId, from: mode || "normal", to: suggested });
        smartMode = suggested;
        res.write(`data: ${JSON.stringify({ type: "decider", data: { mode: suggested } })}\n\n`);
      }
    } catch (err) {
      logger.warn("chat.smartModeFailed", { reqId, error: err.message });
    }
  }

  let answered = false;
  try {
    const params = {
      messages,
      mode: smartMode,
      provider,
      memories,
      // A turn with a picture gets the image-answer guidance: the main subject
      // first, then only what matters (screen-control steps have their own rules).
      systemPrompt: imageFiles.length && mode !== "computer_use" ? `${systemPrompt}\n\n${IMAGE_ANSWER_STYLE}`.trim() : systemPrompt,
      webSearch,
      browse,
      videoGiven,
      clock,
      hasAttachments: files.length > 0,
      fileNames: files.map((f) => f.originalname || f.filename || "").filter(Boolean),
      activePlugins,
      pluginContext,
      effort,
      voiceMode,
      signal: cancel.signal,
      // Which Sarvam model ("Sarvam 105B"), in a field of its
      // own so a fallback provider never receives a Sarvam model name.
      // A drawing ("draw the heart", see frontend lib/drawingRequest.js) is
      // flagged so Sarvam skips its long reasoning and goes straight to the sketch.
      options: {
        temperature,
        maxTokens,
        sarvamModel: sarvamModelFor(req.body?.modelLabel || provider) || undefined,
        airouterModel: airouterModelFor(req.body?.modelLabel || provider) || undefined,
        // In its own browser: "quick" for a plain step, "own" for one that needs care.
        ...(screenStep && ["quick", "own"].includes(req.body?.step) ? { screenStep: req.body.step } : {}),
        // A screen step: how much of its message is the same on every step.
        ...(screenStep && Number(req.body?.steady) > 0 ? { steadyChars: Math.floor(Number(req.body.steady)) } : {}),
        drawing: systemPrompt.includes("[DRAWING REQUEST"),
      }
    };
    // Voice mode: this reply may already be under way (services/voiceHead.js).
    const underway = voiceMode ? await claimHead(req.body?.voiceHead, params) : null;
    answered = underway ? await underway(res) : await AIOrchestrator.processRequest(reqId, params, res) === true;
  } catch (err) {
    logger.error("chat.request.failed", { reqId, error: err.message });
    // AIOrchestrator already tries to send an error event, but we ensure it's closed
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ type: "error", data: "VetroAI is currently unreachable. Please check your connection." })}\n\n`);
    }
  } finally {
    cleanup();
    // Only bill a turn that actually produced an answer — a request that
    // exhausted every provider, or failed outright, is free.
    if (answered && !screenStep) {
      // Counted against the model that actually answered: when the one picked
      // failed and another took over, the one that did the work is charged.
      const answeredBy = usageModel === "DeepSearch" ? usageModel : modelOf(res.locals?.answeredBy || usageModel);
      usage.record(usageId.key, usageId.plan, answeredBy, Date.now(), usageId.cloud)
        // A YouTube video that had to be watched (videoReader.js) counts too.
        .then(() => (res.locals?.watchedVideo ? usage.record(usageId.key, usageId.plan, "YouTube video", Date.now(), usageId.cloud) : null))
        .catch((err) => logger.warn("usage.recordFailed", { reqId, error: err.message }));
    }
    if (billingUserId && answered && !screenStep) {
      creditService.consumeCredit(billingUserId, 1, "chat_message", { reqId, mode, provider }).catch(() => {});
    }
    res.end();
  }
}

async function generateTitle(req, res) {
  const firstMessage = String(req.body?.firstMessage || "").trim();
  if (!firstMessage) throw new ApiError(400, "firstMessage is required");

  if (!groq && airouterAvailable()) {
    const completion = await callAirouterChat({
      messages: [
        { role: "system", content: "Generate a 4-6 word summary title for this chat. Never use simple greetings like 'hi' or 'hello' as a title. Include a relevant emoji at the start. Return plain text only." },
        { role: "user", content: firstMessage.slice(0, 400) },
      ],
      temperature: config.airouterTemperature,
      maxTokens: 28,
    });
    const title = completion.trim().replace(/^["']|["']$/g, "").slice(0, 64) || "New Chat";
    return successResponse(res, "Title generated", { title });
  }

  if (!groq) {
    const title = firstMessage
      .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 6)
      .join(" ")
      .slice(0, 64) || "New Chat";
    return successResponse(res, "Title generated", { title });
  }

  // Its own Groq model (config.groqTitleModel), with reasoning off: a title
  // is a few words, and must not spend the chat model's per-minute allowance.
  // A small fast model stands in if that one is retired.
  const completion = await withRetry(
    () => withGroqModel(groq, config.groqTitleModel, (model) => groq.chat.completions.create({
      model,
      temperature: 0.2, max_tokens: 28,
      ...quietReasoning(model),
      messages: [
        { role: "system", content: "Generate a 4-6 word summary title for this chat. Never use simple greetings like 'hi' or 'hello' as a title. Include a relevant emoji at the start. Return plain text only." },
        { role: "user", content: firstMessage.slice(0, 400) },
      ],
    }), { candidates: [config.groqTitleModel, "llama-3.1-8b-instant", "openai/gpt-oss-20b"] }),
    1
  );

  const title = completion?.choices?.[0]?.message?.content?.trim() || "New Chat";
  return successResponse(res, "Title generated", { title: title.replace(/^[\"']|[\"']$/g, "").slice(0, 64) });
}

// A quick, one-off model call (follow-up questions, flashcards): whichever
// provider is configured, through one interface so the prompt and the
// cleanup are the same for both. null when neither is.
function quickModel() {
  if (groq) {
    return async ({ system, user, maxTokens, temperature }) => {
      const completion = await withRetry(
        // A stronger model than llama-3.1-8b-instant: the questions are the
        // whole point, and the weaker one reached for templates. Its own model
        // (config.groqFollowUpModel), reasoning off, off the chat model's limit.
        () => withGroqModel(groq, config.groqFollowUpModel, (model) => groq.chat.completions.create({
          model,
          temperature,
          max_tokens: maxTokens,
          ...quietReasoning(model),
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
        })),
        1
      );
      return completion?.choices?.[0]?.message?.content || "";
    };
  }
  if (airouterAvailable()) {
    return async ({ system, user, maxTokens, temperature }) => callAirouterChat({
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      temperature,
      maxTokens,
    });
  }
  return null;
}

// POST /api/flashcards { text, topic } — study flashcards from an answer
// (flashcardService.js). Replies { deck, cards: [{ front, back }] }.
async function flashcards(req, res) {
  const text = String(req.body?.text || "").trim().slice(0, 12000);
  const topic = String(req.body?.topic || "").trim().slice(0, 300);
  if (text.length < 40) throw new ApiError(400, "There isn't enough in this answer to make flashcards from.");
  const callModel = quickModel();
  if (!callModel) throw new ApiError(503, "Flashcards aren't available right now.");
  let result;
  try {
    result = await flashcardService.generateFlashcards({ text, topic, callModel });
  } catch (error) {
    logger.warn("chat.flashcards.failed", { error: error.message });
    throw new ApiError(502, "Couldn't make flashcards right now. Try again in a moment.");
  }
  if (!result.cards.length) throw new ApiError(422, "Couldn't find anything in this answer to make flashcards from.");
  return successResponse(res, "Flashcards", result);
}

// POST /api/quiz-card { text, brief }: a quiz the model wrote as text, made
// into the playable ```quiz JSON (quizCardService.js). Accuracy matters more
// than speed here, so AI Router answers first.
async function quizCard(req, res) {
  const text = String(req.body?.text || "").trim();
  const brief = String(req.body?.brief || "").trim();
  if (text.length < 80) throw new ApiError(400, "There isn't a quiz in this answer.");
  const callModel = airouterAvailable()
    ? async ({ system, user, maxTokens, temperature }) => callAirouterChat({
      // A 20-question quiz is a long reply: two minutes, not the 30 s of a title.
      messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature, maxTokens, timeoutMs: 120000,
    })
    : quickModel();
  if (!callModel) throw new ApiError(503, "Quizzes aren't available right now.");
  let result;
  try {
    result = await quizCardService.textToQuizCard({ text, brief, callModel });
  } catch (error) {
    logger.warn("chat.quizCard.failed", { error: error.message });
    throw new ApiError(502, "Couldn't make the quiz playable right now.");
  }
  if (!result.questions.length) throw new ApiError(422, "Couldn't find questions in this answer.");
  return successResponse(res, "Quiz", result);
}

async function followUps(req, res) {
  const lastMessage = String(req.body?.lastMessage || "").trim();
  const userQuery = String(req.body?.userQuery || "").trim();
  // Recent turns let the model avoid re-asking something already covered.
  let history = [];
  if (req.body?.history) {
    try {
      const parsed = typeof req.body.history === "string" ? JSON.parse(req.body.history) : req.body.history;
      if (Array.isArray(parsed)) {
        history = parsed
          .filter((m) => m && typeof m.content === "string" && ["user", "assistant"].includes(m.role))
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));
      }
    } catch { /* history is a nicety, not a requirement */ }
  }

  if (!lastMessage) throw new ApiError(400, "lastMessage is required");

  const callModel = quickModel();
  if (!callModel) {
    return successResponse(res, "No follow-ups available", { suggestions: [] });
  }

  try {
    const suggestions = await followUpService.generateFollowUps({
      userQuery,
      answer: lastMessage,
      history,
      callModel,
    });
    return successResponse(res, "Follow-ups generated", { suggestions });
  } catch (error) {
    logger.warn("chat.followUps.failed", { error: error.message });
    return successResponse(res, "Follow-ups unavailable", { suggestions: [] });
  }
}

async function getHealth(req, res) {
  return res.json({
    backend: "online",
    providers: providerManager.getStats(),
    uptime: process.uptime(),
    version: "1.1.0",
    environment: process.env.NODE_ENV || "development"
  });
}

async function medicalAnswer(req, res) {
  const query = String(req.body?.query || "").trim();
  if (!query) throw new ApiError(400, "query is required");
  const specialization = String(req.body?.specialization || "general medicine").slice(0, 60);
  const language = String(req.body?.language || "en").slice(0, 10);

  const result = await medicalService.fetchMedicalAnswer(query, specialization, language);
  if (!result) return successResponse(res, "No medical data available", null);
  return successResponse(res, "Medical answer generated", result);
}

// Voice Mode's speech: Grok's voices through AI Router (airouterTtsService.js).
// The MP3 is streamed straight back as it arrives, so the first words play
// without waiting for the whole clip. The text is sent exactly as written -
// full UTF-8, no stripping or transliterating - so Indian languages are read
// in their own script.
async function textToSpeech(req, res) {
  const text = String(req.body?.text || "");
  if (!text.trim()) throw new ApiError(400, "text is required");
  const voice = String(req.body?.voice || config.airouterTtsVoice || "eve").slice(0, 48);
  // Speaking speed relative to the voice's own ("+6%"); anything else is ignored.
  const rate = /^[+-]\d{1,2}%$/.test(String(req.body?.rate || "")) ? String(req.body.rate) : undefined;
  const languageCode = String(req.body?.lang || "").toLowerCase();

  try {
    if (sarvamRealtimeTts.available() && sarvamRealtimeTts.supportsLanguage(languageCode)) {
      await sarvamRealtimeTts.streamSpeech({ text, voice, rate, languageCode }, res);
    } else {
      await airouterTts.streamSpeech({ text, voice, rate }, res);
    }
  } catch (err) {
    // Failure after the audio started can only end the reply, not change it.
    if (res.headersSent) { try { res.end(); } catch { /* the client went away */ } return; }
    const status = err?.status >= 400 && err.status < 600 ? err.status : 503;
    throw new ApiError(status, `Text-to-speech is unavailable right now: ${err?.message || "unknown error"}`);
  }
}

// Browser models search in the app: it asks here whether a message needs a web
// search, so they get the same judge as the backend's models (AIOrchestrator).
async function searchIntent(req, res) {
  const query = String(req.body?.query || "").trim().slice(0, 2000);
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
  const mode = String(req.body?.mode || "normal").slice(0, 40);
  const decision = await decideSearch({ query, history, mode, clock: clientClock(req.body || {}) });
  return successResponse(res, "Search decision", { search: decision.search, by: decision.by });
}

// POST /api/screen-intent { text } — does this Computer task (typed here or
// sent through Dispatch) need the computer operated, or a written reply?
// screen is null when the judge couldn't say; the app's own patterns decide.
async function screenIntent(req, res) {
  const decision = await decideScreen({ text: String(req.body?.text || "").slice(0, 2000) });
  return successResponse(res, "Screen decision", { screen: decision.screen, by: decision.by });
}

// POST /api/site-check { host } — is it the official website of a known
// organisation? verified is null when that couldn't be looked up.
async function siteCheck(req, res) {
  return successResponse(res, "Site check", await checkSite(req.body?.host));
}

// POST /api/site-find { name } — what a search finds for a temple's official
// website. The app decides which address, if any, is certainly the real one
// (frontend trustedSites.js, pickTempleSite). Only a name is ever searched.
const found = new Map(); // name -> { at, results }
async function siteFind(req, res) {
  const name = String(req.body?.name || "").replace(/[^\p{L}\p{M}\s.'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (name.length < 4) return successResponse(res, "Site find", { name, results: [] });
  const key = name.toLowerCase();
  const kept = found.get(key);
  if (kept && Date.now() - kept.at < 24 * 3600_000) return successResponse(res, "Site find", { name, results: kept.results });
  const search = require("./searchController");
  const query = `${name} official website online booking india.gov.in`;
  const results = (await search.findPages(query).catch(() => [])).slice(0, 20).map((r) => ({ url: String(r.url || "").slice(0, 400), title: String(r.title || "").slice(0, 200), content: String(r.content || r.description || "").slice(0, 400) }));
  if (results.length) {
    if (found.size >= 2000) found.delete(found.keys().next().value);
    found.set(key, { at: Date.now(), results });
  }
  return successResponse(res, "Site find", { name, results });
}

// POST /api/table-facts { about, zone } — every row of a list ("the weather of
// all the districts of Tamil Nadu"), for a spreadsheet (services/tableFacts.js).
async function tableOf(req, res) {
  const { about, zone } = req.body || {};
  const timeZone = typeof zone === "string" ? zone.slice(0, 40) : "";
  const clock = clientClock({ timeZone });
  const control = new AbortController();
  res.on?.("close", () => control.abort(new Error("the app went away")));
  // Another model for each try: what one leaves out of a list, the next knows.
  const models = [...new Set([config.airouterDocModel || airouterAdapter.DOC_MODEL, config.airouterVisionModel, ...(config.airouterAutoModels || [])])]
    .filter((id) => id && !/gpt-oss|glm-4\.7/i.test(id));
  const { searchWeb } = require("./searchController");
  const table = await tableFacts({ about, zone: timeZone, clockText: clockLine(clock) }, {
    ask: (messages, n = 0) => AIOrchestrator.askQuietly("airouter", messages, { airouterModel: models[n % models.length], temperature: 0.1, maxTokens: 8192, signal: control.signal }),
    search: (query) => searchWeb(query, { clock, effort: "quick", question: query }),
    read: (url) => require("../services/pageReader").readPage(url),
    findPage: require("../services/listPage").listPage,
    holders: (wanted) => require("../services/currentHolders").currentHolders(wanted, { india: !timeZone || /Kolkata|Calcutta/.test(timeZone) }),
  });
  return successResponse(res, "Table facts", table);
}

module.exports = { tableOf, siteFind, siteCheck, sanitizePrompt, SYSTEM_PROMPT_LIMIT, chat, attachImages, quizCard, generateTitle, followUps, flashcards, getHealth, medicalAnswer, textToSpeech, getAttachmentContext, normalizeMessages, COMPUTER_STEP_LIMIT, searchIntent, screenIntent };
