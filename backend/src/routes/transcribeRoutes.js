// POST /api/transcribe: the composer's microphone (dictationService.js).
// POST: a multipart upload with the recording in "audio", and optionally
// "hints" (the languages this person uses, "ta,en") or "language" (force
// one). "voice" ("1", voice mode): AI Router only. Replies { text, language, duration }.

const express = require("express");
const multer = require("multer");

const logger = require("../utils/logger");
const asyncHandler = require("../middleware/asyncHandler");
const { dictationLimiter } = require("../middleware/rateLimiters");
const { transcribeDictation, dictationAvailable, isAudioType, DictationError, MAX_BYTES } = require("../services/dictationService");
const { startHead } = require("../services/voiceHead");
const { pickReaction } = require("../services/voiceReaction");
const { successResponse, errorResponse } = require("../utils/response");

const router = express.Router();

// Held in memory for the length of the request; nothing is written to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  // "head" (voice mode) carries the recent conversation and the user's
  // instructions, a Space's files among them; the rest are a few letters.
  limits: { fileSize: MAX_BYTES, files: 1, fields: 6, fieldSize: 400 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (isAudioType(file.mimetype)) return cb(null, true);
    cb(new DictationError(415, "That audio format isn't supported.", "AUDIO_FORMAT"));
  },
});

// Whether the server can type out recordings, so the app can use the
// browser's own speech recognition instead when it can't.
router.get("/", (_req, res) => successResponse(res, "Dictation", { available: dictationAvailable() }));

router.post("/", dictationLimiter, upload.single("audio"), asyncHandler(async (req, res) => {
  try {
    const result = await transcribeDictation({
      buffer: req.file?.buffer,
      mimetype: req.file?.mimetype,
      language: req.body?.language,
      hints: req.body?.hints,
      voice: req.body?.voice === "1",
    });
    // Voice mode: the reply begins now, on the server. Not when the app has
    // hung up (they went on talking, so this recording was dropped).
    if (req.body?.voice === "1" && req.body?.head && result.text && !res.destroyed) {
      try { result.head = startHead(result.text, JSON.parse(req.body.head)); } catch (err) { logger.warn("voiceHead.notStarted", { error: err?.message }); }
    }
    return successResponse(res, result.text ? "Transcribed" : "No speech heard", result);
  } catch (err) {
    if (err instanceof DictationError) return errorResponse(res, err.message, err.statusCode, { code: err.code });
    throw err;
  }
}));

// POST /api/transcribe/reaction (voice mode): which quick reaction fits what
// was just said: "sympathy", "delight", "thinking" or null.
router.post("/reaction", dictationLimiter, upload.single("audio"), asyncHandler(async (req, res) => (
  successResponse(res, "Reaction", { kind: await pickReaction({ buffer: req.file?.buffer, mimetype: req.file?.mimetype }) })
)));

router.use((err, _req, res, _next) => {
  if (err instanceof DictationError) return errorResponse(res, err.message, err.statusCode, { code: err.code });
  if (err?.code === "LIMIT_FILE_SIZE") {
    return errorResponse(res, "That recording is too long to type out. Keep voice messages under about 10 minutes.", 413, { code: "AUDIO_TOO_LARGE" });
  }
  return errorResponse(res, "The recording didn't upload. Try again.", 400, { code: "AUDIO_UPLOAD_ERROR" });
});

module.exports = router;
