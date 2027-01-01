const express = require("express");
const multer = require("multer");
const asyncHandler = require("../middleware/asyncHandler");
const optionalAuth = require("../middleware/optionalAuth");
// const authMiddleware = require("../middleware/authMiddleware");
const { chatLimiter, ttsLimiter } = require("../middleware/rateLimiters");
const logger = require("../utils/logger");
const chatController = require("../controllers/chatController");
const searchController = require("../controllers/searchController");
const videoController = require("../controllers/videoController");
const youtubeController = require("../controllers/youtubeController");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, fieldSize: 5 * 1024 * 1024 }, // 20MB files, 5MB fields
  // No type filter: a dropped file used to vanish without a word. The
  // controller reads what is text and reports what isn't (getAttachmentContext).
});

router.get("/health", asyncHandler(chatController.getHealth));
const handleUpload = (req, res, next) => {
  const multerMiddleware = upload.fields([{ name: "files", maxCount: 10 }, { name: "file", maxCount: 1 }]);
  multerMiddleware(req, res, (err) => {
    if (err) {
      logger.warn("chat.upload.error", { code: err.code, message: err.message, field: err.field });
      return res.status(400).json({ success: false, message: `Upload error: ${err.code || err.message}` });
    }
    next();
  });
};
router.post("/chat", chatLimiter, handleUpload, optionalAuth, asyncHandler(chatController.chat));
router.post("/generate-title", chatLimiter, asyncHandler(chatController.generateTitle));
router.post("/follow-ups", chatLimiter, asyncHandler(chatController.followUps));
router.post("/flashcards", chatLimiter, asyncHandler(chatController.flashcards));
// A quiz written as text, made into the playable quiz card.
router.post("/quiz-card", chatLimiter, asyncHandler(chatController.quizCard));
router.post("/search-intent", chatLimiter, asyncHandler(chatController.searchIntent));
// Computer and Dispatch: does a task need the screen agent? (screenIntentService)
router.post("/screen-intent", chatLimiter, asyncHandler(chatController.screenIntent));
router.post("/site-check", chatLimiter, asyncHandler(chatController.siteCheck));
router.post("/table-facts", chatLimiter, asyncHandler(chatController.tableOf));
router.post("/site-find", chatLimiter, asyncHandler(chatController.siteFind));
router.post("/search", chatLimiter, asyncHandler(searchController.performSearch));
// DeepSearch for browser models: the research itself, streamed (researchController.js).
router.post("/research", chatLimiter, asyncHandler(require("../controllers/researchController").research));
// "Teach me X from start to end": a full course, chapter by chapter.
router.post("/course", chatLimiter, optionalAuth, asyncHandler(require("../controllers/courseController").course));
// "Write a research paper on X" (or from attached papers): planned, written
// section by section with real references, for PDF / Word / LaTeX.
router.post("/paper", chatLimiter, optionalAuth, asyncHandler(require("../controllers/paperController").paper));
router.post("/generate-video", chatLimiter, asyncHandler(videoController.generateVideo));
router.get("/video-status/:videoId", asyncHandler(videoController.checkVideoStatus));
// Lets the browser open a playing video directly instead of a search page it
// would need the user to click through.
router.get("/youtube/resolve", chatLimiter, asyncHandler(youtubeController.resolveFirstVideo));
router.post("/medical-answer", chatLimiter, asyncHandler(chatController.medicalAnswer));
// Two hosts talk through an answer, a document or a topic (audioOverview.js).
router.post("/audio-overview", chatLimiter, optionalAuth, asyncHandler(require("../controllers/audioOverviewController").script));
router.post("/audio-overview/speech", ttsLimiter, asyncHandler(require("../controllers/audioOverviewController").speech));
router.post("/tts", ttsLimiter, asyncHandler(chatController.textToSpeech));

module.exports = router;
