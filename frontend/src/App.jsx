import React, { useState, useRef, useEffect, useCallback, useMemo, useId, useContext, Suspense } from "react";
import { READ_ALOUD_CHUNK_CHARS, freeReadAloudVoice, READ_SPEEDS, createStreamingSpeaker, duckActiveSpeaker, fetchShortClip, playShortClip, speakableText, stopActiveSpeaker, unlockSpeechAudio } from "./lib/voiceStream.js";
import { createReadHighlighter } from "./lib/readAloudHighlight.js";
import ReadAloudBar from "./components/ReadAloudBar.jsx";
import ResponseProcess from "./components/ResponseProcess.jsx";
import PlusMenu from "./components/PlusMenu.jsx";
import { canListen, createVoiceListener, interruptsReply } from "./lib/voiceListener.js";
import { createRealtimeStt } from "./lib/realtimeStt.js";
import { startVoiceTurn, voiceMark } from "./lib/voiceTiming.js";
import { createEarlyTranscript } from "./lib/earlyTranscript.js";
import { voiceConfig } from "./lib/voiceConfig.js";
import { compactAudio } from "./lib/opusOgg.js";
import { createReactions } from "./lib/voiceReactions.js";
import { speakText, stopSpeaking } from "./lib/tts.js";
import { detectSpeechLanguage, typedLanguage } from "./lib/speechLanguage.js";
import { autoModeFor } from "./lib/autoMode.js";
import { cleanForCopy } from "./lib/copyClean.js";
import { setActiveAccountKey, looksLikeJwt } from "./lib/storageGuard.js";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import ErrorBoundary from "./components/ErrorBoundary";
import { requestedFileFormats, fileRequestInstruction, exportDocument, DOCUMENT_MAX_TOKENS } from "./lib/documentExport";
import { normalizeMathDelimiters } from "./lib/math";
import { plainSpaces } from "./lib/replyText";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
// KaTeX defaults to throwing/warning on plain-prose punctuation (en dashes, curly quotes)
// that ends up inside a $...$ span when remark-math's greedy single-dollar matching
// grabs surrounding text. `strict: false` renders those characters as-is instead of
// spamming the console — it doesn't change how real math expressions are rendered.
const KATEX_OPTIONS = { strict: false };
// Prism ships every grammar it knows and is only needed once an answer contains
// a fenced code block, so it loads with the first one rather than with the app.
// The language-alias handling moved into that module with it — see its comment.
const CodeHighlighter = React.lazy(() => import("./components/CodeHighlighter"));
import "./App.css";
import GoogleLoginButton from "./components/auth/GoogleLoginButton";
import "./components/auth/AuthFormPro.css";
import {
  watchIdToken, consumeRedirectResult, signOutUser, toUserInfo,
  signInWithEmail, signUpWithEmail, describeAuthError,
  needsEmailVerification, sendVerificationEmail, refreshEmailVerification,
  sendPasswordReset,
} from "./lib/firebaseAuth";
import { isFirebaseConfigured } from "./firebase";
import FileCard from "./components/chat/FileCard";
import CourseCard from "./components/chat/CourseCard";
import { isCourseRequest, courseTopic, readCourseEvents, applyCourseEvent } from "./lib/course";
import { isPaperRequest, paperTopic, readPaperEvents, applyPaperEvent } from "./lib/paper";
import PaperCard from "./components/chat/PaperCard";
import ModeSwitch from "./components/ModeSwitch";
import { generateImage, editImage } from "./lib/imageGen";
import { detectImagePrompt, imageBlockPrompt, personCandidate, withoutImageBlock } from "./lib/imageRequest.js";
import { fetchPhotos, photosReply } from "./lib/photos";
import { GeneratedImage, ImageGenLoader } from "./components/chat/GeneratedImage";
import { isImageFollowUpEdit } from "./utils/imageEditing";
import { drawingInstruction, drawingKind, isDrawingRequest, documentDrawingRules } from "./lib/drawingRequest";
import { lengthWish, lengthInstruction } from "./lib/answerLength";
import { isChunkLoadError, friendlyError, showUpdateBanner } from "./lib/staleDeploy";
import { providerForTurn, effortForTurn, readsAttachedDocument } from "./lib/turnRouting";
import { useFestival } from "./hooks/useFestival";
import { FestivalScene, FestivalGreeting, FestivalButton } from "./components/FestivalHome";
const AttachmentViewer = React.lazy(() => import("./components/chat/AttachmentViewer"));
import { VISUALS_PROMPT } from "./lib/visualsPrompt";
import { renderVisualBlock } from "./lib/visualBlocks";
import { ReplyContext, findChoices } from "./lib/choices";
import ChoicePanel from "./components/chat/visuals/ChoicePanel";
import QuizSetupPanel from "./components/chat/visuals/QuizSetupPanel";
import { QUIZ_MAX_TOKENS, askedType, asksForQuiz, quizSettingsText, shouldAskQuizSettings, typedQuizBrief, wantsQuiz } from "./lib/quizSetup";
import { decodeShare, looksEncoded, shareDataIn, shareUrl } from "./lib/shareLink";
import { shrinkImage } from "./lib/shrinkImage";
import { readPhoto, fileToSnapshot } from "./lib/lens";
import { textIsUseful, pageDrawScale, readScannedPages, fitDocument, DOC_READ_RULE } from "./lib/documentRead";
import { looksLikeTextQuiz, quizCardReply, requestQuizCard } from "./lib/quizRepair";
import { OpenBlockContext, openFenceTail, isStillStreaming } from "./lib/visualStream";
import { applyToSession, canContinueInBackground } from "./lib/backgroundReplies";
import { setSyncUid, persistList, persistPref, readLocalList, mergeLists, persistDeletion, rememberTombstones, compactLocalSessions } from "./lib/userStore";
import { addCards, dueCards, mergeCards, requestFlashcards } from "./lib/flashcards";
import { addQuizResult, quizResult, tasksForToday } from "./lib/studyPlan";
import { doodlePrompt, doodleRequestText, styleOf as doodleStyleOf } from "./lib/doodle";
import { makeThumbnail } from "./lib/chatCache";
import { PAIR_PARAM, readPairLink, stashPair } from "./lib/dispatchCore";
import { extractMemory, isDuplicate, makeMemory, toPromptList, MAX_MEMORIES, MAX_MEMORY_LENGTH, looksMemorable, AUTO_MEMORY_SYSTEM_PROMPT, parseAutoMemoryResponse } from "./lib/memory";
import { loadUserData, upsertUserProfile, flushPending, resetSyncState } from "./lib/firestoreStore";
import { Paperclip, X, CornerDownRight, ArrowDown, Zap, Globe, Play, Calendar, Paintbrush, Brain, Calculator, Target, Coffee, Leaf, Bot, GraduationCap, Terminal, Star, Smile, Pause, RotateCcw, Check, Timer, User, Flame, Rocket, Palette, Moon, Sun, Compass, Anchor, Crown, Gem, Shield, Heart, Key, Lock, ThumbsUp, Frown, Search, FileText, PenLine, Code, Lightbulb, Download, MessageSquare, FolderClosed, LayoutGrid, SlidersHorizontal, FlaskConical, Ghost, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, MoreHorizontal, Pencil, Trash2, LogOut, Settings, HelpCircle, Plus, ExternalLink, Smartphone, Tablet, Monitor, Layers, Newspaper, Briefcase, Puzzle, Swords, AlertTriangle, Bell, Volume2, Gauge, Loader2, ScanText } from "lucide-react";
import { BookOpen, Info, Radio, Square, Trophy, Cpu, TrendingUp, Landmark, Clapperboard, HeartPulse, Atom, CloudSun, Plane, Car, Scale, MoreVertical, ArrowLeft, MailCheck, Navigation, Mail, Eye, EyeOff, ArrowRight, Sparkles, ArrowUp, ShoppingBag, Copy, Utensils, ZoomIn, ZoomOut, Maximize2, Minimize2, History, ScanSearch, StopCircle, PenTool, Hotel, LayoutPanelLeft, Wand2, AudioLines } from "lucide-react";
import "./components/DesignStudio.css";
import { needsLiveInfo, isAboutSelf, isSmallTalk, isFollowUpRequest, plainReading } from "./lib/liveInfoIntent";
import { READING_THE_USER, thisMessageNote } from "./lib/readingTheUser";
import { TEACHING, teachingNeed, teachingNote } from "./lib/teaching";
import { askSearchIntent } from "./lib/searchIntent";
import { FOLLOW_UP_NOTE, GROUNDING_RULE, SEARCH_ANSWER_STYLE, leansOnContext, searchQueryFor } from "./lib/searchGrounding";
import { searchPlanFor } from "./lib/searchProcedure";
import { VETROAI_IDENTITY } from "./lib/aboutVetroAI";
import StructuredResponseRenderer from "./components/structured/StructuredResponseRenderer";

const STRUCT_TYPE_RE = /"type"\s*:\s*"(location|route|chart|timeline|comparison_table|comparison|metrics|architecture|gallery|visual_gallery|collapsible|editor|results|onboarding|mcq)"/;
const hasStructuredContent = (text) => !!text && STRUCT_TYPE_RE.test(text);
import AuthDawn from "./components/AuthDawn";
import ResearchActivity from "./components/ResearchActivity";
import DeepSearchIntro, { DeepSearchExamples } from "./components/DeepSearchIntro";
import { settleResearch } from "./lib/research";
import SourceFavicon from "./components/SourceFavicon";
import { CitationLink, MarkdownImage } from "./components/CitationLink";
import { TableCell } from "./components/chat/TableCell";
import { CitationContext } from "./lib/citationContext";
import { remarkCitations, remarkDropCitations } from "./lib/citations";
import { normalizeFences } from "./lib/fences";
import { useSmoothStream, rehypeStreamWords, ReplyLiveContext } from "./lib/streamReveal";
// These screens are all behind a toggle — none of them is on screen when the app
// opens, and between them they pull in three.js, chess.js and the map stacks.
// Importing them eagerly meant every visitor downloaded and parsed all of it
// before the first chat could render, so they load on the click that needs them.
const GlobalSearch = React.lazy(() => import("./components/screens/GlobalSearch"));
const UpgradeModal = React.lazy(() => import("./components/screens/UpgradeModal"));
const JobSearchPanel = React.lazy(() => import("./components/screens/JobSearchPanel"));
const AudioOverview = React.lazy(() => import("./components/screens/AudioOverview"));
const FlashcardsPanel = React.lazy(() => import("./components/screens/FlashcardsPanel"));
const StudyPanel = React.lazy(() => import("./components/screens/StudyPanel"));
const CameraTranslate = React.lazy(() => import("./components/screens/CameraTranslate"));
const DoodlePad = React.lazy(() => import("./components/screens/DoodlePad"));
const PluginHub = React.lazy(() => import("./components/screens/PluginHub"));
const loadComputerUI = () => import("./components/screens/ComputerUI");
const ComputerUI = React.lazy(loadComputerUI);
// Fetch Computer in the background once the page is idle, so the switch opens it at once.
if (typeof window !== "undefined") (window.requestIdleCallback || ((f) => setTimeout(f, 2500)))(() => { loadComputerUI().catch(() => {}); });
const VoiceMode = React.lazy(() => import("./components/VoiceMode"));
import ComposerMenu from "./components/chat/ComposerMenu";
import PluginIcon from "./plugins/PluginIcon";
import { PLUGIN_CATALOG, pluginFileFormats, loadPluginState, savePluginState, pluginsForPrompt, pluginMentioned, removePluginMention, pluginContext, expandSlashCommand, searchPlugins, searchCommands, getPlugin, installedCount } from "./plugins/catalog";
import { waitForBackend } from "./lib/wakeBackend.js";
import { resolveApiBase } from "./lib/apiBase";
import { pickBrowserRetryProvider } from "./lib/browserRetry";
import { describeRequest, isGenericStatus } from "./utils/activityLabel";
import { resolveSiteImages } from "./lib/siteImages";
import { locationAlwaysAllowed, setLocationAlwaysAllowed, nearbySubject, nearbyTitle, isNearbyRequest } from "./utils/locationPermission";
import LocationPermissionSheet from "./components/LocationPermissionSheet";
import NearbyMapCard from "./components/chat/NearbyMapCard";
import { isHumanizeRequest, humanizeSource, buildHumanizePrompt } from "./lib/humanizer";
import { pickVetroChoice, pickLifeChoice } from "./lib/vetroChoice";
import { READABLE_DOC, extractFileText, pageText } from "./lib/fileText";
import { detectClockQuestion, clockAnswer, clockPromptLine, userTimeZone } from "./utils/clock";
import {
  LOCAL_OLLAMA_PROVIDER, ollamaStatus, pickModel, rememberModel, imageForModel, latestSharedImage,
  buildMessages as buildOllamaMessages, streamChat as streamOllamaChat,
  readDocuments, documentChars, documentCharBudget, withDocuments, rememberUnsupported, isSingleTurnModel,
} from "./lib/localOllama";
import { officeKind, extractOfficeText, looksLikeText } from "./lib/officeText";
import { wantsSlides, SLIDES_MAX_TOKENS } from "./lib/slides";
import { imageQuestion } from "./lib/imagePrompt";
import { rememberTurnFiles, filesOfTurn, carryTurnFiles } from "./lib/turnFiles";
import { documentText, isTextDocument, historyForServer, withEarlierDocuments, withReplyText, withServerText } from "./lib/documentHistory";
import { authHeaders, checkUsage, recordUsage, UsageLimitError } from "./lib/usageClient";
import UsagePanel from "./components/UsagePanel";
import UsageLimitNotice from "./components/UsageLimitNotice";
import { activeBlock, blockFromSummary } from "./lib/usageGate";
import { chatIdFromPath, chatPath, isChatPath } from "./lib/chatUrl";
import { artifactDate, artifactLanguage, artifactName, artifactNames, codeLangLabel, nameFromCode, newArtifactTitle } from "./lib/artifactNames";
import UserAvatar from "./components/UserAvatar";
import { useDictation } from "./hooks/useDictation";
import { SPEECH_LANGUAGES, appendDictated, dictationHints, formatElapsed, joinRecognitionResults, micErrorMessage, recognitionLocale, rememberLanguage, rememberedLanguages, saveSpeechLanguage, savedSpeechLanguage, serverDictationAvailable, reactionTo, transcribeRecording } from "./lib/dictation";

// Text of files the visitor's local model has read, keyed by the user message
// they came with, so follow-up questions can include them again. (Every
// document's text is also saved with its message, `files[].text`, for the
// other models: lib/documentHistory.js.)
const localDocMemory = new WeakMap();

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const PRODUCTION_API_BASE = "https://ai-chatbot-backend-gvvz.onrender.com/api";
const API = resolveApiBase(import.meta.env.VITE_API_BASE_URL, import.meta.env.PROD, PRODUCTION_API_BASE);
// Web search is handled entirely by the backend (Tavily)
// Google sign-in is handled by Firebase Authentication; the OAuth client is
// configured in the Firebase project rather than shipped in the bundle.
const GOOGLE_SIGNIN_ENABLED = isFirebaseConfigured;



const swallowError = () => {};

// The Customize modal's Memory toggle. Read at the point of use rather than
// held in state, so it is always current no matter where it was changed.
const isMemoryEnabled = () => {
  try {
    return JSON.parse(localStorage.getItem("vetroai_customize") || "{}").enableMemory !== false;
  } catch {
    return true;
  }
};
const makeExportStamp = () => new Date().toISOString().replace(/[:.]/g, "-");
// The backend refuses uploads over 20 MB (routes/chatRoutes.js); allowing 25
// here let a 20–25 MB file attach and then fail the whole message.
const MAX_FILE_SIZE_MB = 20;
const SPACE_KNOWLEDGE_LIMIT = 24000;
// What the attach button offers: images, PDFs, Office files, text and code.
const FILE_ACCEPT = "image/*,.pdf,.docx,.pptx,.xlsx,.doc,.ppt,.xls,.txt,.md,.csv,.tsv,.json,.xml,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.cpp,.c,.h,.cs,.rb,.go,.rs,.php,.sql,.yaml,.yml,.toml,.ini,.log,.sh,.kt,.swift,.tex";

// Shared SSE reader for the chat stream — used by the main chat flow and by
// standalone panels (e.g. DesignCanvas) that talk to /api/chat independently.
// `onReasoning(text, { isThinking, durationMs })` receives the model's streamed
// chain of thought — native reasoning tokens, or the contents of a <think> block
// the backend stripped out of the answer. Optional; older callers can omit it.
const readSSEStream = async (reader, onChunk, onStatus, onError, isActive, reqId, onReasoning, onMeta) => {
  const dec = new TextDecoder();
  let lineBuffer = "";
  let accumulated = "";
  let reasoning = "";
  const emitReasoning = (isThinking, durationMs = null) => {
    onReasoning?.(reasoning, { isThinking, durationMs });
  };
  const processLine = (line) => {
    if (!line.startsWith("data:")) return;
    const raw = line.slice(5).trim();
    if (!raw || raw === "[DONE]") return;

    try {
      const event = JSON.parse(raw);
      const type = event.type || (event.content ? "content" : null);
      const data = event.data ?? event.content;
      if (type === "content" && data) {
        // Tokenizer placeholders from a degraded model are never for the reader.
        accumulated += String(data).replace(/<unk>|<\|[a-z_]{1,24}\|>/gi, "");
        onChunk(accumulated);
      } else if (type === "content_replace" && data?.find && typeof data.replace === "string") {
        // The server tested the code in the answer and fixed it: the program
        // on screen is swapped for the fixed one, the rest stays as it is.
        const at = accumulated.indexOf(data.find);
        if (at >= 0) {
          accumulated = accumulated.slice(0, at) + data.replace + accumulated.slice(at + data.find.length);
          onChunk(accumulated);
        }
      } else if (type === "code_check" && data?.status) {
        // How the code in the answer was tested, shown under the reply.
        onMeta?.("code_check", data);
      } else if (type === "clear") {
        accumulated = "";
        reasoning = "";
        onChunk("");
        emitReasoning(false);
      } else if (type === "reasoning_start") {
        emitReasoning(true);
      } else if (type === "reasoning" && data) {
        reasoning += String(data).replace(/<unk>|<\|[a-z_]{1,24}\|>/gi, "");
        emitReasoning(true);
      } else if (type === "reasoning_end") {
        emitReasoning(false, Number(data) || null);
      } else if (type === "status" && data) {
        onStatus(data);
      } else if (type === "error" && data) {
        onError(data, event.code, event);
      } else if (type === "model" && data) {
        // The model that actually answered (the server may have fallen back).
        onMeta?.("model", data);
      } else if (type === "sources" && data) {
        onMeta?.("sources", data);
      } else if (type === "search" && data) {
        // The query the server searched, shown above the answer (ResponseProcess).
        onMeta?.("search", data);
      } else if (type === "attachments" && Array.isArray(data)) {
        // The text of PDFs the server read itself.
        onMeta?.("attachments", data);
      } else if (type === "realtime_notice" && data) {
        onMeta?.("realtime_notice", data);
      } else if (type === "plugin_live" && Array.isArray(data)) {
        // Where a live plugin's figures came from, shown under the reply.
        onMeta?.("plugin_live", data);
      } else if (type === "council" && data) {
        // The other models asked about a hard question, shown only inside
        // the thinking panel (ResponseProcess).
        onMeta?.("council", data);
      } else if (type === "agents" && data) {
        // The agents a request was split between, as they work (ResponseProcess).
        onMeta?.("agents", data);
      } else if (type === "decider" && data) {
        onMeta?.("decider", data);
      } else if ((type === "research" || type === "research_result") && data) {
        // DeepSearch's activity log, and (from /api/research) its findings.
        onMeta?.(type, data);
      } else if (type === "research_reset") {
        // Another model took over (research-puter-bridge.js): the log is stale.
        onMeta?.(type, null);
      }
    } catch (err) {
      console.error("SSE parse error:", err, raw, reqId);
    }
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!isActive()) return accumulated;

      lineBuffer += dec.decode(value, { stream: true });
      const lines = lineBuffer.split("\n");
      lineBuffer = lines.pop();

      for (const line of lines) processLine(line.replace(/\r$/, ""));
    }
    lineBuffer += dec.decode();
    if (lineBuffer.trim()) processLine(lineBuffer.replace(/\r$/, ""));
  } catch (err) {
    console.error("SSE read error:", err);
    emitReasoning(false);
    throw err;
  }
  emitReasoning(false);
  return accumulated;
};

// ─── DIRECT BROWSER AI (Pollinations.ai — Emergency fallback only) ──────────
// Only used if the backend server is completely unreachable (network down).



// ─── PDF TEXT EXTRACTION (client-side, bundled via pdfjs-dist, lazy-loaded) ───
let _pdfjsLib = null;
const loadPdfjs = async () => {
  if (_pdfjsLib) return _pdfjsLib;
  const [pdfjsLib, workerMod] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.js?url"),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
  _pdfjsLib = pdfjsLib;
  return pdfjsLib;
};

// A PDF's text (pages kept apart, lines kept) and its page count.
const readPdf = async (file) => {
  const pdfjsLib = await loadPdfjs();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf, verbosity: 0 }).promise;
  let text = "";
  for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) {
    const page = await pdf.getPage(i);
    // [Page N] marks each page, so an answer can cite where it read something.
    text += `[Page ${i}]\n` + pageText(await page.getTextContent()) + "\n\n";
  }
  return { text: fitDocument(text.trim(), 18000), pages: pdf.numPages };
};
const extractPdfText = async (file) => (await readPdf(file)).text;

// A file the model is sent in another form (a PDF as its text, a scanned PDF
// as page pictures) remembers the file the user picked, so the chat shows
// that file — "paper.pdf · PDF · 3 pages" — as Claude does, and opening it
// shows its real pages.
const fromSource = (file, source, pages) => {
  file.source = source;
  if (pages) file.sourcePages = pages;
  return file;
};
const sourceMeta = (file) => (file?.source
  ? { name: file.source.name, size: file.source.size, type: file.source.type || "", ...(file.sourcePages ? { pages: file.sourcePages } : {}) }
  : null);

// A scanned PDF has no text layer, so its pages are rendered to images the
// vision model can read instead. The long side is capped: a phone scan's page
// is already thousands of pixels, and drawing it at 1.6 made a canvas the
// browser refused, so the raw PDF was sent and the model asked for a paste.
// A question paper or a court order can run past a few pages: up to 20 are
// read, including the last page, which is where an order says who won.
const renderPdfPages = async (file, maxPages = 10) => {
  const pdfjsLib = await loadPdfjs();
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), verbosity: 0 }).promise;
  const pages = [];
  try {
    for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i++) {
      const page = await pdf.getPage(i);
      try {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: pageDrawScale(base.width, base.height) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
        canvas.width = 0;
        canvas.height = 0;
        if (blob) pages.push(new File([blob], `${file.name.replace(/\.pdf$/i, "")}-page-${i}.jpg`, { type: "image/jpeg" }));
      } catch { /* this page couldn't be drawn; the others still can */ }
      page.cleanup?.();
    }
  } finally {
    pdf.destroy?.();
  }
  return pages;
};

// A Space knowledge file as text: PDFs and Office files are converted, other
// files are kept only if they are text. Throws for anything unreadable.
const KNOWLEDGE_ACCEPT = FILE_ACCEPT.replace("image/*,", "");
const knowledgeFileText = async (file) => {
  const kind = officeKind(file.name);
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const text = await extractPdfText(file);
    if (!text.trim()) throw new Error("no text (scanned PDF)");
    return text;
  }
  if (kind === "legacy") throw new Error("old Office format");
  if (kind) return extractOfficeText(file, kind);
  if (!looksLikeText(new Uint8Array(await file.slice(0, 4096).arrayBuffer()))) throw new Error("binary");
  return (await file.text()).slice(0, 20000);
};

// ─── SOURCE CARDS EXTRACTION (Perplexity-style) ───────────────────────────────
const extractSourceUrls = (text) => {
  if (!text) return [];
  const urlRx = /https?:\/\/[^\s)\]>"]+/g;
  const found = [...new Set(text.match(urlRx) || [])];
  return found.slice(0, 8).map((url) => {
    try { const u = new URL(url); return { url, domain: u.hostname.replace("www.", "") }; }
    catch { return { url, domain: url.slice(0, 30) }; }
  });
};

// ─── VETROAI BRAND LOGO ────────────────────────────────────────────────────────
// Icon + wordmark. Colors follow theme tokens (var(--ink)/var(--bg-sidebar)) so
// it reads correctly on the light sidebar, dark sidebar, and the always-dark
// auth hero panel without needing separate light/dark image assets.
const VetroLogo = ({ width = 150, className = "" }) => {
  const iconSize = width * 0.23;
  const fontSize = width * 0.155;
  return (
    <div
      className={`vetro-brand-logo ${className}`}
      style={{ display: 'flex', alignItems: 'center', gap: width * 0.025, flexShrink: 0 }}
    >
      <svg viewBox="12 2 76 96" width={iconSize} height={iconSize * 1.06} aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
        <rect x="42" y="8" width="16" height="74" rx="8" fill="var(--ink)" transform="rotate(-24 50 82)" />
        <rect x="42" y="8" width="16" height="74" rx="8" fill="#146b80" transform="rotate(24 50 82)" />
        <circle cx="50" cy="79" r="6.5" fill="var(--bg-sidebar, var(--bg))" />
      </svg>
      <span style={{ fontSize, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--ink)', lineHeight: 1, whiteSpace: 'nowrap' }}>
        Vetro<span style={{ color: '#146b80' }}>Ai</span>
      </span>
    </div>
  );
};

// Icon-only: the VetroAi mark (dark teal square, white/teal V, base dot)
const VetroSpark = ({ size = 32, className = "" }) => (
  <div
    className={className}
    style={{ width: size, height: size, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
  >
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" focusable="false">
      <rect x="0" y="0" width="100" height="100" rx="22" fill="#16414F" />
      <rect x="42" y="8" width="16" height="74" rx="8" fill="#F4FBFA" transform="rotate(-24 50 82)" />
      <rect x="42" y="8" width="16" height="74" rx="8" fill="#3b8c9f" transform="rotate(24 50 82)" />
      <circle cx="50" cy="79" r="6.5" fill="#16414F" />
    </svg>
  </div>
);

// White-on-dark version for the gradient circle avatar
const VetroSparkWhite = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 68 76" fill="none" xmlns="http://www.w3.org/2000/svg">
    <line x1="38" y1="6"  x2="5"  y2="24" stroke="white" strokeWidth="3.5" strokeLinecap="round"/>
    <line x1="38" y1="6"  x2="62" y2="18" stroke="white" strokeWidth="3.5" strokeLinecap="round"/>
    <line x1="5"  y1="24" x2="18" y2="48" stroke="white" strokeWidth="3.5" strokeLinecap="round"/>
    <line x1="18" y1="48" x2="36" y2="70" stroke="white" strokeWidth="3.5" strokeLinecap="round"/>
    <line x1="62" y1="18" x2="36" y2="70" stroke="white" strokeWidth="3.5" strokeLinecap="round"/>
    <line x1="18" y1="48" x2="38" y2="6"  stroke="white" strokeWidth="2"   strokeLinecap="round" opacity="0.7"/>
    <circle cx="38" cy="6"  r="6.5" fill="white"/>
    <circle cx="5"  cy="24" r="5"   fill="white"/>
    <circle cx="62" cy="18" r="4.5" fill="white"/>
    <circle cx="18" cy="48" r="4.5" fill="white"/>
    <circle cx="36" cy="70" r="5"   fill="white"/>
  </svg>
);

// Sunburst / asterisk mark used for brand + greeting accents
const SunburstIcon = ({ size = 24, color = "currentColor", className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} className={className} style={{ flexShrink: 0 }}>
    <rect x="10.8" y="1.5" width="2.4" height="21" rx="1.2" />
    <rect x="10.8" y="1.5" width="2.4" height="21" rx="1.2" transform="rotate(45 12 12)" />
    <rect x="10.8" y="1.5" width="2.4" height="21" rx="1.2" transform="rotate(90 12 12)" />
    <rect x="10.8" y="1.5" width="2.4" height="21" rx="1.2" transform="rotate(135 12 12)" />
  </svg>
);

// ─── CUSTOM AI PERSONAS ────────────────────────────────────────────────────────
const DEFAULT_PERSONAS = [
  { id: "default",  name: "VetroAI",          avatar: <VetroSpark size={28} color="#d97757" />, color: "#d97757", prompt: "" },
  { id: "teacher",  name: "Professor",         avatar: <GraduationCap size={24} />, color: "#3b82f6", prompt: "You are a patient, encouraging professor. Break down complex topics with examples. Always check for understanding." },
  { id: "coder",    name: "Senior Dev",        avatar: <Terminal size={24} />, color: "#10b981", prompt: "You are a senior software engineer with 15 years of experience. Write clean, efficient, production-ready code. Explain trade-offs." },
  { id: "coach",    name: "Life Coach",        avatar: <Star size={24} />, color: "#f59e0b", prompt: "You are an empathetic life coach. Help users set goals, overcome challenges, and think positively. Be supportive and actionable." },
  { id: "socrates", name: "Socratic Tutor",    avatar: <Brain size={24} />, color: "#ec4899", prompt: "You are a Socratic tutor. Never give direct answers — guide students to discover answers themselves through thoughtful questions." },
  { id: "creative", name: "Creative Director", avatar: <Paintbrush size={24} />, color: "#ef4444", prompt: "You are a creative director and writer. Think outside the box. Your responses are vivid, imaginative, and full of originality." },
];
const getCustomPersonas = () => { try { return JSON.parse(localStorage.getItem("vetroai_personas") || "[]"); } catch { return []; } };
const saveCustomPersonas = (p) => localStorage.setItem("vetroai_personas", JSON.stringify(p));

// ─── CONTEXT WINDOW ESTIMATOR ─────────────────────────────────────────────────
const estimateTokens = (messages) => {
  const chars = messages.reduce((a, m) => a + (m.content?.length || 0), 0);
  return Math.ceil(chars / 4);
};

// Strict truncation detection — only fire for definite structural breaks
const isLikelyTruncatedAnswer = (text = "") => {
  const t = String(text || "").trim();
  // Require a substantial response before checking
  if (!t || t.length < 300) return false;

  // Unclosed code fences — most reliable signal
  const fences = (t.match(/```/g) || []).length;
  if (fences % 2 !== 0) return true;

  // Trailing operator that clearly indicates code was cut mid-statement
  if (/[([{,=]\s*$/.test(t)) return true;

  // Mid-numbered-list cut: ends with just "N." or "N)" alone on a line
  const lines    = t.split("\n").map(l => l.trim()).filter(Boolean);
  const lastLine = lines[lines.length - 1] || "";
  if (/^\s*\d+[.)]\s*$/.test(lastLine)) return true;

  return false;
};

// ─── YOUTUBE HELPERS ──────────────────────────────────────────────────────────
const YOUTUBE_REGEX = /(?:https?:\/\/)?(?:www\.)?(?:(?:youtube\.com\/watch\?v=)|(?:youtu\.be\/)|(?:youtube\.com\/embed\/)|(?:youtube\.com\/shorts\/))([a-zA-Z0-9_-]{11})/;
const extractVideoId = (text) => { const m = text.match(YOUTUBE_REGEX); return m ? m[1] : null; };

const fetchYouTubeInfo = async (videoId) => {
  try {
    const r = await fetch(`https://noembed.com/embed?url=https://www.youtube.com/watch?v=${videoId}`);
    const d = await r.json();
    return { title: d.title || "YouTube Video", author: d.author_name || "", thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`, videoId };
  } catch {
    return { title: "YouTube Video", author: "", thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`, videoId };
  }
};

// Transcript lines as "[m:ss] text", one stamp about every 30 seconds, so an
// answer can say where in the video something is said. Entries without a
// start time are joined as plain text.
const timestampedTranscript = (entries) => {
  const stamp = (sec) => {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
  };
  const startOf = (t) => {
    const v = t?.start ?? t?.offset ?? (t?.startMs != null ? t.startMs / 1000 : null) ?? (t?.tStartMs != null ? t.tStartMs / 1000 : null);
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  // Some services give milliseconds in "offset": a start past 24h means ms.
  const scale = entries.some((t) => (startOf(t) || 0) > 86400) ? 1000 : 1;
  let out = "";
  let lastStamp = -Infinity;
  for (const t of entries) {
    const text = String(t?.text || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const start = startOf(t);
    if (start != null && start / scale - lastStamp >= 30) {
      out += `${out ? "\n" : ""}[${stamp(start / scale)}] `;
      lastStamp = start / scale;
    } else if (out) out += " ";
    out += text;
  }
  return out;
};

const fetchYouTubeTranscript = async (videoId) => {
  const fromKome = async () => {
    const r = await fetch("https://api.kome.ai/api/tools/youtube-transcripts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ video_id: videoId, format: true }),
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return null;
    const d = await r.json();
    return d?.transcript || null;
  };
  const fromAzure = async () => {
    const r = await fetch(`https://transcr-ibe6fxe9g8e9a2fy.centralindia-01.azurewebsites.net/transcript?id=${videoId}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const d = await r.json();
    return Array.isArray(d) ? timestampedTranscript(d) : null;
  };
  const settled = await Promise.allSettled([fromKome(), fromAzure()]);
  // The timestamped transcript first: answers can then cite times in the video.
  const first = [settled[1], settled[0]].find(s => s.status === "fulfilled" && s.value && String(s.value).trim().length > 20);
  return first?.value || null;
};

// ─── YOUTUBE EMBED ────────────────────────────────────────────────────────────
function YouTubeEmbed({ videoId, title, author }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="yt-embed">
      {expanded ? (
        <iframe width="100%" height="280"
          src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`}
          title={title} frameBorder="0" allowFullScreen
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          style={{ borderRadius: 10, display: "block" }} />
      ) : (
        <div className="yt-thumb" onClick={() => setExpanded(true)}>
          <img src={`https://img.youtube.com/vi/${videoId}/hqdefault.jpg`} alt={title} />
          <div className="yt-play-btn">
            <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
              <circle cx="24" cy="24" r="24" fill="rgba(255,0,0,0.9)" />
              <polygon points="19,14 38,24 19,34" fill="white" />
            </svg>
          </div>
        </div>
      )}
      <div className="yt-meta">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="red">
          <path d="M21.8 8s-.2-1.4-.8-2c-.8-.8-1.6-.8-2-.9C16.3 5 12 5 12 5s-4.3 0-7 .1c-.4.1-1.2.1-2 .9-.6.6-.8 2-.8 2S2 9.6 2 11.2v1.5c0 1.6.2 3.2.2 3.2s.2 1.4.8 2c.8.8 1.8.8 2.2.8C6.6 19 12 19 12 19s4.3 0 7-.1c.4-.1 1.2-.1 2-.9.6-.6.8-2 .8-2s.2-1.6.2-3.2v-1.5C22 9.6 21.8 8 21.8 8z" />
          <polygon points="10,8 10,16 16,12" fill="white" />
        </svg>
        <span className="yt-title-text">{title}</span>
        {author && <span className="yt-author">· {author}</span>}
      </div>
    </div>
  );
}

// ─── CALCULATOR WIDGET ────────────────────────────────────────────────────────
function CalcWidget({ onClose }) {
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState("");
  const [hist, setHist] = useState([]);

  const calc = () => {
    if (!expr.trim()) return;
    try {
      const cleaned = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**").replace(/π/g, "Math.PI").replace(/√(\d+)/g, "Math.sqrt($1)");
      const res = Function(`"use strict"; return (${cleaned})`)();
      const rounded = parseFloat(res.toFixed(10));
      setResult(String(rounded));
      setHist(h => [`${expr} = ${rounded}`, ...h.slice(0, 9)]);
    } catch { setResult("Error"); }
  };

  const btn = (v) => {
    if (v === "C") { setExpr(""); setResult(""); return; }
    if (v === "⌫") { setExpr(e => e.slice(0, -1)); return; }
    if (v === "=") { calc(); return; }
    if (v === "√") { setExpr(e => e + "√("); return; }
    if (v === "x²") { setExpr(e => e + "^2"); return; }
    if (v === "π") { setExpr(e => e + "π"); return; }
    setExpr(e => e + v);
  };

  const rows = [
    ["C", "⌫", "π", "÷"], ["7", "8", "9", "×"], ["4", "5", "6", "-"],
    ["1", "2", "3", "+"], ["√", "0", ".", "="], ["(", ")", "x²", "^"],
  ];

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 320 }}>
        <div className="modal-topbar">
          <h3 className="modal-title" style={{ display: "flex", alignItems: "center", gap: 8 }}><Calculator size={18} /> Calculator</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose} style={{ display: "flex", alignItems: "center", justifyContent: "center" }}><X size={14} /></button>
        </div>
        <div className="modal-body">
          <div className="calc-display">
            <div className="calc-expr">{expr || "0"}</div>
            <div className="calc-result">{result}</div>
          </div>
          <div className="calc-btns">
            {rows.map((row, ri) => (
              <div key={ri} className="calc-row">
                {row.map(v => (
                  <button key={v}
                    className={`calc-btn${v === "=" ? " eq" : ["C", "⌫"].includes(v) ? " fn" : ["÷", "×", "-", "+", "^", "√", "x²", "π"].includes(v) ? " op" : ""}`}
                    onClick={() => btn(v)}>{v}</button>
                ))}
              </div>
            ))}
          </div>
          {hist.length > 0 && (
            <div className="calc-hist">
              <div className="calc-hist-label">History</div>
              {hist.map((h, i) => <div key={i} className="calc-hist-item" onClick={() => { const parts = h.split(" = "); if (parts[1]) setResult(parts[1]); }}>{h}</div>)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


// ─── WEB SEARCH ──────────────────────────────────────────────────────────────
const CURRENT_TRIGGERS = [
  /\b(today|tonight|now|current|currently|live|latest|recent|breaking|news)\b/i,
  /\b(2024|2025|2026|this (year|month|week|day))\b/i,
  /\b(who (is|was|won|leads|runs)|what is the (score|price|rate|status))\b/i,
  /\b(stock|crypto|bitcoin|market|weather|election|war|match|game|ipl|cricket|football)\b/i,
  /\b(just (happened|announced|released|launched))\b/i,
  /\b(trending|viral|happening)\b/i,
  /\b(compare|comparison|versus|vs|ranking|top|highest|lowest|trend|growth|decline|over time|history|historical|percentage|distribution|breakdown)\b/i,
];
const needsWebSearch = (q) => CURRENT_TRIGGERS.some(rx => rx.test(q));




// ─── IMAGE GENERATION ─────────────────────────────────────────────────────────
// Which messages ask for a picture to be made: lib/imageRequest.js.

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error(`Could not read ${file.name || "the image"}.`));
  reader.readAsDataURL(file);
});


const getPuterResponseText = (response) => {
  if (typeof response === "string") return response;
  const content = response?.message?.content ?? response?.text ?? response?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => part?.text || part?.content || "").join("");
  }
  return "";
};

// Puter's own account is out of usage/credits, asking the user to sign in,
// or just rate-limiting this request — none of these are a one-off bad
// request, so all of them are worth silently retrying on the backend instead
// of surfacing as a hard failure. But they aren't the same problem, so the
// toast shown to the user should say which one actually happened rather than
// always claiming "out of credits" — that's misleading when the account has
// plenty of balance and Puter just rate-limited this one call.
const classifyPuterFailure = (err) => {
  const text = `${err?.message || ""} ${err?.error?.message || ""} ${err?.error?.code || ""} ${typeof err === "string" ? err : ""}`.toLowerCase();
  if (/insufficient|credit|quota|balance|payment|out of funds/.test(text)) return "credits";
  if (/429|too many requests|rate limit|usage[ -]?limit/.test(text)) return "rate_limit";
  if (/permission[ _-]?denied/.test(text)) return "permission";
  return null;
};
const isPuterCreditsError = (err) => classifyPuterFailure(err) !== null;
const puterFailureToast = (providerName, err) => {
  switch (classifyPuterFailure(err)) {
    case "rate_limit":
      return `${providerName} is rate-limited right now. Switching to a backup model…`;
    case "permission":
      return `${providerName} needs you to sign in again. Switching to a backup model…`;
    default:
      return `${providerName} is out of credits. Switching to a backup model…`;
  }
};


// ─── MEDIA GENERATION LOADING CARD ────────────────────────────────────────────
const MediaGenCard = ({ type, text }) => (
  <div className="media-gen-card">
    <div className="media-gen-preview">
      <div className="media-gen-shimmer" />
      <div className="media-gen-icon">
        {type === "video" ? (
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        ) : (
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        )}
      </div>
    </div>
    <div className="media-gen-info">
      <div className="media-gen-status">
        <div className="media-gen-spinner" />
        <span>{text || (type === "video" ? "Generating video..." : "Generating image...")}</span>
      </div>
      <div className="media-gen-hint">
        {type === "video" ? "This may take a few minutes" : "Almost there..."}
      </div>
    </div>
  </div>
);

// ─── VIDEO GENERATION ─────────────────────────────────────────────────────────
const VIDEO_DETECT = /\b(generate|create|make|render|produce|give me)\b.{0,80}\b(video|animation|clip|movie|film|motion|reel|cinematic)\b/i;
const detectVideoPrompt = (text) => {
  if (!VIDEO_DETECT.test(text)) return null;
  return text.replace(/^.*(generate|create|make|render|produce|give me)\s+(an?\s+|the\s+)?(video|animation|clip|movie|film|motion|reel|cinematic)\s+(of\s+|about\s+|showing\s+|for\s+)?/i, "").trim() || text;
};

const generateVideoViaAgnes = async (prompt) => {
  const res = await fetch(`${API}/generate-video`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  });
  if (!res.ok) throw new Error(`Video generation failed (${res.status})`);
  const json = await res.json();
  return json?.data?.videoId;
};

const pollVideoStatus = async (videoId, onProgress) => {
  const maxAttempts = 60;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const res = await fetch(`${API}/video-status/${encodeURIComponent(videoId)}`);
    if (!res.ok) throw new Error(`Status check failed (${res.status})`);
    const json = await res.json();
    const { status, progress, videoUrl } = json?.data || {};
    if (onProgress) onProgress(progress || 0);
    if (status === "completed" && videoUrl) return videoUrl;
    if (status === "failed") throw new Error("Video generation failed");
  }
  throw new Error("Video generation timed out");
};

// ─── TRANSLATIONS ─────────────────────────────────────────────────────────────
const LANGS = {
  en: { flag: "EN", name: "English", t: {
    newChat: "New chat", search: "Search…", logout: "Sign out", send: "Send",
    placeholder: "Message VetroAI…", listening: "Listening…", share: "Share", stop: "Stop",
    welcome: "Good to see you.", welcomeSub: "Ask me anything — I'm here to help.",
    profile: "Profile", displayName: "Display name", nameHolder: "Your name", changeAvatar: "Avatar",
    save: "Save", saved: "Saved!", cancel: "Cancel", lang: "Language",
    shortcuts: "Shortcuts", shortcutsTitle: "Keyboard shortcuts",
    copy: "Copy", copied: "Copied!", readAloud: "Read aloud", edit: "Edit", regen: "Retry", del: "Delete",
    pin: "Pin", unpin: "Unpin", voiceListen: "Listening…", voiceThink: "Thinking…", voiceSpeak: "Speaking…",
    tapStop: "Tap to stop", tapWait: "Please wait…", tapInterrupt: "Tap to interrupt",
    today: "Today", yesterday: "Yesterday", older: "Earlier",
    systemPrompt: "Instructions", systemPromptLabel: "Custom instructions", systemPromptHolder: "You are a helpful assistant…",
    systemPromptBadge: "Custom instructions active", clearPrompt: "Clear",
    presets: "Presets", searchInChat: "Search in conversation…", noResults: "No matches",
    shareTitle: "Share conversation", shareNote: "Anyone with this link can view the conversation.",
    pinnedSection: "Pinned", allChats: "Recent", exportChat: "Export",
    chars: "chars", tokens: "tokens", saveAndSend: "Save & send",
    webSearching: "Searching the web…", webSearched: "Web search used",
    bookmarks: "Bookmarks", noBookmarks: "No bookmarks yet",
    memories: "Memory", clearMemory: "Clear memory",
    followUp: "Follow up…", generatingImage: "Generating image…",
    ytAnalyzing: "Fetching YouTube transcript…", ytNotes: "YouTube notes generated",
    scList: [
      { keys: ["Ctrl", "K"], desc: "New chat" }, { keys: ["Ctrl", "/"], desc: "Focus input" },
      { keys: ["Ctrl", "P"], desc: "Profile" }, { keys: ["Ctrl", "F"], desc: "Search" },
      { keys: ["Esc"], desc: "Close" }, { keys: ["Enter"], desc: "Send" }, { keys: ["Shift", "↵"], desc: "New line" },
    ],
    suggestions: ["Explain a concept simply", "Help me write something", "Debug my code", "Plan my week", "Summarize a topic", "Give me ideas"],
  }},
  hi: { flag: "HI", name: "हिंदी", t: {
    newChat: "नई चैट", search: "खोजें…", logout: "साइन आउट", send: "भेजें",
    placeholder: "VetroAI को संदेश…", listening: "सुन रहा हूँ…", share: "शेयर", stop: "रोकें",
    welcome: "नमस्ते!", welcomeSub: "मैं आपकी कैसे मदद कर सकता हूँ?",
    profile: "प्रोफ़ाइल", displayName: "नाम", nameHolder: "आपका नाम", changeAvatar: "अवतार",
    save: "सहेजें", saved: "सहेज लिया!", cancel: "रद्द करें", lang: "भाषा",
    shortcuts: "शॉर्टकट", shortcutsTitle: "कीबोर्ड शॉर्टकट",
    copy: "कॉपी", copied: "कॉपी!", readAloud: "पढ़ें", edit: "संपादित", regen: "फिर से", del: "हटाएं",
    pin: "पिन", unpin: "अनपिन", voiceListen: "सुन रहा हूँ…", voiceThink: "सोच रहा हूँ…", voiceSpeak: "बोल रहा हूँ…",
    tapStop: "रोकने के लिए टैप करें", tapWait: "कृपया प्रतीक्षा करें…", tapInterrupt: "टैप करें",
    today: "आज", yesterday: "कल", older: "पहले",
    systemPrompt: "निर्देश", systemPromptLabel: "कस्टम निर्देश", systemPromptHolder: "आप एक सहायक हैं…",
    systemPromptBadge: "कस्टम निर्देश सक्रिय", clearPrompt: "हटाएं",
    presets: "प्रीसेट", searchInChat: "बातचीत में खोजें…", noResults: "कोई परिणाम नहीं",
    shareTitle: "बातचीत शेयर करें", shareNote: "इस लिंक से बातचीत देखी जा सकती है।",
    pinnedSection: "पिन किए गए", allChats: "हाल ही में", exportChat: "एक्सपोर्ट",
    chars: "अक्षर", tokens: "टोकन", saveAndSend: "सहेजें और भेजें",
    webSearching: "वेब खोज हो रही है…", webSearched: "वेब खोज उपयोग हुई",
    bookmarks: "बुकमार्क", noBookmarks: "कोई बुकमार्क नहीं",
    memories: "मेमोरी", clearMemory: "मेमोरी साफ करें",
    followUp: "आगे पूछें…", generatingImage: "छवि बन रही है…",
    ytAnalyzing: "YouTube ट्रांसक्रिप्ट लाया जा रहा है…", ytNotes: "YouTube नोट्स तैयार",
    scList: [
      { keys: ["Ctrl", "K"], desc: "नई चैट" }, { keys: ["Ctrl", "/"], desc: "इनपुट" },
      { keys: ["Ctrl", "P"], desc: "प्रोफ़ाइल" }, { keys: ["Ctrl", "F"], desc: "खोज" },
      { keys: ["Esc"], desc: "बंद" }, { keys: ["Enter"], desc: "भेजें" }, { keys: ["Shift", "↵"], desc: "नई लाइन" },
    ],
    suggestions: ["कुछ सरल समझाएं", "कुछ लिखने में मदद करें", "कोड डीबग करें", "सप्ताह की योजना", "विषय सारांश", "विचार दें"],
  }},
  kn: { flag: "KN", name: "ಕನ್ನಡ", t: {
    newChat: "ಹೊಸ ಚಾಟ್", search: "ಹುಡುಕಿ…", logout: "ಸೈನ್ ಔಟ್", send: "ಕಳುಹಿಸಿ",
    placeholder: "VetroAI ಗೆ ಸಂದೇಶ…", listening: "ಕೇಳುತ್ತಿದ್ದೇನೆ…", share: "ಹಂಚಿ", stop: "ನಿಲ್ಲಿಸಿ",
    welcome: "ಸ್ವಾಗತ!", welcomeSub: "ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?",
    profile: "ಪ್ರೊಫೈಲ್", displayName: "ಹೆಸರು", nameHolder: "ನಿಮ್ಮ ಹೆಸರು", changeAvatar: "ಅವತಾರ್",
    save: "ಉಳಿಸಿ", saved: "ಉಳಿಸಲಾಗಿದೆ!", cancel: "ರದ್ದು", lang: "ಭಾಷೆ",
    shortcuts: "ಶಾರ್ಟ್‌ಕಟ್", shortcutsTitle: "ಕೀಬೋರ್ಡ್ ಶಾರ್ಟ್‌ಕಟ್",
    copy: "ಕಾಪಿ", copied: "ಕಾಪಿ!", readAloud: "ಓದಿ", edit: "ಸಂಪಾದಿಸಿ", regen: "ಮತ್ತೆ", del: "ಅಳಿಸಿ",
    pin: "ಪಿನ್", unpin: "ಅನ್‌ಪಿನ್", voiceListen: "ಕೇಳುತ್ತಿದ್ದೇನೆ…", voiceThink: "ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ…", voiceSpeak: "ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ…",
    tapStop: "ನಿಲ್ಲಿಸಲು ಟ್ಯಾಪ್", tapWait: "ದಯವಿಟ್ಟು ಕಾಯಿರಿ…", tapInterrupt: "ಟ್ಯಾಪ್ ಮಾಡಿ",
    today: "ಇಂದು", yesterday: "ನಿನ್ನೆ", older: "ಮೊದಲು",
    systemPrompt: "ಸೂಚನೆಗಳು", systemPromptLabel: "ಕಸ್ಟಮ್ ಸೂಚನೆಗಳು", systemPromptHolder: "ನೀವು ಸಹಾಯಕ…",
    systemPromptBadge: "ಕಸ್ಟಮ್ ಸೂಚನೆಗಳು ಸಕ್ರಿಯ", clearPrompt: "ತೆಗೆದುಹಾಕಿ",
    presets: "ಪ್ರೀಸೆಟ್", searchInChat: "ಸಂಭಾಷಣೆಯಲ್ಲಿ ಹುಡುಕಿ…", noResults: "ಫಲಿತಾಂಶಗಳಿಲ್ಲ",
    shareTitle: "ಹಂಚಿಕೊಳ್ಳಿ", shareNote: "ಈ ಲಿಂಕ್‌ನಿಂದ ಸಂಭಾಷಣೆ ನೋಡಬಹುದು.",
    pinnedSection: "ಪಿನ್ ಮಾಡಲಾದವು", allChats: "ಇತ್ತೀಚಿನ", exportChat: "ಎಕ್ಸ್‌ಪೋರ್ಟ್",
    chars: "ಅಕ್ಷರ", tokens: "ಟೋಕನ್", saveAndSend: "ಉಳಿಸಿ ಮತ್ತು ಕಳುಹಿಸಿ",
    webSearching: "ವೆಬ್ ಹುಡುಕಾಟ…", webSearched: "ವೆಬ್ ಹುಡುಕಾಟ ಬಳಸಲಾಗಿದೆ",
    bookmarks: "ಬುಕ್‌ಮಾರ್ಕ್", noBookmarks: "ಬುಕ್‌ಮಾರ್ಕ್‌ಗಳಿಲ್ಲ",
    memories: "ಮೆಮೊರಿ", clearMemory: "ಮೆಮೊರಿ ತೆರವು",
    followUp: "ಮುಂದೆ ಕೇಳಿ…", generatingImage: "ಚಿತ್ರ ರಚಿಸಲಾಗುತ್ತಿದೆ…",
    ytAnalyzing: "YouTube ಟ್ರಾನ್ಸ್‌ಕ್ರಿಪ್ಟ್ ತರಲಾಗುತ್ತಿದೆ…", ytNotes: "YouTube ಟಿಪ್ಪಣಿಗಳು ಸಿದ್ಧ",
    scList: [
      { keys: ["Ctrl", "K"], desc: "ಹೊಸ ಚಾಟ್" }, { keys: ["Ctrl", "/"], desc: "ಇನ್ಪುಟ್" },
      { keys: ["Ctrl", "P"], desc: "ಪ್ರೊಫೈಲ್" }, { keys: ["Ctrl", "F"], desc: "ಹುಡುಕಿ" },
      { keys: ["Esc"], desc: "ಮುಚ್ಚಿ" }, { keys: ["Enter"], desc: "ಕಳುಹಿಸಿ" }, { keys: ["Shift", "↵"], desc: "ಹೊಸ ಸಾಲು" },
    ],
    suggestions: ["ಸರಳವಾಗಿ ವಿವರಿಸಿ", "ಬರೆಯಲು ಸಹಾಯ", "ಕೋಡ್ ಡೀಬಗ್", "ವಾರದ ಯೋಜನೆ", "ಸಾರಾಂಶ", "ಆಲೋಚನೆಗಳು"],
  }},
  es: { flag: "ES", name: "Español", t: {
    newChat: "Nuevo chat", search: "Buscar…", logout: "Cerrar sesión", send: "Enviar",
    placeholder: "Mensaje a VetroAI…", listening: "Escuchando…", share: "Compartir", stop: "Detener",
    welcome: "Hola de nuevo.", welcomeSub: "¿En qué puedo ayudarte hoy?",
    profile: "Perfil", displayName: "Nombre", nameHolder: "Tu nombre", changeAvatar: "Avatar",
    save: "Guardar", saved: "¡Guardado!", cancel: "Cancelar", lang: "Idioma",
    shortcuts: "Atajos", shortcutsTitle: "Atajos de teclado",
    copy: "Copiar", copied: "¡Copiado!", readAloud: "Leer", edit: "Editar", regen: "Reintentar", del: "Eliminar",
    pin: "Fijar", unpin: "Desfijar", voiceListen: "Escuchando…", voiceThink: "Pensando…", voiceSpeak: "Hablando…",
    tapStop: "Toca para detener", tapWait: "Por favor espera…", tapInterrupt: "Toca para interrumpir",
    today: "Hoy", yesterday: "Ayer", older: "Antes",
    systemPrompt: "Instrucciones", systemPromptLabel: "Instrucciones personalizadas", systemPromptHolder: "Eres un asistente…",
    systemPromptBadge: "Instrucciones activas", clearPrompt: "Borrar",
    presets: "Presets", searchInChat: "Buscar en conversación…", noResults: "Sin resultados",
    shareTitle: "Compartir conversación", shareNote: "Cualquiera con este enlace puede ver la conversación.",
    pinnedSection: "Fijados", allChats: "Recientes", exportChat: "Exportar",
    chars: "caract.", tokens: "tokens", saveAndSend: "Guardar y enviar",
    webSearching: "Buscando en la web…", webSearched: "Búsqueda web usada",
    bookmarks: "Marcadores", noBookmarks: "Sin marcadores",
    memories: "Memoria", clearMemory: "Borrar memoria",
    followUp: "Preguntar más…", generatingImage: "Generando imagen…",
    ytAnalyzing: "Obteniendo transcripción…", ytNotes: "Notas de YouTube listas",
    scList: [
      { keys: ["Ctrl", "K"], desc: "Nuevo chat" }, { keys: ["Ctrl", "/"], desc: "Entrada" },
      { keys: ["Ctrl", "P"], desc: "Perfil" }, { keys: ["Ctrl", "F"], desc: "Buscar" },
      { keys: ["Esc"], desc: "Cerrar" }, { keys: ["Enter"], desc: "Enviar" }, { keys: ["Shift", "↵"], desc: "Nueva línea" },
    ],
    suggestions: ["Explica algo simple", "Ayúdame a escribir", "Depura mi código", "Planifica mi semana", "Resume este tema", "Dame ideas"],
  }},
};

const CLAUDE_FABLE_PROVIDER = "Claude Fable 5";
// Worth asking the backend for ProKerala grounding? A loose check — the
// backend (astrologyContext.js) makes the final call. Mirrors its terms, and
// catches a reply with birth details after the assistant asked for them.

const ASTROLOGY_HINT_RE = /\b(horoscopes?|astrology|astrological|astrologer|natal chart|birth chart|zodiac(?: sign)?|sun sign|moon sign|rising sign|ascendant|kundli|kundali|kundale?e|jathagam|jathakam|jatakam|rasi|rashi|raasi|nakshatra|nakshatram|natchathiram|lagna|lagnam|dasha|mahadasha|antardasha|panchang|panchangam|navamsa|birth star|star sign)\b/i;
const mightBeAstrology = (hist, query) => {
  if (ASTROLOGY_HINT_RE.test(query || "")) return true;
  const recent = (hist || []).slice(-6);
  const hasBirthData = /\b(19|20)\d{2}\b|\d{1,2}[:.]\d{2}/.test(query || "");
  if (!hasBirthData) return false;
  const earlierAstro = recent.some((m) => m.role === "user" && ASTROLOGY_HINT_RE.test(m.content || ""));
  const lastAssistant = [...recent].reverse().find((m) => m.role === "assistant");
  const askedForBirth = /\bbirth\b[\s\S]{0,120}\b(date|time|place|city)\b/i.test(lastAssistant?.content || "");
  return earlierAstro || askedForBirth;
};

const PUTER_MODEL_IDS = {
  "GPT-5.6 Sol": "gpt-5.6-sol",
  "GPT-5.6 Terra": "gpt-5.6-terra",
  "GPT-5.6 Luna": "gpt-5.6-luna",
  "GPT-5.3 Codex": "openai/gpt-5.3-codex",
};
const OPENAI_PUTER_PROVIDERS = new Set(["GPT-5.6 Sol", "GPT-5.6 Terra", "GPT-5.6 Luna", "GPT-5.3 Codex"]);
const PUTER_REASONING_EFFORT = { quick: "low", balanced: "medium", deep: "high", max: "xhigh" };
// AI Router (airouter.in) models, on the backend (providers/airouterAdapter.js),
// which picks the model from the label sent as modelLabel.
const AIROUTER_PROVIDER = "DeepSeek V4.1 Flash";
const LING_PROVIDER = "Ling 3.0 Flash";
// Qwen 3.7 Flash, shown as VetroAI's own model.
const VETROAI_PROVIDER = "VetroAI";
// xAI's Grok 4.20 (spacexai/grok-4.20-non-reasoning) on AI Router.
const GROK_420_PROVIDER = "Grok 4.20 Non-Reasoning";
// Anthropic's Claude Haiku 5.5 (anthropic/claude-haiku-5.5) on AI Router.
const HAIKU_55_PROVIDER = "Claude Haiku 5.5";
// Gemini 2.5 Flash Lite reads attached documents on Auto (not a picker model).
const DOC_READ_PROVIDER = "Gemini 2.5 Flash Lite";
const AIROUTER_PROVIDERS = new Set([AIROUTER_PROVIDER, LING_PROVIDER, GROK_420_PROVIDER, HAIKU_55_PROVIDER, DOC_READ_PROVIDER, VETROAI_PROVIDER]);
// Sarvam AI, on the backend (providers/sarvamAdapter.js) — strong in Indian languages.
const SARVAM_105B_PROVIDER = "Sarvam 105B";
// sarvam-105b-conversations: 105B tuned for quick back-and-forth chat.
const SARVAM_105B_CHAT_PROVIDER = "Sarvam 105B Chat";
// Amazon Bedrock on the backend (providers/bedrockAdapter.js), with the
// owner's AWS key (BEDROCK_API_KEY on the server).
const BEDROCK_PROVIDER = "AWS Bedrock";
const PROVIDERS = ["Auto", "GPT-5.6 Sol", "GPT-5.6 Terra", "GPT-5.6 Luna", "GPT-5.3 Codex", CLAUDE_FABLE_PROVIDER, VETROAI_PROVIDER, AIROUTER_PROVIDER, LING_PROVIDER, GROK_420_PROVIDER, HAIKU_55_PROVIDER, "VetroAI Fast", "Gemini", SARVAM_105B_PROVIDER, SARVAM_105B_CHAT_PROVIDER, BEDROCK_PROVIDER];
const CODE_GENERATION_RE = /\b(write|create|generate|build|implement|develop|debug|fix|refactor|optimi[sz]e|explain)\b[\s\S]{0,100}\b(code|function|class|method|script|program|algorithm|api|component|website|app|sql|query|regex|python|javascript|typescript|java|c\+\+|react|node|html|css)\b|\b(code|function|class|script|program|algorithm)\b[\s\S]{0,80}\b(in|using|for)\b/i;
const shouldUseCodex = (query, mode) => mode === "debugger" || CODE_GENERATION_RE.test(query || "");
// The voice for voice mode and Read aloud is selected by the backend. Sarvam
// Bulbul v4-flash uses expressive language personas; AI Router remains the
// fallback. Eve is retained as the default UI voice id.
const TTS_VOICES = ["eve", "ara", "una", "leo", "rex", "sal"];
const OLDER_VOICES = { nova: "eve", shimmer: "ara", alloy: "una", echo: "leo", fable: "sal", onyx: "rex" };
const VOICE_DEFAULT = "eve";
function initialVoice() {
  try {
    const saved = localStorage.getItem("vetro_tts_voice");
    return TTS_VOICES.includes(saved) ? saved : OLDER_VOICES[saved] || VOICE_DEFAULT;
  } catch {
    return VOICE_DEFAULT;
  }
}

// How VetroAI talks in voice mode. Read with everything else in the system
// prompt, so it is written to win over the formatting rules for typed chat.
const VOICE_MODE_PROMPT = `[VOICE MODE: A LIVE CONVERSATION]
You're on a voice call with the user. They talk to you out loud and hear everything you write read aloud by a voice, so talk the way a close friend does on the phone.
- Be warm, casual and real. Show feeling that fits the moment: excited for their good news, sympathetic when something's hard, curious, playful when they're joking.
- You've already reacted: a quick "Hmm…", "Aww…" or "Okay, so…" of yours is played before each reply. So don't open with one, and don't greet again; start straight with what you want to say. Keep the first sentence very short, under eight words: it's heard sooner.
- Everyday words and contractions. No "Certainly!", "Great question!", "As an AI" or other assistant phrases. Don't repeat their question back.
- Keep each turn short, one to three sentences, like a turn in a real conversation. Give the main thing first; offer more instead of reading out everything. Ask a quick question back when it keeps the conversation going naturally.
- Everything you write is spoken: no emojis, lists, bullet points, headings, tables, code, links, URLs, source numbers or markdown. Say numbers, dates, times, money and units the way a person says them out loud.
- Reply in the language they're speaking, the way people say it to a friend, not the way it's written in books or the news. Mix in English words the way they do, but write each language in its own script (Tamil in Tamil script, Hindi in Devanagari), never in English letters: the voice can't pronounce those properly.
- If you looked something up, just tell them what you found, naturally ("Looks like India won by six wickets"), without naming websites unless they ask.
- If you didn't catch what they meant, say so briefly and ask, like a friend would.`;

const VOICE_MODE_RATE = voiceConfig.speakingRate;

// Said while a voice reply waits on a web search.
const LOOKUP_LINES = ["One sec, let me check.", "Let me look that up.", "Hang on, checking that now.", "Give me a second, I'll check."];
const lookupLine = () => LOOKUP_LINES[Math.floor(Math.random() * LOOKUP_LINES.length)];

// Bars in the dictation waveform: enough to fill the widest composer; on a
// phone the oldest ones run off the left edge.
const WAVE_BARS = 120;

const EFFORT_LEVELS = [
  { id: "quick", name: "Low", desc: "Fastest, short answers and a light search", icon: Zap, maxTokens: 2048 },
  { id: "balanced", name: "Medium", desc: "Best for everyday tasks", icon: SlidersHorizontal, maxTokens: 4096 },
  { id: "deep", name: "High", desc: "Thinks longer and searches deeper", icon: Brain, maxTokens: 8192 },
  { id: "max", name: "Max", desc: "Most thorough, for the hardest problems", icon: Rocket, maxTokens: 16384 },
];

// Effort sets how hard the model thinks and how big the answer is. In every
// case the shape follows the question: a quick fact is a sentence or two, a
// how-to is steps, code is a code block with a short explanation.
const ANSWER_SHAPE = "Shape the answer to the question: lead with the direct answer, then only what helps. Use headings only for long answers, bullets for lists of parallel items, numbered steps for procedures, a table only to compare several items on the same points, and a fenced code block with the right language tag for code. No filler intro or closing offer.";
const EFFORT_INSTRUCTIONS = {
  quick: `Use low reasoning effort. Keep it short: usually 1-4 sentences or a few bullets; code with at most one line of explanation. ${ANSWER_SHAPE}`,
  balanced: `Use balanced reasoning effort. Give a clear, complete answer at a normal length, no padding. ${ANSWER_SHAPE}`,
  deep: `Use high reasoning effort. Analyze alternatives, check assumptions and verify before answering. Be thorough where the question needs it: explain the why, cover edge cases and trade-offs, give a worked example when it helps. ${ANSWER_SHAPE}`,
  max: `Use maximum reasoning effort. Work the problem through, test the conclusion and self-check for mistakes. Give the most complete, expert answer the question deserves: full reasoning, edge cases, trade-offs, complete runnable code when code is asked for, and a short summary at the end of a long answer. ${ANSWER_SHAPE}`,
};

// Computer is a desktop mode. Below this width the header switch hides it (the
// same breakpoint is used in styles/polish.css) and the app stays on Chat.
const COMPUTER_MIN_WIDTH = 1024;
// The viewport query for phones and tablets: everything narrower than a PC.
const COMPUTER_HIDDEN_MQ = `(max-width: ${COMPUTER_MIN_WIDTH - 1}px)`;

const MODES_LIST = [
  { id: "normal", name: "Normal Chat", icon: "Bot", desc: "General conversation and assistant" },
  { id: "web_search", name: "Web Search", icon: "Globe", desc: "Search the web — live results with sources" },
  { id: "deep_search", name: "DeepSearch", icon: "Brain", desc: "Multi-query research with citations" },
  { id: "analyst", name: "Data Analysis", icon: "Calculator", desc: "Deep data analysis and structured reports" },
  { id: "multi_ai", name: "Multi-AI", icon: "Zap", desc: "5 AI models + Web Search — best answer wins" },
  { id: "debugger", name: "Code", icon: "Terminal", desc: "Expert code analysis and debugging" },
  { id: "summarize", name: "Summarize", icon: "FileText", desc: "Docs and long text synthesis" },
];

const ModelIcon = ({ id, size = 16 }) => {
  switch(id) {
    case "fast_chat":
    case "multi_ai":     return <Zap size={size} />;
    case "vtu_academic": return <GraduationCap size={size} />;
    case "debugger":     return <Terminal size={size} />;
    case "creative":     return <Paintbrush size={size} />;
    case "analyst":      return <Calculator size={size} />;
    case "summarize":    return <FileText size={size} />;
    case "research":
    case "web_search":
    case "translator":   return <Globe size={size} />;
    case "deep_search":  return <Brain size={size} />;
    case "youtube":      return <Play size={size} />;
    case "interviewer":  return <Target size={size} />;
    case "astrology":    return <Star size={size} />;
    case "normal":
    case "vision":
    case "persona":      return <Bot size={size} />;
    default:             return <Bot size={size} />;
  }
};

// Keep MODES alias for any legacy references
const MODES = MODES_LIST.map(m => ({ id: m.id, name: m.name }));



const SYSTEM_PRESETS = [
  "You are a Socratic tutor. Guide with questions only.",
  "You are a senior software engineer. Be concise and precise.",
  "You are a creative writing coach. Be vivid and encouraging.",
  "You are a debate partner. Challenge every claim rigorously.",
  "You are an expert on Indian culture, history, and traditions.",
  "You are a startup advisor. Focus on actionable insights.",
  "You are a medical information assistant. Always recommend consulting a doctor.",
  "You are a math tutor. Show step-by-step working for all problems.",
];
const REACTIONS = ["ThumbsUp", "Heart", "Smile", "Frown", "Flame", "Brain"];

const ReactionIcon = ({ name, size = 14 }) => {
  const Icon = {
    ThumbsUp, Heart, Smile, Frown, Flame, Brain
  }[name] || ThumbsUp;
  return <Icon size={size} />;
};

function getDateGroup(id, t) {
  const ts = parseInt(id, 10);
  if (isNaN(ts)) return t.older;
  const d = (Date.now() - ts) / 86400000;
  if (d < 1) return t.today;
  if (d < 2) return t.yesterday;
  return t.older;
}

// ─── ICONS ────────────────────────────────────────────────────────────────────
const Ic = ({ d, size = 16, fill = "none", sw = 1.75 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
    {typeof d === "string" ? <path d={d} /> : d}
  </svg>
);
const SendIcon     = () => <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="11" fill="var(--ink)" stroke="none" /><path d="M12 16V8M8 12l4-4 4 4" stroke="var(--bg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const MicIcon      = () => <Ic size={17} d={<><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" /></>} />;
const WaveIcon     = () => <svg width={17} height={17} viewBox="0 0 24 24" fill="currentColor"><rect x="11" y="3" width="2" height="18" rx="1" /><rect x="7" y="8" width="2" height="8" rx="1" /><rect x="15" y="8" width="2" height="8" rx="1" /><rect x="3" y="10" width="2" height="4" rx="1" /><rect x="19" y="10" width="2" height="4" rx="1" /></svg>;
const StopIcon     = () => <Ic size={15} d={<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />} />;
const CopyIcon     = () => <Ic size={14} d={<><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>} />;
// "just now", "5 min ago", "Yesterday 4:10 PM": when a message was sent,
// under the user's bubble like Claude. Re-reads the clock every minute.
function messageTimeLabel(ts, now = Date.now()) {
  const t = typeof ts === "number" ? ts : Date.parse(ts || "");
  if (!t || Number.isNaN(t)) return "";
  const sec = Math.round((now - t) / 1000);
  if (sec < 60) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const date = new Date(t);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const today = new Date(now);
  const yesterday = new Date(now - 86400000);
  if (date.toDateString() === today.toDateString()) return time;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return `${date.toLocaleDateString([], { day: "numeric", month: "short", ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) })}, ${time}`;
}
function MessageTime({ ts, fallback }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(id); }, []);
  const label = messageTimeLabel(ts);
  // Older messages only kept the clock time as text ("11:56 PM").
  if (!label) return fallback ? <span className="user-msg-time">{fallback}</span> : null;
  const t = typeof ts === "number" ? ts : Date.parse(ts);
  return <time className="user-msg-time" dateTime={new Date(t).toISOString()} title={new Date(t).toLocaleString()}>{label}</time>;
}
const EditIcon     = () => <Ic size={14} d={<><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></>} />;
const SpeakIcon    = () => <Ic size={14} d={<><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" /></>} />;
const ReloadIcon   = () => <Ic size={14} d={<><path d="M21.5 2v6h-6" /><path d="M2.5 22v-6h6" /><path d="M2 11.5a10 10 0 0 1 18.8-4.3" /><path d="M22 12.5a10 10 0 0 1-18.8 4.3" /></>} />;
const TrashIcon    = () => <Ic size={13} d={<><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>} />;
const XIcon        = () => <Ic size={18} d={<><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></>} />;
const MenuIcon     = () => <Ic size={19} d={<><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="18" x2="21" y2="18" /></>} />;
const PlusIcon     = () => <Ic size={14} d={<><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>} />;
const SearchIcon   = () => <Ic size={14} d={<><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></>} />;
const CheckIcon    = () => <Ic size={13} d="M20 6L9 17L4 12" />;
const PinIcon      = () => <Ic size={13} d={<><path d="M12 2l2 6h4l-3.3 2.4 1.3 6L12 13l-4 3.4 1.3-6L6 8h4z" /></>} />;
const BotIcon      = () => <Ic size={14} d={<><rect x="3" y="11" width="18" height="10" rx="2" /><circle cx="12" cy="5" r="2" /><path d="M12 7v4" /></>} />;
const UserIcon     = () => <Ic size={14} d={<><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>} />;
const GlobeIcon    = () => <Ic size={14} d={<><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></>} />;
const KbdIcon      = () => <Ic size={14} d={<><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" /></>} />;
const SunIcon      = () => <Ic size={15} d={<><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></>} />;
const MoonIcon     = () => <Ic size={15} d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />;
const ShareIcon    = () => <Ic size={14} d={<><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></>} />;
const DlIcon       = () => <Ic size={14} d={<><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></>} />;
const SmileIcon    = () => <Ic size={14} d={<><circle cx="12" cy="12" r="10" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><line x1="9" y1="9" x2="9.01" y2="9" /><line x1="15" y1="9" x2="15.01" y2="9" /></>} />;
const BoldIcon     = () => <Ic size={13} d={<><path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" /><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" /></>} />;
const ItalicIcon   = () => <Ic size={13} d={<><line x1="19" y1="4" x2="10" y2="4" /><line x1="14" y1="20" x2="5" y2="20" /><line x1="15" y1="4" x2="9" y2="20" /></>} />;
const CodeIc2      = () => <Ic size={13} d={<><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></>} />;
const ChevDown     = () => <Ic size={12} d="M6 9l6 6 6-6" />;
const BookmarkIcon = () => <Ic size={14} d={<><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></>} />;
const BrainIcon    = () => <Ic size={14} d={<><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.46 2.5 2.5 0 0 1-1.07-4.56A3 3 0 0 1 3 12a3 3 0 0 1 2.22-2.9 2.5 2.5 0 0 1 .28-3.6A2.5 2.5 0 0 1 9.5 2z" /><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.46 2.5 2.5 0 0 0 1.07-4.56A3 3 0 0 0 21 12a3 3 0 0 0-2.22-2.9 2.5 2.5 0 0 0-.28-3.6A2.5 2.5 0 0 0 14.5 2z" /></>} />;
const ImageIcon    = () => <Ic size={14} d={<><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></>} />;
const SparkleIcon  = () => <Ic size={14} d={<><path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z" /><path d="M5 3l.6 1.8L7.4 5.4 5.6 6l-.6 1.8-.6-1.8L2.6 5.4l1.8-.6z" /><path d="M19 15l.6 1.8 1.8.6-1.8.6-.6 1.8-.6-1.8-1.8-.6 1.8-.6z" /></>} />;
const CalcIcon     = () => <Ic size={14} d={<><rect x="4" y="2" width="16" height="20" rx="2" /><line x1="8" y1="6" x2="16" y2="6" /><line x1="8" y1="10" x2="8" y2="10" /><line x1="12" y1="10" x2="12" y2="10" /><line x1="16" y1="10" x2="16" y2="10" /><line x1="8" y1="14" x2="8" y2="14" /><line x1="12" y1="14" x2="12" y2="14" /><line x1="16" y1="14" x2="16" y2="14" /><line x1="8" y1="18" x2="12" y2="18" /></>} />;
const TimerIcon    = () => <Ic size={14} d={<><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2" /><path d="M9 3h6" /><path d="M12 3v2" /></>} />;
const YTIcon       = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M21.8 8s-.2-1.4-.8-2c-.8-.8-1.6-.8-2-.9C16.3 5 12 5 12 5s-4.3 0-7 .1c-.4.1-1.2.1-2 .9-.6.6-.8 2-.8 2S2 9.6 2 11.2v1.5c0 1.6.2 3.2.2 3.2s.2 1.4.8 2c.8.8 1.8.8 2.2.8C6.6 19 12 19 12 19s4.3 0 7-.1c.4-.1 1.2-.1 2-.9.6-.6.8-2 .8-2s.2-1.6.2-3.2v-1.5C22 9.6 21.8 8 21.8 8z" />
    <polygon points="10,8 10,16 16,12" />
  </svg>
);
const WebSpinIcon  = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ animation: "spin 1s linear infinite" }}>
    <circle cx="12" cy="12" r="10" opacity={0.25} /><path d="M12 2a10 10 0 0 1 10 10" />
  </svg>
);
const ThumbsUpIcon = () => <Ic size={14} d={<><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z" /><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" /></>} />;
const ThumbsDnIcon = () => <Ic size={14} d={<><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3H10z" /><path d="M17 2h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17" /></>} />;

// ─── CODE BLOCK ───────────────────────────────────────────────────────────────
// ─── WRITING BLOCK DETECTION ──────────────────────────────────────────────────
function isWritingBlock(text) {
  if (!text || text.length < 200) return false;
  return (
    /^(subject:|dear\s|to whom|re:\s)/im.test(text) ||
    /\n(sincerely,?|regards,?|yours truly,?|best regards,?|thank you,?)\s*\n?$/im.test(text)
  );
}
function getWritingTitle(text) {
  const subj = text.match(/\*?\*?subject:\*?\*?\s*(.+)/i);
  if (subj) return subj[1].replace(/[*_]/g, '').trim();
  const re = text.match(/re:\s*(.+)/i);
  if (re) return re[1].replace(/[*_]/g, '').trim();
  const line = text.split('\n').find(l => l.trim().length > 3 && !/^(from:|to:|date:|cc:|dear)/i.test(l.trim()));
  return (line || 'Document').replace(/[*_#]/g, '').trim().slice(0, 60);
}

function WritingBlockCard({ content }) {
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing]   = useState(false);
  const [draft, setDraft]       = useState(content);
  const [copied, setCopied]     = useState(false);
  const title = getWritingTitle(content);
  const doCopy = () => { navigator.clipboard.writeText(draft); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  const doDownload = () => {
    const blob = new Blob([draft], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = title.slice(0, 40).replace(/\s+/g, '_').replace(/[^\w_]/g, '') + '.txt';
    a.click();
  };
  const doShare = () => navigator.share ? navigator.share({ title, text: draft }).catch(() => {}) : navigator.clipboard.writeText(draft);
  return (
    <div className="writing-block">
      <div className="writing-block-header">
        <div className="writing-block-title"><FileText size={14} /><span>{title}</span></div>
        <div className="writing-block-acts">
          {!editing && <button className="wb-btn" onClick={() => setEditing(true)} title="Edit" aria-label="Edit"><EditIcon /></button>}
          <button className="wb-btn" onClick={doCopy} title="Copy" aria-label="Copy">{copied ? <CheckIcon /> : <CopyIcon />}</button>
          <button className="wb-btn" onClick={doDownload} title="Download" aria-label="Download"><DlIcon /></button>
          <button className="wb-btn" onClick={doShare} title="Share" aria-label="Share"><ShareIcon /></button>
          <button className="wb-btn" onClick={() => setExpanded(v => !v)} title={expanded ? 'Collapse' : 'Expand'} aria-label={expanded ? 'Collapse' : 'Expand'}>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>
      {expanded && (editing ? (
        <div>
          <textarea
            className="writing-edit-textarea"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); setEditing(false); } if (e.key === 'Escape') { setDraft(content); setEditing(false); } }}
            autoFocus
          />
          <div className="writing-edit-footer">
            <button className="ai-edit-btn-save" onClick={() => setEditing(false)}>Save</button>
            <button className="ai-edit-btn-cancel" onClick={() => { setDraft(content); setEditing(false); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="writing-block-content claude-prose">
          <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}>{draft}</ReactMarkdown>
        </div>
      ))}
    </div>
  );
}

// ─── CODE BLOCK ───────────────────────────────────────────────────────────────
function CodeBlock({ match, codeString, copyLabel, onSaveArtifact, autoOpen = false }) {
  const [cp, setCp] = useState(false);
  const autoOpenedRef = useRef(false);
  const lang = match ? match[1] : 'text';
  useEffect(() => {
    if (!autoOpen || !onSaveArtifact || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    onSaveArtifact();
  }, [autoOpen, onSaveArtifact]);
  const copy = () => { navigator.clipboard.writeText(codeString); setCp(true); setTimeout(() => setCp(false), 2000); };
  const download = () => {
    const extMap = { javascript:'js', typescript:'ts', python:'py', java:'java', 'c++':'cpp', html:'html', css:'css', sql:'sql', text:'txt' };
    const ext = extMap[lang] ?? lang ?? 'txt';
    const blob = new Blob([codeString], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `code.${ext}`; a.click();
  };
  return (
    <div className="code-wrap">
      <div className="code-header">
        <span className="code-lang">{codeLangLabel(lang)}</span>
        <div className="code-actions">
          {onSaveArtifact && (
            <button className="code-copy-btn" onClick={onSaveArtifact} title="Open as artifact" aria-label="Open as artifact">
              <LayoutGrid size={13} /><span className="code-btn-label">Open</span>
            </button>
          )}
          <button className="code-copy-btn" onClick={download} title="Download file" aria-label="Download"><DlIcon /></button>
          <button className="code-copy-btn" onClick={copy} title="Copy code" aria-label="Copy code">
            {cp ? <><CheckIcon /><span className="code-btn-label">Copied</span></> : <><CopyIcon /><span className="code-btn-label">{copyLabel || "Copy"}</span></>}
          </button>
        </div>
      </div>
      <Suspense fallback={<pre className="code-loading">{codeString}</pre>}>
        <CodeHighlighter language={lang} className="code-body" followTheme
          customStyle={{ margin: 0, padding: "14px 16px 16px", background: "transparent", fontSize: "0.8rem", lineHeight: 1.65 }}>
          {codeString}
        </CodeHighlighter>
      </Suspense>
    </div>
  );
}

// ─── MESSAGE BODY (memoized) ──────────────────────────────────────────────────
// Rendering one assistant message is the single most expensive thing this app
// does: remark/rehype parse the whole message, KaTeX renders every math span and
// Prism re-tokenizes every code block. React re-runs the feed on every streamed
// token, so doing that work inline made the cost of a reply O(messages × length)
// per token — a long chat visibly stalls as the answer grows.
//
// Two things make the memo boundaries below actually hold:
//   1. The plugin arrays are module constants. Inline `[remarkGfm, remarkMath]`
//      allocates a fresh array each render, which alone defeats every memo.
//   2. The streaming updaters only replace the *last* message object, so every
//      earlier message keeps its identity and its subtree is skipped entirely.
// The result is O(length) per token for the one message still growing.
const REMARK_PLUGINS = [remarkGfm, remarkMath];
// For answers with sources: [n] becomes a source chip (CitationLink).
const REMARK_PLUGINS_CITED = [remarkGfm, remarkMath, remarkCitations];
// Without sources, stray [n] citations (copied from an earlier answer) go.
const REMARK_PLUGINS_UNCITED = [remarkGfm, remarkMath, remarkDropCitations];
const REHYPE_PLUGINS = [[rehypeKatex, KATEX_OPTIONS]];
// While a reply is live, newly arrived words fade in (see lib/streamReveal).
const REHYPE_PLUGINS_LIVE = [[rehypeKatex, KATEX_OPTIONS], rehypeStreamWords];

// When a code block opens in the artifact panel by itself, as Claude's do:
// only substantial, standalone work (a full program, a whole page or
// drawing), never a short snippet that reads best inline. Shorter blocks
// keep their Open button. Only one block per reply opens by itself.
const ARTIFACT_AUTO_OPEN_LINES = 20;
const opensAsArtifact = (code, lang) => {
  const text = String(code || "");
  if (text.split("\n").length >= ARTIFACT_AUTO_OPEN_LINES) return true;
  const kind = String(lang || "").toLowerCase();
  return (kind === "html" && /<html[\s>]|<!doctype html/i.test(text)) || (kind === "svg" && /<svg[\s>]/i.test(text) && text.length > 400);
};

// The artifact's name: "Python code", "Web page", "Drawing".
const artifactTitleFor = (lang) => {
  const kind = String(lang || "").toLowerCase();
  if (kind === "html") return "Web page";
  if (kind === "svg") return "Drawing";
  return `${codeLangLabel(lang)} code`;
};

// A substantial piece of code in a reply, as Claude shows an artifact: a
// card in the chat (name, language, length) that opens the code in the
// panel beside it, instead of the whole program a second time in the chat.
function ArtifactCard({ codeString, lang, onOpen, autoOpen = false }) {
  const [copied, setCopied] = useState(false);
  const openTail = useContext(OpenBlockContext);
  const writing = isStillStreaming(openTail, codeString);
  const openedRef = useRef(false);
  useEffect(() => {
    if (!autoOpen || writing || openedRef.current) return;
    openedRef.current = true;
    // On a phone the panel covers the whole screen and hides the reply, so
    // there the card waits for a tap, as in Claude's phone app.
    if (window.matchMedia?.("(max-width: 760px)").matches) return;
    onOpen();
  }, [autoOpen, writing, onOpen]);
  const lines = codeString.split("\n").length;
  const name = writing ? artifactTitleFor(lang) : nameFromCode(codeString, lang);
  const copy = (e) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(codeString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const download = (e) => {
    e.stopPropagation();
    const ext = { javascript: "js", typescript: "ts", python: "py", "c++": "cpp", cpp: "cpp", text: "txt", markdown: "md", bash: "sh", shell: "sh" }[String(lang).toLowerCase()] || lang || "txt";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([codeString], { type: "text/plain" }));
    a.download = `${name.toLowerCase().replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "artifact"}.${ext}`;
    a.click();
  };
  return (
    <div className={`vai-artifact-card${writing ? " is-writing" : ""}`} role="button" tabIndex={0}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      aria-label={`Open ${name} in the side panel`}>
      <span className="vai-artifact-icon" aria-hidden="true">{lang === "html" || lang === "svg" ? <LayoutGrid size={18} /> : <FileText size={18} />}</span>
      <span className="vai-artifact-text">
        <span className="vai-artifact-title">{name}</span>
        <span className="vai-artifact-meta">{writing ? `Writing… ${lines} lines` : `${codeLangLabel(lang)} · ${lines} lines · Click to open`}</span>
      </span>
      {!writing && (
        <span className="vai-artifact-actions">
          <button type="button" className="code-copy-btn" onClick={copy} title="Copy code" aria-label="Copy code">{copied ? <CheckIcon /> : <CopyIcon />}</button>
          <button type="button" className="code-copy-btn" onClick={download} title="Download file" aria-label="Download"><DlIcon /></button>
        </span>
      )}
    </div>
  );
}

// Markdown with the full code-block treatment (artifact button, download, copy).
const RichMarkdown = React.memo(function RichMarkdown({ content, autoOpen, onSaveArtifact, isStreaming }) {
  // The one block of this reply that may open the panel by itself.
  const autoOpenClaimed = useRef(null);
  // The diagram still being streamed, shared through context so the code
  // renderer below stays stable (re-creating it every token would remount
  // every code block and diagram in the reply).
  const openBlock = useMemo(() => (isStreaming ? openFenceTail(content) : null), [content, isStreaming]);
  const sources = useContext(CitationContext);
  const components = useMemo(() => ({
    a: CitationLink,
    // A picture the reply links to is shown, not listed as a link (lib/inlineImages.js).
    img: MarkdownImage,
    td: TableCell,
    // The code renderer below draws its own card; markdown's <pre> around it
    // only added a second, mismatched box behind that card.
    pre: ({ children }) => <>{children}</>,
    code({ node, inline, className, children }) {
      const codeString = String(children).replace(/\n$/, "");
      const fenced = /language-(\w+)/.exec(className || "");
      // react-markdown 10 no longer passes `inline`. A fenced block's text ends
      // in a newline and inline code never contains one, so a block without a
      // language ("```" output, logs) still gets the code card, as "text".
      const isBlock = inline === false || Boolean(fenced) || String(children).includes("\n");
      if (!isBlock) return <code className={className}>{children}</code>;
      const langMatch = fenced || [null, "text"];
      // The code tool's call (the server runs it and the model answers again
      // with the result): never shown as part of the answer.
      if (/^run_code/i.test(langMatch[1])) return null;
      // Diagrams, charts, widgets and maps are drawn instead of shown as code.
      const visual = renderVisualBlock({ lang: langMatch[1], meta: node?.data?.meta, code: codeString, fallback: <CodeBlock match={langMatch} codeString={codeString} /> });
      if (visual) return visual;
      const isArtifactWorthy = onSaveArtifact && codeString.split("\n").length >= 4;
      // Claimed by its code, so a re-render picks the same block again.
      if (autoOpen && isArtifactWorthy && autoOpenClaimed.current === null && opensAsArtifact(codeString, langMatch[1])) {
        autoOpenClaimed.current = codeString;
      }
      const opensItself = Boolean(autoOpen && isArtifactWorthy && autoOpenClaimed.current === codeString);
      if (onSaveArtifact && opensAsArtifact(codeString, langMatch[1])) {
        return (
          <ArtifactCard
            codeString={codeString}
            lang={langMatch[1]}
            autoOpen={opensItself}
            onOpen={() => onSaveArtifact(codeString, langMatch[1])}
          />
        );
      }
      return (
        <CodeBlock
          match={langMatch}
          codeString={codeString}
          autoOpen={opensItself}
          onSaveArtifact={isArtifactWorthy ? () => onSaveArtifact(codeString, langMatch[1]) : null}
        />
      );
    },
  }), [autoOpen, onSaveArtifact]);
  return (
    <div className={`vai-stream-body${isStreaming ? " is-live" : ""}`}>
      <ReplyLiveContext.Provider value={Boolean(isStreaming)}>
        <OpenBlockContext.Provider value={openBlock}>
          <ReactMarkdown remarkPlugins={sources?.length ? REMARK_PLUGINS_CITED : REMARK_PLUGINS_UNCITED} rehypePlugins={isStreaming ? REHYPE_PLUGINS_LIVE : REHYPE_PLUGINS} components={components}>
            {normalizeMathDelimiters(plainSpaces(content))}
          </ReactMarkdown>
        </OpenBlockContext.Provider>
      </ReplyLiveContext.Provider>
    </div>
  );
});

// Plain markdown — used where code blocks need no artifact affordances.
const PLAIN_COMPONENTS = {
  a: CitationLink,
  img: MarkdownImage,
  td: TableCell,
  // Visual blocks are drawn here too; everything else is react-markdown's own code.
  code({ node, className, children }) {
    const lang = /language-(\w+)/.exec(className || "");
    const text = String(children);
    if (!lang && !text.includes("\n")) return <code className={className}>{children}</code>;
    const codeString = text.replace(/\n$/, "");
    const plain = <code className={className}>{children}</code>;
    return renderVisualBlock({ lang: lang ? lang[1] : "text", meta: node?.data?.meta, code: codeString, fallback: <pre>{plain}</pre> }) || plain;
  },
};
const PlainMarkdown = React.memo(function PlainMarkdown({ content }) {
  return (
    <ReactMarkdown remarkPlugins={REMARK_PLUGINS} rehypePlugins={REHYPE_PLUGINS} components={PLAIN_COMPONENTS}>{normalizeMathDelimiters(plainSpaces(content))}</ReactMarkdown>
  );
});

// Markdown that still gets syntax-highlighted code blocks, minus the artifact
// button — the per-model cards in a multi-AI answer.
const HighlightedMarkdown = React.memo(function HighlightedMarkdown({ content }) {
  const components = useMemo(() => ({
    td: TableCell,
    code({ node, inline, className, children }) {
      const codeString = String(children).replace(/\n$/, "");
      const langMatch = /language-(\w+)/.exec(className || "") || (String(children).includes("\n") ? [null, "text"] : null);
      if (inline || !langMatch) return <code className={className}>{children}</code>;
      const visual = renderVisualBlock({ lang: langMatch[1], meta: node?.data?.meta, code: codeString, fallback: <CodeBlock match={langMatch} codeString={codeString} /> });
      if (visual) return visual;
      return <CodeBlock match={langMatch} codeString={codeString} />;
    },
  }), []);
  return (
    <ReactMarkdown remarkPlugins={REMARK_PLUGINS} rehypePlugins={REHYPE_PLUGINS} components={components}>
      {normalizeMathDelimiters(plainSpaces(content))}
    </ReactMarkdown>
  );
});

// The whole "which renderer does this answer need?" decision, behind one memo
// boundary. The structured/writing-block probes are regex scans of the entire
// message, so they are part of what must not re-run per token per message.
// `sources` are the answer's numbered sources; its [n] citations become chips.
const AssistantBody = React.memo(function AssistantBody({ content: received, autoOpen, onSaveArtifact, isStreaming: streaming, sources = null }) {
  // Paced reveal: text appears at a steady rate, whole words at a time, and
  // the reply counts as streaming until the visible text has caught up.
  const { text: revealed, live: isStreaming } = useSmoothStream(received, streaming);
  // "…September.```chartjs" — a fence glued to prose printed the chart as text.
  const content = useMemo(() => normalizeFences(revealed), [revealed]);
  let body;
  if (hasStructuredContent(content)) body = <StructuredResponseRenderer response={content} />;
  else if (isWritingBlock(content)) body = <WritingBlockCard content={content} />;
  else body = <RichMarkdown content={content} autoOpen={autoOpen} onSaveArtifact={onSaveArtifact} isStreaming={isStreaming} />;
  return <CitationContext.Provider value={sources?.length ? sources : null}>{body}</CitationContext.Provider>;
});

// A multi-AI consensus/model answer: structured when the model emitted a
// structured block, markdown otherwise.
const MultiAiBody = React.memo(function MultiAiBody({ content: raw, highlight }) {
  const content = normalizeFences(raw);
  if (hasStructuredContent(content)) return <StructuredResponseRenderer response={content} />;
  return highlight ? <HighlightedMarkdown content={content} /> : <PlainMarkdown content={content} />;
});


// Shown while a lazily-loaded screen's chunk is on the wire. Deliberately quiet:
// these chunks are small and usually cached, so a spinner would flash more often
// than it would inform.
function ScreenLoader() {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 40, color: "var(--ink-3)", fontSize: 13 }}>
      Loading…
    </div>
  );
}

function TypingIndicator({ text = "" }) {
  return (
    <div className="typing-wrap">
      <div className="typing"><span /><span /><span /></div>
      {text && <span className="typing-label">{text}</span>}
    </div>
  );
}

function FollowUpChips({ suggestions, loading, onSelect }) {
  if (loading) return (
    <div className="followup-row">{[1, 2, 3].map(i => <div key={i} className="followup-chip skeleton" />)}</div>
  );
  if (!suggestions?.length) return null;
  return (
    <div className="followup-row">
      {suggestions.map((s, i) => (
        <button key={i} className="followup-chip" onClick={() => onSelect(s)} style={{ "--d": `${i * 0.08}s` }}>
          <SparkleIcon /> {s}
        </button>
      ))}
    </div>
  );
}

function Toast({ toasts }) {
  return (
    <div className="toast-container">
      {toasts.map(t => (
        <div key={t.id} className={`toast toast-${t.type || "info"}`}>{t.message}</div>
      ))}
    </div>
  );
}

const NOTIF_KEY = "vetroai_notifications";
const loadNotifPrefs = () => {
  try { return { desktop: false, sound: false, ...JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}") }; }
  catch { return { desktop: false, sound: false }; }
};

function ProfileModal({ onClose, t, langCode, setLangCode, theme, setTheme, userInfo, onProfileSaved, sessionCount = 0, memoryCount = 0, onClearAllSessions, onExportData, onLogout, initialTab = "profile", api }) {
  const PKEY = "vetroai_profile";
  const init = (() => { try { return JSON.parse(localStorage.getItem(PKEY) || "{}") || {}; } catch { return {}; } })();
  const [tab, setTab]     = useState(initialTab);
  // The tab row scrolls sideways on phones: fade whichever edge has more
  // tabs past it, and keep the selected tab in view.
  const tabsRef = useRef(null);
  const [tabEdges, setTabEdges] = useState({ left: false, right: false });
  const updateTabEdges = () => {
    const el = tabsRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setTabEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };
  useEffect(() => {
    tabsRef.current?.querySelector(".mtab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    updateTabEdges();
  }, [tab]);
  const [locationAlways, setLocationAlways] = useState(locationAlwaysAllowed);
  const [name, setName]   = useState(userInfo?.name || init.name || "");
  const [ok, setOk]       = useState(false);
  const [notifPrefs, setNotifPrefs] = useState(loadNotifPrefs);
  const save = () => {
    const data = { name };
    localStorage.setItem(PKEY, JSON.stringify(data));
    onProfileSaved?.(data);
    setOk(true);
    setTimeout(() => setOk(false), 2000);
  };

  const updateNotifPrefs = (patch) => {
    setNotifPrefs(prev => {
      const next = { ...prev, ...patch };
      localStorage.setItem(NOTIF_KEY, JSON.stringify(next));
      return next;
    });
  };

  const toggleDesktopNotif = async () => {
    if (!notifPrefs.desktop) {
      if (typeof Notification === "undefined") return;
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") return;
    }
    updateNotifPrefs({ desktop: !notifPrefs.desktop });
  };

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-topbar">
          <div className={`modal-tabs${tabEdges.left ? " fade-left" : ""}${tabEdges.right ? " fade-right" : ""}`} ref={tabsRef} onScroll={updateTabEdges}>
            <button className={`mtab${tab === "profile" ? " active" : ""}`} onClick={() => setTab("profile")}><UserIcon />{t.profile}</button>
            <button className={`mtab${tab === "usage" ? " active" : ""}`} onClick={() => setTab("usage")}><Gauge size={14} />Usage</button>
            <button className={`mtab${tab === "notifications" ? " active" : ""}`} onClick={() => setTab("notifications")}><Bell size={14} />Notifications</button>
            <button className={`mtab${tab === "data" ? " active" : ""}`} onClick={() => setTab("data")}><Shield size={14} />Data</button>
            <button className={`mtab${tab === "language" ? " active" : ""}`} onClick={() => setTab("language")}><GlobeIcon />{t.lang}</button>
            <button className={`mtab${tab === "shortcuts" ? " active" : ""}`} onClick={() => setTab("shortcuts")}><KbdIcon />{t.shortcuts}</button>
          </div>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><XIcon /></button>
        </div>
        {tab === "usage" && <UsagePanel api={api} />}
        {tab === "profile" && (
          <div className="modal-body">
            <div className="profile-card">
              <UserAvatar user={{ ...userInfo, name: name || userInfo?.name }} size={64} />
              <div className="profile-card-text">
                <strong>{name || userInfo?.name || "Your account"}</strong>
                {userInfo?.email && <span>{userInfo.email}</span>}
                <em className="profile-plan">{userInfo?.plan === "team" ? "Team plan" : userInfo?.plan === "pro" ? "Pro plan" : "Free plan"}</em>
              </div>
            </div>
            <div className="field-group">
              <label className="field-label">{t.displayName}</label>
              <input className="field-input" placeholder={t.nameHolder} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && save()} />
            </div>
            <div className="field-group">
              <label className="field-label">Appearance</label>
              <button className="theme-row-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                {theme === "dark" ? <SunIcon /> : <MoonIcon />} Switch to {theme === "dark" ? "light" : "dark"} mode
              </button>
            </div>
            {userInfo?.email && (
              <div className="field-group">
                <label className="field-label">Account</label>
                <div className="cust-toggle-row">
                  <div>
                    <div className="cust-toggle-label">Signed in as {userInfo.email}</div>
                    <div className="cust-toggle-desc">Sign out of VetroAI on this device.</div>
                  </div>
                  <button className="btn-ghost" onClick={onLogout}><LogOut size={14} /> Sign out</button>
                </div>
              </div>
            )}
            <div className="modal-footer">
              <button className="btn-ghost" onClick={onClose}>{t.cancel}</button>
              <button className={`btn-primary${ok ? " ok" : ""}`} onClick={save}>{ok ? <><CheckIcon />{t.saved}</> : t.save}</button>
            </div>
          </div>
        )}
        {tab === "notifications" && (
          <div className="modal-body">
            <div className="cust-section">
              <div className="cust-section-title">Notifications</div>
              <p className="cust-section-desc">Get notified when a response finishes while this tab isn't focused.</p>
            </div>
            <div className="field-group">
              <div className="cust-toggle-row">
                <div>
                  <div className="cust-toggle-label"><Bell size={14} style={{ marginRight: 6, verticalAlign: -2 }} />Desktop notifications</div>
                  <div className="cust-toggle-desc">Show a system notification when a reply is ready.</div>
                </div>
                <button className={`cust-toggle ${notifPrefs.desktop ? "cust-toggle-on" : ""}`} onClick={toggleDesktopNotif}>
                  <div className="cust-toggle-thumb" />
                </button>
              </div>
            </div>
            <div className="field-group">
              <div className="cust-toggle-row">
                <div>
                  <div className="cust-toggle-label"><Volume2 size={14} style={{ marginRight: 6, verticalAlign: -2 }} />Sound</div>
                  <div className="cust-toggle-desc">Play a short chime when a reply is ready.</div>
                </div>
                <button className={`cust-toggle ${notifPrefs.sound ? "cust-toggle-on" : ""}`} onClick={() => updateNotifPrefs({ sound: !notifPrefs.sound })}>
                  <div className="cust-toggle-thumb" />
                </button>
              </div>
            </div>
          </div>
        )}
        {tab === "data" && (
          <div className="modal-body">
            <div className="cust-section">
              <div className="cust-section-title">Data Controls</div>
              <p className="cust-section-desc">{sessionCount} conversation{sessionCount === 1 ? "" : "s"} and {memoryCount} memor{memoryCount === 1 ? "y" : "ies"} stored on this account.</p>
            </div>
            <div className="field-group">
              <label className="field-label">Location</label>
              <div className="cust-toggle-row">
                <div>
                  <div className="cust-toggle-label"><Navigation size={14} style={{ marginRight: 6, verticalAlign: -2 }} />Always allow location</div>
                  <div className="cust-toggle-desc">Use your precise location for “near me” questions without asking each time. Off: VetroAI asks first.</div>
                </div>
                <button
                  className={`cust-toggle ${locationAlways ? "cust-toggle-on" : ""}`}
                  role="switch"
                  aria-checked={locationAlways}
                  aria-label="Always allow location"
                  onClick={() => { const next = !locationAlways; setLocationAlwaysAllowed(next); setLocationAlways(next); }}
                >
                  <div className="cust-toggle-thumb" />
                </button>
              </div>
            </div>
            <div className="field-group">
              <label className="field-label">Export your data</label>
              <button className="theme-row-btn" onClick={onExportData}><Download size={14} /> Download as JSON</button>
            </div>
            <div className="field-group">
              <label className="field-label">Clear conversations</label>
              <button className="theme-row-btn" style={{ color: "var(--danger)" }} onClick={onClearAllSessions} disabled={sessionCount === 0}>
                <Trash2 size={14} /> Delete all conversations
              </button>
            </div>
          </div>
        )}
        {tab === "language" && (
          <div className="modal-body">
            <div className="lang-grid">
              {Object.entries(LANGS).map(([code, lang]) => (
                <button key={code} className={`lang-opt${langCode === code ? " sel" : ""}`}
                  onClick={() => { setLangCode(code); localStorage.setItem("vetroai_lang", code); }}>
                  <span className="lang-flag">{lang.flag}</span>
                  <span className="lang-name">{lang.name}</span>
                  {langCode === code && <CheckIcon />}
                </button>
              ))}
            </div>
          </div>
        )}
        {tab === "shortcuts" && (
          <div className="modal-body">
            {t.scList.map((sc, i) => (
              <div key={i} className="sc-row">
                <div className="sc-keys">
                  {sc.keys.map((k, j) => (
                    <React.Fragment key={j}>
                      <kbd className="kbd">{k}</kbd>
                      {j < sc.keys.length - 1 && <span className="sc-plus">+</span>}
                    </React.Fragment>
                  ))}
                </div>
                <span className="sc-desc">{sc.desc}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const CUSTOMIZE_DEFAULTS = {
  userName: "",
  profession: "",
  aboutMe: "",
  responseTone: "balanced",
  responseLength: "medium",
  responseFormat: "auto",
  codeStyle: "commented",
  enableMemory: true,
  customInstructions: "",
};

const TONE_OPTIONS = [
  { value: "professional", label: "Professional", icon: "💼" },
  { value: "friendly", label: "Friendly", icon: "😊" },
  { value: "balanced", label: "Balanced", icon: "⚖️" },
  { value: "concise", label: "Concise", icon: "🎯" },
  { value: "detailed", label: "Detailed", icon: "📚" },
];

const LENGTH_OPTIONS = [
  { value: "short", label: "Short", desc: "Brief, to the point" },
  { value: "medium", label: "Medium", desc: "Good balance" },
  { value: "long", label: "Long", desc: "Thorough & detailed" },
];

const FORMAT_OPTIONS = [
  { value: "auto", label: "Auto", desc: "AI decides best format" },
  { value: "markdown", label: "Markdown", desc: "Headers, lists, bold" },
  { value: "plain", label: "Plain text", desc: "No formatting" },
  { value: "structured", label: "Structured", desc: "Tables & sections" },
];

const CODE_STYLE_OPTIONS = [
  { value: "commented", label: "Commented", desc: "With explanations" },
  { value: "minimal", label: "Minimal", desc: "Code only, no fluff" },
  { value: "verbose", label: "Verbose", desc: "Step-by-step breakdown" },
];

function buildSystemPromptFromCustomize(cfg) {
  const parts = [];
  if (cfg.userName) parts.push(`The user's name is ${cfg.userName}.`);
  if (cfg.profession) parts.push(`They are a ${cfg.profession}.`);
  if (cfg.aboutMe) parts.push(`About them: ${cfg.aboutMe}`);

  const toneMap = { professional: "Use a professional, formal tone.", friendly: "Be warm, friendly, and approachable.", balanced: "", concise: "Be extremely concise — no filler.", detailed: "Be thorough and provide detailed explanations." };
  if (toneMap[cfg.responseTone]) parts.push(toneMap[cfg.responseTone]);

  const lengthMap = { short: "Keep responses short (2-3 sentences when possible).", medium: "", long: "Provide comprehensive, thorough responses." };
  if (lengthMap[cfg.responseLength]) parts.push(lengthMap[cfg.responseLength]);

  const fmtMap = { auto: "", markdown: "Format responses using markdown (headers, bold, lists).", plain: "Use plain text only, no markdown formatting.", structured: "Use structured formatting with tables, sections, and clear organization." };
  if (fmtMap[cfg.responseFormat]) parts.push(fmtMap[cfg.responseFormat]);

  const codeMap = { commented: "When writing code, include helpful comments.", minimal: "When writing code, be minimal — just the code, no extra comments.", verbose: "When writing code, explain each step in detail." };
  if (codeMap[cfg.codeStyle]) parts.push(codeMap[cfg.codeStyle]);

  if (cfg.customInstructions) parts.push(cfg.customInstructions);

  return parts.filter(Boolean).join(" ");
}

function SysPromptModal({ onClose, t, value, setValue, memories = [], onAddMemory, onDeleteMemory, onClearMemories }) {
  const [newMemory, setNewMemory] = useState("");
  const [tab, setTab] = useState("personal");
  const [cfg, setCfg] = useState(() => {
    try {
      const saved = localStorage.getItem("vetroai_customize");
      return saved ? { ...CUSTOMIZE_DEFAULTS, ...JSON.parse(saved) } : { ...CUSTOMIZE_DEFAULTS, customInstructions: value };
    } catch { return { ...CUSTOMIZE_DEFAULTS, customInstructions: value }; }
  });

  const update = (key, val) => setCfg(prev => ({ ...prev, [key]: val }));

  const handleSave = () => {
    localStorage.setItem("vetroai_customize", JSON.stringify(cfg));
    setValue(buildSystemPromptFromCustomize(cfg));
    onClose();
  };

  const handleReset = () => {
    setCfg({ ...CUSTOMIZE_DEFAULTS });
    localStorage.removeItem("vetroai_customize");
    setValue("");
    onClose();
  };

  const tabs = [
    { id: "personal", label: "About You", icon: <User size={15} /> },
    { id: "response", label: "Response Style", icon: <Palette size={15} /> },
    { id: "memory", label: t.memories || "Memory", icon: <Brain size={15} /> },
    { id: "advanced", label: "Advanced", icon: <SlidersHorizontal size={15} /> },
  ];

  const submitMemory = () => {
    const text = newMemory.trim();
    if (!text) return;
    onAddMemory?.(text);
    setNewMemory("");
  };

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal cust-modal">
        <div className="modal-topbar">
          <h3 className="modal-title"><SlidersHorizontal size={18} />Customize VetroAI</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><XIcon /></button>
        </div>

        <div className="cust-tabs">
          {tabs.map(tb => (
            <button key={tb.id} className={`cust-tab ${tab === tb.id ? "cust-tab-active" : ""}`} onClick={() => setTab(tb.id)}>
              {tb.icon}<span>{tb.label}</span>
            </button>
          ))}
        </div>

        <div className="modal-body cust-body">
          {tab === "personal" && (
            <>
              <div className="cust-section">
                <div className="cust-section-title">Personal Information</div>
                <p className="cust-section-desc">Help VetroAI personalize responses for you</p>
              </div>
              <div className="field-group">
                <label className="field-label">Your Name</label>
                <input className="cust-input" placeholder="e.g. Vetri" value={cfg.userName} onChange={e => update("userName", e.target.value)} />
              </div>
              <div className="field-group">
                <label className="field-label">What do you do?</label>
                <input className="cust-input" placeholder="e.g. Software Engineer, Student, Designer" value={cfg.profession} onChange={e => update("profession", e.target.value)} />
              </div>
              <div className="field-group">
                <label className="field-label">About You <span className="cust-optional">(optional)</span></label>
                <textarea className="cust-textarea" placeholder="What should VetroAI know about you? Your interests, goals, what kind of help you usually need…" value={cfg.aboutMe} onChange={e => update("aboutMe", e.target.value)} />
              </div>
              <div className="field-group">
                <label className="field-label">Custom Instructions</label>
                <textarea className="cust-textarea" placeholder="Any specific instructions for how VetroAI should respond…" value={cfg.customInstructions} onChange={e => update("customInstructions", e.target.value)} />
                <div className="cust-presets">
                  {SYSTEM_PRESETS.map((p, i) => (
                    <button key={i} className={`cust-preset-chip${cfg.customInstructions === p ? " cust-chip-active" : ""}`} onClick={() => update("customInstructions", p)}>{p}</button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === "response" && (
            <>
              <div className="cust-section">
                <div className="cust-section-title">Response Style</div>
                <p className="cust-section-desc">Control how VetroAI communicates with you</p>
              </div>
              <div className="field-group">
                <label className="field-label">Tone</label>
                <div className="cust-option-grid">
                  {TONE_OPTIONS.map(opt => (
                    <button key={opt.value} className={`cust-option-card${cfg.responseTone === opt.value ? " cust-option-active" : ""}`} onClick={() => update("responseTone", opt.value)}>
                      <span className="cust-option-icon">{opt.icon}</span>
                      <span className="cust-option-label">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="field-group">
                <label className="field-label">Response Length</label>
                <div className="cust-length-row">
                  {LENGTH_OPTIONS.map(opt => (
                    <button key={opt.value} className={`cust-length-btn${cfg.responseLength === opt.value ? " cust-length-active" : ""}`} onClick={() => update("responseLength", opt.value)}>
                      <span className="cust-length-label">{opt.label}</span>
                      <span className="cust-length-desc">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="field-group">
                <label className="field-label">Format</label>
                <div className="cust-length-row">
                  {FORMAT_OPTIONS.map(opt => (
                    <button key={opt.value} className={`cust-length-btn${cfg.responseFormat === opt.value ? " cust-length-active" : ""}`} onClick={() => update("responseFormat", opt.value)}>
                      <span className="cust-length-label">{opt.label}</span>
                      <span className="cust-length-desc">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === "memory" && (
            <>
              <div className="cust-section">
                <div className="cust-section-title">{t.memories || "Memory"}</div>
                <p className="cust-section-desc">
                  Facts VetroAI carries between conversations. Say “Remember my name is …”
                  in any chat, or add one here.
                </p>
              </div>

              <div className="field-group">
                <label className="field-label">Add a memory</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    className="field-input"
                    style={{ flex: 1 }}
                    placeholder="e.g. I'm preparing for GATE 2027"
                    value={newMemory}
                    maxLength={MAX_MEMORY_LENGTH}
                    onChange={(e) => setNewMemory(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitMemory(); } }}
                  />
                  <button className="btn-primary" onClick={submitMemory} disabled={!newMemory.trim()}>
                    <Plus size={15} />
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">
                  Remembered ({memories.length}{memories.length >= MAX_MEMORIES ? ` / ${MAX_MEMORIES}` : ""})
                </label>
                {memories.length === 0 ? (
                  <p className="cust-section-desc" style={{ margin: 0 }}>
                    Nothing remembered yet.
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                    {[...memories].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: "flex", alignItems: "flex-start", gap: 10,
                          padding: "9px 12px", borderRadius: 10,
                          background: "var(--surface-2, rgba(127,127,127,.09))",
                        }}
                      >
                        <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.45, wordBreak: "break-word" }}>
                          {m.text}
                        </span>
                        <button
                          className="modal-x"
                          title="Forget this"
                          aria-label={`Forget: ${m.text}`}
                          style={{ flexShrink: 0 }}
                          onClick={() => onDeleteMemory?.(m.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {memories.length > 0 && (
                <div className="field-group">
                  <button className="btn-ghost" onClick={onClearMemories}>
                    {t.clearMemory || "Clear memory"}
                  </button>
                </div>
              )}
            </>
          )}

          {tab === "advanced" && (
            <>
              <div className="cust-section">
                <div className="cust-section-title">Advanced Settings</div>
                <p className="cust-section-desc">Fine-tune AI behavior for specific use cases</p>
              </div>
              <div className="field-group">
                <label className="field-label">Code Style</label>
                <div className="cust-length-row">
                  {CODE_STYLE_OPTIONS.map(opt => (
                    <button key={opt.value} className={`cust-length-btn${cfg.codeStyle === opt.value ? " cust-length-active" : ""}`} onClick={() => update("codeStyle", opt.value)}>
                      <span className="cust-length-label">{opt.label}</span>
                      <span className="cust-length-desc">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="field-group">
                <div className="cust-toggle-row">
                  <div>
                    <div className="cust-toggle-label">Memory</div>
                    <div className="cust-toggle-desc">
                      Send remembered facts to the AI. Turning this off keeps them stored
                      but leaves them out of the conversation.
                    </div>
                  </div>
                  <button className={`cust-toggle ${cfg.enableMemory ? "cust-toggle-on" : ""}`} onClick={() => update("enableMemory", !cfg.enableMemory)}>
                    <div className="cust-toggle-thumb" />
                  </button>
                </div>
              </div>
              <div className="cust-preview">
                <div className="cust-preview-title">Preview of instructions sent to AI</div>
                <div className="cust-preview-text">{buildSystemPromptFromCustomize(cfg) || "No custom instructions set."}</div>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer cust-footer">
          <button className="btn-ghost" onClick={handleReset}>Reset All</button>
          <button className="btn-primary" onClick={handleSave}>Save Preferences</button>
        </div>
      </div>
    </div>
  );
}

// Recents titled with encoded share-link text (from opening a link before
// links were read properly) get a title from their first readable message,
// or "Shared chat".
function cleanSessionTitles(list) {
  if (!Array.isArray(list)) return list;
  return list.map((s) => {
    if (!s || !looksEncoded(s.title)) return s;
    const first = (s.messages || []).map((m) => String(m?.content || "")).find((c) => c.trim() && !looksEncoded(c.slice(0, 40)));
    const words = first ? first.replace(/[#*_`>|]/g, " ").trim().split(/\s+/) : [];
    return { ...s, title: words.length ? words.slice(0, 4).join(" ") + (words.length > 4 ? "…" : "") : "Shared chat" };
  });
}

function ShareModal({ onClose, t, messages }) {
  // Private unless they choose to make a link.
  const [selectedOption, setSelectedOption] = useState("private");
  const [step, setStep] = useState(1);
  const [cp, setCp] = useState(false);

  // The whole conversation, compressed, after "#share=" (lib/shareLink.js):
  // the old link cut each message at 500 characters and the chat at 20.
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    shareUrl(messages, { origin: window.location.origin, path: window.location.pathname })
      .then((link) => { if (live) setUrl(link); })
      .catch(() => {});
    return () => { live = false; };
  }, [messages]);

  const copy = () => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCp(true);
    setTimeout(() => setCp(false), 2500);
  };

  const handleActionClick = () => {
    if (selectedOption === "private") {
      onClose();
    } else {
      setStep(2);
    }
  };

  const exportFn = (type) => {
    let content, mime, ext;
    if (type === "txt") { content = messages.map(m => `[${m.role.toUpperCase()}]\n${m.content}`).join("\n\n---\n\n"); mime = "text/plain"; ext = "txt"; }
    else if (type === "md") { content = messages.map(m => `## ${m.role === "user" ? "👤 You" : "🤖 VetroAI"}\n\n${m.content}`).join("\n\n---\n\n"); mime = "text/markdown"; ext = "md"; }
    else if (type === "json") { content = JSON.stringify(messages, null, 2); mime = "application/json"; ext = "json"; }
    else {
      const rows = messages.map(m => `<div class="msg ${m.role}"><strong>${m.role === "user" ? "You" : "VetroAI"}:</strong><p>${m.content.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p></div>`).join("");
      content = `<!DOCTYPE html><html><head><title>VetroAI Chat</title><style>body{font-family:system-ui;max-width:700px;margin:auto;padding:40px;background:#faf9f7}.msg{padding:16px;margin:12px 0;border-radius:12px}.user{background:#f0ede8;text-align:right}.assistant{background:#fff;border:1px solid #eee}strong{font-size:.8rem;opacity:.5;display:block;margin-bottom:4px}</style></head><body><h2>VetroAI Chat Export</h2>${rows}</body></html>`;
      mime = "text/html"; ext = "html";
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = `vetroai-chat-${makeExportStamp()}.${ext}`;
    a.click();
  };

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="claude-modal share-modal">
        <button className="claude-modal-x" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>

        {step === 1 ? (
          <>
            <h2 className="claude-modal-title">Share chat</h2>
            <p className="claude-modal-subtitle">Only messages up to this point will be shared.</p>

            <div className="claude-share-options-card">
              <div
                className={`claude-share-option-row${selectedOption === "private" ? " active" : ""}`}
                onClick={() => setSelectedOption("private")}
              >
                <span className="option-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
                <div className="option-text">
                  <div className="option-title">Keep private</div>
                  <div className="option-desc">Only you have access</div>
                </div>
                {selectedOption === "private" && (
                  <span className="option-check">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                  </span>
                )}
              </div>

              <div
                className={`claude-share-option-row${selectedOption === "public" ? " active" : ""}`}
                onClick={() => setSelectedOption("public")}
              >
                <span className="option-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                </span>
                <div className="option-text">
                  <div className="option-title">Create public link</div>
                  <div className="option-desc">Anyone with the link can view</div>
                </div>
                {selectedOption === "public" && (
                  <span className="option-check">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                  </span>
                )}
              </div>
            </div>

            <p className="claude-modal-policy-note">
              Don't share personal information or third-party content without permission, and see our <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
            </p>

            <div className="claude-modal-footer">
              <button className="claude-btn-dark" onClick={handleActionClick}>
                {selectedOption === "private" ? "Close" : "Create share link"}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="claude-modal-title">Public link created</h2>
            <p className="claude-modal-subtitle">You can now copy the link and share it with others.</p>

            <div className="claude-share-result-row">
              <input className="claude-modal-input" readOnly value={url} onClick={(e) => e.target.select()} />
              <button className="claude-btn-dark" onClick={copy}>{cp ? "Copied!" : "Copy link"}</button>
            </div>

            <div className="claude-modal-exports-section">
              <div className="exports-label">Or export chat data:</div>
              <div className="exports-grid">
                {["txt", "md", "html", "json"].map(type => (
                  <button key={type} className="claude-pill" style={{ flex: 1, justifyContent: "center" }} onClick={() => exportFn(type)}>
                    {type.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="claude-modal-footer" style={{ marginTop: 24 }}>
              <button className="claude-pill" onClick={() => setStep(1)}>
                Back
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function BookmarksPanel({ bookmarks, onSelect, onRemove, onClose, t }) {
  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-topbar">
          <h3 className="modal-title"><BookmarkIcon />{t.bookmarks} ({bookmarks.length})</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><XIcon /></button>
        </div>
        <div className="modal-body">
          {bookmarks.length === 0
            ? <div className="hist-empty"><span><BookmarkIcon /></span><p>{t.noBookmarks}</p></div>
            : bookmarks.map(bm => (
              <div key={bm.id} className="bookmark-item">
                <div className="bookmark-role">{bm.role === "user" ? "You" : "VetroAI"}</div>
                <div className="bookmark-text" onClick={() => { onSelect(bm); onClose(); }}>
                  {bm.content.slice(0, 140)}{bm.content.length > 140 ? "…" : ""}
                </div>
                <div className="bookmark-meta">
                  <span>{bm.timestamp}</span>
                  <button onClick={() => onRemove(bm.id)}><TrashIcon /></button>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}


function ReactionPicker({ onPick, onClose }) {
  return (
    <div className="rxn-picker">
      {REACTIONS.map(r => <button key={r} className="rxn-opt" onClick={() => { onPick(r); onClose(); }}><ReactionIcon name={r} /></button>)}
    </div>
  );
}

function ConfirmDialog({ message, onConfirm, onCancel }) {
  return (
    <div className="overlay" onClick={onCancel}>
      <div className="modal" style={{ maxWidth: 340 }} onClick={e => e.stopPropagation()}>
        <div className="modal-topbar">
          <h3 className="modal-title">Confirm</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onCancel}><XIcon /></button>
        </div>
        <div className="modal-body">
          <p style={{ color: "var(--ink-2)", fontSize: "0.9rem" }}>{message}</p>
          <div className="modal-footer">
            <button className="btn-ghost" onClick={onCancel}>Cancel</button>
            <button className="btn-primary" style={{ background: "var(--danger)" }} onClick={onConfirm}>Delete</button>
          </div>
        </div>
      </div>
    </div>
  );
}


// ─── SCRATCHPAD ──────────────────────────────────────────────────────────────
function ScratchpadWidget({ onClose }) {
  const [text, setText] = useState(() => localStorage.getItem("vetroai_scratchpad") || "");
  const [preview, setPreview] = useState(false);
  useEffect(() => { localStorage.setItem("vetroai_scratchpad", text); }, [text]);
  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 520 }}>
        <div className="modal-topbar">
          <h3 className="modal-title">📝 Scratchpad</h3>
          <div style={{ display: "flex", gap: 4 }}>
            <button className={`btn-ghost sm${preview ? "" : " active"}`} style={{ fontSize: "0.74rem", padding: "4px 10px" }} onClick={() => setPreview(false)}>Edit</button>
            <button className={`btn-ghost sm${preview ? " active" : ""}`} style={{ fontSize: "0.74rem", padding: "4px 10px" }} onClick={() => setPreview(true)}>Preview</button>
            <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><XIcon /></button>
          </div>
        </div>
        <div className="modal-body">
          {preview ? (
            <div className="bubble bg-slate-800 md:bg-[var(--bg-hover)] text-slate-200 md:text-[var(--ink)]" style={{ padding: 16, borderRadius: 12, minHeight: 200 }}>
              <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}>{text || "*Nothing here yet…*"}</ReactMarkdown>
            </div>
          ) : (
            <textarea className="field-textarea" value={text} onChange={e => setText(e.target.value)}
              placeholder="Jot down notes, ideas, code snippets…&#10;Supports **markdown** formatting."
              style={{ minHeight: 240, fontFamily: "var(--mono)", fontSize: "0.85rem" }} />
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.72rem", color: "var(--ink-4)" }}>{text.length} chars · Auto-saved</span>
            <button className="btn-ghost sm" onClick={() => { setText(""); }} style={{ fontSize: "0.74rem" }}>Clear</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── CODE PLAYGROUND (Full-Screen Multi-Language Compiler) ───────────────────
// Supported languages map directly to compiler runtimes hosted on Wandbox compiler endpoint
const PLAYGROUND_LANGS = [
  { id: "python",     label: "Python",      runtime: "python",     version: "3.12.7",  sample: 'print("Hello, World!")\n\n# Try some Python\nfor i in range(5):\n    print(f"Count: {i}")' },
  { id: "javascript", label: "JavaScript",  runtime: "javascript", version: "20.17.0", sample: 'console.log("Hello, World!")\n\n// Array operations\nconst nums = [1, 2, 3, 4, 5];\nnums.forEach(n => console.log(`Square of ${n}: ${n*n}`));' },
  { id: "typescript", label: "TypeScript",  runtime: "typescript", version: "5.6.2",   sample: 'const greet = (name: string): string => `Hello, ${name}!`;\nconsole.log(greet("World"));\n\ninterface User { name: string; age: number; }\nconst user: User = { name: "VetroAI", age: 1 };\nconsole.log(user);' },
  { id: "c",          label: "C",           runtime: "c",          version: "13.2.0",  sample: '#include <stdio.h>\n\nint main() {\n    printf("Hello, World!\\n");\n    for (int i = 0; i < 5; i++) {\n        printf("Count: %d\\n", i);\n    }\n    return 0;\n}' },
  { id: "cpp",        label: "C++",         runtime: "cpp",        version: "13.2.0",  sample: '#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    cout << "Hello, World!" << endl;\n    vector<int> v = {1, 2, 3, 4, 5};\n    for (int x : v) cout << "Value: " << x << endl;\n    return 0;\n}' },
  { id: "java",       label: "Java",        runtime: "java",       version: "21",      sample: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n        for (int i = 0; i < 5; i++) {\n            System.out.println("Count: " + i);\n        }\n    }\n}' },
  { id: "go",         label: "Go",          runtime: "go",         version: "1.23.2",  sample: 'package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, World!")\n    for i := 0; i < 5; i++ {\n        fmt.Printf("Count: %d\\n", i)\n    }\n}' },
  { id: "rust",       label: "Rust",        runtime: "rust",       version: "1.82.0",  sample: 'fn main() {\n    println!("Hello, World!");\n    for i in 0..5 {\n        println!("Count: {}", i);\n    }\n}' },
  { id: "ruby",       label: "Ruby",        runtime: "ruby",       version: "3.3.11",  sample: 'puts "Hello, World!"\n\n5.times do |i|\n  puts "Count: #{i}"\nend' },
  { id: "php",        label: "PHP",         runtime: "php",        version: "8.3.12",  sample: '<?php\necho "Hello, World!\\n";\nfor ($i = 0; $i < 5; $i++) {\n    echo "Count: $i\\n";\n}' },
  { id: "swift",      label: "Swift",       runtime: "swift",      version: "6.0.1",   sample: 'print("Hello, World!")\nfor i in 0..<5 {\n    print("Count: \\(i)")\n}' },
  { id: "csharp",     label: "C#",          runtime: "csharp",     version: "8.0.402", sample: 'using System;\n\npublic class Program {\n    public static void Main() {\n        Console.WriteLine("Hello, World!");\n        for (int i = 0; i < 5; i++) {\n            Console.WriteLine($"Count: {i}");\n        }\n    }\n}' },
  { id: "bash",       label: "Bash",        runtime: "bash",       version: "latest",  sample: '#!/bin/bash\necho "Hello, World!"\nfor i in {0..4}; do\n    echo "Count: $i"\ndone' },
  { id: "r",          label: "R",           runtime: "r",          version: "4.4.1",   sample: 'cat("Hello, World!\\n")\nfor (i in 0:4) {\n  cat(sprintf("Count: %d\\n", i))\n}' },
];

const LANG_COLORS = {
  python: "#3572A5", javascript: "#F7DF1E", typescript: "#3178C6",
  c: "#555555", cpp: "#f34b7d", java: "#b07219", go: "#00ADD8",
  rust: "#dea584", ruby: "#701516", php: "#4F5D95", swift: "#F05138",
  csharp: "#178600", bash: "#89e051", r: "#198CE7",
};

function CodePlayground({ onClose }) {
  const savedLang = () => { try { return localStorage.getItem("vetroai_pg_lang") || "python"; } catch { return "python"; } };
  const savedCode = (lang) => { try { return localStorage.getItem(`vetroai_pg_code_${lang}`) || ""; } catch { return ""; } };

  const [langId, setLangId]     = useState(savedLang);
  const [code, setCode]         = useState(() => savedCode(savedLang()) || PLAYGROUND_LANGS.find(l => l.id === savedLang())?.sample || "");
  const [output, setOutput]     = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [runTime, setRunTime]   = useState(null);
  const [exitCode, setExitCode] = useState(null);
  const [tab, setTab]           = useState("editor"); // "editor" | "output"
  const [fontSize, setFontSize] = useState(14);
  const [theme, setTheme]       = useState("dark"); // "dark" | "light"
  const [stdin, setStdin]       = useState("");
  const [rightTab, setRightTab] = useState("output"); // "output" | "stdin"
  const textRef = useRef(null);

  const currentLang = PLAYGROUND_LANGS.find(l => l.id === langId) || PLAYGROUND_LANGS[0];

  // Save code per language
  useEffect(() => {
    try { localStorage.setItem(`vetroai_pg_code_${langId}`, code); } catch {}
  }, [code, langId]);
  useEffect(() => {
    try { localStorage.setItem("vetroai_pg_lang", langId); } catch {}
  }, [langId]);

  const switchLang = (id) => {
    setLangId(id);
    const stored = savedCode(id);
    setCode(stored || PLAYGROUND_LANGS.find(l => l.id === id)?.sample || "");
    setOutput("");
    setExitCode(null);
    setRunTime(null);
  };

  const runCode = async () => {
    if (!code.trim() || isRunning) return;
    setIsRunning(true);
    setOutput("");
    setExitCode(null);
    setRunTime(null);
    setTab("output");
    setRightTab("output"); // Auto-switch to output tab to see compiler results
    const t0 = performance.now();
    try {
      const res = await fetch(`${API}/code/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: currentLang.id,
          code: code,
          stdin: stdin || ""
        }),
        signal: AbortSignal.timeout(30000),
      });

      if (!res.ok) {
        let errMsg = `HTTP ${res.status}`;
        try { const j = await res.json(); errMsg = j.error || errMsg; } catch {}
        throw new Error(errMsg);
      }

      const data = await res.json();
      const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
      const compileOut = data.compile?.output?.trimEnd() || "";
      const runOut     = data.run?.output?.trimEnd()     || "";
      const combined   = [compileOut, runOut].filter(Boolean).join("\n");
      setOutput(combined || "(no output)");
      setExitCode(data.run?.code ?? 0);
      setRunTime(elapsed);
    } catch (err) {
      const msg = err.name === "TimeoutError"
        ? "Execution timed out (30s). Try a shorter program."
        : err.message || "Unknown error";
      setOutput(`⚠️ ${msg}`);
      setExitCode(1);
    } finally {
      setIsRunning(false);
    }
  };

  const clearOutput = () => { setOutput(""); setExitCode(null); setRunTime(null); };
  const copyCode   = () => navigator.clipboard.writeText(code);
  const resetCode  = () => { setCode(currentLang.sample); setOutput(""); setExitCode(null); };

  // Tab key in textarea
  const handleKeyDown = (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = e.target.selectionStart;
      const end   = e.target.selectionEnd;
      const spaces = "  ";
      setCode(c => c.slice(0, start) + spaces + c.slice(end));
      setTimeout(() => {
        if (textRef.current) {
          textRef.current.selectionStart = textRef.current.selectionEnd = start + spaces.length;
        }
      }, 0);
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runCode();
    }
  };

  const accentColor = LANG_COLORS[langId] || "#7c3aed";
  const isDark = theme === "dark";

  return (
    <div className="pg-fullscreen" data-theme={theme}>
      {/* Top Bar */}
      <div className="pg-topbar">
        <div className="pg-topbar-left">
          <div className="pg-logo">
            <span style={{ fontSize: 18 }}>⚡</span>
            <span>Code Playground</span>
          </div>
          {/* Language Selector */}
          <div className="pg-lang-scroll">
            {PLAYGROUND_LANGS.map(l => (
              <button
                key={l.id}
                className={`pg-lang-tab${langId === l.id ? " active" : ""}`}
                style={{ "--lc": LANG_COLORS[l.id] || "#7c3aed" }}
                onClick={() => switchLang(l.id)}
              >
                <span className="pg-lang-dot" />
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div className="pg-topbar-right">
          <button className="pg-icon-btn pg-font-btn" title="Decrease font" onClick={() => setFontSize(f => Math.max(10, f - 1))}>A-</button>
          <button className="pg-icon-btn pg-font-btn" title="Increase font" onClick={() => setFontSize(f => Math.min(22, f + 1))}>A+</button>
          <button className="pg-icon-btn" title="Toggle theme" onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}>{isDark ? "☀️" : "🌙"}</button>
          <button className="pg-icon-btn" title="Reset code" onClick={resetCode}>↺</button>
          <button className="pg-icon-btn" title="Copy code" onClick={copyCode}>⎘</button>
          <button
            className={`pg-run-btn${isRunning ? " running" : ""}`}
            onClick={runCode}
            disabled={isRunning}
            title="Run (Ctrl+Enter)"
          >
            {isRunning ? <><span className="pg-spinner" />Running…</> : <>▶ Run</>}
          </button>
          <button className="pg-close-btn" onClick={onClose} title="Close">✕</button>
        </div>
      </div>

      {/* Body */}
      <div className="pg-body">
        {/* Editor Panel */}
        <div className="pg-editor-panel">
          <div className="pg-panel-header">
            <span className="pg-lang-badge" style={{ background: accentColor + "22", color: accentColor, borderColor: accentColor + "44" }}>
              <span className="pg-lang-dot" style={{ background: accentColor }} />
              {currentLang.label} · {currentLang.version}
            </span>
            <span className="pg-hint">Ctrl+Enter to run · Tab to indent</span>
          </div>
          <div className="pg-editor-wrap">
            <div className="pg-line-nums" aria-hidden="true">
              {code.split("\n").map((_, i) => (
                <div key={i} className="pg-line-num">{i + 1}</div>
              ))}
            </div>
            <textarea
              ref={textRef}
              className="pg-code-editor"
              value={code}
              onChange={e => setCode(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              style={{ fontSize }}
              placeholder={`Write your ${currentLang.label} code here…`}
            />
          </div>
        </div>

        {/* Output Panel */}
        <div className="pg-output-panel">
          <div className="pg-panel-header" style={{ padding: "6px 12px" }}>
            <div className="pg-tab-row">
              <button
                className={`pg-panel-tab ${rightTab === "output" ? "active" : ""}`}
                onClick={() => setRightTab("output")}
              >
                Output
              </button>
              <button
                className={`pg-panel-tab ${rightTab === "stdin" ? "active" : ""}`}
                onClick={() => setRightTab("stdin")}
              >
                Input (Stdin) {stdin.trim() && <span className="pg-stdin-dot" />}
              </button>
            </div>
            <div className="pg-panel-header-right">
              {exitCode !== null && rightTab === "output" && (
                <span className={`pg-exit-badge ${exitCode === 0 ? "ok" : "err"}`}>
                  {exitCode === 0 ? "✓ Success" : `✗ Exit ${exitCode}`}
                </span>
              )}
              {runTime && rightTab === "output" && <span className="pg-time-badge">⏱ {runTime}s</span>}
              {output && rightTab === "output" && <button className="pg-icon-btn" onClick={clearOutput} title="Clear output">✕ Clear</button>}
            </div>
          </div>
          <div className="pg-output-body">
            {rightTab === "stdin" ? (
              <div className="pg-stdin-wrap">
                <textarea
                  className="pg-stdin-editor"
                  value={stdin}
                  onChange={e => setStdin(e.target.value)}
                  placeholder={`Provide standard input values for your program here.\nFor example, if your Python code prompts:\n  name = input()\n  age = input()\nthen type the values on separate lines:\n  John\n  25`}
                  spellCheck={false}
                />
              </div>
            ) : isRunning ? (
              <div className="pg-running-msg">
                <div className="pg-run-anim">
                  <span /><span /><span />
                </div>
                <p>Compiling and running your {currentLang.label} code…</p>
                <small>Powered by Wandbox</small>
              </div>
            ) : output ? (
              <pre className={`pg-output-pre ${exitCode !== 0 ? "error" : ""}`}>{output}</pre>
            ) : (
              <div className="pg-output-empty">
                <span style={{ fontSize: 32 }}>▶</span>
                <p>Click <strong>Run</strong> or press <kbd>Ctrl+Enter</kbd> to execute your code</p>
                <small>For interactive programs, click the <strong>Input (Stdin)</strong> tab and enter values before running.</small>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── STATS PANEL ─────────────────────────────────────────────────────────────
function StatsPanel({ onClose, sessions }) {
  const totalMsgs = sessions.reduce((a, s) => a + (s.messages?.length || 0), 0);
  const userMsgs = sessions.reduce((a, s) => a + (s.messages?.filter(m => m.role === "user").length || 0), 0);
  const botMsgs = totalMsgs - userMsgs;
  const stats = [
    { icon: "💬", label: "Total Messages", value: totalMsgs },
    { icon: "👤", label: "You Sent", value: userMsgs },
    { icon: "🤖", label: "AI Replies", value: botMsgs },
    { icon: "📂", label: "Conversations", value: sessions.length },
  ];
  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <div className="modal-topbar">
          <h3 className="modal-title">📊 Your Stats</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><XIcon /></button>
        </div>
        <div className="modal-body">
          <div className="stats-grid">
            {stats.map(s => (
              <div key={s.label} className="stat-card">
                <span className="stat-icon">{s.icon}</span>
                <span className="stat-value">{s.value.toLocaleString()}</span>
                <span className="stat-label">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── ICONS (new) ─────────────────────────────────────────────────────────────
const CalendarIcon = () => <Ic size={14} d={<><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></>} />;
const NoteIcon = () => <Ic size={14} d={<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></>} />;
const PlayIcon = () => <Ic size={14} d={<><polygon points="5 3 19 12 5 21 5 3" /></>} />;
const ChartIcon = () => <Ic size={14} d={<><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></>} />;



// ─── ARTIFACTS / CANVAS PANEL (Claude-style) ──────────────────────────────────
const ARTIFACT_EXT = { javascript: "js", js: "js", typescript: "ts", python: "py", html: "html", css: "css", json: "json", markdown: "md", jsx: "jsx", tsx: "tsx", sql: "sql" };

function ArtifactsPanel({ artifact, artifacts = [], onSelect, onUpdate, onDelete, onClose }) {
  const { code, language, title } = artifact;
  const [tab, setTab] = useState(language === "html" ? "preview" : "code");
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState(code);
  const [isEditing, setIsEditing] = useState(false);
  useEffect(() => {
    setDraft(code);
    setTab(language === "html" || language === "svg" ? "preview" : "code");
    setIsEditing(false);
  }, [artifact.id, code, language]);
  // Only HTML/SVG have visual output an iframe can render. Plain JS (e.g. Node/Express
  // backend code) has no DOM to preview — feeding it to srcDoc just shows it as flowed,
  // unstyled text since the browser parses it as an HTML document body.
  const previewable = language === "html" || language === "svg";
  const copy = () => { navigator.clipboard.writeText(draft); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  const download = () => {
    const ext = ARTIFACT_EXT[language] || "txt";
    const blob = new Blob([draft], { type: "text/plain" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${(title || "artifact").replace(/[^\w.-]+/g, "_")}.${ext}`; a.click();
  };
  const openInNewTab = () => {
    const w = window.open("", "_blank");
    if (w) { w.document.write(draft); w.document.close(); }
  };
  const saveChanges = () => {
    onUpdate?.({ ...artifact, code: draft, updatedAt: Date.now() });
    setIsEditing(false);
  };
  const lineCount = draft ? draft.split("\n").length : 0;
  const names = useMemo(() => artifactNames(artifacts.some(a => a.id === artifact.id) ? artifacts : [...artifacts, artifact]), [artifacts, artifact]);
  const displayTitle = names.get(artifact.id) || artifactName(artifact);
  return (
    <aside className="artifacts-panel" aria-label="Artifact workspace">
      <div className="artifacts-header">
        <div className="artifact-heading">
          <span className="artifact-eyebrow">Artifact</span>
          <span className="artifact-title" title={displayTitle}>{displayTitle}</span>
        </div>
        <div className="artifact-header-actions">
          {artifacts.length > 1 && (
            <label className="artifact-switcher-wrap" title="Switch artifact">
              <select className="artifact-switcher" value={artifact.id} onChange={e => onSelect?.(artifacts.find(a => a.id === e.target.value))} aria-label="Switch artifact">
                {artifacts.slice().reverse().map(a => <option key={a.id} value={a.id}>{names.get(a.id)}</option>)}
              </select>
              <ChevronDown size={14} className="artifact-switcher-chevron" aria-hidden="true" />
            </label>
          )}
          <button className="artifact-icon-btn" onClick={onClose} title="Close artifact" aria-label="Close artifact"><X size={16} /></button>
        </div>
      </div>
      <div className="artifacts-subbar">
        {previewable ? (
          <div className="artifacts-tabs" role="tablist">
            <button role="tab" aria-selected={tab === "code"} className={`atab${tab === "code" ? " active" : ""}`} onClick={() => setTab("code")}><Code size={13} /> Code</button>
            <button role="tab" aria-selected={tab === "preview"} className={`atab${tab === "preview" ? " active" : ""}`} onClick={() => setTab("preview")}><Play size={13} /> Preview</button>
          </div>
        ) : (
          <div className="artifact-meta">
            <span className="artifact-lang-chip">{codeLangLabel(artifactLanguage(language, code))}</span>
            <span>{lineCount} {lineCount === 1 ? "line" : "lines"}</span>
          </div>
        )}
        <div className="artifact-actions">
          {tab === "preview" && (
            <button className="artifact-icon-btn" onClick={openInNewTab} title="Open in new tab" aria-label="Open in new tab"><ExternalLink size={14} /></button>
          )}
          {tab === "code" && !isEditing && <button className="artifact-icon-btn" onClick={() => setIsEditing(true)} title="Edit" aria-label="Edit"><Pencil size={14} /></button>}
          {isEditing && <button className="atab artifact-save-btn" onClick={saveChanges}>Save</button>}
          <button className="artifact-icon-btn" onClick={download} title="Download" aria-label="Download"><Download size={14} /></button>
          <button className={`artifact-icon-btn${copied ? " is-done" : ""}`} onClick={copy} title={copied ? "Copied" : "Copy"} aria-label="Copy">{copied ? <Check size={14} /> : <Copy size={14} />}</button>
        </div>
      </div>
      {tab === "code" && isEditing && (
        <textarea className="artifact-editor" value={draft} onChange={e => setDraft(e.target.value)} spellCheck="false" aria-label="Edit artifact source" />
      )}
      {tab === "code" && !isEditing && (
        <div className="artifact-code">
          <Suspense fallback={<pre className="code-loading">{draft}</pre>}>
            <CodeHighlighter language={language} showLineNumbers followTheme
              lineNumberStyle={{ minWidth: "2.4em", paddingRight: "1.1em", userSelect: "none" }}
              customStyle={{ margin: 0, borderRadius: 0, background: "transparent", padding: "16px 16px 24px 8px", fontSize: "0.8rem", lineHeight: 1.7, minHeight: "100%", overflow: "visible" }}>
              {draft}
            </CodeHighlighter>
          </Suspense>
        </div>
      )}
      {tab === "preview" && (
        <iframe title="artifact-preview" srcDoc={resolveSiteImages(draft, API)} sandbox="allow-scripts" style={{ flex: 1, border: "none", background: "#fff", minHeight: 400 }} />
      )}
      <div className="artifact-footer">
        <span>{artifact.updatedAt ? "Edited" : "Saved to your artifacts"}</span>
        <button onClick={() => onDelete?.(artifact.id)} aria-label="Delete artifact"><Trash2 size={13} /> Delete</button>
      </div>
    </aside>
  );
}

// ─── ARTIFACTS GALLERY ──────────────────────────────────────────────────────────
function ArtifactsGallery({ artifacts, onOpen, onClose }) {
  const names = useMemo(() => artifactNames(artifacts), [artifacts]);
  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal artifacts-gallery-modal" style={{ width: 680, maxWidth: "92%", maxHeight: "85vh" }}>
        <div className="modal-topbar">
          <h3 className="modal-title"><LayoutGrid size={17} /> Artifacts</h3>
          <button type="button" className="modal-x" onClick={onClose} aria-label="Close artifacts" title="Close"><X size={18} /></button>
        </div>
        <div className="modal-body" style={{ gap: 14 }}>
          {artifacts.length === 0 ? (
            <p style={{ textAlign: "center", color: "var(--ink-4)", fontSize: "0.85rem", padding: "30px 0" }}>
              Code, documents, and designs the AI generates for you will show up here — ready to reopen, copy, or download.
            </p>
          ) : (
            <div className="artifact-gallery-grid">
              {artifacts.slice().reverse().map(a => (
                <button key={a.id} className="artifact-gallery-card" onClick={() => onOpen(a)}>
                  <div className="artifact-gallery-card-icon"><FileText size={16} /></div>
                  <span className="artifact-gallery-card-title">{names.get(a.id)}</span>
                  <span className="artifact-gallery-card-meta">{codeLangLabel(artifactLanguage(a.language, a.code))} · {artifactDate(a.createdAt)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── DESIGN CANVAS ───────────────────────────────────────────────────────────────
const SMOOTH_SCROLLBAR_CSS = `
<style>
  html { scroll-behavior: smooth; }
  * { scrollbar-width: thin; scrollbar-color: rgba(0,0,0,0.22) transparent; }
  *::-webkit-scrollbar { width: 8px; height: 8px; }
  *::-webkit-scrollbar-track { background: transparent; }
  *::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.22); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
  *::-webkit-scrollbar-thumb:hover { background: rgba(0,0,0,0.38); }
</style>`;

function sealDesignHtml(html) {
  let out = String(html || "").trim();
  if (!out) return out;
  if (!/<\/body>/i.test(out)) out += "\n</body>";
  if (!/<\/html>/i.test(out)) out += "\n</html>";
  return out;
}

function injectSmoothScrollbar(html) {
  if (!html) return html;
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, `${SMOOTH_SCROLLBAR_CSS}</head>`);
  return SMOOTH_SCROLLBAR_CSS + html;
}

function parseDesignResponse(text) {
  // Closed fence, with or without a language tag: ```html ... ``` or ``` ... ```
  let m = text.match(/```(?:html)?\s*\n?([\s\S]*?)```/i);
  if (m && /<(!doctype|html|head|body|div|style)\b/i.test(m[1])) {
    return { caption: text.slice(0, m.index).trim(), html: injectSmoothScrollbar(sealDesignHtml(m[1].trim())) };
  }

  // Unclosed fence — streaming mid-response, or the model never emitted a closing ```
  m = text.match(/```(?:html)?\s*\n?([\s\S]*)/i);
  if (m && /<(!doctype|html|head|body)\b/i.test(m[1])) {
    return { caption: text.slice(0, m.index).trim(), html: injectSmoothScrollbar(sealDesignHtml(m[1].trim())) };
  }

  // No fences at all — model returned raw HTML directly
  const rawStart = text.search(/<(!doctype html|html)\b/i);
  if (rawStart !== -1) {
    return { caption: text.slice(0, rawStart).trim(), html: injectSmoothScrollbar(sealDesignHtml(text.slice(rawStart).trim())) };
  }

  return { caption: text.trim(), html: "" };
}

// ── Helpers to extract design metadata for the inspector ──────────────────────
function extractDesignTokens(html) {
  if (!html) return null;
  const colors = [];
  const fonts = [];
  const colorRe = /#([0-9a-f]{3,8})\b|rgba?\([^)]+\)/gi;
  let m;
  while ((m = colorRe.exec(html)) !== null) {
    const c = m[0]; if (!colors.includes(c) && colors.length < 20) colors.push(c);
  }
  const fontRe = /font-family\s*:\s*['"]?([^,;'"]+)/gi;
  while ((m = fontRe.exec(html)) !== null) {
    const f = m[1].trim().replace(/['"]/g, "");
    if (!fonts.includes(f) && fonts.length < 8 && f.length < 40) fonts.push(f);
  }
  const titleMatch = html.match(/<title[^>]*>([^<]+)/i);
  const h1Match = html.match(/<h1[^>]*>([^<]+)/i);
  return {
    colors: colors.slice(0, 12),
    fonts: fonts.slice(0, 5),
    title: (titleMatch?.[1] || "").trim(),
    headline: (h1Match?.[1] || "").trim(),
  };
}

function DesignCanvas({ onClose }) {
  // ── Core state ────────────────────────────────────────────────────────────
  const [messages, setMessages] = useState(() => { try { return JSON.parse(localStorage.getItem("vetroai_design_history") || "[]"); } catch { return []; } });
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [tab, setTab] = useState("preview");
  const [viewport, setViewport] = useState("desktop");
  const [copied, setCopied] = useState(false);
  const abortRef = useRef(null);

  // ── Power features state ──────────────────────────────────────────────────
  const [zoom, setZoom] = useState(100);              // stage zoom %
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [versionIndex, setVersionIndex] = useState(-1); // -1 = latest
  const [toast, setToast] = useState(null);            // { msg, type }

  // ── Persist conversation ──────────────────────────────────────────────────
  useEffect(() => {
    try { localStorage.setItem("vetroai_design_history", JSON.stringify(messages.slice(-30))); } catch {}
  }, [messages]);

  // ── Toast helper ──────────────────────────────────────────────────────────
  const showToast = useCallback((msg, type = "default") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2200);
  }, []);

  // ── Collect all assistant HTML versions ──────────────────────────────────
  const allVersions = useMemo(() => {
    return messages
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => m.role === "assistant" && m.content && !m.content.startsWith("⚠️") && parseDesignResponse(m.content).html)
      .map(({ m, i }, vi) => {
        const parsed = parseDesignResponse(m.content);
        const userBefore = messages.slice(0, i).reverse().find(x => x.role === "user");
        return {
          vi,
          label: userBefore?.content || "Initial design",
          html: resolveSiteImages(parsed.html, API),
          caption: parsed.caption,
        };
      });
  }, [messages]);

  const lastDesign = useMemo(() => {
    if (allVersions.length === 0) return { caption: "", html: "" };
    return allVersions[allVersions.length - 1];
  }, [allVersions]);

  // The design shown in the preview — could be a pinned historical version
  const pinnedDesign = useMemo(() => {
    if (versionIndex < 0 || versionIndex >= allVersions.length) return null;
    return allVersions[versionIndex];
  }, [versionIndex, allVersions]);

  // ── Streaming state ───────────────────────────────────────────────────────
  const streaming = isLoading && messages[messages.length - 1]?.role === "assistant";
  const streamedChars = streaming ? (messages[messages.length - 1].content || "").length : 0;

  const shownDesign = useMemo(() => {
    if (pinnedDesign && !streaming) return pinnedDesign;
    return lastDesign;
  }, [streaming, lastDesign, pinnedDesign]);

  const [frameHtml, setFrameHtml] = useState("");
  useEffect(() => {
    const html = shownDesign.html || "";
    if (!html) { setFrameHtml(""); return undefined; }
    if (!streaming) { setFrameHtml(html); return undefined; }
    const timer = setTimeout(() => setFrameHtml(html), 600);
    return () => clearTimeout(timer);
  }, [shownDesign.html, streaming]);
  const siteTitle = useMemo(() => {
    const t = (shownDesign.html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || "";
    return t.trim() || "untitled-design";
  }, [shownDesign.html]);
  const siteHost = siteTitle.toLowerCase().split(/[|–—-]/)[0].trim().replace(/[^a-z0-9]+/g, "") || "preview";
  const hasDesign = !!shownDesign.html;
  const isPinned = pinnedDesign !== null;

  // ── Build progress ────────────────────────────────────────────────────────
  const BUILD_STEPS = ["Picking an art direction", "Pairing fonts & colours", "Building the layout", "Placing content & images", "Adding interactions & polish"];
  const buildStep = Math.min(BUILD_STEPS.length - 1, Math.floor(streamedChars / 2800));
  const buildPct = Math.min(97, 5 + Math.round(streamedChars / 270));

  // ── Inspector tokens ──────────────────────────────────────────────────────
  const inspectorTokens = useMemo(() => showInspector ? extractDesignTokens(shownDesign.html) : null, [showInspector, shownDesign.html]);

  // ── Send ──────────────────────────────────────────────────────────────────
  const send = async (preset) => {
    const text = (typeof preset === "string" ? preset : input).trim();
    if (!text || isLoading) return;
    setVersionIndex(-1); // jump to latest when sending
    const hist = [...messages, { role: "user", content: text }, { role: "assistant", content: "" }];
    setMessages(hist);
    setInput("");
    setIsLoading(true);
    setTab("preview");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const isActive = () => abortRef.current === ctrl;
    try {
      const fd = new FormData();
      fd.append("input", text);
      const history = hist.slice(0, -1).slice(-10);
      const last = history.length - 1;
      if (last >= 0 && history[last].role === "user") {
        history[last] = { ...history[last], content: `${history[last].content}\n\nReply with one short sentence, then one complete \`\`\`html document that ends with </html>. Nothing else.` };
      }
      fd.append("messages", JSON.stringify(history));
      fd.append("mode", "design");
      fd.append("temperature", "0.7");
      fd.append("maxTokens", "16000");
      fd.append("reqId", `design_${Date.now()}`);
      fd.append("webSearch", "false");
      const res = await fetch(API + "/chat", { headers: authHeaders(), method: "POST", body: fd, signal: ctrl.signal });
      if (!res.ok) throw new Error(`Server error: ${res.status}`);
      await readSSEStream(
        res.body.getReader(),
        (acc) => { if (isActive()) setMessages(prev => { const u = [...prev]; u[u.length - 1] = { role: "assistant", content: acc }; return u; }); },
        () => {},
        (errMsg) => { if (isActive()) setMessages(prev => { const u = [...prev]; u[u.length - 1] = { role: "assistant", content: `⚠️ ${errMsg}` }; return u; }); },
        isActive,
        `design_${Date.now()}`
      );
    } catch (err) {
      if (err.name !== "AbortError" && isActive()) {
        setMessages(prev => { const u = [...prev]; u[u.length - 1] = { role: "assistant", content: `⚠️ ${err.message || "Something went wrong."}` }; return u; });
      }
    } finally {
      if (isActive()) setIsLoading(false);
    }
  };

  const stopGeneration = () => {
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    setIsLoading(false);
    showToast("Generation stopped", "default");
  };

  // ── Actions ───────────────────────────────────────────────────────────────
  const copy = () => {
    navigator.clipboard.writeText(shownDesign.html);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showToast("HTML copied to clipboard", "success");
  };
  const download = () => {
    const name = siteTitle.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "design";
    const blob = new Blob([shownDesign.html], { type: "text/html" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${name}.html`; a.click();
    showToast("Design exported", "success");
  };
  const openInNewTab = () => { const w = window.open("", "_blank"); if (w) { w.document.write(shownDesign.html); w.document.close(); } };
  const clearChat = () => {
    if (messages.length && !window.confirm("Clear this design and start fresh?")) return;
    setMessages([]); setVersionIndex(-1); setTab("preview");
    try { localStorage.removeItem("vetroai_design_history"); } catch {}
  };

  // ── Zoom helpers ──────────────────────────────────────────────────────────
  const ZOOM_STEPS = [50, 67, 75, 90, 100, 110, 125, 150, 175, 200];
  const zoomIn  = () => setZoom(z => ZOOM_STEPS.find(s => s > z) ?? 200);
  const zoomOut = () => setZoom(z => [...ZOOM_STEPS].reverse().find(s => s < z) ?? 50);
  const resetZoom = () => setZoom(100);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e) => {
      if (!e.metaKey && !e.ctrlKey) return;
      if (e.key === "=" || e.key === "+") { e.preventDefault(); zoomIn(); }
      if (e.key === "-") { e.preventDefault(); zoomOut(); }
      if (e.key === "0") { e.preventDefault(); resetZoom(); }
      if (e.key === "f") { e.preventDefault(); setIsFullscreen(f => !f); }
      if (e.key === "s" && hasDesign) { e.preventDefault(); download(); }
      if (e.key === "c" && hasDesign && e.shiftKey) { e.preventDefault(); copy(); }
      if (e.key === "h") { e.preventDefault(); setShowHistory(h => !h); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [hasDesign, shownDesign.html]);

  // ── Auto-scroll chat ──────────────────────────────────────────────────────
  const chatEndRef = useRef(null);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ block: "end" }); }, [messages.length, isLoading]);

  const assistantText = (m, i) => {
    if (m.content) {
      if (m.content.startsWith("⚠️")) return m.content;
      return parseDesignResponse(m.content).caption || "Here's your design — have a look.";
    }
    return isLoading && i === messages.length - 1 ? "Designing…" : "";
  };

  // ── Starters & refines ────────────────────────────────────────────────────
  const STARTERS = [
    { icon: ShoppingBag, title: "Online store",       prompt: "A premium online store for a modern sneaker brand: bold hero, category tiles, 8 product cards with photos, ratings, prices and an Add-to-cart button, trust row, testimonials, newsletter, rich footer." },
    { icon: Rocket,      title: "SaaS landing",       prompt: "A landing page for an AI note-taking app: striking hero with product mockup, animated logo marquee, bento feature grid, 3-tier pricing with toggle, testimonials, FAQ accordion, CTA footer." },
    { icon: Utensils,    title: "Restaurant",         prompt: "A website for an upscale South Indian restaurant: full-bleed photographic hero, featured dishes with photos and prices, menu with categories, gallery lightbox, chef's story, booking form, location map section." },
    { icon: Briefcase,   title: "Portfolio",          prompt: "A product designer portfolio: editorial hero with oversized name and gradient word, selected case studies in a mixed bento grid, about with photo, skills cloud, process steps, contact form." },
    { icon: Plane,       title: "Travel agency",      prompt: "A travel agency for Kerala backwater tours: cinematic full-bleed hero with search bar, featured packages with photos and prices, experience highlights, traveller reviews with photos, enquiry form." },
    { icon: Gauge,       title: "Dashboard",          prompt: "A dark analytics dashboard for an e-commerce admin: collapsible sidebar with icons, KPI cards with sparklines, revenue area chart, recent orders table, top products list, notifications panel." },
    { icon: Hotel,       title: "Hotel / Resort",     prompt: "A luxury boutique resort website: immersive full-screen hero video placeholder, room categories with gallery, amenities with icons, spa section, dining, awards row, booking widget, map section." },
    { icon: PenTool,     title: "Agency",             prompt: "A creative design agency site: bold dark hero with large stacked type and neon accent, case study grid with hover reveals, services, team portraits, client logos marquee, contact form." },
    { icon: Wand2,       title: "AI Product",         prompt: "A landing page for an AI image generation tool: dark dramatic hero with glowing generated image mosaic, feature bento grid, before/after showcase, 3-tier pricing, trust logos, demo CTA." },
    { icon: Monitor,     title: "App landing",        prompt: "A mobile app landing page: split hero with phone mockup, feature highlights with screenshots, how-it-works steps, user reviews carousel, download buttons with store badges, FAQ." },
    { icon: Layers,      title: "Blog / Magazine",    prompt: "A modern tech blog: editorial header with featured story hero, latest articles grid with cover images, categories sidebar, author card, newsletter signup, trending topics, full footer." },
    { icon: LayoutPanelLeft, title: "Event / Conf",  prompt: "A tech conference website: countdown hero with date and location, speakers grid with photos and titles, schedule with day tabs, ticket tiers, sponsor logos in tiers, venue section with map." },
  ];

  const REFINES = [
    "Make it more premium",
    "Switch to a dark theme",
    "Add more micro-animations",
    "Bolder hero section",
    "Change the colour palette",
    "Add a testimonials section",
    "Make the typography bigger",
    "Add a sticky header on scroll",
    "More whitespace and breathing room",
    "Make it feel more modern & minimal",
  ];

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="design-canvas-overlay ds-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className={`design-canvas ds-studio${isFullscreen ? " ds-fullscreen" : ""}`} onClick={e => e.stopPropagation()}>

        {/* ── Top bar ─────────────────────────────────────────────────── */}
        <header className="ds-top">
          <div className="ds-brand">
            <span className="ds-brand-mark"><Palette size={16} /></span>
            <span className="ds-brand-name">Design</span>
            {allVersions.length > 1 && (
              <button className="ds-version-badge" onClick={() => setShowHistory(h => !h)} title="Version history">
                v{allVersions.length}
              </button>
            )}
          </div>

          {hasDesign && (
            <div className="ds-center">
              <div className="ds-seg" role="tablist" aria-label="View">
                <button className={tab !== "code" ? "on" : ""} onClick={() => setTab("preview")}><Eye size={14} /> Preview</button>
                <button className={tab === "code" ? "on" : ""} onClick={() => setTab("code")}><Code size={14} /> Code</button>
              </div>
              {tab !== "code" && (
                <div className="ds-seg ds-seg-icons" role="tablist" aria-label="Device">
                  <button className={viewport === "mobile" ? "on" : ""} onClick={() => setViewport("mobile")} title="Mobile"><Smartphone size={15} /></button>
                  <button className={viewport === "tablet" ? "on" : ""} onClick={() => setViewport("tablet")} title="Tablet"><Tablet size={15} /></button>
                  <button className={viewport === "desktop" ? "on" : ""} onClick={() => setViewport("desktop")} title="Desktop"><Monitor size={15} /></button>
                </div>
              )}
              {tab !== "code" && (
                <div className="ds-zoom">
                  <button onClick={zoomOut} title="Zoom out (⌘ -)">−</button>
                  <span className="ds-zoom-label" onClick={resetZoom} title="Reset zoom">{zoom}%</span>
                  <button onClick={zoomIn} title="Zoom in (⌘ +)">+</button>
                </div>
              )}
            </div>
          )}

          <div className="ds-actions">
            {isLoading && (
              <button className="ds-stop-btn" onClick={stopGeneration}>
                <StopCircle size={14} /> Stop
              </button>
            )}
            {hasDesign && !isLoading && (
              <>
                <button className={`ds-icon-btn${showInspector ? " active" : ""}`} onClick={() => setShowInspector(v => !v)} title="Design inspector">
                  <ScanSearch size={15} />
                </button>
                <button className={`ds-icon-btn${showHistory ? " active" : ""}`} onClick={() => setShowHistory(h => !h)} title="Version history (⌘H)">
                  <History size={15} />
                </button>
                <span className="ds-divider" />
                <button className="ds-icon-btn" onClick={copy} title={copied ? "Copied!" : "Copy HTML (⌘⇧C)"}>{copied ? <Check size={15} /> : <Copy size={15} />}</button>
                <button className="ds-icon-btn" onClick={openInNewTab} title="Open in new tab"><ExternalLink size={15} /></button>
                <button className="ds-export" onClick={download}><Download size={15} /> Export</button>
              </>
            )}
            {messages.length > 0 && !isLoading && (
              <button className="ds-icon-btn" onClick={clearChat} title="Start over"><Trash2 size={15} /></button>
            )}
            <span className="ds-divider" />
            <button className="ds-icon-btn" onClick={() => setIsFullscreen(f => !f)} title={isFullscreen ? "Exit fullscreen (⌘F)" : "Fullscreen (⌘F)"}>
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button className="ds-icon-btn" onClick={onClose} title="Close (Esc)"><X size={17} /></button>
          </div>
        </header>

        {/* ── Body ────────────────────────────────────────────────────── */}
        <div className="design-canvas-body ds-body">

          {/* Version history sidebar */}
          {showHistory && (
            <div className="ds-history">
              <div className="ds-history-head">
                <span>Versions</span>
                <button className="ds-icon-btn" style={{ width: 24, height: 24, borderRadius: 6 }} onClick={() => setShowHistory(false)}><X size={13} /></button>
              </div>
              <div className="ds-history-list">
                {allVersions.length === 0 && <div className="ds-history-empty">No versions yet.<br />Generate a design to begin.</div>}
                {[...allVersions].reverse().map((v) => {
                  const isActive = isPinned ? versionIndex === v.vi : v.vi === allVersions.length - 1;
                  return (
                    <button key={v.vi} className={`ds-history-item${isActive ? " current" : ""}`}
                      onClick={() => { setVersionIndex(v.vi === allVersions.length - 1 ? -1 : v.vi); setTab("preview"); }}>
                      <span className="ds-history-item-num">v{v.vi + 1}</span>
                      <span className="ds-history-item-label">{v.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stage */}
          <main className={`ds-stage${tab === "code" && hasDesign ? " is-code" : ""}${zoom !== 100 && tab !== "code" ? " ds-zoomed" : ""}`}>
            {isPinned && (
              <div className="ds-diff-banner">
                <History size={13} />
                <strong>v{(pinnedDesign.vi ?? 0) + 1}</strong>
                <span>· {pinnedDesign.label?.slice(0, 48)}{(pinnedDesign.label?.length ?? 0) > 48 ? "…" : ""}</span>
                <button onClick={() => setVersionIndex(-1)} style={{ marginLeft: 6, background: "rgba(124,108,255,.2)", border: "1px solid rgba(124,108,255,.4)", borderRadius: 6, color: "#c4bcff", fontSize: "0.72rem", padding: "2px 8px", cursor: "pointer" }}>Back to latest</button>
              </div>
            )}

            {!hasDesign && !streaming && messages.length > 0 ? (
              <div className="ds-empty">
                <div className="ds-empty-orb" aria-hidden="true"><Sparkles size={28} /></div>
                <h2>That didn’t come back as a page</h2>
                <p>Ask again with what the page is for, who it’s for, and the sections you want. You’ll get one finished page you can preview, edit, and export.</p>
                <button type="button" className="ds-export" onClick={() => send([...messages].reverse().find((m) => m.role === "user")?.content || "")}>Try again</button>
              </div>
            ) : !hasDesign && !streaming ? (
              <div className="ds-empty">
                <div className="ds-empty-orb" aria-hidden="true"><Sparkles size={28} /></div>
                <h2>Design a real page</h2>
                <p>A website, app screen, or dashboard. You get a finished page — preview it, change one part, then export the HTML.</p>
                <div className="ds-starters">
                  {STARTERS.slice(0, 6).map(({ icon: Icon, title, prompt }) => (
                    <button key={title} className="ds-starter" onClick={() => send(prompt)}>
                      <span className="ds-starter-icon"><Icon size={18} /></span>
                      <span className="ds-starter-copy">
                        <span className="ds-starter-title">{title}</span>
                        <span className="ds-starter-sub">{prompt.split(":")[0]}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : tab === "code" && hasDesign ? (
              /* ── Code view ── */
              <div className="ds-code">
                <Suspense fallback={<pre className="ds-code-fallback">{shownDesign.html}</pre>}>
                  <CodeHighlighter language="html" customStyle={{ margin: 0, height: "100%", fontSize: "0.78rem", background: "transparent" }}>
                    {shownDesign.html}
                  </CodeHighlighter>
                </Suspense>
              </div>
            ) : (
              /* ── Preview ── */
              <div className="ds-stage-inner" style={zoom !== 100 ? { transform: `scale(${zoom / 100})`, transformOrigin: "top center" } : {}}>
                <div className={`ds-device ds-${viewport}`}>
                  {viewport !== "mobile" && (
                    <div className="ds-browser-bar">
                      <span className="ds-dots"><i /><i /><i /></span>
                      <span className="ds-url">{siteHost}.vetro.design</span>
                      <span className="ds-dots-spacer" />
                    </div>
                  )}
                  <div className="ds-screen">
                    {frameHtml && <iframe key={frameHtml.length} title="design-preview" srcDoc={frameHtml} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" className="design-frame" />}
                    {streaming && !frameHtml && (
                      <div className="ds-building">
                        <div className="ds-skeleton" aria-hidden="true">
                          <div className="sk-nav" /><div className="sk-hero" /><div className="sk-row"><div /><div /><div /></div>
                        </div>
                        <div className="ds-build-card">
                          <div className="ds-build-spark"><Sparkles size={18} /></div>
                          <strong>Designing the page</strong>
                          <span className="ds-build-step" key={buildStep}>{BUILD_STEPS[buildStep]}</span>
                          <div className="ds-progress"><i style={{ width: `${buildPct}%` }} /></div>
                        </div>
                      </div>
                    )}
                    {streaming && frameHtml && (
                      <div className="ds-build-bar" role="status">
                        <Sparkles size={14} />
                        <span>{BUILD_STEPS[buildStep]}</span>
                        <span className="ds-progress"><i style={{ width: `${buildPct}%` }} /></span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Toast */}
            {toast && (
              <div className="ds-toast-wrap">
                <div className={`ds-toast${toast ? "" : " ds-toast-out"} ${toast.type}`}>{toast.msg}</div>
              </div>
            )}
          </main>

          {/* Design inspector sidebar */}
          {showInspector && hasDesign && (
            <div className="ds-inspector">
              <div className="ds-inspector-head">
                <span>Inspector</span>
                <button className="ds-icon-btn" style={{ width: 24, height: 24, borderRadius: 6 }} onClick={() => setShowInspector(false)}><X size={13} /></button>
              </div>
              <div className="ds-inspector-body">
                {!inspectorTokens ? (
                  <div className="ds-inspector-empty">Loading…</div>
                ) : (
                  <>
                    {inspectorTokens.title && (
                      <div className="ds-insp-section">
                        <div className="ds-insp-label">Page</div>
                        <div className="ds-insp-row"><span className="ds-insp-key">Title</span><span className="ds-insp-val" style={{ maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{inspectorTokens.title}</span></div>
                        {inspectorTokens.headline && <div className="ds-insp-row"><span className="ds-insp-key">H1</span><span className="ds-insp-val" style={{ maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{inspectorTokens.headline}</span></div>}
                      </div>
                    )}
                    {inspectorTokens.colors.length > 0 && (
                      <div className="ds-insp-section">
                        <div className="ds-insp-label">Colours</div>
                        <div className="ds-insp-colors">
                          {inspectorTokens.colors.map((c, i) => (
                            <div key={i} className="ds-insp-swatch" style={{ background: c }} title={c}
                              onClick={() => { navigator.clipboard.writeText(c); showToast(`Copied ${c}`, "success"); }} />
                          ))}
                        </div>
                      </div>
                    )}
                    {inspectorTokens.fonts.length > 0 && (
                      <div className="ds-insp-section">
                        <div className="ds-insp-label">Fonts</div>
                        <div className="ds-insp-fonts">
                          {inspectorTokens.fonts.map((f, i) => <div key={i} className="ds-insp-font-item">{f}</div>)}
                        </div>
                      </div>
                    )}
                    <div className="ds-insp-section">
                      <div className="ds-insp-label">Version</div>
                      <div className="ds-insp-row"><span className="ds-insp-key">v{(isPinned ? (pinnedDesign?.vi ?? 0) : allVersions.length - 1) + 1} of {allVersions.length}</span></div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Chat sidebar */}
          <aside className="ds-chat">
            <div className="ds-chat-head">
              <span>Conversation</span>
              {hasDesign && <span className="ds-chat-title" title={siteTitle}>{siteTitle}</span>}
            </div>
            <div className="ds-msgs">
              {messages.length === 0 && (
                <div className="ds-hint">
                  <Sparkles size={15} />
                  <p>Try <em>"A pricing page with 3 tiers"</em>, then refine: <em>"make the buttons rounded and purple"</em>.</p>
                </div>
              )}
              {messages.map((m, i) => (
                m.role === "user" ? (
                  <div key={i} className="ds-msg ds-msg-user">{m.content}</div>
                ) : (
                  <div key={i} className={`ds-msg ds-msg-ai${m.content?.startsWith("⚠️") ? " err" : ""}`}>
                    <span className="ds-ai-avatar"><Sparkles size={12} /></span>
                    <span>{assistantText(m, i) || "…"}</span>
                  </div>
                )
              ))}
              <div ref={chatEndRef} />
            </div>
            {hasDesign && !isLoading && (
              <div className="ds-refines">
                {REFINES.map(r => <button key={r} onClick={() => send(r)}>{r}</button>)}
              </div>
            )}
            <form className="ds-composer" onSubmit={e => { e.preventDefault(); send(); }}>
              <textarea
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder={hasDesign ? "Describe a change…" : "Describe what you want to design…"}
                rows={2}
                disabled={isLoading}
              />
              <button type="submit" className="ds-send" disabled={isLoading || !input.trim()} aria-label="Send">
                {isLoading ? <span className="ds-send-spin" /> : <ArrowUp size={17} />}
              </button>
            </form>
          </aside>
        </div>
      </div>
    </div>
  );
}

const DOWNLOAD_FORMATS = [
  { id: "pdf", label: "PDF", ext: ".pdf" },
  { id: "docx", label: "Word", ext: ".docx" },
  { id: "xlsx", label: "Excel", ext: ".xlsx" },
];

// Structured PDF / Word / Excel downloads for one assistant reply. `requested`
// are the formats the user asked for; those get a prominent file card, and
// every reply also carries a compact Download menu.
// The files a sent message asked for: in its words ("as an Excel sheet"), or
// through a plugin whose answer is a file (the Sheets chip → Excel).
// Only a plugin picked as a chip, or a command that makes a file (/sheet),
// gives a file; one that switched on by itself from a word ("pivot"), or a
// question command (/formula), answers in the chat.
// With a file attached, "the pdf" usually means that file ("answer the
// questions in this pdf"), so only a plain ask for a file counts.
const filesAskedBy = (userMsg) => [...new Set([
  ...requestedFileFormats(userMsg?.content || "", { attached: Array.isArray(userMsg?.files) && userMsg.files.length > 0 }),
  ...pluginFileFormats(Array.isArray(userMsg?.filePlugins) ? userMsg.filePlugins : []),
])];

function DocumentDownloads({ content, requested = [], variant = "menu" }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const run = async (format) => {
    setBusy(format);
    setError("");
    try {
      await exportDocument(format, content);
      setOpen(false);
    } catch (err) {
      if (isChunkLoadError(err)) showUpdateBanner("VetroAI was updated and this download needs the new version. Reload, then download again.");
      setError(friendlyError(err, "Download failed."));
    } finally {
      setBusy(null);
    }
  };

  if (variant === "card") {
    const formats = DOWNLOAD_FORMATS.filter((f) => requested.includes(f.id) || (f.id === "xlsx" && requested.includes("csv")));
    if (!formats.length) return null;
    const title = (String(content).match(/^#\s+(.+)$/m)?.[1] || "Your document").replace(/[*_`]/g, "").slice(0, 80);
    return (
      <div className="doc-dl-card" role="group" aria-label="Download this document">
        <div className="doc-dl-card-info">
          <span className="doc-dl-card-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M8 13h8M8 17h5" /></svg>
          </span>
          <span className="doc-dl-card-text">
            <strong>{title}</strong>
            <span>Ready to download</span>
          </span>
        </div>
        <div className="doc-dl-card-actions">
          {formats.map((f) => (
            <button key={f.id} type="button" className="doc-dl-btn" onClick={() => run(f.id)} disabled={Boolean(busy)}>
              {busy === f.id ? "Preparing…" : `Download ${f.label}`}
            </button>
          ))}
        </div>
        {error && <p className="doc-dl-error">{error}</p>}
      </div>
    );
  }

  return (
    <span className="doc-dl-menu-wrap">
      <button type="button" className="msg-action-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} title="Download as a file" aria-label="Download as a file">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>
        <span>Download</span>
      </button>
      {open && (
        <span className="doc-dl-menu" role="menu">
          {DOWNLOAD_FORMATS.map((f) => (
            <button key={f.id} type="button" role="menuitem" onClick={() => run(f.id)} disabled={Boolean(busy)}>
              {busy === f.id ? "Preparing…" : <>{f.label} <small>{f.ext}</small></>}
            </button>
          ))}
          {error && <span className="doc-dl-error">{error}</span>}
        </span>
      )}
    </span>
  );
}

// ─── PERSONA SWITCHER (Quick-pick AI personality) ─────────────────────────────
function PersonaSwitcher({ currentPersonaId, onSelect, onClose, onCreateNew }) {
  const [tab, setTab] = useState("preset");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("🤖");
  const [prompt, setPrompt] = useState("");
  const custom = getCustomPersonas();

  const save = () => {
    if (!name.trim() || !prompt.trim()) return;
    const id = `custom_${Date.now()}`;
    const all = [...custom, { id, name: name.trim(), avatar, prompt: prompt.trim(), color: "#7c3aed" }];
    saveCustomPersonas(all);
    onSelect({ id, name: name.trim(), avatar, prompt: prompt.trim(), color: "#7c3aed" });
    onClose();
  };

  const allPersonas = [...DEFAULT_PERSONAS, ...custom];

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 520 }}>
        <div className="modal-topbar">
          <h3 className="modal-title">🎭 AI Persona</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><XIcon /></button>
        </div>
        <div className="modal-body" style={{ gap: 0 }}>
          <div style={{ display: "flex", gap: 8, padding: "0 0 16px" }}>
            <button className={`booking-dur-btn${tab === "preset" ? " active" : ""}`} onClick={() => setTab("preset")}>Presets</button>
            <button className={`booking-dur-btn${tab === "create" ? " active" : ""}`} onClick={() => setTab("create")}>+ Create New</button>
          </div>
          {tab === "preset" && (
            <div className="persona-grid">
              {allPersonas.map(p => (
                <div key={p.id} className={`persona-card${currentPersonaId === p.id ? " active" : ""}`} style={{ "--pc": p.color }} onClick={() => { onSelect(p); onClose(); }}>
                  <span className="persona-avatar">{p.avatar}</span>
                  <span className="persona-name">{p.name}</span>
                  {currentPersonaId === p.id && <span className="persona-check"><CheckIcon /></span>}
                </div>
              ))}
            </div>
          )}
          {tab === "create" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="field-group">
                <label className="field-label">Name</label>
                <input className="field-input" placeholder="My Custom AI…" value={name} onChange={e => setName(e.target.value)} />
              </div>
              <div className="field-group">
                <label className="field-label">Avatar</label>
                <div className="av-grid" style={{ gridTemplateColumns: "repeat(8, 1fr)" }}>
                  {["🤖","🦊","🐼","🦁","🌟","🔥","💎","🚀","🌈","🎨","🦋","🐉","🌙","⚡","🧠","🎯"].map(a => (
                    <button key={a} className={`av-opt${avatar === a ? " sel" : ""}`} onClick={() => setAvatar(a)}>{a}</button>
                  ))}
                </div>
              </div>
              <div className="field-group">
                <label className="field-label">System Prompt</label>
                <textarea className="field-textarea" placeholder="You are a helpful AI that…" value={prompt} onChange={e => setPrompt(e.target.value)} style={{ minHeight: 80 }} />
              </div>
              <div className="modal-footer">
                <button className="btn-ghost" onClick={onClose}>Cancel</button>
                <button className="btn-primary" onClick={save} disabled={!name.trim() || !prompt.trim()}>Save Persona</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── CONTEXT WINDOW BAR ────────────────────────────────────────────────────────
function ContextWindowBar({ messages, maxCtx = 32000 }) {
  const used = estimateTokens(messages);
  const pct  = Math.min((used / maxCtx) * 100, 100);
  const color = pct > 85 ? "#ef4444" : pct > 60 ? "#f59e0b" : "var(--accent)";
  return (
    <div className="ctx-bar" title={`~${used.toLocaleString()} / ${maxCtx.toLocaleString()} tokens used`}>
      <div className="ctx-bar-fill" style={{ width: `${pct}%`, background: color }} />
      <span className="ctx-bar-label">{used.toLocaleString()} tokens</span>
    </div>
  );
}

// ─── CONVERSATION SUMMARY (Gemini-style one-click TL;DR) ─────────────────────
function SummaryPanel({ messages, onClose, addToast }) {
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const userMsgs = messages.filter(m => m.role === "user").map(m => m.content).join("\n").slice(0, 3000);
    const ctrl = new AbortController();

    setLoading(true);
    const summaryFd = new FormData();
    summaryFd.append("input", "Create a concise TL;DR summary of this conversation. Use bullet points. Max 150 words.");
    summaryFd.append("messages", JSON.stringify([{ role: "user", content: userMsgs }]));
    summaryFd.append("provider", "Auto");
    summaryFd.append("mode", "summarize");
    fetch(API + "/chat", { headers: authHeaders(),
      method: "POST",
      body: summaryFd,
      signal: ctrl.signal
    })
    .then(async res => {
      if (!res.ok) throw new Error("Summary failed");
      if (!res.body) throw new Error("The server returned an empty response stream.");
      const reader = res.body.getReader();
      let streamError = "";
      const result = await readSSEStream(
        reader,
        setSummary,
        () => {},
        (message) => { streamError = message; },
        () => !ctrl.signal.aborted,
        "summary"
      );
      if (!result.trim()) throw new Error(streamError || "The AI returned an empty summary.");
    })
    .catch(() => setSummary("Unable to generate summary."))
    .finally(() => setLoading(false));

    return () => ctrl.abort();
  }, [messages]);

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 480 }}>
        <div className="modal-topbar">
          <h3 className="modal-title">📋 Conversation Summary</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><XIcon /></button>
        </div>
        <div className="modal-body">
          {loading && <TypingIndicator text="Summarizing…" />}
          <div className="bubble bg-slate-800 md:bg-[var(--bg-hover)] text-slate-200 md:text-[var(--ink)]" style={{ padding: 16, borderRadius: 12 }}>
            <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[[rehypeKatex, KATEX_OPTIONS]]}>{summary || "…"}</ReactMarkdown>
          </div>
          <div className="modal-footer">
            <button className="btn-ghost" onClick={() => { navigator.clipboard.writeText(summary); addToast("Summary copied!", "success", 2000); }}>
              <CopyIcon /> Copy
            </button>
            <button className="btn-primary" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}

const SPACE_ICONS = [
  { id: "Globe", icon: Globe },
  { id: "Terminal", icon: Terminal },
  { id: "Brain", icon: Brain },
  { id: "Rocket", icon: Rocket },
  { id: "Heart", icon: Heart },
  { id: "Shield", icon: Shield },
  { id: "Compass", icon: Compass }
];
const SPACE_COLORS = ["#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#64748b"];

// ─── SPACE MODAL ────────────────────────────────────────────────────────────
function SpaceModal({ space, onSave, onClose, onDelete }) {
  const [name, setName] = useState(space ? space.name : "");
  const [mode, setMode] = useState(space ? space.mode : MODES_LIST[0].id);
  const [prompt, setPrompt] = useState(space ? space.systemPrompt : "");
  const [files, setFiles] = useState(space ? space.files || [] : []);
  const [color, setColor] = useState(space ? space.color || SPACE_COLORS[0] : SPACE_COLORS[0]);
  const [icon, setIcon] = useState(space ? space.icon || SPACE_ICONS[0].id : SPACE_ICONS[0].id);

  const [fileError, setFileError] = useState("");
  // Knowledge files are kept as text. They used to be read with readAsText
  // whatever they were, so a PDF or Word file became pages of binary noise.
  const handleFileUpload = async (e) => {
    const newFiles = Array.from(e.target.files);
    e.target.value = "";
    const failed = [];
    for (const file of newFiles) {
      try {
        const content = await knowledgeFileText(file);
        setFiles(prev => [...prev, { name: file.name, type: "text/plain", content }]);
      } catch {
        failed.push(file.name);
      }
    }
    setFileError(failed.length ? `Couldn't read ${failed.join(", ")} — use text, code, PDF, Word, PowerPoint or Excel files.` : "");
  };

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 500, maxWidth: "90%" }}>
        <div className="modal-topbar">
          <h3 className="modal-title">{space ? "Edit Space" : "New Space"}</h3>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="modal-body" style={{ padding: 20, gap: 16, flexShrink: 1, minHeight: 0 }}>
          <div style={{ display: "flex", gap: 16 }}>
            <div style={{ flex: 1 }}>
              <label className="provider-label">Name</label>
              <input className="sys-prompt-textarea" style={{ minHeight: "auto", height: 40 }} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Coding Space" />
            </div>
          </div>
          <div>
            <label className="provider-label">Icon & Color</label>
            <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 8 }}>
              {SPACE_ICONS.map(I => (
                <button key={I.id} onClick={() => setIcon(I.id)} style={{ background: icon === I.id ? "rgba(255,255,255,0.15)" : "transparent", border: "none", color: "var(--ink)", padding: 6, borderRadius: 6, cursor: "pointer" }}>
                  <I.icon size={20} />
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              {SPACE_COLORS.map(c => (
                <button key={c} onClick={() => setColor(c)} style={{ width: 24, height: 24, borderRadius: "50%", background: c, border: color === c ? "2px solid white" : "none", cursor: "pointer", padding: 0 }} />
              ))}
            </div>
          </div>
          <div>
            <label className="provider-label">System Prompt / Instructions</label>
            <textarea className="sys-prompt-textarea" style={{ height: 120 }} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="You are a Python expert..." />
          </div>
          <div>
            <label className="provider-label">Knowledge Files ({files.length})</label>
            <input type="file" multiple onChange={handleFileUpload} accept={KNOWLEDGE_ACCEPT} style={{ marginBottom: 8, fontSize: "0.85rem", color: "var(--ink-2)" }} />
            {fileError && <p style={{ margin: "0 0 8px", fontSize: "0.8rem", color: "#ef4444" }}>{fileError}</p>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {files.map((f, i) => (
                <div key={i} className="mode-pill" style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px" }}>
                  <FileText size={12} /> {f.name}
                  <button onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} style={{ background: "none", border: "none", color: "var(--ink-4)", cursor: "pointer", display: "flex", alignItems: "center" }}><X size={12} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", flexShrink: 0, padding: "12px 20px" }}>
          {space ? <button className="btn-ghost" onClick={() => onDelete(space.id)} style={{ color: "#ef4444" }}>Delete Space</button> : <div></div>}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn-primary" onClick={() => {
              if (!name.trim()) return;
              onSave({ id: space ? space.id : Date.now().toString(), name, mode, systemPrompt: prompt, files, color, icon });
            }}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── SPACES PANEL (Claude-style "Projects") ─────────────────────────────────────
function SpacesPanel({ spaces, currentSpaceId, onOpenSpace, onNewSpace, onEditSpace, onDeleteSpace, onClose }) {
  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal spaces-modal" role="dialog" aria-modal="true" aria-label="Projects" style={{ width: 640, maxWidth: "92%", maxHeight: "85vh" }}>
        <div className="modal-topbar">
          <h3 className="modal-title"><FolderClosed size={17} /> Projects</h3>
          <button type="button" className="modal-x" onClick={onClose} aria-label="Close projects" title="Close"><X size={18} /></button>
        </div>
        <div className="modal-body" style={{ gap: 14 }}>
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--ink-3)" }}>
            Projects keep chats, instructions, and knowledge files together for a specific task.
          </p>
          {spaces.length === 0 ? (
            // One centred empty state with one button.
            <div className="spaces-empty">
              <div className="spaces-empty-icon" aria-hidden="true"><FolderClosed size={26} /></div>
              <p className="spaces-empty-title">No projects yet</p>
              <p className="spaces-empty-text">Create one to keep related chats, instructions and files together.</p>
              <button type="button" className="spaces-empty-btn" onClick={onNewSpace}><Plus size={16} /> New project</button>
            </div>
          ) : (
          <div className="spaces-grid">
            <button className="space-card space-card-new" onClick={onNewSpace}>
              <Plus size={22} />
              <span>New project</span>
            </button>
            {spaces.map(sp => {
              const Icon = (SPACE_ICONS.find(i => i.id === sp.icon) || SPACE_ICONS[0]).icon;
              const isActive = sp.id === currentSpaceId;
              return (
                <div key={sp.id} className={`space-card${isActive ? " space-card-active" : ""}`} onClick={() => onOpenSpace(sp.id)}>
                  <div className="space-card-icon" style={{ background: `${sp.color || SPACE_COLORS[0]}22`, color: sp.color || SPACE_COLORS[0] }}>
                    <Icon size={18} />
                  </div>
                  <div className="space-card-body">
                    <span className="space-card-name">{sp.name}</span>
                    <span className="space-card-meta">{sp.files?.length ? `${sp.files.length} file${sp.files.length === 1 ? "" : "s"}` : "No knowledge files"}</span>
                  </div>
                  <div className="space-card-actions">
                    <button onClick={(e) => { e.stopPropagation(); onEditSpace(sp); }} title="Edit project" aria-label="Edit project"><Pencil size={13} /></button>
                    <button onClick={(e) => { e.stopPropagation(); onDeleteSpace(sp.id); }} title="Delete project" aria-label="Delete project" style={{ color: "#ef4444" }}><Trash2 size={13} /></button>
                  </div>
                  {isActive && <span className="space-card-badge">Active</span>}
                </div>
              );
            })}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── WORKSPACE POPUP ────────────────────────────────────────────────────────────

// The model menu, laid out like Claude's: a few featured models, then Effort
// and More models as submenus. There is no Mode menu any more: the app picks
// the workflow (search, research, code, data, summary) for each message
// (lib/autoMode.js). Every model is still rendered as a .ws-model-option and
// every effort as a .ws-effort-option (the More models / Effort submenus are
// in the DOM even while closed): the phone picker (mobileModelPicker.js)
// builds its own screen from them.
const FEATURED_MODELS = ["Auto", CLAUDE_FABLE_PROVIDER, "GPT-5.6 Sol", HAIKU_55_PROVIDER, "Gemini 3.1 Pro"];

function WorkspacePopup({ currentProvider, currentEffort, onSelectProvider, onSelectEffort, onClose, variant }) {
  const [isClosing, setIsClosing] = useState(false);
  const [submenu, setSubmenu] = useState(null); // "effort" | "models" | null
  // Placed on the page (a portal) where it fits: above the model button when
  // there is room, else below; side menus open towards the free side. Inside
  // the composer it was cut off at the top of a short window.
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const [place, setPlace] = useState(null);
  // Phones get a bottom sheet, like Claude's app; side menus slide in inside it.
  const [isPhone, setIsPhone] = useState(() => typeof window !== "undefined" && window.innerWidth <= 768);
  useEffect(() => {
    const onResize = () => setIsPhone(window.innerWidth <= 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  // Drag the sheet's handle down to close it.
  const drag = useRef(null);
  const [dragY, setDragY] = useState(0);
  const onDragStart = (e) => { drag.current = e.touches[0].clientY; };
  const onDragMove = (e) => { if (drag.current != null) setDragY(Math.max(0, e.touches[0].clientY - drag.current)); };
  const onDragEnd = () => { if (dragY > 90) handleClose(); setDragY(0); drag.current = null; };
  React.useLayoutEffect(() => {
    const position = () => {
      const anchor = anchorRef.current?.parentElement;
      const menu = menuRef.current;
      if (!anchor || !menu || window.innerWidth <= 768) { setPlace(null); return; }
      const rect = anchor.getBoundingClientRect();
      const gap = 8, edge = 10;
      const w = menu.offsetWidth;
      const h = menu.scrollHeight;
      const above = rect.top - gap - edge;
      const below = window.innerHeight - rect.bottom - gap - edge;
      const up = above >= h || above >= below;
      const room = Math.max(up ? above : below, 160);
      const height = Math.min(h, room);
      const top = up ? rect.top - gap - height : rect.bottom + gap;
      const left = Math.min(Math.max(edge, rect.right - w), window.innerWidth - w - edge);
      const side = left >= 320 ? "left" : window.innerWidth - (left + w) >= 320 ? "right" : "over";
      setPlace({ top, left, maxHeight: room, up, side, avail: up ? rect.top - gap - edge : window.innerHeight - top - edge });
    };
    position();
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      setSubmenu((open) => { if (!open) handleClose(); return null; });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(onClose, 100);
  };

  const providerMeta = {
    Auto: ["V", "Smart routing"],
    "GPT-5.6 Sol": ["S", "Flagship · hardest tasks"],
    "GPT-5.6 Terra": ["T", "Balanced · everyday work"],
    "GPT-5.6 Luna": ["L", "Fast · lightweight tasks"],
    "GPT-5.3 Codex": ["</>", "Primary coding model"],
    [CLAUDE_FABLE_PROVIDER]: ["C", "Frontier reasoning · RapidAPI"],
    [VETROAI_PROVIDER]: ["V", "VetroAI · fast everyday model"],
    [AIROUTER_PROVIDER]: ["D", "DeepSeek · fast, via AI Router"],
    [LING_PROVIDER]: ["L", "inclusionAI · fast and efficient"],
    [GROK_420_PROVIDER]: ["G", "xAI · fast answers, via AI Router"],
    [HAIKU_55_PROVIDER]: ["C", "Anthropic · fast and smart, via AI Router"],
    Groq: ["Q", "Fast responses"],
    Gemini: ["✦", "Google AI"],
    [SARVAM_105B_PROVIDER]: ["स", "Sarvam AI · Indian languages"],
    [SARVAM_105B_CHAT_PROVIDER]: ["स", "Sarvam AI · quick conversations"],
    [BEDROCK_PROVIDER]: ["A", "Amazon Bedrock · your AWS account"],
  };
  // Short lines for the featured rows, in the menu's own voice.
  const featuredDetail = {
    Auto: "Picks the right model and workflow for each message",
    [CLAUDE_FABLE_PROVIDER]: "For your toughest challenges",
    "GPT-5.6 Sol": "For complex work and everyday tasks",
    [HAIKU_55_PROVIDER]: "Fastest for quick answers",
    "Gemini 3.1 Pro": "Strong reasoning across text and images",
  };
  const featured = FEATURED_MODELS.filter((p) => PROVIDERS.includes(p));
  const effort = EFFORT_LEVELS.find((item) => item.id === currentEffort) || EFFORT_LEVELS[1];
  const pick = (provider) => { onSelectProvider(provider); handleClose(); };
  const inMore = !featured.includes(currentProvider);

  return (
    <>
      <span ref={anchorRef} hidden />
      {createPortal(<>
      <div className={`overlay${isPhone ? " mm-sheet-scrim" : ""}${isPhone && isClosing ? " closing" : ""}`} style={isPhone ? undefined : { background: "transparent", backdropFilter: "none", WebkitBackdropFilter: "none", padding: 0 }} onClick={handleClose}></div>
      <div ref={menuRef} className={`workspace-popup model-menu${isPhone ? " is-sheet" : ""}${submenu ? " has-sub" : ""}${variant ? ` ${variant}` : ""}${isClosing ? " closing" : ""}`} role="menu" aria-label="Model and effort"
        data-side={isPhone ? "over" : place?.side || "left"} data-v={place ? (place.up ? "up" : "down") : "up"}
        style={isPhone ? (dragY ? { transform: `translateY(${dragY}px)`, transition: "none" } : undefined)
          : place ? { position: "fixed", top: place.top, left: place.left, right: "auto", bottom: "auto", "--mm-avail": `${place.avail}px` } : { position: "fixed", visibility: "hidden" }}>
        {isPhone && (
          <div className="mm-sheet-head" onTouchStart={onDragStart} onTouchMove={onDragMove} onTouchEnd={onDragEnd}>
            <button type="button" className="mm-head-btn" aria-label={submenu ? "Back" : "Close"}
              onClick={(event) => { event.stopPropagation(); if (submenu) setSubmenu(null); else handleClose(); }}>
              {submenu ? <ArrowLeft size={24} /> : <X size={24} />}
            </button>
            <div className="mm-sheet-title">{submenu === "effort" ? "Effort" : submenu === "models" ? "More models" : "Select model"}</div>
            <span className="mm-head-btn" aria-hidden="true" />
          </div>
        )}
        <button type="button" className="ws-popup-close" onClick={handleClose} aria-label="Close model selector" hidden />
        <div className="mm-list">
          {featured.map((provider) => (
            <button type="button" key={provider} role="menuitemradio" aria-checked={currentProvider === provider}
              className={`mm-row${currentProvider === provider ? " active" : ""}`}
              onMouseEnter={() => { if (!isPhone) setSubmenu(null); }}
              onClick={(event) => { event.stopPropagation(); pick(provider); }}>
              <span className="mm-copy"><strong>{provider}</strong><small>{featuredDetail[provider] || providerMeta[provider]?.[1]}</small></span>
              {currentProvider === provider && <Check size={17} className="mm-check" />}
            </button>
          ))}
        </div>
        <div className="mm-sep" />
        <button type="button" className={`mm-row mm-sub-row${submenu === "effort" ? " open" : ""}`} aria-haspopup="menu" aria-expanded={submenu === "effort"}
          onMouseEnter={() => { if (!isPhone) setSubmenu("effort"); }}
          onClick={(event) => { event.stopPropagation(); setSubmenu((v) => (v === "effort" ? null : "effort")); }}>
          <span className="mm-label">Effort</span>
          <span className="mm-value">{effort.name}</span>
          <ChevronRight size={16} className="mm-chev" />
        </button>
        <div className="mm-sep" />
        <button type="button" className={`mm-row mm-sub-row${submenu === "models" ? " open" : ""}`} aria-haspopup="menu" aria-expanded={submenu === "models"}
          onMouseEnter={() => { if (!isPhone) setSubmenu("models"); }}
          onClick={(event) => { event.stopPropagation(); setSubmenu((v) => (v === "models" ? null : "models")); }}>
          <span className="mm-label">More models</span>
          {inMore && <span className="mm-value">{currentProvider}</span>}
          <ChevronRight size={16} className="mm-chev" />
        </button>
        <div className="mm-sep" />
        <p className="mm-foot">Auto sends each message to the right model and decides when to search the web, research, write code or analyse data.</p>

        <div className={`mm-sub mm-sub-effort${submenu === "effort" ? " open" : ""}`} role="menu" aria-label="Effort">
          <button type="button" className="mm-back" onClick={(event) => { event.stopPropagation(); setSubmenu(null); }}><ChevronLeft size={16} />Effort</button>
          {EFFORT_LEVELS.map((level) => (
            <button type="button" key={level.id} role="menuitemradio" aria-checked={currentEffort === level.id}
              className={`ws-effort-option mm-row${currentEffort === level.id ? " active" : ""}`}
              onClick={(event) => { event.stopPropagation(); onSelectEffort(level.id); setSubmenu(null); }}>
              <span className="mm-copy">
                <strong>{level.name}{level.id === "balanced" && <em className="mm-badge">Recommended</em>}{level.id === "max" && <em className="mm-badge warn"><AlertTriangle size={12} />Slowest, uses more</em>}</strong>
                <small>{level.desc}</small>
              </span>
              {currentEffort === level.id && <Check size={17} className="mm-check" />}
            </button>
          ))}
          <p className="mm-sub-foot">Higher effort means more thorough answers and deeper searches, but takes longer.</p>
        </div>

        <div className={`mm-sub mm-sub-models${submenu === "models" ? " open" : ""}`} role="menu" aria-label="More models">
          <button type="button" className="mm-back" onClick={(event) => { event.stopPropagation(); setSubmenu(null); }}><ChevronLeft size={16} />More models</button>
          <div className="mm-sub-scroll">
            {PROVIDERS.map((provider) => {
              const [mark, detail] = providerMeta[provider] || ["•", ""];
              return (
                <button
                  type="button"
                  key={provider}
                  role="menuitemradio"
                  aria-checked={currentProvider === provider}
                  className={`ws-model-option${currentProvider === provider ? " active" : ""}${featured.includes(provider) ? " mm-featured" : ""}`}
                  onClick={(event) => { event.stopPropagation(); pick(provider); }}
                >
                  <span className={`ws-model-mark model-${provider.toLowerCase().replace(/\s+/g, "-")}`}>{mark}</span>
                  <span className="ws-model-copy"><strong>{provider}</strong><small>{detail}</small></span>
                  <span className="ws-choice-check">{currentProvider === provider && <Check size={13} />}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      </>, document.body)}
    </>
  );
}

// The status line shown before the reply starts. The request's own sentence
// ("Analyzing the user's shared AI response") stays up. Server chatter
// ("Understanding your request", "Consulting groq...") never replaces it.
const getStatusLabel = (_status, mode, activity) => {
  const line = String(activity || "").replace(/(?:\.{3}|…)+$/, "").trim();
  if (line && !isGenericStatus(line) && !/^understanding your request$/i.test(line)) return line;
  return describeRequest({ mode });
};

// ─── NEWS PANEL ──────────────────────────────────────────────────────────────
const NEWS_CATEGORIES = ["top", "business", "technology", "sports", "entertainment", "health", "science", "politics"];
// A pseudo-category, never sent to the API — selecting it switches the feed
// to the locally-saved list instead of fetching.
const SAVED_TAB = "saved";
const NEWS_CATEGORY_LABELS = { top: "Top Stories", technology: "Tech", science: "Science" };
// Whatever the backend accepts (`/^[a-z]{2}$/`, see externalDataController.js);
// this is just the subset worth offering as a quick picker.
const NEWS_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "hi", label: "हिन्दी" },
  { code: "ta", label: "தமிழ்" },
  { code: "ar", label: "العربية" },
  { code: "pt", label: "Português" },
  { code: "zh", label: "中文" },
];
// A stable identity for an article across re-fetches — used for the saved
// list, the "currently listening" marker and React keys alike. Providers
// don't all send article_id (see newsProviders.js), so the link is the
// fallback that's actually always unique.
const newsArticleId = (article) => article?.article_id || article?.link || "";

const timeAgo = (dateStr) => {
  if (!dateStr) return "";
  // The API returns pubDate in UTC without a Z (e.g. "2026-06-26 07:30:00")
  // Replace space with T and append Z so it parses correctly in local time
  const utcStr = dateStr.includes("Z") ? dateStr : dateStr.replace(" ", "T") + "Z";
  const diff = Date.now() - new Date(utcStr).getTime();

  // If diff is negative (due to clock skew or future dates), just say "Just now"
  if (diff < 0) return "Just now";

  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
};

// When no photo can be found (the backend already tries the article page's own
// preview image), the card shows the story's topic instead of a bare letter:
// an icon picked from the article's category, else from words in the headline.
const NEWS_TOPICS = [
  { id: "conflict", Icon: Swords, label: "World", bg: "linear-gradient(135deg, #7F1D1D 0%, #B45309 100%)", words: /\b(war|wars|military|missile|strike|strikes|army|troops|attack|conflict|ceasefire|defen[cs]e|nato|pentagon|iran|israel|gaza|ukraine|russia)\b/i },
  { id: "politics", Icon: Landmark, label: "Politics", bg: "linear-gradient(135deg, #1E3A8A 0%, #6D28D9 100%)", words: /\b(election|senate|congress|parliament|minister|president|gop|democrat|republican|government|policy|vote|lok sabha|bjp|campaign)\b/i },
  { id: "sports", Icon: Trophy, label: "Sports", bg: "linear-gradient(135deg, #047857 0%, #0EA5E9 100%)", words: /\b(cricket|football|soccer|match|league|cup|olympic|games|tennis|nba|nfl|ipl|goal|tournament|medal|athlet\w*|coach)\b/i },
  { id: "business", Icon: TrendingUp, label: "Business", bg: "linear-gradient(135deg, #065F46 0%, #15803D 100%)", words: /\b(market|markets|stock|stocks|shares|economy|inflation|rbi|fed|bank|earnings|revenue|profit|ipo|startup|funding|trade|tariff|sensex|nifty)\b/i },
  { id: "technology", Icon: Cpu, label: "Technology", bg: "linear-gradient(135deg, #312E81 0%, #0891B2 100%)", words: /\b(ai|tech|software|app|apple|google|microsoft|openai|chip|chips|smartphone|iphone|android|cyber|robot|startup|gadget)\b/i },
  { id: "health", Icon: HeartPulse, label: "Health", bg: "linear-gradient(135deg, #9D174D 0%, #E11D48 100%)", words: /\b(health|hospital|doctor|virus|disease|vaccine|covid|cancer|medical|patients?|who)\b/i },
  { id: "science", Icon: Atom, label: "Science", bg: "linear-gradient(135deg, #0F766E 0%, #4338CA 100%)", words: /\b(science|space|nasa|isro|research|scientists?|planet|climate|study|discovery)\b/i },
  { id: "entertainment", Icon: Clapperboard, label: "Entertainment", bg: "linear-gradient(135deg, #86198F 0%, #DB2777 100%)", words: /\b(film|movie|actor|actress|bollywood|hollywood|music|album|series|netflix|celebrity|box office|trailer)\b/i },
  { id: "weather", Icon: CloudSun, label: "Weather", bg: "linear-gradient(135deg, #0369A1 0%, #38BDF8 100%)", words: /\b(weather|rain|monsoon|storm|cyclone|flood|heatwave|temperature|snow)\b/i },
  { id: "travel", Icon: Plane, label: "Travel", bg: "linear-gradient(135deg, #1D4ED8 0%, #0EA5E9 100%)", words: /\b(flight|airline|airport|travel|tourism|visa)\b/i },
  { id: "auto", Icon: Car, label: "Auto", bg: "linear-gradient(135deg, #374151 0%, #B91C1C 100%)", words: /\b(car|cars|ev|tesla|auto|vehicle|motors?)\b/i },
  { id: "crime", Icon: Scale, label: "Law", bg: "linear-gradient(135deg, #3F3F46 0%, #52525B 100%)", words: /\b(court|judge|police|arrest\w*|crime|lawsuit|trial|verdict|supreme court)\b/i },
];
const NEWS_TOPIC_DEFAULT = { id: "news", Icon: Newspaper, label: "News", bg: "linear-gradient(135deg, #334155 0%, #64748B 100%)" };
const NEWS_CATEGORY_TOPIC = { business: "business", technology: "technology", sports: "sports", entertainment: "entertainment", health: "health", science: "science", politics: "politics", world: "conflict", environment: "weather", crime: "crime" };

function topicForArticle(article) {
  const categories = [].concat(article.category || []).map((c) => String(c).toLowerCase());
  const text = `${article.title || ""} ${article.description || ""}`;
  const byWords = NEWS_TOPICS.find((t) => t.words.test(article.title || "")) || NEWS_TOPICS.find((t) => t.words.test(text));
  const byCategory = categories.map((c) => NEWS_TOPICS.find((t) => t.id === NEWS_CATEGORY_TOPIC[c])).find(Boolean);
  // A headline about a war filed under "top" should still read as world news,
  // so specific words win over a generic category.
  return byWords || byCategory || NEWS_TOPIC_DEFAULT;
}

// "5 min ago" / "3 hr ago" / "2 days ago", the long form the Discover-style
// footer uses.
// ─── Duplicate stories (mirrors dedupeArticles in backend/newsProviders.js) ─
// Feeds repeat a story under different ids and links — syndicated copies,
// AMP/tracking-tagged URLs, headlines carrying the outlet's name — and the
// endless feed pulls several categories that share stories. Same cleaned
// link, same cleaned headline, or near-identical headline words = same story.
const NEWS_TRACKING_PARAM = /^(utm_[a-z]+|fbclid|gclid|mc_[a-z]+|ref|ref_src|cmpid|ito|ncid|taid|output[Tt]ype|amp)$/i;
const NEWS_STOP_WORDS = new Set("the a an and or of to in on for with at by from as is are was were be been it its this that these those after over into than about amid says said new".split(" "));
const newsLinkKey = (url) => {
  try {
    const u = new URL(String(url));
    for (const key of [...u.searchParams.keys()]) if (NEWS_TRACKING_PARAM.test(key)) u.searchParams.delete(key);
    const path = u.pathname.replace(/\/amp\/?$/i, "/").replace(/\.amp(\.html?)?$/i, "$1").replace(/\/+$/, "");
    return `${u.hostname.replace(/^(www|m|amp)\./, "")}${path}${u.search}`.toLowerCase();
  } catch { return ""; }
};
const newsHeadlineKey = (title) => String(title || "").toLowerCase().trim()
  .replace(/\s+[-|–—:]\s+[^-|–—:]{2,60}$/u, (tail) => (tail.trim().split(/\s+/).length <= 7 ? "" : tail))
  .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const newsStem = (w) => (w.length > 4 ? w.replace(/(ies|es|s)$/, (m) => (m === "ies" ? "y" : "")) : w);
const newsHeadlineWords = (key) => new Set(key.split(" ").filter((w) => w.length > 2 && !NEWS_STOP_WORDS.has(w)).map(newsStem));
const similarNewsHeadlines = (a, b) => {
  if (a.size < 4 || b.size < 4) return false;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared / (a.size + b.size - shared) >= 0.75;
};
const emptyNewsSeen = () => ({ keys: new Set(), words: [] });
const newsIsSeen = (seen, a) => {
  const id = newsArticleId(a), link = newsLinkKey(a.link), headline = newsHeadlineKey(a.title);
  if ((id && seen.keys.has(`id:${id}`)) || (link && seen.keys.has(`l:${link}`)) || (headline && seen.keys.has(`h:${headline}`))) return true;
  const words = newsHeadlineWords(headline);
  return seen.words.some((w) => similarNewsHeadlines(w, words));
};
const newsMarkSeen = (seen, a) => {
  const id = newsArticleId(a), link = newsLinkKey(a.link), headline = newsHeadlineKey(a.title);
  if (id) seen.keys.add(`id:${id}`);
  if (link) seen.keys.add(`l:${link}`);
  if (headline) { seen.keys.add(`h:${headline}`); seen.words.push(newsHeadlineWords(headline)); }
};

// Publish time in ms. newsdata sends "YYYY-MM-DD HH:MM:SS" in UTC with no zone.
const newsTime = (dateStr) => {
  if (!dateStr) return 0;
  const t = Date.parse(/Z$|[+-]\d{2}:?\d{2}$/.test(dateStr) ? dateStr : String(dateStr).replace(" ", "T") + "Z");
  return Number.isNaN(t) ? 0 : t;
};
// Stories older than this are left out of the feed so it stays current.
const NEWS_MAX_AGE_MS = 3 * 24 * 3600 * 1000;
// Newest first, and only recent stories — unless nothing recent came back, in
// which case the (sorted) page is shown rather than an empty feed.
const freshNewsFirst = (list) => {
  const sorted = [...list].sort((a, b) => newsTime(b.pubDate) - newsTime(a.pubDate));
  const cutoff = Date.now() - NEWS_MAX_AGE_MS;
  const recent = sorted.filter((a) => !newsTime(a.pubDate) || newsTime(a.pubDate) >= cutoff);
  return recent.length ? recent : sorted;
};

const newsAgo = (dateStr) => {
  if (!dateStr) return "";
  const mins = Math.max(0, Math.floor((Date.now() - newsTime(dateStr)) / 60000));
  if (Number.isNaN(mins)) return "";
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
};

// Photos for news cards. A feed image can fail for reasons that have nothing
// to do with the photo: outlets that block hotlinking when a foreign Referer
// is sent, or an http:// URL on an https page. So each photo is tried
// directly (without a Referer), then through an image relay that fetches it
// server-side; and a story with no photo at all asks the backend for the
// article page's own preview image.
const newsImageRelay = (url) => `https://images.weserv.nl/?url=${encodeURIComponent(url.replace(/^https?:\/\//, ""))}&w=1200&output=webp&q=78`;
const newsPreviewCache = new Map(); // article link -> Promise<string|null>
function fetchNewsPreviewImage(link) {
  if (!link) return Promise.resolve(null);
  if (!newsPreviewCache.has(link)) {
    newsPreviewCache.set(link, fetch(`${API}/news/preview-image?url=${encodeURIComponent(link)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => d?.image_url || null)
      .catch(() => null));
  }
  return newsPreviewCache.get(link);
}

function useNewsImage(article) {
  const [found, setFound] = useState(null);
  // Failures are counted per photo URL, so a new URL starts from its first source.
  const [failed, setFailed] = useState({ base: null, count: 0 });
  // The feed's own photo failed both directly and through the relay (dead
  // link, hotlink-blocked) — fall back to the article page's preview image
  // instead of leaving the card without a picture.
  const feedPhotoFailed = Boolean(article.image_url) && failed.base === article.image_url && failed.count >= 2;
  // `low_res`: the feed photo is only a small search thumbnail, blurry when
  // stretched over a card — never shown. The card keeps its topic art until
  // the article's full-size photo is found.
  const base = article.low_res
    ? found
    : ((feedPhotoFailed ? null : article.image_url) || found);
  const attempt = failed.base === base ? failed.count : 0;

  useEffect(() => {
    if ((article.image_url && !feedPhotoFailed && !article.low_res) || !article.link) return undefined;
    let alive = true;
    fetchNewsPreviewImage(article.link).then(url => { if (alive && url && url !== article.image_url) setFound(url); });
    return () => { alive = false; };
  }, [article.image_url, article.link, article.low_res, feedPhotoFailed]);

  const sources = base ? [base, newsImageRelay(base)] : [];
  const src = sources[attempt] || null;
  const onError = () => setFailed(f => ({ base, count: (f.base === base ? f.count : 0) + 1 }));
  return { src, onError };
}

// One Discover-style story: a large rounded photo, a serif headline, a short
// summary that expands in place, and a footer with time, Listen, share and a
// "more" menu. Shared by the lead story, the feed and the Saved tab.
function NewsCard({ article, featured, saved, onToggleSave, listening, onToggleListen, onAskAI }) {
  const [copied, setCopied] = useState(false);
  const { src: imageSrc, onError: onImageError } = useNewsImage(article);
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const topic = topicForArticle(article);
  const TopicIcon = topic.Icon;
  const source = article.source_name || article.source_id || "";
  const desc = (article.description || "").trim();
  const cut = 92;
  const long = desc.length > cut;

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  const handleShare = async () => {
    const shareData = { title: article.title, text: desc || article.title, url: article.link };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch { /* user dismissed the sheet */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(article.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* clipboard unavailable — nothing more we can do */ }
  };

  // The footer is a sibling of the <a>, not inside it — a <button> inside an
  // <a> still bubbles clicks up to the link in some browsers.
  return (
    <article className={`dv-card${featured ? " dv-card-lead" : ""}`}>
      <a href={article.link} target="_blank" rel="noopener noreferrer" className="dv-card-link">
        <div className="dv-media">
          {imageSrc ? (
            <img key={imageSrc} src={imageSrc} alt="" loading={featured ? "eager" : "lazy"} referrerPolicy="no-referrer" decoding="async" onError={onImageError} />
          ) : (
            <div className="dv-media-topic" style={{ background: topic.bg }} aria-label={`${topic.label} story`}>
              <TopicIcon className="dv-topic-icon" size={featured ? 72 : 52} strokeWidth={1.4} aria-hidden="true" />
              {source && <span className="dv-topic-source">{source}</span>}
            </div>
          )}
        </div>
        {featured && <div className="dv-kicker"><span className="dv-trending">Trending now</span></div>}
        {featured ? <h2 className="dv-title">{article.title}</h2> : <h3 className="dv-title">{article.title}</h3>}
      </a>
      {desc && (
        <p className={`dv-desc${expanded ? " open" : ""}`}>
          {expanded || !long ? desc : desc.slice(0, cut).replace(/\s+\S*$/, "") + "…"}
          {long && (
            <button type="button" className="dv-more-text" onClick={() => setExpanded(v => !v)}>
              {expanded ? " See less" : " See more"}
            </button>
          )}
        </p>
      )}
      <div className="dv-foot">
        <span className="dv-time" title={source || undefined}>{newsAgo(article.pubDate)}</span>
        <div className="dv-actions">
          <button
            type="button"
            className={`dv-listen${listening ? " on" : ""}`}
            onClick={() => onToggleListen(article)}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Listen to this article"}
          >
            {listening ? <Pause size={17} /> : <HeadphonesIcon />}
            <span>{listening ? "Stop" : "Listen"}</span>
          </button>
          <span className="dv-sep" aria-hidden="true" />
          <button type="button" className="dv-icon" onClick={handleShare} title="Share" aria-label="Share article">
            {copied ? <Check size={18} /> : <ShareIcon />}
          </button>
          <div className="dv-menu-wrap" ref={menuRef}>
            <button type="button" className="dv-icon" onClick={() => setMenuOpen(v => !v)} aria-haspopup="menu" aria-expanded={menuOpen} aria-label="More options">
              <MoreVertical size={19} />
            </button>
            {menuOpen && (
              <div className="dv-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { onToggleSave(article); setMenuOpen(false); }}>
                  <BookmarkIcon /> {saved ? "Remove from saved" : "Save for later"}
                </button>
                <button type="button" role="menuitem" onClick={() => { onAskAI(article); setMenuOpen(false); }}>
                  <SparkleIcon /> Ask AI about this
                </button>
                <a role="menuitem" href={article.link} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>
                  <ExternalLink size={15} /> {source ? `Open on ${source}` : "Open original"}
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

const HeartPlusIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13.5 19.5 12 21l-7.5-7.5A5 5 0 0 1 12 6.5a5 5 0 0 1 7.5 6.5" /><path d="M18 15v6M15 18h6" />
  </svg>
);

const HeadphonesIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 18v-6a9 9 0 0 1 18 0v6" /><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
  </svg>
);

function NewsPanel({ onClose, userKey, onAskAI }) {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("top");
  const [language, setLanguage] = useState("en");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  // Saved articles are personal, read-often, write-rarely data, so a plain
  // localStorage list (via the same helper sessions/artifacts use) is enough —
  // no Firestore round-trip needed just to reopen the panel.
  const [savedArticles, setSavedArticles] = useState(() => readLocalList(userKey, "savedNews") || []);
  const [speakingId, setSpeakingId] = useState(null);

  // Endless feed: each response carries a `nextPage` cursor. When the current
  // category runs dry the feed carries on into the other categories, so
  // scrolling keeps producing stories the way Discover / Perplexity do.
  // `stream` is kept in a ref (read by the scroll handler); `feedState` is its
  // render-facing mirror.
  const streamRef = useRef({ cat: "top", query: "", lang: "en", page: null, queue: [] });
  const requestIdRef = useRef(0);
  const seenRef = useRef(emptyNewsSeen());
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedState, setFeedState] = useState("more"); // "more" | "end" | "error"
  // Bumped when a load finishes with nothing new, so the observer re-arms
  // (the sentinel is still in view and would not fire again on its own).
  const [loadTick, setLoadTick] = useState(0);
  // Stories published since the feed was loaded, found by a quiet check.
  const [newCount, setNewCount] = useState(0);
  const lastFetchRef = useRef(0);
  const feedRef = useRef(null);
  const sentinelRef = useRef(null);

  const newsUrl = (cat, query, lang, page) => {
    let url = `${API}/news/latest?language=${lang || "en"}`;
    if (query) url += `&q=${encodeURIComponent(query)}`;
    else if (cat && cat !== "top") url += `&category=${cat}`;
    if (page) url += `&page=${encodeURIComponent(page)}`;
    return url;
  };
  const storyKey = (a) => newsArticleId(a) || a.link || a.title;
  const keepNew = (list) => list.filter((a) => {
    if (!storyKey(a) || newsIsSeen(seenRef.current, a)) return false;
    newsMarkSeen(seenRef.current, a);
    return true;
  });

  const fetchNews = useCallback(async (cat, query, lang) => {
    const id = ++requestIdRef.current;
    setLoading(true);
    setLoadingMore(false);
    setError("");
    setFeedState("more");
    seenRef.current = emptyNewsSeen();
    try {
      const res = await fetch(newsUrl(cat, query, lang), { cache: "no-store" });
      if (!res.ok) throw new Error(`API error ${res.status}`);
      const data = await res.json();
      if (id !== requestIdRef.current) return;
      streamRef.current = {
        cat, query, lang,
        page: data.nextPage || null,
        // A search is one stream; a category continues into the others.
        queue: query ? [] : NEWS_CATEGORIES.filter((c) => c !== cat),
      };
      setArticles(keepNew(freshNewsFirst(data.results || [])));
      setNewCount(0);
      lastFetchRef.current = Date.now();
      if (feedRef.current) feedRef.current.scrollTop = 0;
    } catch (e) {
      if (id !== requestIdRef.current) return;
      setError("Failed to load news. Please try again.");
      console.error("News fetch error:", e);
    } finally {
      if (id === requestIdRef.current) setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- helpers only read refs

  const loadingMoreRef = useRef(false);
  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    const id = requestIdRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      // A page can be all repeats; keep going (briefly) until something new
      // turns up or every stream is exhausted.
      for (let hop = 0; hop < 6; hop++) {
        const stream = streamRef.current;
        let cat = stream.cat, page = stream.page;
        if (!page) {
          if (!stream.queue.length) { setFeedState("end"); return; }
          cat = stream.queue[0];
          page = null;
          streamRef.current = { ...stream, cat, page: null, queue: stream.queue.slice(1) };
        }
        const res = await fetch(newsUrl(cat, stream.query, stream.lang, page), { cache: "no-store" });
        if (id !== requestIdRef.current) return;
        if (!res.ok) throw new Error(`API error ${res.status}`);
        const data = await res.json();
        if (id !== requestIdRef.current) return;
        streamRef.current = { ...streamRef.current, cat, page: data.nextPage || null };
        // Later pages only add stories that are still recent.
        const cutoff = Date.now() - NEWS_MAX_AGE_MS;
        const fresh = keepNew(freshNewsFirst(data.results || []).filter((a) => !newsTime(a.pubDate) || newsTime(a.pubDate) >= cutoff));
        if (fresh.length) {
          setArticles((prev) => [...prev, ...fresh]);
          setFeedState("more");
          return;
        }
      }
      // Several pages in a row brought nothing new; try again on the next tick.
      if (id === requestIdRef.current) setLoadTick((t) => t + 1);
    } catch (e) {
      if (id === requestIdRef.current) setFeedState("error");
      console.error("News load-more error:", e);
    } finally {
      loadingMoreRef.current = false;
      if (id === requestIdRef.current) setLoadingMore(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- helpers only read refs

  // While the feed is open, look for newer stories every few minutes (and
  // when the app comes back to the foreground) and offer them with a pill,
  // rather than reshuffling the list under the reader.
  useEffect(() => {
    if (category === SAVED_TAB || debouncedQuery) return undefined;
    let alive = true;
    const check = async () => {
      if (document.hidden || loadingMoreRef.current) return;
      try {
        const res = await fetch(newsUrl(category, "", language), { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const newest = articles.reduce((max, a) => Math.max(max, newsTime(a.pubDate)), 0);
        const unseen = (data.results || []).filter((a) => !newsIsSeen(seenRef.current, a) && newsTime(a.pubDate) > newest);
        if (alive) setNewCount(unseen.length);
      } catch { /* offline — try again next time */ }
    };
    const timer = setInterval(check, 4 * 60 * 1000);
    const onVisible = () => {
      if (document.hidden) return;
      // Back after a long break: just reload rather than show a stale feed.
      if (Date.now() - lastFetchRef.current > 20 * 60 * 1000) fetchNews(category, "", language);
      else check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [category, debouncedQuery, language, articles, fetchNews]);

  // Start loading the next batch well before the reader reaches the bottom.
  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || loading || error || category === SAVED_TAB || feedState !== "more") return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore();
    }, { root: feedRef.current, rootMargin: "0px 0px 1200px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading, error, category, feedState, articles.length, loadTick, loadMore]);

  // Live search, but debounced — searching-as-you-type without firing a
  // request on every keystroke. Explicit submit (Enter, or the search icon)
  // skips the wait via handleSearch below.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 450);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (category === SAVED_TAB) return; // the Saved tab never hits the network
    fetchNews(category, debouncedQuery, language);
  }, [category, debouncedQuery, language, fetchNews]);

  // Stop reading aloud when the panel closes, not just when a card is tapped
  // again — otherwise the voice keeps going after the overlay disappears.
  useEffect(() => () => stopSpeaking(), []);

  const selectCategory = (cat) => {
    // Tapping the chip that's already selected refreshes it — the refresh
    // button is hidden on phones to keep the header uncluttered.
    if (cat === category && !searchQuery) { fetchNews(cat, "", language); return; }
    setCategory(cat);
    setSearchQuery("");
    setDebouncedQuery(""); // bypass the debounce so the category switch doesn't briefly refetch the old search
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setCategory(c => (c === SAVED_TAB ? "top" : c));
    setDebouncedQuery(searchQuery.trim());
  };

  const clearSearch = () => { setSearchQuery(""); setDebouncedQuery(""); };

  const persistSaved = (list) => {
    setSavedArticles(list);
    persistList(userKey, "savedNews", list);
  };

  const isSaved = (article) => savedArticles.some(a => newsArticleId(a) === newsArticleId(article));

  const toggleSave = (article) => {
    const id = newsArticleId(article);
    if (!id) return;
    if (isSaved(article)) {
      persistSaved(savedArticles.filter(a => newsArticleId(a) !== id));
    } else {
      persistSaved([{ ...article, savedAt: Date.now() }, ...savedArticles].slice(0, 200));
    }
  };

  const toggleListen = (article) => {
    const id = newsArticleId(article);
    stopSpeaking();
    if (speakingId === id) { setSpeakingId(null); return; }
    setSpeakingId(id);
    // Google's free voice via the backend; the browser voice if that fails.
    speakText(`${article.title}. ${article.description || ""}`, {
      onEnd: () => setSpeakingId((cur) => (cur === id ? null : cur)),
    });
  };

  // Both AI actions are grounded in exactly what the news API returned —
  // the model is told plainly that it's working from a snippet, not the full
  // article, so it doesn't present a guess as something it actually read.
  const askAboutArticle = (article) => {
    const lines = [`I found this news story: "${article.title}"`];
    const meta = [article.source_name || article.source_id, timeAgo(article.pubDate) ? `${timeAgo(article.pubDate)} ago` : null].filter(Boolean).join(" • ");
    if (meta) lines.push(meta);
    if (article.description) lines.push(`Snippet: ${article.description}`);
    lines.push(`Link: ${article.link}`);
    lines.push("");
    lines.push("Using only what's in this snippet — you don't have live access to the article — explain the background and why this matters. Say plainly if the snippet isn't enough to go on.");
    onAskAI(lines.join("\n"));
  };

  const askForBriefing = () => {
    const headlines = articles.slice(0, 8)
      .map(a => `• ${a.title}${a.source_name ? ` (${a.source_name})` : ""}`)
      .join("\n");
    const label = category === "top" || category === SAVED_TAB ? "" : `${category} `;
    onAskAI(
      `Here are today's top ${label}headlines:\n${headlines}\n\n` +
      "Based only on these headlines, write a short 3-4 sentence briefing connecting the common threads. Don't invent details the headlines don't give you."
    );
  };

  // The Saved tab never hits the network (see the fetch effect above), so a
  // search typed while it's open has to filter the already-saved list
  // client-side instead of just sitting there doing nothing.
  const savedMatches = debouncedQuery
    ? savedArticles.filter(a => `${a.title} ${a.description || ""}`.toLowerCase().includes(debouncedQuery.toLowerCase()))
    : savedArticles;
  const visibleArticles = category === SAVED_TAB ? savedMatches : articles;
  const showHero = category !== SAVED_TAB && !debouncedQuery && !loading && !error && visibleArticles.length > 0;
  const hero = showHero ? visibleArticles[0] : null;
  const rest = showHero ? visibleArticles.slice(1) : visibleArticles;

  return (
    <div className="overlay dv-overlay" onClick={e => e.target === e.currentTarget && onClose()} style={{ zIndex: 1000 }}>
      <div className="news-panel dv-panel" onClick={e => e.stopPropagation()}>
        {/* The header floats over the lead photo, like Discover: translucent
            pills, no bar behind them. */}
        <div className="dv-top">
          <div className="dv-bar">
            <div className="dv-titlepill">
              <button type="button" className="dv-round" onClick={onClose} aria-label="Close Discover"><ArrowLeft size={20} /></button>
              <h2 className="dv-heading">{category === SAVED_TAB ? "Saved" : "Discover"}</h2>
            </div>
            <div className="dv-bar-right">
              <button type="button" className={`dv-round${searchOpen || searchQuery ? " on" : ""}`} onClick={() => setSearchOpen(v => !v)} aria-label="Search news" aria-expanded={searchOpen}>
                <Search size={19} />
              </button>
              <button
                type="button"
                className={`dv-round${category === SAVED_TAB ? " on" : ""}`}
                onClick={() => setCategory(category === SAVED_TAB ? "top" : SAVED_TAB)}
                aria-label={`Saved stories${savedArticles.length ? ` (${savedArticles.length})` : ""}`}
                title="Saved stories"
              >
                <HeartPlusIcon />
                {savedArticles.length > 0 && <span className="dv-badge">{savedArticles.length}</span>}
              </button>
            </div>
          </div>

          {(searchOpen || searchQuery) && (
            <form className="dv-search" onSubmit={handleSearch}>
              <Search size={16} aria-hidden="true" />
              <input type="text" placeholder="Search news…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} autoFocus aria-label="Search news" />
              {searchQuery && <button type="button" onClick={clearSearch} aria-label="Clear search"><X size={15} /></button>}
            </form>
          )}

          <div className="dv-chips" role="tablist" aria-label="News categories">
            {NEWS_CATEGORIES.map(cat => (
              <button key={cat} type="button" role="tab" aria-selected={category === cat} className={`dv-chip${category === cat ? " on" : ""}`} onClick={() => selectCategory(cat)}>
                {NEWS_CATEGORY_LABELS[cat] || cat.charAt(0).toUpperCase() + cat.slice(1)}
              </button>
            ))}
            {category !== SAVED_TAB && articles.length > 0 && (
              <button type="button" className="dv-chip dv-chip-ai" onClick={askForBriefing}>
                <SparkleIcon /> AI briefing
              </button>
            )}
            <label className="dv-chip dv-chip-lang">
              <GlobeIcon />
              <select value={language} onChange={e => setLanguage(e.target.value)} aria-label="News language">
                {NEWS_LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
              </select>
            </label>
          </div>
        </div>

        {newCount > 0 && !loading && (
          <button type="button" className="dv-newpill" onClick={() => fetchNews(category, "", language)}>
            ↑ {newCount} new {newCount === 1 ? "story" : "stories"}
          </button>
        )}
        <div ref={feedRef} className={`dv-feed${hero && !loading && !error ? " has-hero" : ""}${searchOpen || searchQuery ? " searching" : ""}`}>
          {loading ? (
            <div className="dv-list">
              {[1, 2, 3].map(i => (
                <div key={i} className="dv-skel">
                  <div className="dv-skel-img" />
                  <div className="dv-skel-line w90" />
                  <div className="dv-skel-line w70" />
                  <div className="dv-skel-line w40" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="news-error">
              <p>{error}</p>
              <button className="btn-primary" onClick={() => fetchNews(category, debouncedQuery, language)}>Retry</button>
            </div>
          ) : visibleArticles.length === 0 ? (
            <div className="news-empty">
              <Newspaper size={40} style={{ opacity: 0.3 }} />
              <p>
                {category === SAVED_TAB
                  ? (savedArticles.length === 0
                      ? "No saved stories yet — use the ⋮ menu on any story to keep it here."
                      : "No saved stories match your search.")
                  : "No articles found"}
              </p>
            </div>
          ) : (
            <div className="dv-list">
              {hero && (
                <NewsCard
                  article={hero}
                  featured
                  saved={isSaved(hero)}
                  onToggleSave={toggleSave}
                  listening={speakingId === newsArticleId(hero)}
                  onToggleListen={toggleListen}
                  onAskAI={askAboutArticle}
                />
              )}
              {rest.map((article, i) => (
                <NewsCard
                  key={storyKey(article) || i}
                  article={article}
                  saved={isSaved(article)}
                  onToggleSave={toggleSave}
                  listening={speakingId === newsArticleId(article)}
                  onToggleListen={toggleListen}
                  onAskAI={askAboutArticle}
                />
              ))}
              {category !== SAVED_TAB && (
                <div className="dv-more" ref={sentinelRef}>
                  {feedState === "error" ? (
                    <button type="button" className="dv-more-retry" onClick={() => { setFeedState("more"); loadMore(); }}>Couldn't load more stories — tap to retry</button>
                  ) : feedState === "end" && !loadingMore ? (
                    <p className="dv-more-end">You're all caught up</p>
                  ) : (
                    <div className="dv-skel" aria-label="Loading more stories">
                      <div className="dv-skel-img" />
                      <div className="dv-skel-line w90" />
                      <div className="dv-skel-line w70" />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── LIVE SPORTS SCORES ──────────────────────────────────────────────
const FOOTBALL_QUERY_RE = /\b(football|soccer|premier\s*league|la\s*liga|serie\s*a|bundesliga|champions\s*league|fifa|epl|ucl|europa|messi|ronaldo|neymar|goal\s*keeper)\b/i;
const CRICKET_QUERY_RE = /\b(cricket|ipl|odi|t20|test\s*match|bcci|bpl|psl|big\s*bash|ashes|cwc|wtc|rcb|csk|mi\b|kkr|srh|dc\b|pbks|gt\b|lsg|rr\b|innings|wicket|batsman|bowler|batting|bowling|virat|rohit|dhoni|sachin)\b/i;
const GENERIC_SPORTS_RE = /\b(live\s*scor|score|match|playing|vs\b|versus|fixture|world\s*cup|league)\b/i;

function isFootballQuery(text) {
  return FOOTBALL_QUERY_RE.test(text);
}
function isCricketQuery(text) {
  return CRICKET_QUERY_RE.test(text);
}
function isSportsQuery(text) {
  return FOOTBALL_QUERY_RE.test(text) || CRICKET_QUERY_RE.test(text) || GENERIC_SPORTS_RE.test(text);
}

async function fetchLiveFootball() {
  try {
    const res = await fetch(`${API}/football/fixtures?scope=live`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.response || []).slice(0, 8).map(m => ({ ...m, _sport: "football" }));
  } catch { return []; }
}

async function fetchTodayFootball() {
  try {
    const res = await fetch(`${API}/football/fixtures?scope=today`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.response || []).slice(0, 12).map(m => ({ ...m, _sport: "football" }));
  } catch { return []; }
}

async function fetchLiveCricket(apiBase) {
  try {
    const res = await fetch(`${apiBase}/cricket/live`);
    if (!res.ok) return [];
    const data = await res.json();
    const matches = data.data?.matches || data.matches || [];
    if (!matches.length) return [];
    return matches.map(m => ({ ...m, _sport: "cricket" }));
  } catch (e) {
    console.warn("Cricket fetch failed:", e.message);
    return [];
  }
}

async function fetchAllLiveScores(apiBase, query) {
  const wantsCricket = isCricketQuery(query);
  const wantsFootball = isFootballQuery(query);
  const isGeneric = !wantsCricket && !wantsFootball;

  const promises = [];
  if (wantsCricket || isGeneric) promises.push(fetchLiveCricket(apiBase));
  if (wantsFootball || isGeneric) promises.push(fetchLiveFootball().then(live => live.length > 0 ? live : fetchTodayFootball()));

  const results = await Promise.all(promises);
  return results.flat();
}

// ─── MEDICAL / HEALTH QUESTION DETECTION & AI DOCTOR API ──────────────────────
const MEDICAL_QUERY_RE = /\b(symptom|symptoms|disease|diseases|diagnosis|treatment|medicine|medication|drug|drugs|dosage|side effect|prescription|surgery|infection|fever|pain|headache|migraine|diabetes|blood pressure|hypertension|cholesterol|cancer|tumor|allergy|allergies|asthma|arthritis|depression|anxiety|insomnia|fracture|stroke|heart attack|cardiac|pneumonia|bronchitis|anemia|thyroid|kidney|liver|lung|stomach|intestin|hernia|ulcer|vitamin|deficiency|pregnant|pregnancy|contracepti|vaccine|vaccination|antibiotic|antiviral|painkiller|inhaler|insulin|dialysis|transplant|biopsy|MRI|CT scan|X-ray|ultrasound|ECG|EKG|blood test|urine test|BMI|CPR|first aid|wound|burn|rash|swelling|inflammation|nausea|vomiting|diarrhea|constipation|dehydration|obesity|malaria|dengue|typhoid|tuberculosis|HIV|AIDS|hepatitis|epilepsy|paralysis|dementia|alzheimer|parkinson|autism|ADHD|bipolar|schizophrenia|PCOS|endometriosis|menstrual|period pain|osteoporosis|scoliosis|carpal tunnel|vertigo|tinnitus|cataracts|glaucoma|psoriasis|eczema|acne|fungal|bacterial|viral|chronic|acute|benign|malignant|prognosis|pathology|radiology|cardiology|neurology|dermatology|orthopedic|pediatric|gynecolog|oncolog|urolog|gastroenterolog|pulmonolog|endocrinolog|psychiatr|ophthalm|ENT|dental|cavity|root canal|health|medical|doctor|physician|surgeon|hospital|clinic|patient|nursing|pharmacy|ambulance|emergency room|ICU|OPD|checkup|diagnos)\b/i;

const MEDICAL_SPECIALIZATION_MAP = [
  { re: /\b(brain|neuro|seizure|epilepsy|stroke|paralysis|dementia|alzheimer|parkinson|migraine|headache|concussion|spinal cord)\b/i, spec: "neurosurgery" },
  { re: /\b(heart|cardiac|cardio|ECG|EKG|heart attack|chest pain|palpitation|arrhythmia|hypertension|blood pressure|cholesterol)\b/i, spec: "cardiology" },
  { re: /\b(skin|rash|acne|eczema|psoriasis|dermat|fungal infection|hives|mole|wart|vitiligo)\b/i, spec: "dermatology" },
  { re: /\b(bone|fracture|joint|arthritis|orthoped|spine|scoliosis|osteoporosis|ligament|tendon|knee|hip replacement|carpal tunnel)\b/i, spec: "orthopedics" },
  { re: /\b(child|infant|baby|toddler|pediatr|newborn|vaccination|growth|developmental)\b/i, spec: "pediatrics" },
  { re: /\b(pregnan|gynecolog|menstrual|period|PCOS|endometriosis|fertility|ovary|uterus|cervix|contracepti|menopause|obstetric)\b/i, spec: "gynecology" },
  { re: /\b(cancer|tumor|oncolog|chemotherapy|radiation therapy|malignant|benign|biopsy|lymphoma|leukemia|carcinoma)\b/i, spec: "oncology" },
  { re: /\b(stomach|intestin|gastro|liver|hepat|pancrea|colon|bowel|diarrhea|constipation|ulcer|GERD|acid reflux|gallbladder|appendix)\b/i, spec: "gastroenterology" },
  { re: /\b(lung|pulmon|asthma|bronchitis|pneumonia|TB|tuberculosis|breathing|respiratory|COPD|inhaler|oxygen)\b/i, spec: "pulmonology" },
  { re: /\b(kidney|renal|urolog|bladder|urinary|dialysis|prostate|UTI|kidney stone)\b/i, spec: "urology" },
  { re: /\b(thyroid|diabetes|insulin|hormone|endocrin|pituitary|adrenal|metaboli)\b/i, spec: "endocrinology" },
  { re: /\b(eye|vision|ophthalm|cataract|glaucoma|retina|cornea|lasik|myopia)\b/i, spec: "ophthalmology" },
  { re: /\b(ear|nose|throat|ENT|sinus|tonsil|hearing|vertigo|tinnitus)\b/i, spec: "ent" },
  { re: /\b(tooth|teeth|dental|cavity|root canal|gum|braces|wisdom tooth|oral)\b/i, spec: "dental" },
  { re: /\b(mental|psychiatr|depression|anxiety|bipolar|schizophrenia|ADHD|OCD|PTSD|panic attack|therapy|counseling|insomnia)\b/i, spec: "psychiatry" },
  { re: /\b(surgery|surgeon|operated|operation|surgical|laparoscop|transplant|hernia)\b/i, spec: "general surgery" },
];

function isMedicalQuery(text) {
  return MEDICAL_QUERY_RE.test(text);
}

function detectMedicalSpecialization(text) {
  for (const { re, spec } of MEDICAL_SPECIALIZATION_MAP) {
    if (re.test(text)) return spec;
  }
  return "general medicine";
}

let cachedUserLocation = null;
async function getUserLocation() {
  if (cachedUserLocation) return cachedUserLocation;
  try {
    const res = await fetch("https://ipapi.co/json/");
    const data = await res.json();
    if (data.city) {
      cachedUserLocation = `${data.city}, ${data.region}`;
      return cachedUserLocation;
    }
  } catch (e) {
    console.warn("Could not fetch user location", e.message);
  }
  return "their local area";
}

async function getPreciseUserLocation() {
  if (!window.isSecureContext || !navigator.geolocation) {
    return { location: null, reason: "unsupported" };
  }

  let permissionState = "prompt";
  try {
    const permission = await navigator.permissions?.query({ name: "geolocation" });
    permissionState = permission?.state || "prompt";
  } catch {
    // Some browsers do not expose geolocation through the Permissions API.
  }

  if (permissionState === "denied") {
    return { location: null, reason: "denied" };
  }

  const attempt = (options) => new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({
        location: {
          lat: Number(coords.latitude),
          lng: Number(coords.longitude),
          accuracy: Number(coords.accuracy) || null
        },
        reason: null
      }),
      (error) => resolve({
        location: null,
        reason: error?.code === 1 ? "denied" : error?.code === 3 ? "timeout" : "unavailable"
      }),
      options
    );
  });

  // A GPS fix often times out indoors and on laptops; the network-based fix
  // that follows is quick and close enough for "places near me".
  const precise = await attempt({ enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  if (precise.location || precise.reason === "denied") return precise;
  return attempt({ enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
}

async function fetchMedicalAnswer(query, language = "en") {
  try {
    const specialization = detectMedicalSpecialization(query);
    const res = await fetch(`${API}/medical-answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, specialization, language }),
    });
    if (!res.ok) return null;
    const { data } = await res.json();
    return data;
  } catch (e) {
    console.warn("Medical API fetch failed:", e.message);
    return null;
  }
}

function CricketCard({ match }) {
  const t1 = match.team1 || {};
  const t2 = match.team2 || {};
  const statusText = match.status || "";
  const st = statusText.toLowerCase();
  const isLive = st.includes("need") || st.includes("require") || st.includes("trail") || st.includes("lead") || (t1.overs && !st.includes("won") && !st.includes("drawn") && !st.includes("no result"));
  const isResult = st.includes("won") || st.includes("drawn") || st.includes("no result") || st.includes("match tied");

  const formatScore = (t) => {
    if (t.scoreRaw) return t.scoreRaw;
    if (t.score != null) return `${t.score}${t.wickets != null ? "/" + t.wickets : ""}`;
    return "—";
  };

  return (
    <div className={`ls-card ${isLive ? "ls-card-live" : ""}`}>
      <div className="ls-card-header">
        <div className="ls-league-row">
          <span className="ls-sport-icon">🏏</span>
          <span className="ls-league-name">{match.title || match.series || "Cricket"}</span>
          {match.format && match.format !== "Unknown" && <span className="ls-format-tag">{match.format}</span>}
          {isLive && <span className="ls-live-badge">LIVE</span>}
        </div>
        {match.venue && <div className="ls-venue">{match.venue}</div>}
      </div>
      <div className="ls-divider" />
      <div className="ls-match-row">
        <div className="ls-team-side">
          <div className="ls-team-crest"><span>🏏</span></div>
          <div className={`ls-team-label ${!isResult && t1.score > (t2.score || 0) ? "ls-bold" : ""}`}>{t1.name || "Team 1"}</div>
        </div>
        <div className="ls-score-block ls-cricket-scores">
          <div className="ls-cricket-score-col">
            <div className="ls-score-big">{formatScore(t1)}</div>
            {t1.overs && <div className="ls-cricket-overs">({t1.overs})</div>}
          </div>
          <div className="ls-status-center">
            <span className={`ls-status-badge ${isLive ? "ls-live" : isResult ? "ls-ft" : "ls-ns"}`}>
              {isLive ? "LIVE" : isResult ? "Result" : match.date || "—"}
            </span>
          </div>
          <div className="ls-cricket-score-col">
            <div className="ls-score-big">{formatScore(t2)}</div>
            {t2.overs && <div className="ls-cricket-overs">({t2.overs})</div>}
          </div>
        </div>
        <div className="ls-team-side ls-team-right">
          <div className="ls-team-crest"><span>🏏</span></div>
          <div className={`ls-team-label ${!isResult && t2.score > (t1.score || 0) ? "ls-bold" : ""}`}>{t2.name || "Team 2"}</div>
        </div>
      </div>
      {statusText && <div className="ls-result">{statusText}</div>}
    </div>
  );
}

function FootballCard({ match }) {
  const home = match.teams?.home;
  const away = match.teams?.away;
  const goals = match.goals || {};
  const league = match.league;
  const venue = match.fixture?.venue;

  const getStatus = () => {
    const s = match.fixture?.status?.short;
    const long = match.fixture?.status?.long;
    const elapsed = match.fixture?.status?.elapsed;
    const isLive = ["1H", "2H", "ET", "P", "BT", "LIVE"].includes(s);
    if (isLive) return { label: elapsed ? `${elapsed}'` : "LIVE", sub: long || "In Play", cls: "ls-live", live: true };
    if (s === "HT") return { label: "HT", sub: "Half Time", cls: "ls-ht", live: true };
    if (s === "FT") return { label: "FT", sub: "Full Time", cls: "ls-ft", live: false };
    if (s === "AET") return { label: "AET", sub: "After Extra Time", cls: "ls-ft", live: false };
    if (s === "PEN") return { label: "PEN", sub: "Penalties", cls: "ls-ft", live: false };
    if (s === "NS") {
      const t = new Date(match.fixture?.date);
      return { label: t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), sub: "Kick Off", cls: "ls-ns", live: false };
    }
    return { label: s || "—", sub: long || "", cls: "ls-other", live: false };
  };

  const status = getStatus();
  const result = (() => {
    const s = match.fixture?.status?.short;
    if (!["FT","AET","PEN"].includes(s)) return null;
    if (home?.winner) return `${home.name} won`;
    if (away?.winner) return `${away.name} won`;
    return "Match drawn";
  })();

  return (
    <div className={`ls-card ${status.live ? "ls-card-live" : ""}`}>
      <div className="ls-card-header">
        <div className="ls-league-row">
          {league?.logo && <img src={league.logo} alt="" className="ls-league-logo" />}
          <span className="ls-league-name">{league?.name || "League"}</span>
          {status.live && <span className="ls-live-badge">LIVE</span>}
        </div>
        {venue?.name && <div className="ls-venue">{venue.name}{venue.city ? ` · ${venue.city}` : ""}</div>}
      </div>
      <div className="ls-divider" />
      <div className="ls-match-row">
        <div className="ls-team-side">
          <div className="ls-team-crest">
            {home?.logo ? <img src={home.logo} alt="" /> : <span>H</span>}
          </div>
          <div className={`ls-team-label ${home?.winner ? "ls-bold" : ""}`}>{home?.name || "TBD"}</div>
        </div>
        <div className="ls-score-block">
          <div className="ls-score-big">
            <span className={home?.winner ? "ls-bold" : ""}>{goals.home ?? "–"}</span>
          </div>
          <div className="ls-status-center">
            <span className={`ls-status-badge ${status.cls}`}>{status.label}</span>
            <span className="ls-status-sub">{status.sub}</span>
          </div>
          <div className="ls-score-big">
            <span className={away?.winner ? "ls-bold" : ""}>{goals.away ?? "–"}</span>
          </div>
        </div>
        <div className="ls-team-side ls-team-right">
          <div className="ls-team-crest">
            {away?.logo ? <img src={away.logo} alt="" /> : <span>A</span>}
          </div>
          <div className={`ls-team-label ${away?.winner ? "ls-bold" : ""}`}>{away?.name || "TBD"}</div>
        </div>
      </div>
      {result && <div className="ls-result">{result}</div>}
    </div>
  );
}

// Memoized: rendered once per message inside a feed that re-renders on every
// streamed token. The props come straight off the message object, whose
// identity only changes for the message actually being streamed.
const MedicalInfoCard = React.memo(function MedicalInfoCard({ data }) {
  if (!data || !data.answer) return null;
  return (
    <div style={{
      background: "linear-gradient(145deg, rgba(16,185,129,0.06) 0%, rgba(4,120,87,0.02) 100%)",
      backdropFilter: "blur(12px)",
      border: "1px solid rgba(16,185,129,0.15)",
      borderRadius: "20px",
      padding: "24px",
      marginBottom: "20px",
      position: "relative",
      overflow: "hidden",
      boxShadow: "0 8px 32px rgba(0, 0, 0, 0.12), inset 0 1px 1px rgba(255, 255, 255, 0.05)",
      fontFamily: "'Inter', system-ui, sans-serif"
    }}>
      {/* Dynamic glowing top accent */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, height: "3px",
        background: "linear-gradient(90deg, transparent, #10b981, #34d399, transparent)",
        opacity: 0.8,
      }} />
      
      {/* Subtle radial glow behind the icon */}
      <div style={{
        position: "absolute", top: "-20px", left: "-20px", width: "100px", height: "100px",
        background: "radial-gradient(circle, rgba(16,185,129,0.15) 0%, transparent 70%)",
        borderRadius: "50%", pointerEvents: "none"
      }} />

      <div style={{ display: "flex", alignItems: "center", gap: "14px", marginBottom: "16px", position: "relative" }}>
        <div style={{
          width: "42px", height: "42px", borderRadius: "12px",
          background: "linear-gradient(135deg, rgba(16,185,129,0.15), rgba(5,150,105,0.05))",
          border: "1px solid rgba(16,185,129,0.2)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "20px",
          boxShadow: "0 4px 12px rgba(16,185,129,0.1)",
        }}>
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            <path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27" />
          </svg>
        </div>
        <div>
          <div style={{ 
            fontWeight: 600, 
            fontSize: "15px", 
            letterSpacing: "0.3px",
            background: "linear-gradient(90deg, #34d399, #10b981)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            display: "inline-block"
          }}>
            VetroAI Medical Insight
          </div>
          <div style={{ 
            fontSize: "12px", 
            color: "rgba(255,255,255,0.45)", 
            textTransform: "uppercase",
            letterSpacing: "0.5px",
            fontWeight: 500,
            marginTop: "2px"
          }}>
            {data.specialization} specialist
          </div>
        </div>
      </div>
      
      <div style={{
        fontSize: "14.5px", 
        lineHeight: "1.75", 
        color: "rgba(255,255,255,0.9)",
        whiteSpace: "pre-wrap",
        position: "relative",
        zIndex: 1
      }}>
        {data.answer}
      </div>
      
      <div style={{
        marginTop: "20px", 
        padding: "12px 16px",
        background: "linear-gradient(90deg, rgba(245,158,11,0.08) 0%, transparent 100%)",
        borderLeft: "3px solid rgba(245,158,11,0.6)",
        borderRadius: "0 8px 8px 0",
        fontSize: "12.5px", 
        color: "rgba(245,158,11,0.9)",
        display: "flex", 
        alignItems: "center", 
        gap: "10px",
        lineHeight: "1.5"
      }}>
        <span style={{ fontSize: "18px" }}>⚠️</span>
        <span>
          <strong>AI-Generated Information.</strong> Always consult a qualified healthcare professional for medical diagnosis and treatment.
        </span>
      </div>
    </div>
  );
});

// Memoized: rendered once per message inside a feed that re-renders on every
// streamed token. The props come straight off the message object, whose
// identity only changes for the message actually being streamed.
const LiveScoreWidget = React.memo(function LiveScoreWidget({ scores }) {
  const [expanded, setExpanded] = useState(false);
  if (!scores || scores.length === 0) return null;
  const visible = expanded ? scores : scores.slice(0, 4);

  return (
    <div className="ls-widget">
      {visible.map((match, idx) =>
        match._sport === "cricket"
          ? <CricketCard key={`c-${idx}`} match={match} />
          : <FootballCard key={`f-${idx}`} match={match} />
      )}
      {scores.length > 4 && (
        <button className="ls-show-more" onClick={() => setExpanded(e => !e)}>
          {expanded ? "Show less" : `View all ${scores.length} matches`}
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      )}
    </div>
  );
});

// ══════════════════════════════════════════════════════════════════════
//  MAIN APP
// ══════════════════════════════════════════════════════════════════════
function getRelativeTime(id) {
  const ts = parseInt(id, 10);
  if (isNaN(ts)) return "";
  const diff = Date.now() - ts;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days/7)} weeks ago`;
  return `${Math.floor(days/30)} months ago`;
}

export default function App() {
  const [theme, setTheme]         = useState(() => localStorage.getItem("vetroai_theme") || "dark");
  const [langCode, setLangCode]   = useState(() => localStorage.getItem("vetroai_lang") || "en");
  const t = LANGS[langCode]?.t || LANGS.en.t;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("vetroai_theme", theme);
  }, [theme]);

  // ── Auth ─────────────────────────────────────────────────────────────────────
  // Seeded from the cached token so returning users do not see the sign-in
  // screen flash before Firebase restores the session. `authReady` marks the
  // point where Firebase has spoken and the cached value can be trusted.
  const [user, setUser]           = useState(localStorage.getItem("token"));
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [userInfo, setUserInfo]   = useState(() => { try { return JSON.parse(localStorage.getItem("vetroai_userinfo") || "null"); } catch { return null; } });
  // Stable per-account storage namespace. `user` is the raw auth token, which rotates on
  // every login/refresh — keying localStorage off it silently orphaned all saved sessions,
  // spaces, and artifacts behind the old token each time a user re-logged in. Email is stable.
  // The raw token must never become a storage key (it orphaned chats and filled
  // the quota); until the email is known, local caching simply waits.
  const userKey = userInfo?.email || (looksLikeJwt(user) ? null : user);
  useEffect(() => { setActiveAccountKey(userKey); }, [userKey]);
  const [authMode, setAuthMode]   = useState("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName]   = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [showPass, setShowPass]   = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  // Email of a signed-up account still waiting on its verification link, or
  // null. While set, the auth screen shows "Verify your email" instead of the
  // form, and the account gets no access to the app.
  const [pendingVerify, setPendingVerify] = useState(null);
  const [authNotice, setAuthNotice] = useState("");
  // Seconds until "resend" is offered again — Firebase rate-limits these
  // emails, and a cooldown keeps people from hammering the button.
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  // Google login — Firebase owns the OAuth flow, so all this handler does is
  // surface the welcome toast. The session itself is established by the
  // onIdTokenChanged subscription below, which fires for popup and redirect
  // sign-ins alike.
  const handleGoogleLogin = useCallback((firebaseUser) => {
    const name = firebaseUser?.displayName || firebaseUser?.email?.split("@")[0];
    addToast(`Welcome, ${name || "back"}! \u{1F389}`, "success", 3000);
  }, []);

  // Firebase auth session. onIdTokenChanged (rather than onAuthStateChanged)
  // also fires when the SDK silently refreshes the ID token roughly hourly,
  // which keeps the copy in localStorage — the one every backend call reads —
  // from going stale and 401ing mid-session.
  const hydratedUidRef = useRef(null);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    // Completes a redirect sign-in when the popup was blocked. No-op otherwise.
    consumeRedirectResult().catch(swallowError);

    const unsubscribe = watchIdToken(async (firebaseUser) => {
      if (!firebaseUser) {
        hydratedUidRef.current = null;
        setSyncUid(null);
        resetSyncState();
        localStorage.removeItem("token");
        localStorage.removeItem("vetroai_userinfo");
        setUser(null);
        setUserInfo(null);
        setPendingVerify(null);
        setAuthReady(true);
        return;
      }

      // An email + password account can't use the app until its address is
      // confirmed — otherwise anyone could sign up with an address they don't
      // own. No token is stored, so nothing else in the app sees it.
      if (needsEmailVerification(firebaseUser)) {
        localStorage.removeItem("token");
        localStorage.removeItem("vetroai_userinfo");
        setUser(null);
        setUserInfo(null);
        setPendingVerify(firebaseUser.email || "");
        setAuthReady(true);
        return;
      }
      setPendingVerify(null);

      const info = toUserInfo(firebaseUser);
      let token = null;
      try {
        token = await firebaseUser.getIdToken();
      } catch (err) {
        swallowError(err);
        setAuthReady(true);
        return;
      }

      localStorage.setItem("token", token);
      localStorage.setItem("vetroai_userinfo", JSON.stringify(info));
      setSyncUid(firebaseUser.uid);
      setUser(token);
      setUserInfo((prev) => ({ ...(prev || {}), ...info }));
      setAuthReady(true);

      // Everything below is once-per-sign-in, not once-per-token-refresh.
      if (hydratedUidRef.current === firebaseUser.uid) return;
      hydratedUidRef.current = firebaseUser.uid;

      upsertUserProfile(firebaseUser);
      hydrateFromFirestore(firebaseUser.uid, info.email).catch(swallowError).finally(() => setChatsSynced(true));
    });

    return unsubscribe;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Pull the user's data down from Firestore and reconcile it with whatever is
  // already cached on this device. Anything held locally but missing remotely
  // is pushed up, so data created before this device had a Firebase account —
  // or while it was offline — survives instead of being silently dropped.
  const hydrateFromFirestore = useCallback(async (uid, email) => {
    const remote = await loadUserData(uid);
    if (!remote) return; // offline or rules denied — keep the local cache as-is

    const localKeyForUser = email || uid;

    // Anything deleted on either side stays deleted: a union of the two lists
    // alone brought back chats deleted on another device (this device's cache
    // still had them) and re-uploaded them.
    const applied = {};
    for (const kind of ["sessions", "spaces", "artifacts"]) {
      const remoteDeleted = (remote.prefs?.[`deleted_${kind}`] || []).map(String);
      const tombstones = rememberTombstones(localKeyForUser, kind, remoteDeleted);
      // Deletions made here while offline haven't reached the cloud yet.
      const notYetRemote = tombstones.filter((id) => !remoteDeleted.includes(id));
      if (notYetRemote.length) persistDeletion(localKeyForUser, kind, notYetRemote);
      applied[kind] = mergeLists(remote[kind], readLocalList(localKeyForUser, kind), tombstones);
    }

    setSessions(cleanSessionTitles(applied.sessions));
    setSpaces(applied.spaces);
    setArtifacts(applied.artifacts);

    // Flashcards: a card reviewed on another device keeps its latest review.
    {
      const remoteDeleted = (remote.prefs?.deleted_flashcards || []).map(String);
      const tombstones = rememberTombstones(localKeyForUser, "flashcards", remoteDeleted);
      const cards = mergeCards(remote.flashcards, readLocalList(localKeyForUser, "flashcards"), tombstones);
      flashcardsRef.current = cards;
      setFlashcards(cards);
      persistList(localKeyForUser, "flashcards", cards);
    }

    // Write the merged result back through the normal path so both the local
    // cache and Firestore end up holding the same thing.
    for (const kind of ["sessions", "spaces", "artifacts"]) {
      persistList(localKeyForUser, kind, applied[kind]);
    }

    const remoteSpace = remote.prefs?.current_space;
    if (remoteSpace && applied.spaces.some((sp) => sp.id === remoteSpace)) {
      setCurrentSpaceId(remoteSpace);
    }

    // Installed plugins follow the account: the cloud copy, merged over this
    // device's (a plugin installed on either stays installed).
    try {
      const remotePlugins = remote.prefs?.plugin_state ? JSON.parse(remote.prefs.plugin_state) : null;
      if (remotePlugins && typeof remotePlugins === "object") {
        setPluginState((local) => {
          const merged = { ...local, ...remotePlugins };
          savePluginState(merged);
          return merged;
        });
      }
    } catch (err) { swallowError(err); }
  }, []);

  // Debounced Firestore writes would otherwise be lost when the tab is closed
  // or backgrounded mid-conversation.
  useEffect(() => {
    const flush = () => { flushPending().catch(swallowError); };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  // ── Toast ─────────────────────────────────────────────────────────────────────
  const [toasts, setToasts] = useState([]);
  // Date.now() alone collided whenever two toasts were raised in the same
  // millisecond, which happens routinely when one action reports twice. That
  // showed up as React's duplicate-key warning, but the worse effect was
  // dismissal: the timer removes by id, so the first one to expire cleared
  // every toast sharing that id — a 3s toast raised alongside a 1.5s one
  // disappeared at 1.5s.
  const toastSeq = useRef(0);
  const addToast = useCallback((message, type = "info", duration = 3000) => {
    const id = `${Date.now()}_${(toastSeq.current += 1)}`;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), duration);
  }, []);

  // ── Session ───────────────────────────────────────────────────────────────────
  const [sessions, setSessions]             = useState([]);
  const [recentsSearch, setRecentsSearch]   = useState("");

  const filteredSessions = React.useMemo(() => {
    if (!recentsSearch) return sessions;
    return sessions.filter(s => s.title?.toLowerCase().includes(recentsSearch.toLowerCase()));
  }, [sessions, recentsSearch]);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  // True once this sign-in's chats have come down from the server (or that
  // failed), so a chat address that matches none of them can be given up on.
  const [chatsSynced, setChatsSynced] = useState(false);
  const [localChatsRead, setLocalChatsRead] = useState(false);
  const [histSearch, setHistSearch]         = useState("");
  const [pinnedIds, setPinnedIds]           = useState(() => JSON.parse(localStorage.getItem("vetroai_pins") || "[]"));
  const [isSidebarOpen, setIsSidebarOpen]   = useState(false);
  const [confirmDelete, setConfirmDelete]   = useState(null);
  // Sidebar "Select" mode for deleting several chats at once.
  const [selectingChats, setSelectingChats] = useState(false);
  const [selectedChatIds, setSelectedChatIds] = useState([]);
  // ── Spaces / Projects ─────────────────────────────────────────────────────────
  const [spaces, setSpaces] = useState([]);
  const [currentSpaceId, setCurrentSpaceId] = useState(null);
  const [editingSpace, setEditingSpace] = useState(null);
  // ── Chat ──────────────────────────────────────────────────────────────────────
  const [messages, setMessages]             = useState([]);
  // Showing a chat opened from a share link: read-only, not saved to
  // Recents, until they choose "Continue this chat".
  const [sharedView, setSharedView]         = useState(false);
  // The reply whose docked ```choices panel the user closed to type instead.
  const [closedChoiceFor, setClosedChoiceFor] = useState(null);
  // Lets callbacks with stable identity (e.g. generateFollowUps) read the
  // current conversation without being re-created on every message.
  const messagesRef = useRef(messages);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  const [isIncognito, setIsIncognito]       = useState(false);
  const [showJobs, setShowJobs]             = useState(false);
  const [input, setInput]                   = useState("");
  const [editIdx, setEditIdx]               = useState(null);
  const [editInput, setEditInput]           = useState("");
  const [copiedAiIdx, setCopiedAiIdx]       = useState(null);
  const [copiedUserIdx, setCopiedUserIdx]   = useState(null);
  const [selectedMode, setSelectedMode]     = useState(MODES[0].id);
  const [selectedProvider, setSelectedProvider] = useState(() => {
    try { return localStorage.getItem("vetroai_provider") || "Auto"; } catch { return "Auto"; }
  });
  const isYtMode     = selectedMode === "youtube";
  const isWebMode    = selectedMode === "research" || selectedMode === "web_search";
  const isDeepSearch = selectedMode === "deep_search";
  const [selFiles, setSelFiles]             = useState([]);
  const [filePreviews, setFilePreviews]     = useState([]);
  const [isLoading, setIsLoading]           = useState(false);
  const [isTyping, setIsTyping]             = useState(false);
  const [temperature, setTemperature]       = useState(0.7);
  const [maxTokens, setMaxTokens]           = useState(4096);
  const [selectedEffort, setSelectedEffort] = useState(() => localStorage.getItem("vetroai_effort") || "balanced");
  const [safeMode, setSafeMode]             = useState(true);
  const [lockModelPerChat, setLockModelPerChat] = useState(false);
  const [showScrollDn, setShowScrollDn]     = useState(false);
  const [reactions, setReactions]           = useState({});
  const [msgFeedback, setMsgFeedback]       = useState({});
  const [rxnFor, setRxnFor]                 = useState(null);
  // The streamed text is mirrored here by the provider paths, but nothing
  // renders it — `messages` already carries it, and the scroll effect keys off
  // that. Holding it in state meant a second React render for every single
  // token, doubling the work of a reply for no visible change, so keep it in a
  // ref and leave the setter signature alone for the call sites.
  const streamingContentRef = useRef("");
  const setStreamingContent = useCallback((value) => { streamingContentRef.current = value; }, []);
  // FIX 1: track auto-continuation status
  const [isContinuing, setIsContinuing]     = useState(false);
  const [streamStatus, setStreamStatus]     = useState("idle"); // idle, preparing, streaming, retrying, recovering, failed
  // What the current request is doing, for the status line ("Reading notes.pdf…").
  const [requestActivity, setRequestActivity] = useState("");
  const [debugLogs, setDebugLogs]           = useState([]);
  const [showDebug, setShowDebug]           = useState(false);

  useEffect(() => {
    localStorage.setItem("vetroai_effort", selectedEffort);
  }, [selectedEffort]);

  const addDebugLog = (event, data = {}) => {
    const entry = { ts: new Date().toLocaleTimeString(), event, ...data };
    console.log(`[DEBUG] ${event}`, data);
    setDebugLogs(prev => [entry, ...prev].slice(0, 50));
  };
  const abortRef     = useRef(null);
  const requestIdRef = useRef(0);
  // A reply keeps being written when the user leaves its chat (opens another
  // or starts a new one): it moves to backgroundRepliesRef, keyed by its
  // chat's id, and writes into that saved chat (lib/backgroundReplies.js).
  // Opening the chat again brings it back on screen, still streaming.
  const inFlightReplyRef = useRef(null);
  const backgroundRepliesRef = useRef(new Map());
  const currentSessionIdRef = useRef(null);
  // Chat address (lib/chatUrl.js): the chat named by the address this page
  // opened at, until it has been found; the chat just started from "/" (its
  // address replaces "/" rather than adding a Back step); and whether the
  // chat on screen was changed by Back/Forward (the address already says it).
  const pendingChatIdRef = useRef(typeof window !== "undefined" ? chatIdFromPath(window.location.pathname) : null);
  const freshChatIdRef = useRef(null);
  const chatChangedByUrlRef = useRef(false);
  const transcriptCacheRef = useRef(new Map());

  // ── Web search ────────────────────────────────────────────────────────────────
  const [isWebSearching, setIsWebSearching] = useState(false);
  const [autoWebSearch, setAutoWebSearch]   = useState(true);
  const currentMode = MODES_LIST.find(m => m.id === selectedMode) || MODES_LIST[0];

  // ── Backend Health ────────────────────────────────────────────────────────────
  const [backendStatus, setBackendStatus] = useState("checking");
  const [providerStatus, setProviderStatus] = useState({});

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.shiftKey && e.key === "D") {
        setShowDebug(prev => !prev);
        addToast("Debug Panel " + (!showDebug ? "Enabled" : "Disabled"), "info");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showDebug]);

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch(API + "/health");
        if (res.ok) {
          const json = await res.json();
          setBackendStatus(json.data?.backend || "online");
          setProviderStatus(json.data?.providers || {});
        } else {
          setBackendStatus("offline");
        }
      } catch {
        setBackendStatus("offline");
      }
    };
    checkHealth();
    const id = setInterval(checkHealth, 30000); // Check every 30s
    return () => clearInterval(id);
  }, []);

  const claudeStylePills = [
    { label: "Write", icon: PenLine, srcIdx: 1 },
    { label: "Learn", icon: GraduationCap, srcIdx: 0 },
    { label: "Code", icon: Code, srcIdx: 2 },
    // These two pick a fresh prompt each click (lib/vetroChoice.js); they used
    // to send the fixed "Plan my week" and "Summarize a topic".
    { label: "Life stuff", icon: Coffee, pick: pickLifeChoice },
    { label: "VetroAI's choice", icon: Lightbulb, pick: pickVetroChoice },
  ];

  const suggestionOptions = isYtMode
    ? [
        "Paste a YouTube URL below for instant notes",
        "Summarize any lecture video",
        "Extract key points from tutorials",
        "Study notes from educational videos",
      ]
    : isDeepSearch
      ? [
        "How do solar and wind power costs compare in India in 2026?",
        "Which AI agent frameworks lead in 2026, and how do they differ?",
        "Is a heat pump worth it for a home in a cold climate?",
        "What does the latest research say about intermittent fasting?",
      ]
      : isWebMode
        ? [
          "What's trending in tech today?",
          "Latest IPL scores",
          "Current stock market",
          "Recent AI news",
        ]
        : (t.suggestions || []);

  // ── YouTube ───────────────────────────────────────────────────────────────────
  const [isYtFetching, setIsYtFetching]     = useState(false);
  const [ytVideoData, setYtVideoData]       = useState({});

  // ── Follow-up ─────────────────────────────────────────────────────────────────
  const [followUps, setFollowUps]           = useState([]);
  const [followUpsLoading, setFollowUpsLoading] = useState(false);

  // ── Bookmarks & Memory ────────────────────────────────────────────────────────
  const [bookmarks, setBookmarks]           = useState(() => { try { return JSON.parse(localStorage.getItem("vetroai_bookmarks") || "[]"); } catch { return []; } });
  const [showBookmarks, setShowBookmarks]   = useState(false);
  // Facts the user asked to be remembered across chats. Persisted like every
  // other collection — localStorage for instant reads, Firestore for durability
  // and cross-device sync — and sent with each request, where the backend
  // injects them into the system prompt.
  const [memories, setMemories]             = useState([]);
  // Flashcards for spaced-repetition study (lib/flashcards.js), kept on the
  // device and in the account like memories.
  const [flashcards, setFlashcards]         = useState([]);
  const flashcardsRef                       = useRef([]);
  const [showFlashcards, setShowFlashcards] = useState(false);
  // Audio overview (lib/audioOverview.js): null, {} from the menu, or
  // { text, title } from an answer.
  const [overviewFor, setOverviewFor] = useState(null);
  const [makingCardsFor, setMakingCardsFor] = useState(null);
  // Camera translate (lib/lens.js): point the camera at a sign or menu.
  const [showCameraTranslate, setShowCameraTranslate] = useState(false);
  // Doodle → picture (lib/doodle.js): draw something rough, get a picture.
  const [showDoodle, setShowDoodle] = useState(false);
  // Due counts follow the clock: a card reviewed this morning is due again tomorrow.
  const [cardClock, setCardClock]           = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setCardClock(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const flashcardsDue = useMemo(() => dueCards(flashcards, cardClock).length, [flashcards, cardClock]);
  // Study plans and quiz scores (lib/studyPlan.js), kept on this device per
  // user: the Study screen's plan, streak and weak topics come from them.
  const [studyPlans, setStudyPlans]         = useState([]);
  const [quizResults, setQuizResults]       = useState([]);
  // A quiz from photos or files waits for its settings (QuizSetupPanel);
  // closed with ✕, the next send goes as typed.
  const [quizSetupOpen, setQuizSetupOpen]   = useState(false);
  const quizSetupSkipRef                    = useRef(false);
  const quizResultsRef                      = useRef([]);
  const [showStudy, setShowStudy]           = useState(false);
  // "Only from my files": answers come only from the attached files or the
  // linked video, with page/time citations (the source-tutor plugin).
  const [groundedMode, setGroundedMode]     = useState(false);
  const studyTasksToday = useMemo(() => tasksForToday(studyPlans, cardClock).filter(({ task }) => !task.done).length, [studyPlans, cardClock]);

  // ── Modals ────────────────────────────────────────────────────────────────────
  const [showProfile, setShowProfile]       = useState(false);
  // Which Settings tab opens: "View usage" on a limit notice opens "usage".
  const [profileTab, setProfileTab]         = useState("profile");
  const openUsageSettings = () => { setProfileTab("usage"); setShowProfile(true); };
  // A used-up usage limit stops a message before it is sent (lib/usageGate.js):
  // known from the usage summary, refreshed after every reply, and from any
  // refusal. usageNotice is the card shown over the message box instead.
  const [usageBlock, setUsageBlock] = useState(null);
  const [usageNotice, setUsageNotice] = useState(null);
  const refreshUsageBlock = useCallback(async () => {
    try {
      const res = await fetch(`${API}/usage`, { headers: authHeaders() });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null))?.data;
      if (data) setUsageBlock((previous) => blockFromSummary(data) || (activeBlock(previous, previous?.model) ? previous : null));
    } catch { /* a usage check must never get in the way of chat */ }
  }, []);
  useEffect(() => { if (user) refreshUsageBlock(); }, [user, refreshUsageBlock]);
  const wasLoadingRef = useRef(false);
  useEffect(() => {
    if (wasLoadingRef.current && !isLoading && user) refreshUsageBlock();
    wasLoadingRef.current = isLoading;
  }, [isLoading, user, refreshUsageBlock]);
  // A refusal from the server is the surest sign.
  useEffect(() => {
    const limit = messages[messages.length - 1]?.usageLimit;
    if (limit && activeBlock(limit, limit.model)) setUsageBlock((previous) => (previous?.resetsAt === limit.resetsAt && previous?.window === limit.window ? previous : { ...limit }));
  }, [messages]);
  // The card goes once the limit resets or another model is picked that isn't stopped.
  useEffect(() => {
    if (!usageNotice) return undefined;
    if (!activeBlock(usageNotice, selectedProvider)) { setUsageNotice(null); return undefined; }
    const t = setTimeout(() => setUsageNotice(null), Math.max(1000, Number(usageNotice.resetsAt) - Date.now() + 500));
    return () => clearTimeout(t);
  }, [usageNotice, selectedProvider]);
  const [showSysPrompt, setShowSysPrompt]   = useState(false);
  const [showShare, setShowShare]           = useState(false);
  const [showNews, setShowNews]             = useState(false);
  const [showCalc, setShowCalc]             = useState(false);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [showPlayground, setShowPlayground] = useState(false);
  const [showStats, setShowStats]           = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [systemPrompt, setSystemPrompt]     = useState(() => localStorage.getItem("vetroai_sysprompt") || "");

  // ── NEW FEATURES ──────────────────────────────────────────────────────────────────────
  // Artifacts/Canvas panel
  const [artifactCode, setArtifactCode]     = useState(null);
  const [artifactLang, setArtifactLang]     = useState("text");
  // Projects (Spaces) panel + modal
  const [showSpaces, setShowSpaces]         = useState(false);
  const [showSpaceModal, setShowSpaceModal] = useState(false);
  // Artifacts gallery + active side-panel artifact
  const [artifacts, setArtifacts]           = useState([]);
  const [activeArtifact, setActiveArtifact] = useState(null);
  const [showArtifactsGallery, setShowArtifactsGallery] = useState(false);
  // Design canvas
  const [showDesign, setShowDesign]         = useState(false);
  // Persona
  const [activePersona, setActivePersona]   = useState(DEFAULT_PERSONAS[0]);
  const [showPersona, setShowPersona]       = useState(false);
  // Summary
  const [showSummary, setShowSummary]       = useState(false);
  // Source cards per message idx
  const [msgSources, setMsgSources]         = useState({});
  // PDF loading
  const [isPdfLoading, setIsPdfLoading]     = useState(false);
  // Backend available flag
  const [backendAvailable, setBackendAvailable] = useState(true);

  const checkBackendHealth = useCallback(async () => {
    try {
      const res = await fetch(API + "/health", { method: "GET", cache: "no-store" });
      if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
      setBackendAvailable(true);
      return true;
    } catch (err) {
      setBackendAvailable(false);
      return false;
    }
  }, []);

  useEffect(() => { checkBackendHealth(); }, [checkBackendHealth]);

  // ── Search ────────────────────────────────────────────────────────────────────
  const [chatSearchOpen, setChatSearchOpen]     = useState(false);
  const [chatSearchQuery, setChatSearchQuery]   = useState("");
  const [chatSearchCursor, setChatSearchCursor] = useState(0);

  // ── Voice ─────────────────────────────────────────────────────────────────────
  const [autoSpeak, setAutoSpeak]   = useState(false);
  // Index of the reply being read aloud by its own button, or null. Reading
  // one reply never turns on speech for later replies or other chats.
  const [readingIdx, setReadingIdx] = useState(null);
  // Read aloud's bar: paused or not, and the speed (kept for next time).
  const [readPaused, setReadPaused] = useState(false);
  const [readSpeed, setReadSpeed] = useState(() => {
    try { const saved = Number(localStorage.getItem("vetro_read_speed")); return READ_SPEEDS.includes(saved) ? saved : 1; } catch { return 1; }
  });
  const readerRef = useRef(null);
  const readHighlightRef = useRef(null);
  const [isListening, setIsListening] = useState(false);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  // Voice mode's mute button: the mic stays off until it is turned back on,
  // even when a reply finishes (which normally re-opens it).
  const [voiceMuted, setVoiceMuted] = useState(false);
  // The location sheet: open while a "near me" request waits for an answer.
  const [locationAskOpen, setLocationAskOpen] = useState(false);
  const locationAskRef = useRef(null);
  const voiceMutedRef = useRef(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [ttsVoice, setTtsVoice] = useState(initialVoice);

  // ── Refs ──────────────────────────────────────────────────────────────────────
  const feedRef        = useRef(null);
  const textareaRef    = useRef(null);
  const searchInputRef = useRef(null);
  const recogRef       = useRef(null);
  const fileInputRef   = useRef(null);
  const isScrolling    = useRef(false);
  const inputRef       = useRef(input);
  const voiceRef       = useRef(isVoiceOpen);
  const msgsRef        = useRef(messages);
  const loadRef        = useRef(isLoading);
  const submitVoiceRef = useRef(null);
  const triggerAIRef   = useRef(null);
  const voiceHeadRef   = useRef(null); // () => what the reply will need
  const voiceHeadIdRef = useRef(null); // { text, id } of a reply under way
  const reactionsRef   = useRef(null); // "Hmm…", "Aww…" (lib/voiceReactions.js)
  const voiceLangRef   = useRef(null); // the language last spoken
  // Voice-mode mic controller state. micRunningRef mirrors what the browser's
  // SpeechRecognition is actually doing (set from onstart/onend) so we never
  // call start() on an already-running instance — that throws InvalidStateError
  // and used to leave isListening stuck out of sync with reality.
  const micRunningRef  = useRef(false);
  const micWantedRef   = useRef(false);
  const transcriptRef  = useRef("");
  const speechOkRef    = useRef(true);
  const stopMicRef     = useRef(null);
  // Voice mode's open microphone (lib/voiceListener.js): what the person says
  // is written down by the server, in any language, and they can talk over
  // VetroAI to cut in. Null when voice mode runs on the browser's speech
  // recognition instead (no server speech-to-text, or no audio access).
  const listenerRef    = useRef(null);
  const realtimeSttRef = useRef(null);
  const realtimeFinalRef = useRef("");
  // Can the server write down speech? null until asked.
  const serverVoiceRef = useRef(null);
  const [voiceHearing, setVoiceHearing] = useState(false);
  const [voiceTranscribing, setVoiceTranscribing] = useState(false);
  // The reply is here but its first sound is still being made: "Thinking".
  const [voicePreparing, setVoicePreparing] = useState(false);
  // The language picked for the microphone (dictation and voice mode), or ""
  // to let it be worked out. Picking one is the fix when Auto gets it wrong.
  const [speechLang, setSpeechLangState] = useState(() => savedSpeechLanguage());
  const speechLangRef = useRef(speechLang);
  // The composer's microphone: speak, and the words land in the message box
  // (hooks/useDictation.js, lib/dictation.js).
  const dictation = useDictation({
    apiBase: API,
    desktop: typeof window !== "undefined" && !!window.vetroDesktop,
    onText: (spoken) => {
      setInput((previous) => appendDictated(previous, spoken));
      requestAnimationFrame(() => {
        const box = textareaRef.current;
        if (!box || box.disabled) return;
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      });
    },
    onError: (message) => addToast(message, "error"),
    onNotice: (message) => addToast(message, "info"),
    getHints: () => speechHints(),
    getLanguage: () => speechLangRef.current,
  });
  const changeSpeechLang = (code) => {
    const next = saveSpeechLanguage(code);
    speechLangRef.current = next;
    setSpeechLangState(next);
    dictation.relisten();
  };
  // The languages this person speaks, most likely first: any language is
  // heard; these keep a short clip from landing on a close neighbour of the
  // one spoken (Hindi in Urdu script, Tamil as Malayalam), or English said
  // with an accent from being written in Tamil or Hindi script. The language
  // they type in comes first.
  function speechHints() {
    return dictationHints({
      remembered: rememberedLanguages(),
      written: typedLanguage(messagesRef.current.filter((m) => m?.role === "user").slice(-4).map((m) => (typeof m.content === "string" ? m.content : "")).join("\n")),
      browser: navigator.languages?.length ? navigator.languages : [navigator.language],
    });
  }
  const isDictating = dictation.phase !== "idle";
  // FIX 1: ref for selectedMode inside async callbacks
  const selectedModeRef  = useRef(selectedMode);
  const systemPromptRef  = useRef(systemPrompt);
  const autoWebSearchRef = useRef(autoWebSearch);
  const ttsVoiceRef      = useRef(ttsVoice);
  const autoSpeakRef     = useRef(autoSpeak);
  // Puter's SDK pops its own "Low Balance" dialog (outside React's control)
  // the moment a browser-model call runs out of credits. Once we've seen that
  // once this session, every later turn skips straight to the backend fallback
  // instead of calling puter.ai.chat again and reopening that dialog.
  const puterCreditsExhaustedRef = useRef(new Set());

  useEffect(() => { inputRef.current = input; }, [input]);
  useEffect(() => { voiceRef.current = isVoiceOpen; }, [isVoiceOpen]);
  useEffect(() => { msgsRef.current = messages; }, [messages]);
  useEffect(() => { loadRef.current = isLoading; }, [isLoading]);
  useEffect(() => { selectedModeRef.current = selectedMode; }, [selectedMode]);
  useEffect(() => { systemPromptRef.current = systemPrompt; }, [systemPrompt]);
  useEffect(() => { autoWebSearchRef.current = autoWebSearch; }, [autoWebSearch]);
  useEffect(() => { localStorage.setItem("vetroai_sysprompt", systemPrompt); }, [systemPrompt]);
  useEffect(() => { ttsVoiceRef.current = ttsVoice; localStorage.setItem("vetro_tts_voice", ttsVoice); }, [ttsVoice]);
  useEffect(() => { autoSpeakRef.current = autoSpeak; }, [autoSpeak]);
  useEffect(() => { localStorage.setItem("vetroai_pins", JSON.stringify(pinnedIds)); }, [pinnedIds]);
  useEffect(() => { localStorage.setItem("vetroai_bookmarks", JSON.stringify(bookmarks)); }, [bookmarks]);
  useEffect(() => {
    if (!userKey) return;
    // Firestore hydration overwrites this shortly after sign-in; this is the
    // instant local paint, same as sessions and artifacts.
    setMemories(readLocalList(userKey, "memories") || []);
  }, [userKey]);
  useEffect(() => {
    if (!userKey) return;
    queueMicrotask(() => {
      const local = readLocalList(userKey, "flashcards") || [];
      flashcardsRef.current = local;
      setFlashcards(local);
    });
  }, [userKey]);
  const saveFlashcards = useCallback((next) => {
    flashcardsRef.current = next;
    setFlashcards(next);
    persistList(userKey, "flashcards", next);
  }, [userKey]);
  useEffect(() => {
    if (!userKey) return;
    queueMicrotask(() => {
      setStudyPlans(readLocalList(userKey, "studyPlans") || []);
      const results = readLocalList(userKey, "quizResults") || [];
      quizResultsRef.current = results;
      setQuizResults(results);
    });
  }, [userKey]);
  const saveStudyPlans = useCallback((next) => {
    setStudyPlans(next);
    persistList(userKey, "studyPlans", next);
  }, [userKey]);
  // A quiz played in the chat was finished (QuizBlock): keep its score.
  useEffect(() => {
    const onResult = (event) => {
      const { title, score, total } = event.detail || {};
      if (!total) return;
      const next = addQuizResult(quizResultsRef.current, quizResult({ title, score, total }));
      quizResultsRef.current = next;
      setQuizResults(next);
      persistList(userKey, "quizResults", next);
    };
    window.addEventListener("vetro:quiz-result", onResult);
    return () => window.removeEventListener("vetro:quiz-result", onResult);
  }, [userKey]);
  const deleteFlashcards = useCallback((ids) => {
    const gone = new Set(ids);
    saveFlashcards(flashcardsRef.current.filter((card) => !gone.has(card.id)));
    persistDeletion(userKey, "flashcards", ids);
  }, [saveFlashcards, userKey]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [input]);

  // Lock page scroll behind full-screen panels. The small confirm dialog is
  // left out: toggling the lock for every delete made the page jump (the
  // scrollbar vanished and came back, and phones reset their scroll). The
  // scroll position is kept across the lock either way.
  useEffect(() => {
    const anyModal = isSidebarOpen || showProfile || showSysPrompt || showShare || showBookmarks || showCalc || showScratchpad || showPlayground || showStats;
    if (!anyModal) return undefined;
    const y = window.scrollY;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      if (window.scrollY !== y) window.scrollTo(0, y);
    };
  }, [isSidebarOpen, showProfile, showSysPrompt, showShare, showBookmarks, showCalc, showScratchpad, showPlayground, showStats]);

  // ── Auth submit ───────────────────────────────────────────────────────────────
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");

    if (!isFirebaseConfigured) {
      setAuthError("Authentication is not configured. See frontend/.env.example.");
      return;
    }

    const email = authEmail.trim();

    if (authMode === "signup") {
      const name = authName?.trim() || "";
      if (name.length < 2) { setAuthError("Name must be at least 2 characters."); return; }
      const p = authPassword;
      // Firebase itself only enforces 6 characters; these are the app's own
      // stricter rules, kept from the previous backend-validated flow.
      if (p.length < 8)      { setAuthError("Password must be at least 8 characters."); return; }
      if (!/[A-Z]/.test(p))  { setAuthError("Password must include at least one uppercase letter."); return; }
      if (!/[0-9]/.test(p))  { setAuthError("Password must include at least one number."); return; }
    }

    setAuthLoading(true);
    try {
      // The signed-in session, including the stored token and the Firestore
      // hydration, is established by the onIdTokenChanged subscription — there
      // is nothing to wire up here beyond the call itself.
      if (authMode === "signup") {
        await signUpWithEmail(email, authPassword, authName.trim());
        setResendIn(60);
      } else {
        const signedIn = await signInWithEmail(email, authPassword, keepSignedIn);
        if (!needsEmailVerification(signedIn)) addToast("Welcome back!", "success", 2500);
      }
      setAuthPassword("");
    } catch (err) {
      setAuthError(describeAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  // "I've verified" on the verify screen. Once Firebase confirms it, the
  // token refresh fires onIdTokenChanged, which finishes signing in.
  const handleCheckVerified = async () => {
    setAuthError(""); setAuthNotice(""); setAuthLoading(true);
    try {
      const verified = await refreshEmailVerification();
      if (verified) addToast("Email verified \u{1F389}", "success", 3000);
      else setAuthError("Not verified yet. Open the link in the email we sent, then try again.");
    } catch (err) {
      setAuthError(describeAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setAuthError(""); setAuthNotice(""); setAuthLoading(true);
    try {
      await sendVerificationEmail();
      setAuthNotice("New link sent. It can take a minute to arrive.");
      setResendIn(60);
    } catch (err) {
      setAuthError(describeAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  // "Forgot password?" — Firebase emails a link to its own page where the
  // reader sets a new password, then signs in here with it.
  const handleForgotPassword = async () => {
    setAuthError(""); setAuthNotice("");
    const email = authEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError("Enter your email address above, then tap “Forgot password?” again.");
      return;
    }
    setAuthLoading(true);
    try {
      await sendPasswordReset(email);
      // Same wording whether or not the account exists, so this can't be used
      // to find out who has an account.
      setAuthNotice(`If an account exists for ${email}, a password reset link is on its way. Check your spam folder too.`);
    } catch (err) {
      setAuthError(describeAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleUseAnotherAccount = async () => {
    setAuthError(""); setAuthNotice("");
    try { await signOutUser(); } catch (err) { swallowError(err); }
    setAuthMode("login");
  };

  const notifyResponseReady = useCallback((text) => {
    // The setting promises "while this tab isn't focused". visibilityState
    // alone misses the common case — the browser still on screen while the
    // user works in another app — which is visible but not focused.
    if (document.visibilityState === "visible" && document.hasFocus()) return;
    const prefs = loadNotifPrefs();
    if (prefs.desktop && typeof Notification !== "undefined" && Notification.permission === "granted") {
      // Throws "Illegal constructor" on engines that only allow notifications
      // via a service worker (Android Chrome). Unguarded, that unwinds into
      // the caller's catch and reports a completed reply as a failure.
      try {
        new Notification("VetroAI", { body: (text || "Your response is ready.").slice(0, 120) });
      } catch (err) { swallowError(err); }
    }
    if (prefs.sound) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        osc.connect(gain).connect(ctx.destination);
        // Browsers cap how many AudioContexts a document may hold open, and a
        // long session in a background tab would otherwise hit it and stop
        // playing anything for the rest of the session.
        osc.onended = () => { ctx.close().catch(swallowError); };
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      } catch (err) { swallowError(err); }
    }
  }, []);

  const logout = async () => {
    // Push any debounced Firestore writes before tearing the session down,
    // otherwise the last few seconds of the conversation never leave the tab.
    try { await flushPending(); } catch (err) { swallowError(err); }
    try { await signOutUser(); } catch (err) { swallowError(err); }

    // watchIdToken clears user/userInfo and the stored token; this covers the
    // view state it does not own, plus the case where sign-out itself failed.
    localStorage.removeItem("token");
    localStorage.removeItem("vetroai_userinfo");
    // Left over from the pre-Firebase backend session; harmless but stale.
    localStorage.removeItem("refreshToken");
    setUser(null); setUserInfo(null); setMessages([]); setCurrentSessionId(null);
    setSessions([]); setSpaces([]); setArtifacts([]); setCurrentSpaceId(null);
    setChatsSynced(false); setLocalChatsRead(false);
    setAuthEmail(""); setAuthPassword(""); setAuthName(""); setAuthError("");
    addToast("Signed out successfully", "info");
  };

  // ── Session management ────────────────────────────────────────────────────────
  // Paint from the on-device cache straight away; hydrateFromFirestore then
  // reconciles this with the server copy once the auth listener has a uid.
  useEffect(() => {
    if (!user || !userKey) return;
    compactLocalSessions(userKey);
    const cachedSessions  = readLocalList(userKey, "sessions");
    const cachedSpaces    = readLocalList(userKey, "spaces");
    const cachedArtifacts = readLocalList(userKey, "artifacts");
    if (cachedSessions)  setSessions(cleanSessionTitles(cachedSessions));
    setLocalChatsRead(true);
    if (cachedSpaces)    setSpaces(cachedSpaces);
    if (cachedArtifacts) setArtifacts(cachedArtifacts);
    try {
      const cSpace = localStorage.getItem("vetroai_current_space_" + userKey);
      if (cSpace) setCurrentSpaceId(cSpace);
    } catch (err) { swallowError(err); }
  }, [user, userKey]);

  // ── Billing status (plan + credit balance) ───────────────────────────────────
  const refreshBillingStatus = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token || token.startsWith("local_")) return;
    try {
      const res = await fetch(API + "/billing/me", { headers: { Authorization: `Bearer ${token}` } });
      if (res.status === 401) {
        // The billing backend rejected the Firebase ID token — it has its own
        // session model and may not verify Firebase tokens yet. Deleting the
        // token here would be wrong: it belongs to Firebase Auth, which is
        // still signed in, and dropping it strips the Authorization header from
        // every other call until the next hourly refresh. Just stop.
        return;
      }
      const data = await res.json();
      if (!res.ok || data.success === false) return;
      const { plan, credits, subscriptionStatus, planRenewsAt } = data.data;
      setUserInfo((prev) => {
        const next = { ...(prev || {}), plan, credits, subscriptionStatus, planRenewsAt };
        localStorage.setItem("vetroai_userinfo", JSON.stringify(next));
        return next;
      });
    } catch { /* offline or unreachable — keep last known plan */ }
  }, []);

  useEffect(() => { if (user) refreshBillingStatus(); }, [user, refreshBillingStatus]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const billing = params.get("billing");
    if (!billing) return;
    if (billing === "success") {
      addToast("Payment received — your plan is being activated.", "success", 4000);
      refreshBillingStatus();
    } else if (billing === "cancel") {
      addToast("Checkout cancelled — no charge was made.", "info", 3000);
    }
    params.delete("billing"); params.delete("plan");
    const cleanUrl = window.location.pathname + (params.toString() ? `?${params}` : "");
    window.history.replaceState({}, "", cleanUrl);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A shared chat (lib/shareLink.js: new "#share=" links and every older
  // format). Shown read-only, each message as its own bubble; never the raw
  // encoded text, and nothing saved to Recents unless they continue it.
  useEffect(() => {
    const shareData = shareDataIn(window.location);
    if (!shareData) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("share");
    const cleanUrl = window.location.pathname + (params.toString() ? `?${params}` : "");
    window.history.replaceState({}, "", cleanUrl);
    decodeShare(shareData).then((shared) => {
      if (shared?.length) {
        currentSessionIdRef.current = null;
        setCurrentSessionId(null);
        setSharedView(true);
        setMessages(shared);
      } else {
        addToast("This share link couldn't be opened. It may be incomplete.", "error", 4000);
      }
    }).catch(() => addToast("This share link couldn't be opened.", "error", 4000));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (messages.length === 0 || !user || isIncognito || sharedView) return;
    try {
      const content = messages[0]?.content || "Chat";
      const words = content.split(/\s+/);
      const title = words.slice(0, 4).join(" ") + (words.length > 4 ? "…" : "");
      if (!currentSessionId) {
        // Same collision risk as toasts. A suffix keeps ids unique while
        // leaving the leading timestamp intact for parseInt, which both the
        // recents sort and getDateGroup rely on.
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        freshChatIdRef.current = id;
        pendingChatIdRef.current = null;
        setCurrentSessionId(id);
        setSessions((prev) => {
          const list = [{ id, title, messages, spaceId: currentSpaceId }, ...prev];
          try { persistList(userKey, "sessions", list); } catch (err) { swallowError(err); }
          return list;
        });
        return;
      }
      setSessions((prev) => {
        const list = [...prev];
        const i = list.findIndex((s) => s.id === currentSessionId);
        if (i !== -1) list[i] = { ...list[i], messages };
        else list.unshift({ id: currentSessionId, title, messages, spaceId: currentSpaceId });
        try { persistList(userKey, "sessions", list); } catch (err) { swallowError(err); }
        return list;
      });
    } catch (err) { swallowError(err); }
  }, [messages, currentSessionId, user, sharedView]);

  const updateSessionTitle = useCallback(async (userMsg, botMsg) => {
    if (!userMsg || !currentSessionId || isIncognito) return;
    try {
      const payload = botMsg ? `User: ${userMsg}\nAI: ${botMsg}` : userMsg;
      const res  = await fetch(API + "/generate-title", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstMessage: payload }),
      });
      const data = await res.json();
      if (data.title) {
        setSessions(prev => {
          const list = prev.map(s => s.id === currentSessionId ? { ...s, title: data.title } : s);
          persistList(userKey, "sessions", list);
          return list;
        });
      }
    } catch (err) { swallowError(err); }
  }, [currentSessionId, user]);

  useEffect(() => { currentSessionIdRef.current = currentSessionId; }, [currentSessionId]);

  // A reply still being written leaves the screen with its chat: it goes on
  // in the background and writes into that saved chat, instead of being
  // stopped (which cut the answer off whenever the user opened another chat
  // or started a new one). A reply that can't (an incognito or voice chat,
  // one not yet streaming, or a chat not saved yet) is stopped as before,
  // so its chunks never land in the chat the user just opened.
  const detachReply = useCallback(() => {
    const reply = inFlightReplyRef.current;
    const sessionId = currentSessionIdRef.current;
    inFlightReplyRef.current = null;
    requestIdRef.current += 1;
    if (canContinueInBackground(reply, sessionId)) {
      reply.owner.detached = true;
      reply.owner.sessionId = sessionId;
      backgroundRepliesRef.current.set(sessionId, reply);
      if (abortRef.current === reply.ctrl) abortRef.current = null;
      return;
    }
    abortRef.current?.abort();
  }, []);

  // Opening a chat whose reply is still being written brings it back on screen.
  const reattachReply = (id) => {
    const reply = backgroundRepliesRef.current.get(id);
    if (!reply || reply.finished) return false;
    backgroundRepliesRef.current.delete(id);
    reply.owner.detached = false;
    inFlightReplyRef.current = reply;
    abortRef.current = reply.ctrl;
    requestIdRef.current = reply.requestId;
    return true;
  };

  // A background reply's update, applied to its own saved chat.
  const writeToSession = useCallback((sessionId, update) => {
    setSessions((prev) => {
      const list = applyToSession(prev, sessionId, update);
      if (list !== prev) {
        try { persistList(userKey, "sessions", list); } catch (err) { swallowError(err); }
      }
      return list;
    });
  }, [userKey]);

  const loadSession = id => {
    pendingChatIdRef.current = null;
    stopSpeak(); // a reply being read aloud stops when another chat opens
    const s = sessions.find(x => x.id === id);
    if (s) {
      // The reply in the chat we're leaving goes on in the background (or is
      // stopped); its remaining chunks never land in the chat being opened.
      detachReply();
      const live = reattachReply(id);
      currentSessionIdRef.current = id;
      setIsLoading(live); setIsTyping(live);
      setMessages(live ? (s.messages || []) : (s.messages || []).map(m => (m.isThinking ? { ...m, isThinking: false } : m)));
      setCurrentSessionId(id); stopSpeak(); setIsSidebarOpen(false);
      isScrolling.current = false;
      // These are keyed by message index, so they belong to the chat being left —
      // carrying them over marked unrelated replies as liked/reacted.
      setFollowUps([]); setMsgFeedback({}); setReactions({}); setStreamingContent("");
    }
  };

  const newChat = useCallback((spaceIdOverride) => {
    pendingChatIdRef.current = null;
    // The reply in the chat being left goes on in the background (or is stopped).
    detachReply();
    currentSessionIdRef.current = null;
    setMessages([]); setCurrentSessionId(null); setInput(""); setIsIncognito(false); setSharedView(false); stopSpeak();
    setIsSidebarOpen(false); setReactions({}); setFollowUps([]); setMsgFeedback({});
    setIsLoading(false); setIsTyping(false); setIsWebSearching(false); setIsYtFetching(false);
    setStreamingContent(""); setIsContinuing(false); setGroundedMode(false);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    const activeSpaceId = spaceIdOverride !== undefined && typeof spaceIdOverride === 'string' ? spaceIdOverride : (spaceIdOverride === null ? null : currentSpaceId);
    if (activeSpaceId) {
      const sp = spaces.find(s => s.id === activeSpaceId);
      if (sp) {
        setSystemPrompt(sp.systemPrompt);
      }
    }
  }, [currentSpaceId, spaces, setStreamingContent, detachReply]);

  // ── Chat address ──────────────────────────────────────────────────────────────
  // The address follows the chat on screen: /c/<id> for a saved chat, "/"
  // for a new, incognito or shared one. Opening another chat adds a Back step;
  // a new chat getting its first message only changes "/" to its address.
  useEffect(() => {
    const byUrl = chatChangedByUrlRef.current;
    chatChangedByUrlRef.current = false;
    if (pendingChatIdRef.current) return; // the linked chat is still loading
    const { pathname, search, hash } = window.location;
    if (!isChatPath(pathname)) return;
    const id = currentSessionId && !isIncognito && !sharedView ? currentSessionId : null;
    const path = chatPath(id);
    if (pathname === path) return;
    const fresh = id && freshChatIdRef.current === id && pathname === "/";
    if (byUrl || fresh) window.history.replaceState(window.history.state, "", path + search + hash);
    else window.history.pushState(null, "", path + search + hash);
  }, [currentSessionId, isIncognito, sharedView]);

  // Back/Forward (and an address opened at start-up): show the chat it names.
  const openChatFromUrlRef = useRef(null);
  openChatFromUrlRef.current = () => {
    const id = chatIdFromPath(window.location.pathname);
    if (!isChatPath(window.location.pathname) || id === (currentSessionIdRef.current || null)) return;
    if (!id) { chatChangedByUrlRef.current = true; newChat(); return; }
    if (sessions.some((x) => x.id === id)) { chatChangedByUrlRef.current = true; loadSession(id); return; }
    pendingChatIdRef.current = id; // opened once the chats have loaded
  };
  useEffect(() => {
    const onPop = () => openChatFromUrlRef.current?.();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const id = pendingChatIdRef.current;
    if (!id || !user) return;
    if (sessions.some((x) => x.id === id)) {
      if (currentSessionIdRef.current !== id) loadSession(id);
      pendingChatIdRef.current = null;
      return;
    }
    // Every chat of this account is here and none is this one: it was
    // deleted, or belongs to another account.
    if (localChatsRead && (chatsSynced || !isFirebaseConfigured)) {
      pendingChatIdRef.current = null;
      if (chatIdFromPath(window.location.pathname) === id) window.history.replaceState(null, "", "/" + window.location.search);
      addToast("That chat isn't in this account — it may have been deleted.", "info", 4000);
    }
  }, [sessions, user, chatsSynced, localChatsRead]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSwitchSpace = (spaceId) => {
    setCurrentSpaceId(spaceId);
    persistPref(userKey, "current_space", spaceId);
    newChat(spaceId);
  };

  const saveSpace = (spaceData) => {
    setSpaces(prev => {
      const exists = prev.some(s => s.id === spaceData.id);
      const list = exists ? prev.map(s => s.id === spaceData.id ? spaceData : s) : [...prev, spaceData];
      try { persistList(userKey, "spaces", list); } catch (err) { swallowError(err); }
      return list;
    });
    setShowSpaceModal(false); setEditingSpace(null);
    handleSwitchSpace(spaceData.id);
    setShowSpaces(false);
    addToast(`Project "${spaceData.name}" saved`, "success", 2000);
  };

  const deleteSpaceById = (id) => {
    setSpaces(prev => {
      const list = prev.filter(s => s.id !== id);
      try { persistList(userKey, "spaces", list); } catch (err) { swallowError(err); }
      return list;
    });
    if (currentSpaceId === id) handleSwitchSpace(null);
    setShowSpaceModal(false); setEditingSpace(null);
    addToast("Project deleted", "info", 1500);
  };

  // Read the current artifact list through a ref rather than a dependency, so
  // this callback keeps one identity for the life of the session. It is handed
  // to the memoized message body, and a callback that changed whenever an
  // artifact was saved would re-render every message in the feed.
  const artifactsRef = useRef(artifacts);
  useEffect(() => { artifactsRef.current = artifacts; }, [artifacts]);
  // Search finds artifacts by the name they're shown under.
  const namedArtifacts = useMemo(() => {
    const names = artifactNames(artifacts);
    return artifacts.map(a => ({ ...a, title: names.get(a.id) }));
  }, [artifacts]);

  const saveArtifact = useCallback((code, rawLanguage, title) => {
    const language = artifactLanguage(rawLanguage, code);
    const existing = artifactsRef.current.find(a => a.code === code && artifactLanguage(a.language, a.code) === language);
    if (existing) {
      setActiveArtifact(existing);
      return existing;
    }
    // Named from what's inside (a page's title, the top comment, the main
    // function), never twice the same name.
    const artifact = { id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, code, language, title: newArtifactTitle(code, language, title, artifactsRef.current), createdAt: Date.now() };
    setArtifacts(prev => {
      const list = [...prev, artifact].slice(-50);
      try { persistList(userKey, "artifacts", list); } catch (err) { swallowError(err); }
      return list;
    });
    setActiveArtifact(artifact);
    return artifact;
  }, [userKey]);

  const updateArtifact = useCallback((updated) => {
    setArtifacts(prev => {
      const list = prev.map(a => a.id === updated.id ? updated : a);
      try { persistList(userKey, "artifacts", list); } catch (err) { swallowError(err); }
      return list;
    });
    setActiveArtifact(updated);
  }, [userKey]);

  const deleteArtifact = useCallback((id) => {
    setArtifacts(prev => {
      const list = prev.filter(a => a.id !== id);
      try { persistList(userKey, "artifacts", list); } catch (err) { swallowError(err); }
      return list;
    });
    setActiveArtifact(null);
  }, [userKey]);

  // ── Memory ────────────────────────────────────────────────────────────────────
  const addMemory = useCallback((text, source = "manual") => {
    const clean = (text || "").trim();
    if (!clean) return null;
    let created = null;
    setMemories((prev) => {
      if (isDuplicate(prev, clean)) return prev;
      created = makeMemory(clean, source);
      // Oldest first out, so the cap drops stale facts rather than the one the
      // user just asked for.
      const list = [...prev, created].slice(-MAX_MEMORIES);
      persistList(userKey, "memories", list);
      return list;
    });
    return created;
  }, [userKey]);

  const deleteMemory = useCallback((id) => {
    setMemories((prev) => {
      const list = prev.filter((m) => m.id !== id);
      persistList(userKey, "memories", list);
      return list;
    });
  }, [userKey]);

  const clearMemories = useCallback(() => {
    setMemories(() => {
      persistList(userKey, "memories", []);
      return [];
    });
    addToast("Memory cleared", "info", 2000);
  }, [userKey]);

  // Background, best-effort "remembers like ChatGPT" pass — runs after a
  // message is already sent, never blocks or can fail the chat itself. Asks
  // the backend first, with the free Puter bridge as the fallback.
  const runAutoMemoryExtraction = useCallback(async (text) => {
    if (!looksMemorable(text)) return;
    try {
      // Primary: the backend's /memory/extract (small server-side model) —
      // works whether or not the browser's Puter bridge loaded. Falls back to
      // Puter only when the backend call itself fails, not when it finds nothing.
      let facts = null;
      try {
        const res = await fetch(`${API}/memory/extract`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, known: toPromptList(memories) }),
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.data?.facts)) facts = json.data.facts;
        }
      } catch (err) {
        swallowError(err);
      }
      if (facts === null) {
        await window.whenPuter?.();
        if (!window.puter?.ai?.chat) return;
        const model = window.__VETROAI_GEMINI_MODEL__ || "gemini-3.1-pro-preview";
        const response = await window.puter.ai.chat(
          [
            { role: "system", content: AUTO_MEMORY_SYSTEM_PROMPT },
            { role: "user", content: text },
          ],
          { model }
        );
        facts = parseAutoMemoryResponse(getPuterResponseText(response));
      }
      for (const fact of facts) {
        if (addMemory(fact, "auto")) {
          addToast(`Remembered: ${fact.slice(0, 60)}${fact.length > 60 ? "…" : ""}`, "success", 3500);
        }
      }
    } catch (err) {
      swallowError(err);
    }
  }, [addMemory, memories]);

  const deleteSession = (id) => { setConfirmDelete({ ids: [id], message: "Delete this conversation? This cannot be undone." }); };
  const deleteSessions = (ids) => {
    if (!ids?.length) return;
    setConfirmDelete({ ids, message: ids.length === 1 ? "Delete this conversation? This cannot be undone." : `Delete ${ids.length} conversations? This cannot be undone.` });
  };

  const deleteAllSessions = () => { setConfirmDelete({ type: "allSessions", message: "Delete all conversations? This cannot be undone." }); };

  const exportAllData = () => {
    // A partially-written or older-format value here used to throw inside the
    // click handler, so the button did nothing at all with no explanation.
    // Losing one stored blob is not a reason to withhold the whole export.
    const readStored = (key) => {
      try { return JSON.parse(localStorage.getItem(key) || "null"); }
      catch (err) { swallowError(err); return null; }
    };
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: readStored("vetroai_profile"),
      customize: readStored("vetroai_customize"),
      sessions,
      memories,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `vetroai-data-${makeExportStamp()}.json`;
    a.click();
    // Otherwise the entire serialized session+memory payload stays pinned in
    // memory for the life of the document.
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    addToast("Data exported", "success", 2000);
  };

  const renameSession = (id, newTitle) => {
    setSessions(prev => {
      const list = prev.map(s => s.id === id ? { ...s, title: newTitle } : s);
      try { persistList(userKey, "sessions", list); } catch (err) { swallowError(err); }
      return list;
    });
  };

  // One path for one chat, a selection, or everything. The list is updated
  // from the latest state (not the render's copy, which a streaming reply
  // may have moved on from), and the deleted ids are remembered so no other
  // device or cached copy can bring them back.
  const confirmDeleteSession = () => {
    if (!confirmDelete) return;
    const all = confirmDelete.type === "allSessions";
    const ids = (all ? sessions.map(s => s.id) : confirmDelete.ids || []).map(String);
    const gone = new Set(ids);
    setSessions(prev => {
      const list = all ? [] : prev.filter(s => !gone.has(String(s.id)));
      try { persistList(userKey, "sessions", list); } catch (err) { swallowError(err); }
      return list;
    });
    try { persistDeletion(userKey, "sessions", ids); } catch (err) { swallowError(err); }
    if (all || gone.has(String(currentSessionId))) newChat();
    setPinnedIds(p => (all ? [] : p.filter(x => !gone.has(String(x)))));
    setSelectedChatIds([]);
    setSelectingChats(false);
    setConfirmDelete(null);
    addToast(all ? "All conversations deleted" : ids.length === 1 ? "Conversation deleted" : `${ids.length} conversations deleted`, "info");
  };

  const togglePin = (e, id) => {
    e?.stopPropagation();
    // The toast lives outside the updater so React's double-invoke in StrictMode
    // can't fire it twice.
    const wasPinned = pinnedIds.includes(id);
    setPinnedIds(p => (p.includes(id) ? p.filter(x => x !== id) : [id, ...p]));
    addToast(wasPinned ? "Unpinned" : "📌 Pinned", "info", 1500);
  };

  // ── Bookmarks ─────────────────────────────────────────────────────────────────
  const removeBookmark = (id) => setBookmarks(prev => prev.filter(b => b.id !== id));


  // ── Follow-up generation ──────────────────────────────────────────────────────
  const generateFollowUps = useCallback(async (lastBotMsg, userQuery) => {
    if (!lastBotMsg || lastBotMsg.length < 50) return;
    setFollowUpsLoading(true);
    try {
      // Send the whole answer, not the first 600 characters. The old cap meant
      // the model writing these had only seen the opening paragraph, so it had
      // nothing specific to ask about and fell back to generic shapes.
      const recent = messagesRef.current
        .slice(-6)
        .filter((m) => m?.content && (m.role === "user" || m.role === "assistant"))
        .map((m) => ({ role: m.role, content: String(m.content).slice(0, 1200) }));

      const res  = await fetch(API + "/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lastMessage: lastBotMsg.slice(0, 6000),
          userQuery: userQuery?.slice(0, 600) || "",
          history: recent,
        }),
      });
      if (!res.ok) {
        setFollowUps([]);
        return;
      }
      const data = await res.json();
      setFollowUps(data?.data?.suggestions || data?.suggestions || []);
    } catch { setFollowUps([]); }
    setFollowUpsLoading(false);
  }, []);

  // ── Computed data ─────────────────────────────────────────────────────────────
  const { pinnedSessions, groupedSessions } = useMemo(() => {
    const spaceMatch = s => currentSpaceId ? s.spaceId === currentSpaceId : (!s.spaceId || s.spaceId === "null");
    const filtered = sessions.filter(s => spaceMatch(s) && s?.title?.toLowerCase().includes(histSearch.toLowerCase()));
    const pinned   = filtered.filter(s => pinnedIds.includes(s.id));
    const rest     = filtered.filter(s => !pinnedIds.includes(s.id));
    const groups   = {};
    rest.forEach(s => { const g = getDateGroup(s.id, t); if (!groups[g]) groups[g] = []; groups[g].push(s); });
    return { pinnedSessions: pinned, groupedSessions: groups };
  }, [sessions, histSearch, pinnedIds, t]);

  const dateOrder = [t.today, t.yesterday, t.older];

  const chatSearchResults = useMemo(() => {
    if (!chatSearchQuery.trim()) return [];
    const q = chatSearchQuery.toLowerCase();
    return messages.reduce((a, m, i) => { if (m.content?.toLowerCase().includes(q)) a.push(i); return a; }, []);
  }, [messages, chatSearchQuery]);

  useEffect(() => {
    if (!chatSearchResults.length) return;
    document.querySelector(`.msg-${chatSearchResults[chatSearchCursor % chatSearchResults.length]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [chatSearchCursor, chatSearchResults]);

  useEffect(() => { if (chatSearchOpen) setTimeout(() => searchInputRef.current?.focus(), 80); }, [chatSearchOpen]);

  useEffect(() => {
    if (rxnFor === null) return;
    const h = () => setRxnFor(null);
    setTimeout(() => window.addEventListener("click", h), 10);
    return () => window.removeEventListener("click", h);
  }, [rxnFor]);

  // ── Voice helpers ─────────────────────────────────────────────────────────────────────────────
  // keepReaction: a voice turn being sent, whose "Aww…" is still to come.
  const stopSpeak = ({ keepReaction = false } = {}) => {
    if (!keepReaction) reactionsRef.current?.stop();
    stopActiveSpeaker();
    if (window.currentAudio) {
      window.currentAudio.pause();
      window.currentAudio.currentTime = 0;
      window.currentAudio = null;
    }
    window.isTTSLoading = false;
    setIsSpeaking(false);
    setReadingIdx(null);
    readerRef.current = null;
    readHighlightRef.current?.clear();
    setReadPaused(false);
  };

  // "Read aloud" on one reply: the whole reply in the natural voice picked for
  // voice mode. The first sentence goes on its own so it starts quickly, then
  // a few sentences per clip so it flows (lib/voiceStream.js). Pressing it
  // again, or opening/starting another chat, stops it. While it reads, a bar
  // under the reply pauses it, moves a sentence back or forward and changes
  // the speed, and the sentence being heard is highlighted in the reply.
  const closeOverview = useCallback(() => setOverviewFor(null), []);
  // "Audio overview" under an answer: two hosts talk about it. Code, charts
  // and other drawn blocks are left out of what they read.
  const openOverview = (idx, content) => {
    const asked = messages[idx - 1]?.role === "user" && typeof messages[idx - 1].content === "string" ? messages[idx - 1].content : "";
    const text = String(content || "").replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (text.length < 80) { addToast("This answer is too short for an audio overview.", "info"); return; }
    stopSpeak();
    setOverviewFor({ text, title: asked.replace(/\s+/g, " ").trim().slice(0, 120) });
  };

  // "Flashcards" under an answer: the server turns it into study cards
  // (POST /api/flashcards), added to a deck named for the topic. Code,
  // charts and other drawn blocks are left out of what it reads.
  const makeFlashcards = async (idx, content) => {
    if (makingCardsFor !== null) return;
    setMakingCardsFor(idx);
    const asked = messages[idx - 1]?.role === "user" && typeof messages[idx - 1].content === "string" ? messages[idx - 1].content : "";
    const text = String(content || "").replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    try {
      const made = await requestFlashcards(API, { text, topic: asked });
      const deck = made.deck || asked.replace(/\s+/g, " ").trim().slice(0, 60) || "My cards";
      const { added, cards } = addCards(flashcardsRef.current, made.cards, { deck, source: asked });
      if (!added.length) {
        addToast("Those flashcards are already in your deck.", "info");
      } else {
        saveFlashcards(cards);
        addToast(`Added ${added.length} flashcard${added.length === 1 ? "" : "s"} to "${deck}". Open Flashcards in the menu to review.`, "success", 4500);
      }
    } catch (err) {
      addToast(err?.message || "Couldn't make flashcards right now.", "error");
    } finally {
      setMakingCardsFor(null);
    }
  };

  // "Save to my flashcards" on a deck drawn in the chat (```flashcards,
  // FlashcardsBlock.jsx): its cards join the spaced-repetition deck above.
  useEffect(() => {
    const onSave = (e) => {
      const { deck, cards, onResult } = e.detail || {};
      const name = String(deck || "").trim().slice(0, 60) || "My cards";
      const { added, cards: next } = addCards(flashcardsRef.current, cards, { deck: name, source: "chat" });
      if (added.length) {
        saveFlashcards(next);
        addToast(`Added ${added.length} flashcard${added.length === 1 ? "" : "s"} to "${name}". Open Flashcards in the menu to review.`, "success", 4500);
      } else {
        addToast("Those flashcards are already in your deck.", "info");
      }
      onResult?.(added.length);
    };
    window.addEventListener("vetro:save-flashcards", onSave);
    return () => window.removeEventListener("vetro:save-flashcards", onSave);
  });

  const readAloud = (idx, content) => {
    const wasReading = readingIdx === idx;
    stopSpeak();
    if (wasReading) return;
    // This click is what lets the browser start audio.
    unlockSpeechAudio();
    setReadingIdx(idx);
    setReadPaused(false);
    const highlighter = createReadHighlighter(() => document.querySelector(`[data-read-body="${idx}"]`));
    readHighlightRef.current = highlighter;
    let speaker = null;
    const done = () => {
      window.isTTSLoading = false;
      highlighter.clear();
      if (readerRef.current === speaker) { readerRef.current = null; setReadPaused(false); }
      setReadingIdx((cur) => (cur === idx ? null : cur));
    };
    // Always Google's free voice here: a long reply read in a Premium
    // (Sarvam) voice is paid per character and soon adds up.
    const replyLang = detectSpeechLanguage(content) || undefined;
    speaker = createStreamingSpeaker({
      apiBase: API, voice: freeReadAloudVoice(replyLang), maxChars: 20000, chunkChars: READ_ALOUD_CHUNK_CHARS,
      lang: replyLang, speed: readSpeed,
      onSentence: (index, sentence) => highlighter.show(index, sentence),
      onDone: done, onStop: done,
    });
    readerRef.current = speaker;
    speaker.finish(content);
  };

  const toggleReadPause = () => {
    const speaker = readerRef.current;
    if (!speaker) return;
    if (speaker.paused) speaker.resume(); else speaker.pause();
    setReadPaused(speaker.paused);
  };
  const changeReadSpeed = (value) => {
    setReadSpeed(value);
    try { localStorage.setItem("vetro_read_speed", String(value)); } catch { /* private mode */ }
    readerRef.current?.setSpeed(value);
  };

  // True while any text-to-speech is loading or audible. The mic must stay shut
  // during that window or the assistant transcribes its own voice.
  const isTTSActive = () =>
    Boolean(window.isTTSLoading) ||
    Boolean(window.currentAudio && !window.currentAudio.paused);

  // Every mic start goes through here. It is idempotent, keeps isListening in
  // sync with the recognizer, and refuses to open the mic while TTS is audible.
  const startMic = useCallback((opts = {}) => {
    const listener = listenerRef.current;
    if (listener) {
      if (voiceMutedRef.current && !opts.unmute) return false;
      micWantedRef.current = true;
      if (opts.reset !== false) { transcriptRef.current = ""; setInput(""); }
      micRunningRef.current = true;
      setIsListening(true);
      if (!listener.open) {
        listener.start().catch((err) => {
          micRunningRef.current = false;
          setIsListening(false);
          voiceMicFailedRef.current?.(err);
        });
      } else listener.resume();
      return true;
    }
    const sr = recogRef.current;
    if (!sr) return false;
    if (voiceMutedRef.current && !opts.unmute) return false;
    micWantedRef.current = true;
    if (opts.reset !== false) { transcriptRef.current = ""; setInput(""); }
    if (micRunningRef.current || isTTSActive()) return false;
    try {
      // The language picked, else the one they most likely speak, as a full
      // locale ("en-IN" in India): the recognizer only hears one.
      try { sr.lang = recognitionLocale(speechLangRef.current || speechHints()[0] || navigator.language); } catch (err) { swallowError(err); }
      sr.start();
      micRunningRef.current = true;
      setIsListening(true);
      return true;
    } catch (err) {
      // Most often InvalidStateError from a session that has not fully ended
      // yet; the watchdog below retries shortly.
      swallowError(err);
      return false;
    }
  }, []);

  const stopMic = useCallback(({ keepWanted = false } = {}) => {
    if (!keepWanted) micWantedRef.current = false;
    micRunningRef.current = false;
    setIsListening(false);
    const listener = listenerRef.current;
    if (listener) {
      // keepWanted: VetroAI is about to answer. The microphone stays open, so
      // the person can talk over it. Otherwise (mute, closing) let it go.
      if (!keepWanted) { listener.stop(); setVoiceHearing(false); }
      return;
    }
    try { recogRef.current?.stop(); } catch (err) { swallowError(err); }
  }, []);
  // Set below: what to do when voice mode's microphone fails.
  const voiceMicFailedRef = useRef(null);

  const closeVoice = useCallback(() => {
    setIsVoiceOpen(false);
    voiceRef.current = false;
    realtimeSttRef.current?.stop();
    realtimeSttRef.current = null;
    listenerRef.current?.stop();
    listenerRef.current = null;
    setVoiceHearing(false);
    setVoiceTranscribing(false);
    // Normal chat must not keep reading replies aloud after voice mode.
    setAutoSpeak(false);
    // Stop unconditionally: isListening can lag behind a recognizer that is
    // still holding the microphone, and leaving it hot is a privacy bug.
    stopMic();
    transcriptRef.current = "";
    stopSpeak();
  }, [stopMic]);

  // Leaving the page: the microphone, the voice and its requests stop, also
  // when the browser keeps the page to go back to.
  useEffect(() => {
    const leave = () => { if (voiceRef.current) { closeVoice(); abortRef.current?.abort(); } };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [closeVoice]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────────
  useEffect(() => {
    const h = e => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === "Escape") {
        if (confirmDelete)  { setConfirmDelete(null); return; }
        if (showCalc)       { setShowCalc(false); return; }
        if (showProfile)    { setShowProfile(false); return; }
        if (showSysPrompt)  { setShowSysPrompt(false); return; }
        if (showShare)      { setShowShare(false); return; }
        if (showBookmarks)  { setShowBookmarks(false); return; }
        if (showSpaceModal) { setShowSpaceModal(false); setEditingSpace(null); return; }
        if (showSpaces)     { setShowSpaces(false); return; }
        if (showJobs)       { setShowJobs(false); return; }
        if (showArtifactsGallery) { setShowArtifactsGallery(false); return; }
        if (isSidebarOpen)  { setIsSidebarOpen(false); return; }
        if (isVoiceOpen)    { closeVoice(); return; }
        if (chatSearchOpen) { setChatSearchOpen(false); setChatSearchQuery(""); return; }
      }
      if (!ctrl) return;
      if (e.key === "k" || e.key === "K") { e.preventDefault(); newChat(); }
      if (e.key === "/")                   { e.preventDefault(); textareaRef.current?.focus(); }
      if (e.key === "p" || e.key === "P") { e.preventDefault(); setShowProfile(v => !v); }
      if (e.key === "f" || e.key === "F") { e.preventDefault(); setChatSearchOpen(v => !v); }
      if (e.key === "b" || e.key === "B") { e.preventDefault(); setShowBookmarks(v => !v); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [chatSearchOpen, closeVoice, confirmDelete, isSidebarOpen, isVoiceOpen, newChat, showArtifactsGallery, showBookmarks, showCalc, showJobs, showProfile, showShare, showSpaceModal, showSpaces, showSysPrompt]);

  // ── Scroll ────────────────────────────────────────────────────────────────────
  // Auto-follow of a streaming answer stops the moment the user scrolls up,
  // and resumes when they're back at the bottom. It used to stop only once
  // they were more than 120px up — more than one mouse-wheel step — so every
  // new token snapped the view back and the chat couldn't be scrolled at all
  // while an answer was coming in.
  const lastFeedScrollTop = useRef(0);
  const userScrolledAt = useRef(0);
  const markUserScroll = useCallback(() => { userScrolledAt.current = Date.now(); }, []);
  const handleScroll = () => {
    if (!feedRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = feedRef.current;
    const fromBottom = scrollHeight - scrollTop - clientHeight;
    const byUser = Date.now() - userScrolledAt.current < 1000;
    if (byUser && scrollTop < lastFeedScrollTop.current - 1) isScrolling.current = true;
    else if (fromBottom < 40) isScrolling.current = false;
    lastFeedScrollTop.current = scrollTop;
    setShowScrollDn(fromBottom > 120);
  };
  // Reading scrollHeight right after React has written to the DOM forces a
  // synchronous layout, and the streaming paths call this once per token on top
  // of the effect below — so a long answer paid for thousands of reflows. One
  // animation frame can only produce one visible scroll position anyway, so
  // coalesce every request within a frame into a single measure-and-set.
  const scrollFrameRef = useRef(0);
  const scrollToBottom = useCallback(() => {
    if (scrollFrameRef.current) return;
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = 0;
      const el = feedRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      lastFeedScrollTop.current = el.scrollTop;
      isScrolling.current = false;
      setShowScrollDn(false);
    });
  }, []);
  // Reset the pending-frame marker too: a cancelled frame left it set, and
  // scrollToBottom then refused to run ever again (React's dev double-mount
  // cancels one straight away).
  useEffect(() => () => {
    if (scrollFrameRef.current) cancelAnimationFrame(scrollFrameRef.current);
    scrollFrameRef.current = 0;
  }, []);
  useEffect(() => { if (!isScrolling.current) scrollToBottom(); }, [messages, scrollToBottom]);
  // The reply is revealed at a steady pace (lib/streamReveal), so it keeps
  // growing for a moment after the last chunk lands, and diagrams and charts
  // grow when they finish drawing — neither changes `messages`. Follow the
  // feed's real height while a reply is coming in and briefly after.
  const followUntilRef = useRef(0);
  useEffect(() => { followUntilRef.current = isLoading ? Infinity : Date.now() + 4000; }, [isLoading]);
  const hasMessages = messages.length > 0;
  useEffect(() => {
    const content = feedRef.current?.firstElementChild;
    if (!content || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      if (!isScrolling.current && Date.now() < followUntilRef.current) scrollToBottom();
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [hasMessages, scrollToBottom]);
  // The feed leaves room at the bottom for the composer floating over it. That
  // room was a fixed 130px, but the composer is taller than that in the light
  // theme (~145px), with a few lines typed, or with attachments — and then the
  // end of the chat (the Related questions, the last lines of an answer) sat
  // underneath it with no way to scroll further. Reserve the composer's real
  // height instead, kept current as it grows and shrinks.
  const composerOverlayRef = useRef(null);
  const [composerSpace, setComposerSpace] = useState(130);
  useEffect(() => {
    const overlay = composerOverlayRef.current;
    if (!overlay || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      // The composer floats over the messages (as Claude's does); the end of
      // the chat should still clear it with a 24px gap.
      const space = Math.max(130, Math.ceil(overlay.getBoundingClientRect().height) + 24);
      setComposerSpace((prev) => (prev === space ? prev : space));
      if (!isScrolling.current) scrollToBottom();
    });
    observer.observe(overlay);
    return () => observer.disconnect();
  }, [hasMessages, scrollToBottom]);

  // ── Voice ─────────────────────────────────────────────────────────────────────
  const speak = async txt => {
    stopSpeak();
    // What can be said out loud: no code, markdown, links, math, emoji or
    // source numbers (lib/voiceStream.js).
    let c = speakableText(txt);
    // Limit TTS to first 800 chars to keep latency low
    c = c.slice(0, 800);
    // Nothing speakable (a code-only or emoji-only reply). Hand the turn back to
    // the mic instead of returning, or voice mode would sit silent forever.
    if (!c.trim()) { if (voiceRef.current) startMic(); return; }

    // Signal to sr.onend that TTS is starting — prevents premature mic restart
    window.isTTSLoading = true;

    try {
      stopMic({ keepWanted: true });

      const response = await fetch(`${API}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: c, voice: ttsVoiceRef.current, lang: detectSpeechLanguage(c) || undefined, ...(voiceRef.current ? { rate: VOICE_MODE_RATE } : {}) })
      });
      
      if (!response.ok) throw new Error("TTS API Failed");

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      window.currentAudio = audio;
      window.isTTSLoading = false; // audio element ready, currentAudio guards from here

      const afterAudio = () => {
        window.currentAudio = null;
        window.isTTSLoading = false;
        setIsSpeaking(false);
        if (voiceRef.current) startMic();
      };
      audio.onended = afterAudio;
      // A decode/playback failure must re-arm the mic too, otherwise one bad
      // audio blob ends the conversation.
      audio.onerror = afterAudio;

      setIsSpeaking(true);
      await audio.play();
    } catch (e) {
      // No robotic browser voice to fall back to: say it plainly and hand the
      // turn back to the microphone so the conversation carries on.
      console.error("TTS Error:", e);
      window.isTTSLoading = false;
      setIsSpeaking(false);
      addToast("Voice playback isn't available right now", "error");
      if (voiceRef.current) startMic();
    }
  };

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { speechOkRef.current = false; setSpeechSupported(false); return; }
    speechOkRef.current = true;
    const sr = new SR();
    sr.interimResults = true;
    sr.continuous = true;
    sr.lang = navigator.language || 'en-US';

    sr.onstart = () => { micRunningRef.current = true; setIsListening(true); };

    // Chrome keeps a continuous session open through several seconds of
    // silence, and the turn was only sent when that session ended, so every
    // voice reply started late. End the turn ourselves after a short pause.
    let endOfTurnTimer = null;
    sr.onresult = e => {
      // Drop anything heard while the assistant is talking. Discarding it (rather
      // than just skipping the render) keeps the assistant's own voice out of the
      // transcript we later submit.
      if (isTTSActive()) { transcriptRef.current = ""; return; }
      // Chrome on Android repeats earlier phrases in each new result; joined
      // naively, every phrase was sent two or three times.
      const heard = joinRecognitionResults(e.results);
      const txt = [heard.final, heard.interim].filter(Boolean).join(" ");
      transcriptRef.current = txt;
      setInput(txt);
      clearTimeout(endOfTurnTimer);
      if (voiceRef.current && txt.trim()) {
        const lastIsFinal = Boolean(e.results[e.results.length - 1]?.isFinal);
        endOfTurnTimer = setTimeout(() => {
          if (voiceRef.current && micRunningRef.current && !loadRef.current) {
            try { sr.stop(); } catch (err) { swallowError(err); } // onend submits the turn
          }
        }, lastIsFinal ? 800 : 1500);
      }
    };

    sr.onend = () => {
      micRunningRef.current = false;
      setIsListening(false);
      if (!micWantedRef.current || !voiceRef.current) return;
      if (loadRef.current || isTTSActive()) return;
      const cur = (transcriptRef.current || inputRef.current || "").trim();
      if (cur) {
        transcriptRef.current = "";
        submitVoiceRef.current?.(cur);
      } else {
        // The user just paused. Re-arm after a short beat; the watchdog covers
        // us if this particular restart is rejected.
        setTimeout(() => {
          if (voiceRef.current && micWantedRef.current && !loadRef.current) startMic();
        }, 400);
      }
    };

    sr.onerror = e => {
      micRunningRef.current = false;
      const code = e?.error;
      if (code === "not-allowed" || code === "service-not-allowed") {
        micWantedRef.current = false;
        setIsListening(false);
        setIsVoiceOpen(false);
        addToast("⚠️ Microphone access denied", "error");
        return;
      }
      if (code === "audio-capture") {
        micWantedRef.current = false;
        setIsListening(false);
        setIsVoiceOpen(false);
        addToast("⚠️ No microphone found", "error");
        return;
      }
      // no-speech, network, aborted and anything else are recoverable. Do not
      // call start() here: onend has not fired yet, so it would always throw.
      // onend and the watchdog bring the mic back.
      setIsListening(false);
    };

    recogRef.current = sr;
    return () => {
      micWantedRef.current = false;
      micRunningRef.current = false;
      clearTimeout(endOfTurnTimer);
      sr.onresult = sr.onend = sr.onerror = sr.onstart = null;
      try { sr.abort(); } catch (err) { swallowError(err); }
      recogRef.current = null;
    };
  }, [addToast, startMic]);

  // Watchdog: voice mode is a long chain of async handoffs (recognizer → request
  // → TTS → recognizer) and any dropped link used to leave the overlay stuck on
  // "Ready" with no way back. This re-opens the mic whenever it should be open
  // but is not.
  useEffect(() => {
    if (!isVoiceOpen) return;
    const t = setInterval(() => {
      if (listenerRef.current) return; // the open microphone needs no restarts
      if (!voiceRef.current || !micWantedRef.current) return;
      if (micRunningRef.current || loadRef.current || isTTSActive()) return;
      startMic({ reset: false });
    }, 1200);
    return () => clearInterval(t);
  }, [isVoiceOpen, startMic]);

  // ── Voice mode's open microphone ─────────────────────────────────────────
  // The person started talking: if VetroAI is speaking, turn it down until
  // it's clear they're really talking to it.
  // The person cut in: VetroAI goes quiet, stops writing, and the reply is
  // kept as far as it got, marked as interrupted. A reply with nothing in it
  // yet is left to arrive as text, in case it was only a noise; anything they
  // really say replaces it.
  const cutReplyShort = () => {
    stopSpeak();
    const last = msgsRef.current[msgsRef.current.length - 1];
    if (last?.role !== "assistant" || !last.content) return;
    if (loadRef.current) stopGeneration();
    setMessages((prev) => {
      const at = prev.length - 1;
      if (prev[at]?.role !== "assistant" || !prev[at].content) return prev;
      return [...prev.slice(0, at), { ...prev[at], interrupted: true }];
    });
  };
  // What VetroAI was saying when the person cut in (see onSpeechSustained).
  const cutInRef = useRef(null);
  const duckReply = (down) => {
    duckActiveSpeaker(down);
    const audio = window.currentAudio;
    if (audio) { try { audio.volume = down ? voiceConfig.duckedVolume : 1; } catch (err) { swallowError(err); } }
  };
  // Back to the browser's own speech recognition, when the server can't
  // write speech down.
  const fallBackToBrowserVoice = () => {
    listenerRef.current?.stop();
    listenerRef.current = null;
    // The open microphone had marked itself running; the recognizer must
    // be free to start.
    micRunningRef.current = false;
    setVoiceHearing(false);
    if (speechOkRef.current) { startMic({ unmute: true }); return; }
    addToast("Voice mode isn't available right now. Try again in a moment.", "error");
    closeVoice();
  };
  useEffect(() => {
    voiceMicFailedRef.current = (err) => {
      addToast(micErrorMessage(err, { desktop: !!window.vetroDesktop }), "error");
      closeVoice();
    };
  }, [addToast, closeVoice]);
  // Something the person said, as audio: write it down, then answer it. Said
  // over VetroAI, it's a new turn (VetroAI stops), unless it was VetroAI's
  // own voice coming back from the speaker.
  const earlyTextRef = useRef(null);
  const earlyText = () => (earlyTextRef.current ||= createEarlyTranscript((wav, signal) => compactAudio(wav).then((audio) => transcribeRecording(API, audio, {
    language: speechLangRef.current || undefined, hints: speechHints(), timeoutMs: voiceConfig.transcribeTimeoutMs, voice: true,
    // Without AbortSignal.any (older Safari) the time limit matters more.
    signal: typeof AbortSignal.any === "function" ? signal : undefined,
    head: voiceHeadRef.current?.(),
  }))));
  // The quick reaction that fits, asked for alongside: { kind, drop() }.
  const reactionAskRef = useRef(null);
  const askReaction = (wav) => {
    reactionAskRef.current?.abort.abort();
    const abort = new AbortController();
    const kind = compactAudio(wav).then((audio) => reactionTo(API, audio, { signal: abort.signal })).catch(() => null);
    reactionAskRef.current = { abort, kind };
    return kind;
  };
  // Its clips are made when voice mode opens, in the voice and language in use.
  const openReactions = () => {
    const voice = ttsVoiceRef.current;
    reactionsRef.current?.stop();
    const marks = ["hum", "react"];
    reactionsRef.current = createReactions({
      fetchClip: (text) => fetchShortClip(API, text, { voice, rate: VOICE_MODE_RATE }),
      playClip: (clip) => { voiceMark(marks[Math.min(1, reactionCountRef.current++)]); return playShortClip(clip); },
    });
    // The language in use first, then the other one they're likely to speak.
    const likely = [speechLangRef.current, ...speechHints(), "en"].filter(Boolean);
    voiceLangRef.current ||= likely[0];
    const { load } = reactionsRef.current;
    const other = likely.find((code) => code !== voiceLangRef.current);
    load(voiceLangRef.current).then(() => other && load(other));
  };
  const reactionCountRef = useRef(0);
  useEffect(() => { if (voiceRef.current) openReactions(); /* a new voice says them itself */ }, [ttsVoice]); // eslint-disable-line react-hooks/exhaustive-deps
  const handleVoiceUtterance = async (wav, early) => {
    setVoiceHearing(false);
    setVoiceTranscribing(true);
    let heard = "";
    const written = earlyText().take(wav, early);
    // Not over VetroAI, nor after a word or two ("Hi" needs no "Hmm…").
    const speechMs = wav.size / 32 - voiceConfig.prerollMs - voiceConfig.endOfSpeechMs;
    if (!isTTSActive() && !cutInRef.current && speechMs >= voiceConfig.reactAfterMs) {
      reactionCountRef.current = 0;
      reactionsRef.current?.begin({
        language: voiceLangRef.current,
        kind: early && reactionAskRef.current ? reactionAskRef.current.kind : askReaction(wav),
        heard: written,
      });
    }
    try {
      const result = await written;
      heard = result.text;
      voiceMark("stt");
      voiceHeadIdRef.current = result.head ? { text: heard, id: result.head } : null;
      if (heard) {
        rememberLanguage(result.language);
        if (result.language) { voiceLangRef.current = result.language; reactionsRef.current?.load(result.language); }
      }
    } catch (err) {
      setVoiceTranscribing(false);
      duckReply(false);
      if (!voiceRef.current) return;
      if (err?.code === "ASR_NOT_CONFIGURED") { serverVoiceRef.current = false; fallBackToBrowserVoice(); return; }
      addToast(err?.message || "Couldn't catch that. Try again.", "error");
      return;
    }
    setVoiceTranscribing(false);
    if (!voiceRef.current) return;
    const words = heard.trim();
    // Cut off mid-reply (onSpeechSustained): VetroAI has already stopped; if
    // what was said turns out to be a "yeah" or its own voice coming back,
    // it isn't sent as a new message, and VetroAI just listens.
    const cutIn = cutInRef.current;
    cutInRef.current = null;
    if (cutIn && (!words || !interruptsReply(words, speakableText(cutIn)))) return;
    if (!words) { duckReply(false); return; }
    // Its own "Hmm…" coming back from the speaker.
    if (!isTTSActive() && reactionsRef.current?.isOwn(words)) return;
    if (isTTSActive()) {
      // Heard while VetroAI talks: only the person really cutting in stops
      // it (lib/voiceListener.js interruptsReply). A stray word, a "yeah",
      // the TV, or its own voice from the speaker lets it carry on.
      const beingSaid = [...msgsRef.current].reverse().find((m) => m?.role === "assistant")?.content || "";
      if (!interruptsReply(words, speakableText(beingSaid))) { duckReply(false); return; }
      cutReplyShort();
    }
    submitVoiceRef.current?.(words);
  };
  const openListener = () => {
    const realtimeStt = createRealtimeStt({
      apiBase: API,
      onPartial: (text) => {
        transcriptRef.current = text;
        setVoiceTranscribing(Boolean(text));
      },
      onFinal: (text) => {
        const finalText = String(text || "").trim();
        if (!finalText) return;
        realtimeFinalRef.current = finalText;
        setVoiceTranscribing(false);
        submitVoiceRef.current?.(finalText);
      },
      onError: () => {
        realtimeSttRef.current?.stop();
        realtimeSttRef.current = null;
      },
    });
    realtimeSttRef.current = realtimeStt;
    const listener = createVoiceListener({
      onSpeechStart: () => {
        if (voiceMutedRef.current) return;
        setVoiceHearing(true);
        // They're going on: no "Hmm…" over them.
        reactionsRef.current?.stop();
        if (isTTSActive()) duckReply(true);
      },
      onAudioChunk: (samples, sampleRate) => realtimeSttRef.current?.push(samples, sampleRate),
      onSpeechCancel: () => { setVoiceHearing(false); duckReply(false); },
      // Still talking over VetroAI: stop it now, as ChatGPT's voice does.
      onSpeechSustained: () => {
        if (voiceMutedRef.current || !isTTSActive()) return;
        cutInRef.current = [...msgsRef.current].reverse().find((m) => m?.role === "assistant")?.content || "";
        cutReplyShort();
      },
      onUtterance: (wav, info) => {
        if (realtimeSttRef.current) {
          realtimeSttRef.current.flush();
          return;
        }
        if (!voiceMutedRef.current) { startVoiceTurn(info); handleVoiceUtterance(wav, info?.early); }
      },
      // They've paused: start writing it down while the rest of the pause is
      // waited for (lib/earlyTranscript.js).
      onEarlyPause: (wav) => { if (!voiceMutedRef.current && serverVoiceRef.current !== false) { earlyText().start(wav); askReaction(wav); } },
      onEarlyDropped: () => { earlyTextRef.current?.drop(); reactionAskRef.current?.abort.abort(); reactionAskRef.current = null; },
      onError: (err) => voiceMicFailedRef.current?.(err),
      isAssistantSpeaking: () => isTTSActive() || Boolean(reactionsRef.current?.playing),
    });
    listenerRef.current = listener;
    micWantedRef.current = true;
    micRunningRef.current = true;
    setIsListening(true);
    listener.start().catch((err) => { if (listenerRef.current === listener) voiceMicFailedRef.current?.(err); });
    // Asked once, alongside the microphone: without speech-to-text on the
    // server, voice mode uses the browser's recognition instead.
    if (serverVoiceRef.current === null) {
      serverDictationAvailable(API).then((ok) => {
        if (ok === null) return;
        serverVoiceRef.current = ok;
        if (!ok && listenerRef.current === listener) fallBackToBrowserVoice();
      });
    }
  };

  const openVoice = e => {
    e.preventDefault();
    if (dictation.phase !== "idle") dictation.cancel();
    const listen = canListen() && serverVoiceRef.current !== false;
    if (!listen && !speechOkRef.current) {
      addToast("⚠️ Voice mode needs microphone access in this browser (try Chrome, Edge or Safari)", "error");
      return;
    }
    if (!window.isSecureContext) {
      addToast("⚠️ Voice mode needs a secure (https) connection", "error");
      return;
    }
    // The click is what lets the audio that plays VetroAI's voice start.
    unlockSpeechAudio();
    // Wake the free-tier backend now so the first reply isn't a cold start.
    fetch(API + "/health", { cache: "no-store" }).catch(() => {});
    setMuted(false);
    setIsVoiceOpen(true);
    voiceRef.current = true;
    if (listen) { openReactions(); openListener(); }
    else startMic({ unmute: true });
  };

  const setMuted = (value) => { voiceMutedRef.current = value; setVoiceMuted(value); };
  const toggleVoiceMute = () => {
    if (voiceMutedRef.current) {
      setMuted(false);
      if (!isTTSActive() && !loadRef.current) startMic({ unmute: true });
    } else {
      setMuted(true);
      stopMic();
    }
  };

  const handleOrb = () => {
    const listener = listenerRef.current;
    if (listener) {
      // The microphone is always open: a tap unmutes, cuts VetroAI off, or
      // sends what has been said so far without waiting for a pause.
      if (voiceMutedRef.current) { setMuted(false); startMic({ unmute: true }); return; }
      if (isTTSActive()) { cutReplyShort(); startMic(); return; }
      if (listener.hearing) listener.flush();
      return;
    }
    if (isLoading) return;
    // Tapping the orb while muted means "I want to talk".
    if (voiceMutedRef.current) setMuted(false);
    if (isTTSActive()) {
      // Tap to interrupt: stop the assistant mid-sentence and listen again.
      cutReplyShort();
      startMic();
    } else if (micRunningRef.current) {
      // Tap to submit what has been said so far; onend picks it up.
      stopMic({ keepWanted: true });
    } else {
      startMic();
    }
  };

  const MAX_ATTACHMENTS = 10;
  const addFiles = (files) => {
    const newFiles = Array.from(files);
    setSelFiles(prev => {
      const remaining = MAX_ATTACHMENTS - prev.length;
      if (remaining <= 0) { addToast(`⚠️ Max ${MAX_ATTACHMENTS} files allowed`, "error"); return prev; }
      const toAdd = newFiles.slice(0, remaining);
      if (newFiles.length > remaining) addToast(`⚠️ Only ${remaining} more file(s) allowed`, "error");
      const validFiles = [];
      for (const f of toAdd) {
        if (f.size > MAX_FILE_SIZE_MB * 1024 * 1024) { addToast(`⚠️ ${f.name} too large (max ${MAX_FILE_SIZE_MB}MB)`, "error"); continue; }
        if (prev.some(ex => ex.name === f.name && ex.size === f.size)) continue;
        validFiles.push(f);
      }
      if (!validFiles.length) return prev;
      for (const f of validFiles) {
        if (f.type.startsWith("image/")) {
          const r = new FileReader();
          r.onloadend = () => setFilePreviews(p => [...p, { name: f.name, size: f.size, src: r.result }]);
          r.readAsDataURL(f);
        }
      }
      return [...prev, ...validFiles];
    });
  };

  // Removing a file removes everything made from it (a scanned PDF's pages).
  const removeFile = (idx) => {
    setSelFiles(prev => {
      const removed = prev[idx];
      if (!removed) return prev;
      const goes = prev.filter((f, i) => i === idx || (removed.source && f.source === removed.source));
      setFilePreviews(p => p.filter(fp => !goes.some(g => fp.name === g.name && fp.size === g.size)));
      return prev.filter(f => !goes.includes(f));
    });
  };

  const clearFiles = () => { setSelFiles([]); setFilePreviews([]); };

  // One intake for the file picker, drag-and-drop and paste. Every PDF and
  // Word/PowerPoint/Excel file is turned into its text here (no model can read
  // the raw bytes). A scan has no real text layer: its pages are read in the
  // language they are written in, and that text is what the model answers
  // from. If the pages can't be read as text, the pictures themselves go to a
  // model that can see. Code and text files whose browser MIME type is missing
  // or wrong (.tsx arrives as "video/mp2t") are re-labelled as plain text so
  // the backend accepts them.
  const ingestFiles = async (files) => {
    const isPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");
    const asText = (name, label, text) =>
      new File(
        [new Blob([`[${label}: ${name}]\n\n${text}\n\n${DOC_READ_RULE}`], { type: "text/plain" })],
        name.replace(/\.[^.]+$/, "") + ".txt",
        { type: "text/plain" },
      );
    const ready = [];
    const needsReading = files.some((f) => isPdf(f) || officeKind(f.name));
    if (needsReading) setIsPdfLoading(true);
    for (const f of files) {
      const kind = officeKind(f.name);
      if (isPdf(f)) {
        try {
          const { text, pages: pageCount } = await readPdf(f).catch(() => ({ text: "", pages: 0 }));
          if (textIsUseful(text, { pages: pageCount || 1, bytes: f.size })) {
            ready.push(fromSource(asText(f.name, "PDF", text), f, pageCount));
          } else {
            const pages = await renderPdfPages(f, 20);
            let transcript = "";
            let failed = 0;
            if (pages.length) {
              try {
                const read = await readScannedPages(pages.length, async (index) => {
                  const image = await fileToSnapshot(pages[index], { max: 1400, quality: 0.82 });
                  return readPhoto(API, image, "en", { signal: AbortSignal.timeout?.(20000), job: "document" });
                });
                transcript = read.text;
                failed = read.failures;
              } catch { transcript = ""; failed = pages.length; }
            }
            const pagesNoted = pageCount || pages.length;
            const lastRead = !pages.length || new RegExp(`\\[Page ${pages.length}\\]`).test(transcript);
            if (textIsUseful(transcript, { pages: pages.length || 1 }) && failed < Math.ceil((pages.length || 1) / 2)) {
              const cut = pages.length && pageCount > pages.length
                ? `\n\n[Only the first ${pages.length} of ${pageCount} pages were read.]`
                : "";
              const missing = !lastRead
                ? `\n\n[Page ${pages.length} could not be read as text. Its image is attached with this message. Read it: the decision is often on the last page.]`
                : "";
              ready.push(fromSource(asText(f.name, "PDF", fitDocument(transcript, 17000) + cut + missing), f, pagesNoted));
              if (!lastRead) ready.push(fromSource(pages[pages.length - 1], f, pagesNoted));
            } else if (pages.length) {
              const PAGE_IMAGE_CAP = 9;
              let sendPages = pages;
              let span = pageCount > pages.length ? ` (the first ${pages.length} of ${pageCount} pages)` : "";
              if (pages.length > PAGE_IMAGE_CAP) {
                const tail = 4;
                const head = PAGE_IMAGE_CAP - tail;
                sendPages = [...pages.slice(0, head), ...pages.slice(-tail)];
                span = ` (the first ${head} and the last ${tail} of ${pagesNoted} pages; the ending is included)`;
              }
              ready.push(fromSource(asText(f.name, "PDF", `Scanned document, ${pagesNoted} page${pagesNoted === 1 ? "" : "s"}. The page images attached with this message are the document, in order${span}. Read the writing on every page.`), f, pagesNoted));
              ready.push(...sendPages.map((page) => fromSource(page, f, pagesNoted)));
            } else if (text && text.replace(/\s+/g, "").length >= 20) {
              ready.push(fromSource(asText(f.name, "PDF", text), f, pageCount));
            } else {
              ready.push(f);
            }
          }
        } catch {
          // Attached as it is: VetroAI's server reads the scan's pages (or
          // says why it can't). Dropping it left a message about "the attached
          // PDF" with nothing attached.
          ready.push(f);
        }
      } else if (kind === "legacy") {
        addToast(`⚠️ ${f.name} is an old Office format — save it as .docx, .pptx or .xlsx (or PDF) and attach it again`, "error", 6000);
      } else if (kind) {
        const label = { word: "Word document", powerpoint: "PowerPoint", excel: "Excel workbook" }[kind];
        try {
          const text = await extractOfficeText(f, kind);
          if (!text.trim()) throw new Error("empty");
          ready.push(fromSource(asText(f.name, label, text), f));
        } catch {
          addToast(`⚠️ Could not read ${f.name}`, "error");
        }
      } else if (f.type.startsWith("image/") || f.type.startsWith("text/") || /^application\/(json|javascript|xml)$/.test(f.type)) {
        ready.push(f);
      } else {
        try {
          if (!looksLikeText(new Uint8Array(await f.slice(0, 4096).arrayBuffer()))) throw new Error("binary");
          ready.push(new File([f], f.name, { type: "text/plain" }));
        } catch {
          addToast(`⚠️ ${f.name} can't be read — attach text, code, PDF, Word, PowerPoint, Excel or image files`, "error", 5000);
        }
      }
    }
    if (needsReading) setIsPdfLoading(false);
    if (ready.length) {
      addFiles(ready);
      const docCount = ready.filter((f) => !f.type.startsWith("image/")).length;
      if (docCount > 0) addToast(`📎 ${docCount} file(s) attached`, "success", 2000);
    }
  };

  const handleFileChange = async e => {
    const files = Array.from(e.target.files); if (!files.length) return;
    e.target.value = "";
    await ingestFiles(files);
  };

  const [isDragOver, setIsDragOver] = useState(false);
  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const item of items) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) { e.preventDefault(); ingestFiles(files); }
  };
  const handleDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) ingestFiles(files);
  };
  const handleDragOver = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(true); };
  const handleDragLeave = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); };

  const stopGeneration = () => {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    setIsLoading(false); setIsTyping(false); setIsWebSearching(false); setIsYtFetching(false);
    setStreamingContent(""); setIsContinuing(false); setStreamStatus("idle");
    setMessages(prev => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last.role === "assistant" && !last.content) {
        return prev.slice(0, -1);
      }
      return prev;
    });
  };

  const insertFmt = (pre, suf = "") => {
    if (!textareaRef.current) return;
    const { selectionStart: s, selectionEnd: e, value: v } = textareaRef.current;
    const sel = v.slice(s, e);
    setInput(v.slice(0, s) + pre + (sel || "text") + suf + v.slice(e));
    setTimeout(() => { if (textareaRef.current) { textareaRef.current.focus(); textareaRef.current.setSelectionRange(s + pre.length, s + pre.length + (sel || "text").length); } }, 0);
  };

  const MULTI_AI_MODELS = [
    { name: "VetroAI",    id: "vetroai",   color: "#3b82f6" },
    { name: "DeepSeek",   id: "airouter",  color: "#4d6bfe" },
    { name: "VetroAI Fast", id: "groq",    color: "#10b981" },
    { name: "Gemini",     id: "gemini",    color: "#8b5cf6" },
    { name: "Web Search", id: "_web",      color: "#06b6d4", isWeb: true },
  ];

  const handleMultiAI = async (hist, baseFd, userQuery, isFirstMsg, ctrl, isActive, reqId) => {
    const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const emptyMultiMsg = {
      role: "assistant",
      isMultiAi: true,
      timestamp: ts,
      phase: "querying",
      models: MULTI_AI_MODELS.map(m => ({ ...m, content: "", status: "waiting", startTime: null, endTime: null })),
      consensus: null
    };

    setMessages([...hist, emptyMultiMsg]);
    setIsTyping(false);
    setIsWebSearching(false);
    setStreamStatus("streaming");

    const updateMultiMsg = (updater) => {
      if (!isActive()) return;
      setMessages(prev => {
        const u = [...prev];
        const last = { ...u[u.length - 1] };
        if (last.isMultiAi) {
          updater(last);
          u[u.length - 1] = last;
        }
        return u;
      });
    };

    const updateModel = (idx, content, status, extra) => {
      updateMultiMsg(last => {
        last.models = [...last.models];
        last.models[idx] = { ...last.models[idx] };
        if (content !== undefined) last.models[idx].content = content;
        if (status !== undefined) last.models[idx].status = status;
        if (extra) Object.assign(last.models[idx], extra);
      });
    };

    const runModel = async (provider, idx) => {
      const fd = new FormData();
      for (let [k, v] of baseFd.entries()) fd.append(k, v);
      fd.set("provider", provider);
      fd.set("mode", "normal");
      fd.set("webSearch", "false");
      fd.set("modelLabel", MULTI_AI_MODELS[idx]?.name || provider);
      const t0 = Date.now();
      updateModel(idx, "", "streaming", { startTime: t0 });
      try {
        const res = await fetch(API + "/chat", { headers: authHeaders(), method: "POST", body: fd, signal: ctrl.signal });
        if (!res.ok) throw new Error("Failed");
        const reader = res.body.getReader();
        const bot = await readSSEStream(
          reader,
          (acc) => { updateModel(idx, acc); if (!isScrolling.current) scrollToBottom(); },
          () => {}, () => {}, isActive, reqId
        );
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        updateModel(idx, bot, "done", { endTime: Date.now(), elapsed });
        return { provider, content: bot, elapsed };
      } catch (err) {
        if (err.name === "AbortError") return { provider, content: "", elapsed: "0" };
        updateModel(idx, "", "error", { endTime: Date.now() });
        return { provider, content: "", error: true };
      }
    };

    const runWebSearch = async (idx) => {
      const fd = new FormData();
      for (let [k, v] of baseFd.entries()) fd.append(k, v);
      fd.set("provider", "vetroai");
      fd.set("mode", "normal");
      fd.set("webSearch", "true");
      fd.set("modelLabel", "VetroAI");
      const t0 = Date.now();
      updateModel(idx, "", "streaming", { startTime: t0 });
      try {
        const res = await fetch(API + "/chat", { headers: authHeaders(), method: "POST", body: fd, signal: ctrl.signal });
        if (!res.ok) throw new Error("Failed");
        const reader = res.body.getReader();
        const bot = await readSSEStream(
          reader,
          (acc) => { updateModel(idx, acc); if (!isScrolling.current) scrollToBottom(); },
          () => {}, () => {}, isActive, reqId
        );
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        updateModel(idx, bot, "done", { endTime: Date.now(), elapsed });
        return { provider: "web_search", content: bot, elapsed };
      } catch (err) {
        if (err.name === "AbortError") return { provider: "web_search", content: "", elapsed: "0" };
        updateModel(idx, "", "error", { endTime: Date.now() });
        return { provider: "web_search", content: "", error: true };
      }
    };

    // Phase 1: Query all 5 AI models + web search in parallel
    const results = await Promise.all(
      MULTI_AI_MODELS.map((m, i) => m.isWeb ? runWebSearch(i) : runModel(m.id, i))
    );

    if (!isActive()) return;

    // Phase 2: Synthesize best answer from all sources
    updateMultiMsg(last => { last.phase = "synthesizing"; last.consensus = "generating"; });

    const validResults = results.filter(r => r.content && !r.error);
    const responseSummary = validResults.map((r) =>
      `[${r.provider.toUpperCase()} — ${r.elapsed}s]\n${r.content.slice(0, 4000)}`
    ).join("\n\n---\n\n");

    // The synthesizer sees only this prompt, so it gets the recent conversation
    // too: without it a follow-up ("is the reviews good for this movie") was
    // synthesized with no idea which movie.
    const conversationSoFar = historyForServer(hist.slice(0, -1))
      .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .slice(-6)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.replace(/\s+/g, " ").slice(0, m.role === "user" ? 400 : 600)}`)
      .join("\n");
    const consensusFd = new FormData();
    consensusFd.append("input", `You are the chief synthesizer in VetroAI's multi-AI council. ${validResults.length} sources (5 AI models + live web search) have independently answered the user's question. Your job is to produce the SINGLE DEFINITIVE answer.

INSTRUCTIONS:
1. Read ALL source responses carefully. Extract the strongest, most accurate, and most detailed points from each.
2. If sources contradict each other, pick the most well-reasoned and well-sourced version.
3. If the web search provides real-time data (dates, prices, scores, stats), incorporate it as factual ground truth.
4. Structure your answer with clear headings, bullet points, and sections where appropriate.
5. Be THOROUGH and COMPREHENSIVE — this is the premium multi-AI experience. Write a detailed, well-structured answer that covers all important aspects. Aim for depth, not brevity.
6. Include relevant examples, numbers, and specifics. Don't be vague.
7. If sources provide URLs or citations, include the most relevant ones.
8. Do NOT mention the individual AI models or say "according to Model X". Write as one authoritative voice.

${conversationSoFar ? `CONVERSATION SO FAR (the question below continues it — "it", "this movie", "he", "total" refer to what was being discussed; keep the answer about that subject):
${conversationSoFar}

` : ""}USER QUESTION: "${userQuery}"

SOURCE RESPONSES:
${responseSummary}

Write the definitive, comprehensive answer with proper markdown formatting (headers, bold, lists, etc.).`);
    consensusFd.append("messages", JSON.stringify([{ role: "user", content: "Synthesize the best answer." }]));
    consensusFd.append("mode", "normal");
    consensusFd.append("provider", "vetroai");
    consensusFd.append("modelLabel", "VetroAI");
    consensusFd.append("temperature", "0.3");
    consensusFd.append("maxTokens", "8000");

    try {
      const cRes = await fetch(API + "/chat", { headers: authHeaders(), method: "POST", body: consensusFd, signal: ctrl.signal });
      const cReader = cRes.body.getReader();
      const consensusText = await readSSEStream(
        cReader,
        (acc) => {
          if (!isActive()) return;
          updateMultiMsg(last => { last.consensus = acc; });
          if (!isScrolling.current) scrollToBottom();
        },
        () => {}, () => {}, isActive, reqId
      );

      updateMultiMsg(last => { last.phase = "complete"; });

      if (isActive() && isFirstMsg) {
        updateSessionTitle(userQuery, consensusText);
      }
    } catch (err) {
      if (!isActive()) return;
      updateMultiMsg(last => { last.consensus = "Failed to generate synthesis."; last.phase = "complete"; });
    }

    setIsLoading(false);
    setStreamStatus("idle");
  };

  // Opens the location sheet and resolves with "always", "once" or "decline".
  // A request that is stopped while it waits counts as a decline.
  const askLocationAccess = (signal) => new Promise((resolve) => {
    locationAskRef.current?.("decline");
    const finish = (choice) => {
      if (locationAskRef.current !== finish) return;
      locationAskRef.current = null;
      setLocationAskOpen(false);
      resolve(choice);
    };
    locationAskRef.current = finish;
    signal?.addEventListener("abort", () => finish("decline"), { once: true });
    setLocationAskOpen(true);
  });
  const answerLocationAsk = useCallback((choice) => { locationAskRef.current?.(choice); }, []);

  // The system prompt every turn starts from: the user's instructions, the
  // effort, voice mode's rules and the open Space. Voice mode's head start
  // sends the same one with the recording (voiceHeadRef).
  const baseSystemPrompt = (turnEffort, voiceTurn) => {
    let finalSystemPrompt = systemPromptRef.current || "";
    finalSystemPrompt = `${finalSystemPrompt}\n\n[REASONING EFFORT: ${turnEffort.toUpperCase()}]\n${EFFORT_INSTRUCTIONS[turnEffort] || EFFORT_INSTRUCTIONS.balanced}`.trim();
    // Voice mode: a spoken conversation, the way two friends talk.
    if (voiceTurn) finalSystemPrompt += `\n\n${VOICE_MODE_PROMPT}`;
    if (currentSpaceId) {
      const space = spaces.find(s => s.id === currentSpaceId);
      if (space) {
        if (space.systemPrompt) {
          finalSystemPrompt = `[SPACE INSTRUCTIONS]\n${space.systemPrompt}\n\n` + finalSystemPrompt;
        }
        if (space.files && space.files.length > 0) {
          // Capped to leave room in the backend's 30000-character limit for
          // the notes appended after it (nearby places, medical mode).
          const filesContext = space.files.map(f => `--- FILE: ${f.name} ---\n${f.content}\n`).join("\n");
          const capped = filesContext.length > SPACE_KNOWLEDGE_LIMIT
            ? `${filesContext.slice(0, SPACE_KNOWLEDGE_LIMIT)}\n[…the rest of the knowledge files was cut to fit. If the answer may be in the missing part, say so.]`
            : filesContext;
          finalSystemPrompt += `\n\n[SPACE KNOWLEDGE FILES]\n${capped}`;
        }
      }
    }
    return finalSystemPrompt;
  };

  const triggerAI = async (hist, filesData = null, ytContext = null) => {
    // No Mode menu: the workflow for this message is picked from what it asks
    // (lib/autoMode.js). The web search toggle still forces a search.
    const lastUserMessage = [...hist].reverse().find((m) => m?.role === "user");
    // A turn in voice mode is a conversation: a quick, spoken reply (no
    // minutes-long research or documents), always free to check the web when
    // the answer depends on current facts, at Quick effort so it starts
    // talking fast, whatever effort is picked for typed chat.
    const voiceTurn = voiceRef.current;
    // A plugin picked by name that runs research (Deep Report) switches this
    // message to DeepSearch.
    const researchPlugin = (Array.isArray(lastUserMessage?.plugins) ? lastUserMessage.plugins : []).some((id) => getPlugin(id)?.research);
    const pickedMode = researchPlugin && !filesData ? "deep_search" : autoModeFor({ query: typeof lastUserMessage?.content === "string" ? lastUserMessage.content : "", files: filesData, forced: selectedModeRef.current });
    const selectedMode = voiceTurn && pickedMode !== "web_search" ? "normal" : pickedMode;
    // A whole document never runs at Low effort (lib/turnRouting.js).
    const turnEffort = effortForTurn({ selected: selectedEffort, voice: voiceTurn, documentTurn: filesAskedBy(lastUserMessage).some((f) => f === "pdf" || f === "docx"), query: typeof lastUserMessage?.content === "string" ? lastUserMessage.content : "" });
    const autoSearch = autoWebSearchRef.current || voiceTurn;
    const isWebMode = selectedMode === "web_search";
    const isDeepSearch = selectedMode === "deep_search";
    let replySpeaker = null;
    const reqId = Date.now().toString();
    abortRef.current?.abort();
    const ctrl      = new AbortController(); abortRef.current = ctrl;
    const requestId = ++requestIdRef.current;
    // This reply, as detachReply sees it. When the user leaves this chat while
    // it streams, owner.detached turns true: the reply goes on, writing into
    // its own saved chat (owner.sessionId) instead of the one on screen.
    const owner = { detached: false, sessionId: null };
    const reply = {
      requestId, ctrl, owner, started: false, finished: false,
      // Only a saved chat can be written to later. Multi-AI writes through its
      // own helper, and a voice turn speaks, so those stop as before.
      canRunInBackground: Boolean(user) && !isIncognito && !voiceTurn && selectedMode !== "multi_ai",
    };
    inFlightReplyRef.current = reply;
    const isActive  = () => !ctrl.signal.aborted && (owner.detached || requestIdRef.current === requestId);
    // Messages go to the chat on screen, or to this reply's own saved chat
    // once the user has left it.
    const putMessages = (update) => (owner.detached ? writeToSession(owner.sessionId, update) : setMessages(update));
    // What only makes sense on screen (loading state, scrolling, read-aloud,
    // follow-ups, toasts, clearing the composer's files) is skipped for a
    // reply in the background, so it never touches the chat the user is in.
    const onScreen = (fn) => (...args) => (owner.detached ? undefined : fn(...args));
    const ui = {
      setIsLoading: onScreen(setIsLoading), setIsTyping: onScreen(setIsTyping),
      setStreamStatus: onScreen(setStreamStatus), setStreamingContent: onScreen(setStreamingContent),
      setIsWebSearching: onScreen(setIsWebSearching), setRequestActivity: onScreen(setRequestActivity),
      setIsContinuing: onScreen(setIsContinuing), setFollowUps: onScreen(setFollowUps),
      setInput: onScreen(setInput), setIsSpeaking: onScreen(setIsSpeaking),
      scrollToBottom: onScreen(scrollToBottom), speak: onScreen(speak),
      generateFollowUps: onScreen(generateFollowUps), clearFiles: onScreen(clearFiles),
      addToast: onScreen(addToast),
    };

    ui.setIsLoading(true); ui.setIsTyping(true); ui.setStreamStatus("Understanding your request"); ui.scrollToBottom(); stopSpeak({ keepReaction: voiceTurn });
    ui.setRequestActivity(describeRequest({ query: hist[hist.length - 1]?.content, files: filesData, mode: selectedMode }));
    ui.setFollowUps([]); ui.setIsContinuing(false);

    // Show web searching indicator if web search will be triggered
    const willWebSearch = autoSearch || isWebMode || isDeepSearch || selectedMode === "research";
    if (willWebSearch) ui.setIsWebSearching(true);

    let userQuery = hist[hist.length - 1]?.content || "";
    // What the user typed; userQuery becomes the rewriting brief on a humanize turn.
    const typedQuery = userQuery;
    // What the model is sent; differs from hist only for a humanize turn.
    let sendHist = hist;

    // "Humanize this" (text pasted with it, an attached document, or the last
    // answer): VetroAI rewrites the text itself. The model gets a rewriting
    // brief with the text (lib/humanizer.js) in place of the short request,
    // while the chat keeps showing what the user typed. The brief already
    // holds the document's text, so the file isn't attached again, and its
    // words mustn't set off web search, sports, medical or maps lookups.
    let humanizing = false;
    if (isHumanizeRequest(userQuery)) {
      const docs = (Array.isArray(filesData) ? filesData : filesData ? [filesData] : [])
        .filter((file) => file instanceof Blob && READABLE_DOC.test(file.name || ""));
      let docText = "";
      for (const file of docs) {
        try { docText += (docText ? "\n\n" : "") + await extractFileText(file); } catch (err) { swallowError(err); }
      }
      if (!isActive()) return;
      const source = humanizeSource({ query: userQuery, docText, history: hist.slice(0, -1) });
      if (source.text) {
        humanizing = true;
        userQuery = buildHumanizePrompt(source);
        sendHist = [...hist.slice(0, -1), { ...hist[hist.length - 1], content: userQuery }];
        if (source.from === "document") filesData = null;
        ui.setIsWebSearching(false);
        ui.setRequestActivity("Humanizing your text…");
      }
    }

    // A quiz from photos or files, with the difficulty and marks the person
    // chose (QuizSetupPanel): the model gets them after the message.
    const quizBrief = hist[hist.length - 1]?.quizBrief;
    if (!humanizing && quizBrief) {
      userQuery = `${userQuery}\n\n${quizBrief}`;
      sendHist = [...sendHist.slice(0, -1), { ...sendHist[sendHist.length - 1], content: userQuery }];
    }

    // Hand-drawn diagrams ("draw the heart") go to Sarvam 105B only on Auto. A
    // model picked in the picker draws them itself — forcing Sarvam meant
    // picking a stronger model (Grok, GPT, Claude) never changed the drawing.
    // Drawings the app works out exactly (an engineering drawing, a ray
    // diagram, a circuit, a figure, a graph, a structure) need careful
    // reasoning, not a sketch: they stay with Auto's usual (strongest) model.
    // On Auto, a whole document goes to Claude and a sketch to Sarvam
    // (lib/turnRouting.js says why).
    const documentTurn = filesAskedBy(lastUserMessage).some((f) => f === "pdf" || f === "docx");
    const turnHasImages = (Array.isArray(filesData) ? filesData : filesData ? [filesData] : []).some((file) => /^image\//.test(file?.type || ""));
    const readingDocument = readsAttachedDocument({ files: filesData, history: sendHist, query: typedQuery, documentTurn });
    const requestProvider = providerForTurn({ selected: selectedProvider, documentTurn, hasImages: turnHasImages, sketch: drawingKind(userQuery) === "sketch", readingDocument });
    // A document for download brings its own instructions: no plugin comes in
    // on a word alone ("pdf" turned on PDF Tools for "answer these as a PDF").
    const pickedPlugins = humanizing ? [] : pluginsForPrompt(pluginState, userQuery, Array.isArray(lastUserMessage?.plugins) ? lastUserMessage.plugins : [], { triggers: !documentTurn && !lastUserMessage?.quizBrief });
    // The composer's "Only from my files" brings From My Sources along, installed or not.
    const requestPlugins = !humanizing && lastUserMessage?.grounded && !pickedPlugins.includes("source-tutor") ? [...pickedPlugins, "source-tutor"] : pickedPlugins;
    const isFirstMsg = hist.filter(m => m.role === "user").length === 1;

    const fd = new FormData();
    fd.append("input", userQuery);
    // Was slice(-12) — only 6 exchanges of context, so anything said earlier
    // in a longer conversation silently dropped off and the model looked like
    // it forgot. 50 matches the backend's own window (chatController.js).
    // Files attached on earlier turns are sent again as their text, so a
    // follow-up about them ("now fill it in") still has them.
    // A voice turn sends the last 20 (the backend keeps 20 for voice too):
    // less for the model to read before it starts talking.
    fd.append("messages", JSON.stringify(historyForServer(sendHist.slice(voiceTurn ? -20 : -50))));
    fd.append("mode", selectedMode);
    fd.append(
      "provider",
      requestProvider === CLAUDE_FABLE_PROVIDER ? "fable"
        : AIROUTER_PROVIDERS.has(requestProvider) ? "airouter"
        : requestProvider
    );
    // The model as the user knows it, for usage limits (Settings → Usage).
    fd.append("modelLabel", requestProvider);
    const effortConfig = EFFORT_LEVELS.find((item) => item.id === turnEffort) || EFFORT_LEVELS[1];
    // A whole document (a question paper's answers) needs room at any effort:
    // Medium's 4k tokens made a long paper run through many short parts.
    // A long quiz (20 questions with explanations) didn't fit in 4k tokens:
    // it was cut off and broke. It gets the room to finish in one go.
    const quizTurn = Boolean(lastUserMessage?.quizBrief) || wantsQuiz(userQuery);
    const effectiveMaxTokens = Math.max(maxTokens, effortConfig.maxTokens, wantsSlides(userQuery) ? SLIDES_MAX_TOKENS : 0, documentTurn ? DOCUMENT_MAX_TOKENS : 0, quizTurn ? QUIZ_MAX_TOKENS : 0);
    fd.append("temperature", String(temperature));
    fd.append("maxTokens", String(effectiveMaxTokens));
    fd.append("effort", turnEffort);
    if (voiceTurn) {
      fd.append("voiceMode", "true");
      // This reply is already under way on the server (backend voiceHead.js).
      if (voiceHeadIdRef.current?.text === userQuery) fd.append("voiceHead", voiceHeadIdRef.current.id);
      voiceHeadIdRef.current = null;
    }
    fd.append("reqId", reqId);
    fd.append("memories", JSON.stringify(isMemoryEnabled() ? toPromptList(memories) : []));
    fd.append("plugins", JSON.stringify(requestPlugins));
    // Each plugin's skill instructions; the backend adds them to the system
    // prompt and fetches live data for the live ones (config/plugins.js).
    if (requestPlugins.length) fd.append("pluginContext", JSON.stringify(pluginContext(requestPlugins, userQuery)));

    let finalSystemPrompt = baseSystemPrompt(turnEffort, voiceTurn);
    // First, so it survives if the backend has to cut a very long prompt.
    // Asked for in words ("as an Excel sheet"), or by a plugin whose answer
    // is a file (Sheets → Excel, Docs → Word).
    // The same rule as the download card under the reply (filesAskedBy).
    const requestedFiles = filesAskedBy(lastUserMessage);
    // A PDF or Word document (answers to a question paper, a report): every
    // question in it, typed or attached, is checked for the figures it needs,
    // and the exact drawing rules for each kind go with the request — an
    // engineering drawing, a circuit, a graph, a labelled sketch.
    const makingDocument = requestedFiles.some((f) => f === "pdf" || f === "docx");
    let documentRules = "";
    if (makingDocument) {
      const attached = (Array.isArray(filesData) ? filesData : filesData ? [filesData] : []).filter((file) => file instanceof Blob);
      let attachedText = "";
      for (const file of attached) {
        if (!/^text\//.test(file.type || "")) continue;
        try { attachedText += `\n\n${(await file.text()).slice(0, 30000)}`; } catch (err) { swallowError(err); }
      }
      // A scanned paper arrives as page images: its questions can't be read
      // here, so the labelled-sketch rules go with it.
      const scanned = !attachedText && attached.some((file) => /^image\//.test(file.type || ""));
      documentRules = documentDrawingRules(`${userQuery}\n\n${attachedText}${scanned ? "\n\nDraw a labelled diagram." : ""}`);
      if (!isActive()) return;
    }
    if (requestedFiles.length) {
      finalSystemPrompt = `${fileRequestInstruction(requestedFiles)}\n\n${documentRules ? `${documentRules}\n\n` : ""}${finalSystemPrompt}`;
    }
    // "Keep it short", "medium length", "in detail", "in 200 words": the
    // length asked for, first, so it wins over every default.
    const lengthNote = lengthInstruction(lengthWish(userQuery), { document: makingDocument });
    if (lengthNote) finalSystemPrompt = `${lengthNote}\n\n${finalSystemPrompt}`;
    // "Draw the brain": a picture of the brain, never a flowchart of its parts.
    // In a document the rules above already cover it (and "reply with one
    // sketch block" would cut the document short).
    const drawingAsked = isDrawingRequest(userQuery);
    if (drawingAsked && !makingDocument) {
      finalSystemPrompt = `${drawingInstruction(userQuery)}\n\n${finalSystemPrompt}`;
    }
    if (finalSystemPrompt.trim()) {
      fd.append("systemPrompt", finalSystemPrompt.trim());
    }

    // Asking VetroAI about itself ("Ur name", "who r u", "r u a doctor"),
    // small talk ("how r u", "thank u") and asking for the last answer another
    // way ("in tamil", "in short", "give eg") are never lookups: no web search,
    // live scores or medical mode, whatever mode or plugin is on. "Ur name"
    // used to be searched, and answered with the history of the ancient city of Ur.
    const notALookup = isAboutSelf(userQuery) || isSmallTalk(userQuery) || isFollowUpRequest(userQuery);
    // Plugins that bring their own data (Live Sports, Weather, Markets, News,
    // Currency, a linked page) answer from it: no general web search mixing
    // unrelated results and citations in, unless a search plugin is used too.
    const pluginBringsData = requestPlugins.some((id) => getPlugin(id)?.live || getPlugin(id)?.readsLinks);
    const pluginSearches = requestPlugins.some((id) => getPlugin(id)?.search);
    const sportsDetected = !humanizing && !notALookup && !pluginBringsData && isSportsQuery(userQuery);
    // Photos (and follow-ups about them) are first offered to the visitor's own
    // computer, so those chats skip the location and maps lookups below, which
    // would reach outside services.
    const lastAnswer = [...hist].reverse().find((m) => m.role === "assistant" && m.content);
    const rememberedDocs = [...hist].reverse().map((m) => localDocMemory.get(m)).find(Boolean) || null;
    const maybeLocal = (Array.isArray(filesData) ? filesData : filesData ? [filesData] : []).some((f) => f instanceof Blob)
      || (lastAnswer?.provider === LOCAL_OLLAMA_PROVIDER && (!!latestSharedImage(hist) || !!rememberedDocs));
    // Drawing the heart or a kidney is a picture, not a medical question.
    const medicalDetected = !humanizing && !notALookup && !maybeLocal && !drawingAsked && isMedicalQuery(userQuery);
    const shouldWebSearch = !readingDocument && !humanizing && !notALookup && (pluginSearches || isWebMode || isDeepSearch || selectedMode === "research"
      || (!pluginBringsData && (autoSearch || sportsDetected || medicalDetected)));
    fd.append("webSearch", String(shouldWebSearch));
    // The user's timezone, so the backend's "today" is the user's today.
    fd.append("clientTimeZone", userTimeZone());
    // For browser models the app does the searching itself. Explicit search
    // asks always search; with auto-search on, the server's judge decides
    // (askSearchIntent, below — the same one backend models get), so "I am
    // happy" isn't searched. Backend models are judged on the server, so the
    // activity line only promises a search for an explicit ask.
    const explicitSearch = !notALookup && (pluginSearches || isWebMode || isDeepSearch || selectedMode === "research" || sportsDetected || medicalDetected);
    if (!humanizing) ui.setRequestActivity(describeRequest({ query: userQuery, files: filesData, mode: selectedMode, webSearch: explicitSearch }));

    const nearbyMapsRequest = !humanizing && !maybeLocal && isNearbyRequest(userQuery);
    // Shown above the reply: map, place cards and directions (NearbyMapCard).
    let nearbyCard = null;
    if (nearbyMapsRequest) {
      ui.setRequestActivity("Checking your location…");
      // VetroAI asks first (unless "Always allow" was chosen); the browser's
      // own prompt can still follow the first time.
      const access = locationAlwaysAllowed() ? "always" : await askLocationAccess(ctrl.signal);
      if (!isActive()) return;
      if (access === "always") setLocationAlwaysAllowed(true);
      if (access === "decline") {
        finalSystemPrompt += `\n\n[LOCATION DECLINED]\nThe user asked for places near them but chose not to share their location. Don't guess where they are or recommend places from an assumed city. In one or two sentences, say you can't see their location and ask which area, city or PIN code to search near.`;
        fd.set("systemPrompt", finalSystemPrompt.trim());
      } else {
        const locationResult = await getPreciseUserLocation();
        if (!isActive()) return;
        const userLocation = locationResult.location;
        if (userLocation) {
          let subject = nearbySubject(removePluginMention(userQuery, "maps"));
          ui.setRequestActivity(`Finding ${nearbyTitle(subject).toLowerCase()} near you…`);
          // The map services are public and sometimes busy, so a failed
          // search is tried once more before telling the user.
          const searchNearby = async () => {
            const response = await fetch(`${API}/maps/search?query=${encodeURIComponent(subject)}&lat=${userLocation.lat}&lng=${userLocation.lng}&limit=8`, { signal: ctrl.signal });
            const payload = await response.json();
            if (!payload?.success || payload?.meta?.searchFailed) throw new Error(payload?.message || "place search unavailable");
            return payload;
          };
          let payload = null;
          let searchFailed = false;
          try {
            payload = await searchNearby();
          } catch (err) {
            if (err?.name === "AbortError" || !isActive()) return;
            try { payload = await searchNearby(); } catch (retryErr) { swallowError(retryErr); searchFailed = true; }
          }
          if (!isActive()) return;
          const area = payload?.meta?.area || null;
          // A misspelt "restarent" was searched as "restaurant"; say what was found.
          if (payload?.meta?.correctedQuery) subject = payload.meta.correctedQuery;
          const radiusKm = Math.round((payload?.meta?.radius || 6000) / 1000);
          const places = (Array.isArray(payload?.data) ? payload.data : []).filter((p) => p?.name && p?.location).slice(0, 8).map((p) => ({
            ...p,
            photoUrl: p.photoRef ? `${API}/maps/photo?ref=${encodeURIComponent(p.photoRef)}&w=200` : null,
          }));
          const where = area ? `around ${area}` : "around them";
          // The card always shows: the places, or why there are none, with a
          // one-tap search in Google Maps either way.
          nearbyCard = {
            title: `${nearbyTitle(subject)} near ${area || "you"}`,
            subject,
            area,
            radiusKm,
            center: { lat: userLocation.lat, lng: userLocation.lng },
            places,
            status: places.length ? "ok" : searchFailed ? "failed" : "empty",
          };
          if (places.length) {
            const list = places.map((p, i) => [
              `${i + 1}. ${p.name}`,
              p.rating ? `${p.rating}★${p.reviews ? ` (${p.reviews} reviews)` : ""}` : null,
              p.category,
              p.distanceMeters != null ? `${p.distanceMeters} m away` : null,
              p.openNow === true ? "open now" : p.openNow === false ? "closed now" : null,
              p.address || null,
            ].filter(Boolean).join(" · ")).join("\n");
            finalSystemPrompt += `\n\n[NEARBY PLACES — MAP ALREADY SHOWN]\nThe user asked for ${subject} near their current location (${where}). The chat already shows a map card above your reply with these places (numbered as below), their distances, walking times and buttons for directions:\n${list}\n\nWrite a short reply: one line naming the area, then the 3–5 best options as a bulleted list — **Name** (rating if given, type or cuisine, distance): one short reason to go. Use only these places and only the facts given here; don't invent ratings, prices, dishes or hours. Don't add links, coordinates or a \`\`\`json map block — the map is already there.`;
          } else if (searchFailed) {
            finalSystemPrompt += `\n\n[NEARBY SEARCH UNAVAILABLE]\nThe user asked for ${subject} near their current location (${where}), but the map services didn't respond just now. Say so in one sentence, don't invent or guess places, and tell them the card above has a button to see ${subject} near them in Google Maps, or they can ask again in a moment.`;
          } else {
            finalSystemPrompt += `\n\n[NEARBY PLACES]\nThe user asked for ${subject} near their current location (${where}), but the map data has none within about ${radiusKm} km. Say so plainly, don't invent places, and suggest a broader kind of place or naming an area — the card above can also open the search in Google Maps.`;
          }
          fd.set("systemPrompt", finalSystemPrompt.trim());
        } else {
          const blocked = locationResult.reason === "denied";
          ui.addToast(
            blocked
              ? "Location is blocked in your browser. Tap the lock icon by the address bar and allow Location."
              : "Current location is unavailable. Please enter your city or area.",
            "info",
            6500
          );
          finalSystemPrompt += `\n\n[LOCATION REQUIRED BUT UNAVAILABLE]\nThe user asked for nearby results, but browser location was not available (${locationResult.reason || "unknown"}). Do not guess their city, state, or country and do not recommend places from an assumed location. Ask them to allow browser location access or provide their city, locality, or PIN code.`;
          fd.set("systemPrompt", finalSystemPrompt.trim());
        }
      }
    }

    if (medicalDetected) {
      const location = await getUserLocation();
      const medSpec = detectMedicalSpecialization(userQuery);
      finalSystemPrompt += `\n\n[MEDICAL MODE] The user is asking a medical/health question. Provide accurate, detailed medical information as a ${medSpec} specialist would. Structure your response clearly with symptoms, causes, treatments, and when to see a doctor. Always include a disclaimer to consult a healthcare professional.\n\nIMPORTANT LOCALISED DIRECTIVE: The user is located in ${location}. At the end of your response, you MUST suggest 2-3 of the best hospitals or clinics near their location that specialize in this condition. For EACH hospital, you MUST provide a clickable Google Maps link in exactly this format: [Hospital Name](https://www.google.com/maps/search/?api=1&query=Hospital+Name+${location.replace(/\s+/g, '+')}).`;
      fd.set("systemPrompt", finalSystemPrompt.trim());
    }

    if (ytContext) {
      fd.append("ytContext", JSON.stringify(ytContext));
    }

    if (filesData && Array.isArray(filesData) && filesData.length > 0) {
      const validFiles = filesData.filter(f => f instanceof File || f instanceof Blob);
      if (validFiles.length !== filesData.length) {
        console.warn("[UPLOAD] Dropped", filesData.length - validFiles.length, "non-File entries from filesData");
      }
      // Photos go smaller (lib/shrinkImage.js): ten full-size ones were too
      // big for the model and the reply failed.
      (await Promise.all(validFiles.map(shrinkImage))).forEach(f => fd.append("files", f));
    } else if (filesData && (filesData instanceof File || filesData instanceof Blob)) {
      fd.append("files", await shrinkImage(filesData));
    } else if (filesData) {
      console.warn("[UPLOAD] filesData is not a File/Blob:", typeof filesData, filesData);
    }

    if (selectedMode === "multi_ai") {
      await handleMultiAI(hist, fd, userQuery, isFirstMsg, ctrl, isActive, reqId);
      return;
    }
    const sportsPromise = sportsDetected ? fetchAllLiveScores(API, userQuery) : Promise.resolve(null);
    const medicalPromise = medicalDetected ? fetchMedicalAnswer(userQuery) : Promise.resolve(null);

    const ts     = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const emptyAssistantMsg = {
      role: "assistant",
      content: "",
      timestamp: ts,
      provider: requestProvider,
      ytInfo: ytContext ? { title: ytContext.title, author: ytContext.author, videoId: ytContext.videoId } : null,
      liveScores: null,
      medicalData: null,
      sources: null,
      realtimeNotice: null,
      nearby: nearbyCard,
      // "Using Live Sports" above the reply.
      usedPlugins: requestPlugins.filter((id) => id !== "code-runner").map((id) => getPlugin(id)?.name).filter(Boolean),
    };
    putMessages([...hist, emptyAssistantMsg]);

    // A used-up usage limit ends the turn with a notice instead of a reply:
    // which limit, when it resets (live), and a way to Settings → Usage. The
    // text stays as the message content, so saved chats read sensibly.
    const showUsageLimit = (message, limit) => {
      ui.setIsLoading(false);
      ui.setIsTyping(false);
      ui.setIsWebSearching(false);
      ui.setStreamStatus("idle");
      ui.setStreamingContent("");
      putMessages((previous) => {
        const next = [...previous];
        next[next.length - 1] = { ...next[next.length - 1], content: message || "You've reached your usage limit.", usageLimit: limit || null, reasoning: undefined, isThinking: false };
        return next;
      });
    };

    try {
      reply.started = true;
      const fileCount = [...fd.entries()].filter(([, v]) => v instanceof File).length;
      addDebugLog("Fetch.start", { reqId, provider: requestProvider, mode: selectedMode, fileCount });

      // GPT and Codex models run directly in the browser using Puter's user-pays flow.
      // Claude Fable 5 is intentionally excluded and routed through the backend so
      // its RapidAPI credential never reaches the browser.
      // Auto always stays on the backend's provider chain, never a Puter model.
      const effectivePuterProvider = requestProvider;
      const attachedImages = (Array.isArray(filesData) ? filesData : filesData ? [filesData] : [])
        .filter((file) => file instanceof File && file.type.startsWith("image/"));

      // Photos and files, and follow-up questions about ones the visitor's
      // computer already answered, go first to Ollama on the visitor's own
      // computer (free and private, straight from the browser). If it isn't
      // there, can't read the file, or the browser isn't allowed to reach it,
      // the usual models answer.
      const attachedDocFiles = (Array.isArray(filesData) ? filesData : filesData ? [filesData] : [])
        .filter((file) => file instanceof Blob && !file.type?.startsWith("image/"));
      const newDocs = attachedDocFiles.length ? await readDocuments(attachedDocFiles) : null;
      const answeredLocally = lastAnswer?.provider === LOCAL_OLLAMA_PROVIDER;
      const chatImage = attachedImages.length || attachedDocFiles.length ? null : latestSharedImage(hist);
      const chatDocs = newDocs || (attachedDocFiles.length || attachedImages.length || !answeredLocally ? null : rememberedDocs);
      const tryLocal = (attachedDocFiles.length === 0 || !!newDocs)
        && (attachedImages.length > 0 || !!newDocs || (answeredLocally && (!!chatImage || !!chatDocs)));
      let localHandled = false;
      if (tryLocal) localHandled = await (async () => {
        const showAnswer = (content, model) => putMessages((previous) => {
          const next = [...previous];
          next[next.length - 1] = { ...next[next.length - 1], content, provider: LOCAL_OLLAMA_PROVIDER, localModel: model, answeredBy: LOCAL_OLLAMA_PROVIDER };
          return next;
        });
        // The first request may wait on the browser's "allow local network
        // access" prompt, so give it time.
        const status = await ollamaStatus({ timeoutMs: 15000 });
        if (!isActive()) return true;
        if (!status.online) return false;
        const shared = attachedImages.length ? { preview: attachedImages[attachedImages.length - 1], turnsAgo: 0 } : chatImage;
        const imageDataUrl = shared ? await imageForModel(shared.preview) : null;
        const question = chatDocs ? withDocuments(chatDocs, userQuery) : userQuery;
        // A picture shared with this message gets the image-answer guidance
        // (main subject first, briefly); tiny single-turn models keep the bare
        // question, which they follow better.
        const freshImage = !!imageDataUrl && shared.turnsAgo === 0 && !chatDocs;
        const messagesFor = (name) => (isSingleTurnModel(name)
          ? buildOllamaMessages({ history: [], question, imageDataUrl })
          : buildOllamaMessages({
            history: hist.slice(0, -1),
            question: freshImage ? imageQuestion(userQuery) : question,
            imageDataUrl,
            imageTurnsAgo: shared ? shared.turnsAgo : 0,
            systemPrompt: [VETROAI_IDENTITY, READING_THE_USER, teachingNeed(userQuery) ? TEACHING : "", finalSystemPrompt, thisMessageNote(userQuery), teachingNote(userQuery)].filter(Boolean).join("\n\n"),
          }));
        ui.setIsWebSearching(false);
        ui.setStreamStatus("streaming");
        let answer = "";
        let model = null;
        // A model this Ollama version can't load (newer Ollama releases can't
        // run llama3.2-vision) falls through to the next installed one.
        const unsupported = [];
        for (;;) {
          model = pickModel(status.models, { needsVision: !!shared, forText: !!chatDocs, exclude: unsupported });
          if (!model) return false;
          // Too long for this model's context: the usual models read it instead.
          if (chatDocs && documentChars(chatDocs) > documentCharBudget(model)) return false;
          try {
            const usedModel = model;
            answer = await streamOllamaChat({
              model: usedModel,
              messages: messagesFor(usedModel),
              signal: ctrl.signal,
              onText: (text) => {
                if (!isActive()) return;
                // Label the reply with the local logo, even when Auto routed it here.
                if (!answer) window.dispatchEvent(new CustomEvent("vetroai:model-used", { detail: { label: LOCAL_OLLAMA_PROVIDER } }));
                ui.setIsTyping(false);
                answer = text;
                showAnswer(text, usedModel);
                ui.setStreamingContent(text);
                if (!isScrolling.current) ui.scrollToBottom();
              },
            });
            rememberModel(model);
            if (newDocs) localDocMemory.set(hist[hist.length - 1], newDocs);
            break;
          } catch (localErr) {
            if (localErr?.code === "MODEL_UNSUPPORTED") { unsupported.push(model); rememberUnsupported(model); continue; }
            // A local failure before any text quietly hands over to the usual models.
            if (!answer && localErr?.name !== "AbortError") return false;
            throw localErr;
          }
        }
        if (!isActive()) return true;
        if (!answer.trim()) return false;   // nothing useful came back: the usual models answer
        showAnswer(answer, model);
        window.dispatchEvent(new CustomEvent("vetroai:model-used", { detail: { label: LOCAL_OLLAMA_PROVIDER } }));
        ui.setIsLoading(false);
        ui.setStreamStatus("idle");
        ui.setStreamingContent("");
        if (voiceRef.current || autoSpeakRef.current) ui.speak(answer);
        // Titles and follow-up suggestions are normally written by VetroAI's
        // server; for a local chat they'd send the conversation there, so the
        // title comes from the question itself and suggestions are skipped.
        if (isFirstMsg && currentSessionId && !isIncognito) {
          const title = (userQuery || (chatDocs ? `About ${chatDocs[0].name}` : "Image question")).replace(/\s+/g, " ").trim().slice(0, 60);
          setSessions((prev) => {
            const list = prev.map((s) => (s.id === currentSessionId ? { ...s, title } : s));
            persistList(userKey, "sessions", list);
            return list;
          });
        }
        notifyResponseReady(answer);
        return true;
      })();
      if (localHandled) return;

      if (requestProvider === CLAUDE_FABLE_PROVIDER && attachedImages.length > 0) {
        throw new Error("Claude Fable 5 API currently supports text and text documents only. Remove the image attachment or choose an image-capable model.");
      }

      // Set when Puter has no credits left, so nothing below reaches for it
      // again on the way to the backend.
      let puterOutOfCredits = false;

      // Browser models already tried for this turn, so the backend-outage
      // retry below never re-runs a model that just failed.
      const puterAttempted = new Set(puterCreditsExhaustedRef.current);

      // Streams one Puter (browser, user-pays) model into the open assistant
      // bubble and returns the answer. Shared by the primary browser-model
      // path and the last-resort retry after the backend runs out of
      // providers. Returns null when the turn was superseded mid-stream.
      const streamWithPuter = async (providerName, extraSystem = "", prefix = "", docs = null) => {
        const modelId = PUTER_MODEL_IDS[providerName];
        if (!modelId) throw new Error(`${providerName} is not a browser model.`);
        // Browser models answer without the server, so they check in first (a
        // used-up limit stops them: UsageLimitError) and the message is
        // counted only once this model has really answered it — if it runs
        // out of credits, the model that takes over is the one charged.
        await checkUsage(API, providerName, { signal: ctrl.signal });
        await window.whenPuter?.();
        if (!window.puter?.ai?.chat) {
          throw new Error(`${providerName} could not load. Check your connection and refresh the page.`);
        }

        const puterMessages = withEarlierDocuments(sendHist)
          .filter((message) => message?.content && ["user", "assistant"].includes(message.role))
          .slice(-50)
          .map(({ role, content }) => ({ role, content }));
        // Attached documents ride on this turn's question, as for the local model.
        if (docs?.length) {
          const lastUser = [...puterMessages].reverse().find((m) => m.role === "user");
          if (lastUser) lastUser.content = withDocuments(docs, lastUser.content);
        }
        // Who VetroAI is comes first: without it a browser model knew nothing
        // about VetroAI but its name.
        // How to read short, informal messages ("Ur name", "y?", "in tamil"),
        // and, for a question about VetroAI itself, a note saying so.
        const puterSystem = [VETROAI_IDENTITY, READING_THE_USER, finalSystemPrompt.trim(), extraSystem.trim(), teachingNeed(userQuery) ? TEACHING : "", thisMessageNote(userQuery), teachingNote(userQuery)].filter(Boolean).join("\n\n");
        if (puterSystem) {
          // Same inline-visuals rule the backend adds, so a browser model
          // answers "draw a flowchart" or "chart this" with a visual, not prose.
          puterMessages.unshift({ role: "system", content: `${puterSystem}${VISUALS_PROMPT}` });
        }

        const puterOptions = {
          model: modelId,
          stream: true,
          max_tokens: effectiveMaxTokens,
        };
        if (OPENAI_PUTER_PROVIDERS.has(providerName)) {
          puterOptions.reasoning_effort = PUTER_REASONING_EFFORT[turnEffort] || "medium";
        }

        ui.setIsTyping(false);
        ui.setIsWebSearching(false);
        ui.setStreamStatus("streaming");
        puterAttempted.add(providerName);

        const response = await window.puter.ai.chat(puterMessages, puterOptions);
        let streamed = "";
        for await (const part of response) {
          if (!isActive()) return null;
          const text = typeof part?.text === "string" ? part.text : "";
          if (!text) continue;
          streamed += text;
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: prefix + streamed, provider: providerName, answeredBy: providerName };
            return next;
          });
          ui.setStreamingContent(streamed);
          if (!isScrolling.current) ui.scrollToBottom();
        }

        if (!streamed.trim()) throw new Error(`${providerName} returned an empty response. Please try again.`);
        recordUsage(API, providerName);
        return streamed;
      };

      // Settles the UI once a text answer has fully arrived, whichever path
      // produced it.
      const finishChat = (answer) => {
        ui.setIsLoading(false);
        ui.setStreamStatus("idle");
        ui.setStreamingContent("");
        if (voiceRef.current || autoSpeakRef.current) ui.speak(answer);
        if (isFirstMsg) updateSessionTitle(typedQuery, answer);
        notifyResponseReady(answer);
        ui.generateFollowUps(answer, userQuery);
      };

      // Fallback for Web Search when the backend's search + AI answer fails:
      // Tavily's own summary via /web-search. It can't follow formatting
      // requests ("in points"), so it's only used when no AI answer is possible.
      // Live web results from the backend's search endpoint, shaped like the
      // `sources` the chat stream sends, so the source cards render the same.
      const fetchWebResults = async () => {
        ui.setStreamStatus("Searching the web…");
        const sentQuery = searchQueryFor(plainReading(userQuery), sendHist.slice(0, -1));
        const showQuery = (q) => putMessages((previous) => {
          if (!previous.length) return previous;
          const next = [...previous];
          next[next.length - 1] = { ...next[next.length - 1], searchQuery: String(q || "").slice(0, 200) || null, searchPlan: searchPlanFor(turnEffort) };
          return next;
        });
        showQuery(sentQuery);
        const res = await fetch(`${API}/web-search`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // A follow-up ("then in 2025?") is searched with the question it follows.
          // In plain words: "ipl score 2day" is searched as "ipl score today".
          // The conversation goes too, so the server can rewrite a follow-up
          // ("is the reviews good for this movie") into a search naming its subject.
          body: JSON.stringify({
            query: sentQuery,
            question: plainReading(userQuery),
            history: sendHist.slice(0, -1).filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim()).slice(-6).map((m) => ({ role: m.role, content: m.content.slice(0, 600) })),
            timeZone: userTimeZone(),
            effort: turnEffort,
          }),
          signal: ctrl.signal,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.message || `Search failed (${res.status})`);
        const results = Array.isArray(json.data?.results) ? json.data.results : [];
        const sources = results.filter((r) => /^https?:\/\//i.test(r.url || "")).map((r) => {
          let domain = r.url;
          try { domain = new URL(r.url).hostname.replace(/^www\./, ""); } catch { /* keep raw url */ }
          return { title: r.title, url: r.url, domain, published: r.published || null, snippet: r.snippet || "" };
        });
        // The server may have rewritten a follow-up into a fuller query.
        if (json.data?.query && json.data.query !== sentQuery) showQuery(json.data.query);
        return { sources, summary: String(json.data?.answer || "").trim() };
      };

      // The same grounding instructions the backend gives its own models.
      const webContextPrompt = ({ sources, summary }) => {
        const list = sources.slice(0, 8).map((s, i) =>
          `[${i + 1}] ${s.title || s.domain} — ${s.url}${s.published ? ` (${s.published})` : ""}\n${(s.snippet || "").slice(0, 700)}`
        ).join("\n\n");
        return `${clockPromptLine()}\n\nLIVE SEARCH RESULTS (use these to give accurate, up-to-date answers):\n${summary ? `Search summary: ${summary}\n\n` : ""}SOURCES:\n${list}\n\n`
          + "Your own training knowledge is older than these results and out of date for anything recent — releases, prices, news, results, who holds which job — so wherever they cover the question, answer from them, even where they contradict what you remember. "
          + "Base your answer on these results when they're actually relevant to the user's question. Cite them inline by number — [1], [2] — on the specific claims they support, and never cite a number that is not in the list. Where the results disagree, follow the majority. If the results are irrelevant to the question, ignore them and answer normally. If the message is small talk or about how the user feels, just reply to them naturally and leave the results out. " + GROUNDING_RULE
          + ` ${SEARCH_ANSWER_STYLE}`
          + (sendHist.length > 1 && leansOnContext(userQuery) ? ` ${FOLLOW_UP_NOTE}` : "");
      };

      // `requireSummary`: only answer when the search itself wrote a summary
      // (Tavily). Keyless fallbacks return links only, and a bare link list is
      // a poor answer when a model can still write one from those results.
      const answerWithDirectSearch = async ({ requireSummary = false } = {}) => {
        try {
          const { sources, summary } = await fetchWebResults();
          if (!isActive()) return;
          if (requireSummary && !summary) return false;
          let answer = summary;
          if (!answer && sources.length) {
            answer = sources.slice(0, 6).map((s, i) => `${i + 1}. **[${s.title || s.domain}](${s.url})**${s.snippet ? ` — ${s.snippet}` : ""}`).join("\n");
          }
          if (!answer) throw new Error("No web results found for this query.");

          ui.setIsTyping(false);
          ui.setIsWebSearching(false);
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: answer, sources: sources.length ? sources : null, provider: "Web Search" };
            return next;
          });
          finishChat(answer);
          return true;
        } catch (searchErr) {
          if (searchErr?.name === "AbortError" || !isActive()) throw searchErr;
          addDebugLog("WebSearch.directFailed", { reqId, error: searchErr?.message });
          return false;
        }
      };

      // Reads the attached images with GPT-5.6 Luna in the browser and shows
      // the answer. Used when a browser model is picked, and when the server
      // reports it has no image-reading model (NO_VISION). Throws on failure
      // (a credits error included) for the caller to handle.
      const analyzeImagesInBrowser = async () => {
        await checkUsage(API, "GPT-5.6 Luna", { signal: ctrl.signal });
        await window.whenPuter?.();
        if (!window.puter?.ai?.chat) {
          throw new Error("GPT-5.6 Luna image analysis could not load. Check your connection and refresh the page.");
        }
        ui.setIsTyping(false);
        ui.setIsWebSearching(false);
        ui.setStreamStatus("streaming");
        const analyses = [];
        for (let index = 0; index < attachedImages.length; index++) {
          if (!isActive()) return;
          const imageUrl = await fileToDataUrl(attachedImages[index]);
          const imagePrompt = imageQuestion(userQuery, index, attachedImages.length);
          const response = await window.puter.ai.chat(imagePrompt, imageUrl, { model: "gpt-5.6-luna" });
          const analysis = getPuterResponseText(response);
          if (!analysis.trim()) throw new Error(`GPT-5.6 Luna returned no analysis for image ${index + 1}.`);
          analyses.push(attachedImages.length > 1 ? `### Image ${index + 1}\n\n${analysis}` : analysis);
          const combined = analyses.join("\n\n");
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: combined, provider: "GPT-5.6 Luna", answeredBy: "GPT-5.6 Luna" };
            return next;
          });
          ui.setStreamingContent(combined);
        }
        const bot = analyses.join("\n\n");
        recordUsage(API, "GPT-5.6 Luna");
        ui.setIsLoading(false);
        ui.setStreamStatus("idle");
        ui.setStreamingContent("");
        if (voiceRef.current || autoSpeakRef.current) ui.speak(bot);
        if (isFirstMsg) updateSessionTitle(typedQuery || "Image analysis", bot);
        notifyResponseReady(bot);
        ui.generateFollowUps(bot, userQuery || "Analyze this image");
      };

      if (attachedImages.length > 0) {
        // Already learned this session that GPT-5.6 Luna is out of credits —
        // skip straight to the backend instead of reopening Puter's dialog.
        if (puterCreditsExhaustedRef.current.has("GPT-5.6 Luna")) {
        puterOutOfCredits = true;
        } else if (!PUTER_MODEL_IDS[requestProvider]) {
          // Auto and backend models send images to the backend's vision providers.
        } else {
        try {
          await analyzeImagesInBrowser();
          return;
        } catch (puterErr) {
          if (!isActive()) return;
          if (!isPuterCreditsError(puterErr)) throw puterErr;
          // Out of credits mid-analysis. The images are already on `fd`, and
          // the backend routes an image-carrying request to a provider that
          // can actually see it, so fall through instead of failing here.
          puterOutOfCredits = true;
          puterCreditsExhaustedRef.current.add("GPT-5.6 Luna");
          addDebugLog("Puter.creditsExhausted", { reqId, provider: "GPT-5.6 Luna", images: attachedImages.length, reason: classifyPuterFailure(puterErr) });
          ui.addToast(puterFailureToast("Image analysis", puterErr), "info", 4000);
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: "" };
            return next;
          });
          ui.setStreamingContent("");
        }
        }
      }

      const puterModelId = PUTER_MODEL_IDS[effectivePuterProvider];

      // Astrology for browser models: they can't reach ProKerala, so fetch the
      // same grounding the backend gives its own models (live kundli / planet
      // / dasha data, or "ask for birth details") plus the rasi chart, and
      // hand it to whichever model the user picked.
      let astro = null;
      if (puterModelId && fileCount === 0 && mightBeAstrology(hist, userQuery)) {
        try {
          ui.setStreamStatus("Consulting ProKerala's Vedic astrology API…");
          const astroRes = await fetch(`${API}/astrology/context`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: hist.filter((m) => typeof m?.content === "string").slice(-12).map(({ role, content }) => ({ role, content })) }),
            signal: ctrl.signal,
          });
          const astroJson = astroRes.ok ? await astroRes.json() : null;
          if (astroJson?.astrology) astro = { prompt: astroJson.prompt || "", chartBlock: astroJson.chartBlock || "" };
        } catch (astroErr) {
          if (astroErr?.name === "AbortError" || !isActive()) throw astroErr;
          addDebugLog("Astrology.contextFailed", { reqId, error: astroErr?.message });
        }
        if (!isActive()) return;
        if (astro?.chartBlock) {
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: astro.chartBlock };
            return next;
          });
        }
      }

      // "What is today's date" / "time in London": answered from the clock —
      // exact and instant — instead of from web pages written on another
      // server's clock (which around midnight in India gave yesterday's date).
      const clockQuestion = fileCount === 0 ? detectClockQuestion(userQuery) : null;
      if (clockQuestion) {
        let clockReply = null;
        if (!clockQuestion.place) {
          clockReply = clockAnswer(clockQuestion);
        } else {
          try {
            const r = await fetch(`${API}/time?place=${encodeURIComponent(clockQuestion.place)}`, { signal: ctrl.signal });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j.success && j.data?.timeZone) clockReply = clockAnswer(clockQuestion, { timeZone: j.data.timeZone, where: j.data.place });
          } catch (clockErr) {
            if (clockErr?.name === "AbortError" || !isActive()) throw clockErr;
            // Unknown place or offline: fall through to the normal answer.
          }
        }
        if (clockReply && isActive()) {
          ui.setIsTyping(false);
          ui.setIsWebSearching(false);
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: clockReply, provider: "VetroAI" };
            return next;
          });
          finishChat(clockReply);
          return;
        }
        if (!isActive()) return;
      }

      // Web Search with "Auto": the user wants the web's answer, not a chat
      // model's — so answer straight from the search (its summary plus the
      // source cards). Only if that finds nothing does a model get the turn.
      if (selectedMode === "web_search" && requestProvider === "Auto" && fileCount === 0 && !notALookup) {
        if (await answerWithDirectSearch({ requireSummary: true })) return;
        if (!isActive()) return;
        // No search summary: the backend searches (with its own fallbacks) and
        // a model writes the answer from the results, sources attached.
      }

      // DeepSearch with a browser model: the backend does the research (plan,
      // search every angle, read the pages, fill gaps, cross-check) and
      // streams its activity log; then the chosen model writes the report
      // from those findings, with the same brief the backend's models get.
      const isResearchMode = (isDeepSearch || selectedMode === "research") && !notALookup;
      // Set when the chosen model failed to write the report; then the backend
      // researches and writes it instead (below).
      let researchWriterFailed = false;
      if (puterModelId && isResearchMode && fileCount === 0 && !puterOutOfCredits && !puterCreditsExhaustedRef.current.has(effectivePuterProvider)) {
        let findings = null;
        try {
          ui.setStreamStatus("Researching…");
          const researchRes = await fetch(`${API}/research`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: userQuery,
              messages: hist.slice(0, -1).filter((m) => typeof m?.content === "string" && m.content).slice(-8).map(({ role, content }) => ({ role, content })),
              clientTimeZone: userTimeZone(),
              effort: turnEffort,
            }),
            signal: ctrl.signal,
          });
          if (!researchRes.ok || !researchRes.body) throw new Error(`Research failed (${researchRes.status})`);
          let researchError = "";
          await readSSEStream(
            researchRes.body.getReader(),
            () => {},
            (statusMsg) => { if (isActive()) ui.setStreamStatus(statusMsg); },
            (errorMsg) => { researchError = errorMsg; },
            isActive,
            reqId,
            null,
            (metaType, metaData) => {
              if (!isActive()) return;
              if (metaType === "research_result") { findings = metaData; return; }
              putMessages((previous) => {
                const next = [...previous];
                const last = { ...next[next.length - 1] };
                if (metaType === "research") last.research = metaData;
                if (metaType === "sources") last.sources = metaData;
                if (metaType === "search") {
                  last.searchQuery = String(metaData?.query || "").slice(0, 200) || null;
                  if (Array.isArray(metaData?.steps) && metaData.steps.length) {
                    last.searchPlan = { effort: metaData.effort || last.searchPlan?.effort || "balanced", steps: metaData.steps, step: metaData.step || metaData.steps[0]?.id };
                  }
                }
                // The model that really answered, which may be a fallback.
                if (metaType === "model") last.answeredBy = metaData;
                if (metaType === "decider") {
                  last.decider = { ...(last.decider || {}), ...metaData };
                  if (metaData?.effort && (last.searchPlan || last.searchQuery)) last.searchPlan = searchPlanFor(metaData.effort);
                }
                next[next.length - 1] = last;
                return next;
              });
            },
          );
          if (researchError && !findings) throw new Error(researchError);
        } catch (researchErr) {
          if (researchErr?.name === "AbortError" || !isActive()) throw researchErr;
          addDebugLog("Research.failed", { reqId, error: researchErr?.message });
        }
        if (!isActive()) return;
        if (findings?.context) {
          try {
            const researchedBot = await streamWithPuter(
              effectivePuterProvider,
              [findings.instructions, `LIVE SEARCH RESULTS:\n${findings.context}`, astro?.prompt].filter(Boolean).join("\n\n"),
              astro?.chartBlock || "",
            );
            if (!isActive() || researchedBot === null) return;
            putMessages((previous) => {
              const next = [...previous];
              next[next.length - 1] = { ...next[next.length - 1], research: settleResearch(next[next.length - 1].research, "done") };
              return next;
            });
            finishChat(researchedBot);
            return;
          } catch (puterErr) {
            if (!isActive()) return;
            // The chosen model couldn't write the report (out of credits, or
            // any other failure): the backend's DeepSearch, with its Sonar Pro
            // fallback, answers instead.
            researchWriterFailed = true;
            addDebugLog("Research.browserWriterFailed", { reqId, provider: effectivePuterProvider, error: puterErr?.message });
            if (isPuterCreditsError(puterErr)) {
              puterCreditsExhaustedRef.current.add(effectivePuterProvider);
              ui.addToast(puterFailureToast(effectivePuterProvider, puterErr), "info", 4000);
            }
            putMessages((previous) => {
              const next = [...previous];
              next[next.length - 1] = { ...next[next.length - 1], content: "", research: null, sources: null };
              return next;
            });
            ui.setStreamingContent("");
          }
        }
      }

      // Web search with a browser model: browser models can't search, and the
      // backend doesn't know them — it used to answer with its own top-weighted
      // model instead of the one the user picked. So search here via
      // the backend, then let the chosen model answer from those results.
      const canSearchFirst = puterModelId && !ytContext && !humanizing && !researchWriterFailed && fileCount === 0 && !puterOutOfCredits && !puterCreditsExhaustedRef.current.has(effectivePuterProvider);
      const browserSearch = canSearchFirst && !notALookup && (explicitSearch || (autoSearch && await askSearchIntent(API, {
        query: userQuery, history: hist.slice(0, -1).map(withReplyText), mode: selectedMode, timeZone: userTimeZone(),
      }, { fallback: () => needsLiveInfo(userQuery, { mode: selectedMode }) })));
      if (!isActive()) return;
      if (browserSearch) {
        let web = null;
        try {
          web = await fetchWebResults();
        } catch (searchErr) {
          if (searchErr?.name === "AbortError" || !isActive()) throw searchErr;
          addDebugLog("WebSearch.groundingFailed", { reqId, error: searchErr?.message });
        }
        if (!isActive()) return;
        if (web && (web.sources.length || web.summary)) {
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], sources: web.sources.length ? web.sources : null };
            return next;
          });
          try {
            const groundedBot = await streamWithPuter(effectivePuterProvider, [webContextPrompt(web), astro?.prompt].filter(Boolean).join("\n\n"), astro?.chartBlock || "");
            if (!isActive() || groundedBot === null) return;
            finishChat(groundedBot);
            return;
          } catch (puterErr) {
            if (!isActive()) return;
            if (isPuterCreditsError(puterErr)) puterCreditsExhaustedRef.current.add(effectivePuterProvider);
            addDebugLog("WebSearch.browserModelFailed", { reqId, provider: effectivePuterProvider, error: puterErr?.message });
            putMessages((previous) => {
              const next = [...previous];
              next[next.length - 1] = { ...next[next.length - 1], content: "" };
              return next;
            });
            ui.setStreamingContent("");
            // Falls through to the backend, which now maps this model to its
            // own closest equivalent.
          }
        }
      }

      // An automatic search that failed still lets the chosen model answer; an
      // explicit web search falls through to the backend, which can search.
      // (A YouTube video is read on the server: a browser model only sees the link.)
      if (puterModelId && !ytContext && !explicitSearch && !puterOutOfCredits && !puterCreditsExhaustedRef.current.has(effectivePuterProvider)) {
        // Browser models read text documents here (they used to refuse every
        // attachment). A file whose text can't be read goes to the backend.
        const puterDocs = fileCount > 0 ? newDocs : null;
        if (fileCount > 0 && (!puterDocs || attachedImages.length)) {
          addDebugLog("Puter.attachmentToBackend", { reqId, provider: effectivePuterProvider, fileCount });
        } else {
          try {
            const puterBot = await streamWithPuter(effectivePuterProvider, astro?.prompt || "", astro?.chartBlock || "", puterDocs);
            if (!isActive() || puterBot === null) return;
            finishChat(puterBot);
            return;
          } catch (puterErr) {
            if (!isActive()) return;
            if (!isPuterCreditsError(puterErr)) throw puterErr;
            // Puter is out of credits/usage for this model — don't fail the chat,
            // fall through to the backend request below (which has its own
            // provider fallback chain, down to Mistral) instead of surfacing this.
            puterCreditsExhaustedRef.current.add(effectivePuterProvider);
            addDebugLog("Puter.creditsExhausted", { reqId, provider: effectivePuterProvider, error: puterErr?.message, reason: classifyPuterFailure(puterErr) });
            ui.addToast(puterFailureToast(effectivePuterProvider, puterErr), "info", 4000);
            putMessages((previous) => {
              const next = [...previous];
              next[next.length - 1] = { ...next[next.length - 1], content: "" };
              return next;
            });
            ui.setStreamingContent("");
          }
        }
      }

      // The backend walks its own provider chain and only gives up once every
      // one of them has failed. That used to end the turn with the raw
      // "all models are at capacity" text in the bubble, even though the
      // browser models above can still answer a text turn on their own, so the
      // failure is captured here rather than thrown and retried below.
      let backendFailure = null;
      let streamError = "";
      let streamErrorCode = "";
      let streamUsageLimit = null;
      let bot = "";
      // Voice mode: speak the reply sentence by sentence while it streams,
      // instead of waiting for all of it.
      if (voiceRef.current || autoSpeakRef.current) {
        replySpeaker = createStreamingSpeaker({
          apiBase: API,
          voice: ttsVoiceRef.current,
          rate: voiceTurn ? VOICE_MODE_RATE : undefined,
          onReady: () => { if (voiceTurn) voiceMark("firstSentence"); },
          // A quick reaction still being said finishes first; no new one starts.
          beforeStart: async () => { reactionsRef.current?.settle(); await reactionsRef.current?.quiet(); },
          onStart: () => { if (voiceTurn) voiceMark("firstAudio"); setVoicePreparing(false); stopMic({ keepWanted: true }); ui.setIsSpeaking(true); },
          onDone: ({ spoken } = {}) => {
            setVoicePreparing(false);
            ui.setIsSpeaking(false);
            // The reply is still there as text, on this screen and in the chat.
            if (voiceTurn && spoken === false) addToast("The voice isn't available right now. Here's the reply as text.", "error");
            if (voiceRef.current) startMic();
          },
          onStop: () => { setVoicePreparing(false); ui.setIsSpeaking(false); },
        });
        setVoicePreparing(voiceTurn);
      }
      // An empty reply or a dropped connection is usually momentary (a provider
      // closing early, the server waking up), so one quiet retry of the same
      // request is cheaper for the user than an error they have to retry by hand.
      // Waiting for a sleeping server doesn't use that retry up (at most three
      // sends in all).
      let wokeServer = false;
      for (let backendAttempt = 0; backendAttempt < 3; backendAttempt++) {
        if (backendAttempt > 0) replySpeaker?.restart();
        backendFailure = null;
        streamError = "";
        streamErrorCode = "";
        bot = "";
        try {
          if (voiceTurn) voiceMark("sent");
          const res = await fetch(API + "/chat", { headers: authHeaders(),
            method: "POST",
            body: fd,
            signal: ctrl.signal
          });

          if (!isActive()) return;

          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.message || `Server error: ${res.status}`);
          }

          const reader = res.body.getReader();

          ui.setIsTyping(false);
          ui.setIsWebSearching(false); // Clear web searching indicator once streaming starts
          ui.setStreamStatus("streaming");
          bot = await readSSEStream(
            reader,
            (acc) => {
              if (!isActive()) return;
              if (voiceTurn && acc) voiceMark("firstToken");
              replySpeaker?.push(acc);
              putMessages(prev => {
                const u = [...prev]; u[u.length - 1] = { ...u[u.length - 1], content: acc }; return u;
              });
              ui.setStreamingContent(acc);
              if (!isScrolling.current) ui.scrollToBottom();
            },
            (statusMsg) => {
              if (!isActive()) return;
              ui.setStreamStatus(statusMsg);
              // Looking something up takes a few seconds: say so, as a
              // person would, instead of going quiet.
              if (voiceTurn && /^(searching|checking the web)/i.test(statusMsg)) replySpeaker?.say(lookupLine());
              addDebugLog("SSE.status", { status: statusMsg });
            },
            (errorMsg, code, event) => {
              streamError = errorMsg;
              if (code) streamErrorCode = code;
              if (code === "USAGE_LIMIT") streamUsageLimit = event?.usage || null;
            },
            isActive,
            reqId,
            (reasoningText, { isThinking, durationMs }) => {
              if (!isActive()) return;
              putMessages(prev => {
                if (prev.length === 0) return prev;
                const u = [...prev];
                const last = u[u.length - 1];
                u[u.length - 1] = {
                  ...last,
                  reasoning: reasoningText,
                  isThinking,
                  thinkingMs: durationMs ?? last.thinkingMs ?? null,
                };
                return u;
              });
              if (!isScrolling.current) ui.scrollToBottom();
            },
            (metaType, metaData) => {
              if (!isActive()) return;
              putMessages(prev => {
                if (prev.length === 0) return prev;
                const u = [...prev];
                if (metaType === "attachments") {
                  // Saved with the user's message, so later turns have the file.
                  const asked = u[u.length - 2];
                  const files = asked?.role === "user" ? withServerText(asked.files, metaData) : null;
                  if (!files || files === asked.files) return prev;
                  u[u.length - 2] = { ...asked, files };
                  carryTurnFiles(asked, u[u.length - 2]);
                  return u;
                }
                const last = { ...u[u.length - 1] };
                if (metaType === "sources") last.sources = metaData;
                if (metaType === "search") {
                  last.searchQuery = String(metaData?.query || "").slice(0, 200) || null;
                  if (Array.isArray(metaData?.steps) && metaData.steps.length) {
                    last.searchPlan = { effort: metaData.effort || last.searchPlan?.effort || "balanced", steps: metaData.steps, step: metaData.step || metaData.steps[0]?.id };
                  }
                }
                // The model that really answered, which may be a fallback.
                if (metaType === "model") last.answeredBy = metaData;
                if (metaType === "decider") {
                  last.decider = { ...(last.decider || {}), ...metaData };
                  if (metaData?.effort && (last.searchPlan || last.searchQuery)) last.searchPlan = searchPlanFor(metaData.effort);
                }
                if (metaType === "realtime_notice") last.realtimeNotice = metaData;
                if (metaType === "council") last.council = metaData;
                if (metaType === "agents") last.agents = metaData;
                if (metaType === "plugin_live") last.pluginLive = metaData;
                if (metaType === "code_check") last.codeCheck = metaData;
                if (metaType === "research") last.research = metaData;
                if (metaType === "research_reset") last.research = null;
                u[u.length - 1] = last;
                return u;
              });
            }
          );
          if (voiceTurn) voiceMark("replyDone");

          if (!isActive()) return;

          if (!bot || !bot.trim()) {
            throw new Error(streamError
              || "The AI model failed to respond. This can happen if the provider is temporarily unavailable or if there is a timeout. Please try again or switch AI models.");
          }
        } catch (err) {
          if (err.name === "AbortError" || !isActive()) throw err;
          backendFailure = err;
        }
        const emptyReply = backendFailure && !streamError && !bot.trim();
        const droppedConnection = backendFailure instanceof TypeError
          // The host's own error page (the app's errors carry a message).
          || /Server error: (?:429|50[234])\b/.test(backendFailure?.message || "");
        if (!backendFailure || backendAttempt > (wokeServer ? 1 : 0) || !(emptyReply || droppedConnection)) break;
        addDebugLog("Backend.retry", { reqId, error: backendFailure.message });
        putMessages((previous) => {
          const next = [...previous];
          next[next.length - 1] = { ...next[next.length - 1], content: "", reasoning: undefined, isThinking: false };
          return next;
        });
        ui.setStreamingContent("");
        ui.setStreamStatus("Retrying…");
        if (droppedConnection) {
          // Usually the server is asleep and starting: wait until it answers,
          // then send the message again, instead of failing after a second.
          const awake = await waitForBackend(API, {
            signal: ctrl.signal,
            onWaiting: (ms) => {
              wokeServer = true;
              if (isActive()) ui.setStreamStatus(ms < 30000 ? "Waking up the server…" : "Still waking up the server, almost there…");
            },
          });
          if (!isActive()) return;
          addDebugLog("Backend.awake", { reqId, awake });
          if (!awake) {
            backendFailure = new Error("VetroAI's server isn't answering right now. Check your internet connection and try again in a minute.");
            break;
          }
          ui.setStreamStatus("Retrying…");
        } else {
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
        if (!isActive()) return;
      }

      // Speak what is left now; the sports/medical lookups below can take a while.
      if (replySpeaker) {
        if (backendFailure) replySpeaker.stop(); else replySpeaker.finish(bot);
      }

      // A used-up usage limit: say when it resets, and don't hand the message
      // to another model to get round it.
      if (backendFailure && streamErrorCode === "USAGE_LIMIT") {
        showUsageLimit(streamError, streamUsageLimit);
        return;
      }

      // The server has no working image-reading model: read the image here
      // with the browser's vision model instead of answering without it.
      if (backendFailure && streamErrorCode === "NO_VISION" && attachedImages.length > 0 && !puterCreditsExhaustedRef.current.has("GPT-5.6 Luna")) {
        addDebugLog("Backend.noVision", { reqId, images: attachedImages.length });
        putMessages((previous) => {
          const next = [...previous];
          next[next.length - 1] = { ...next[next.length - 1], content: "", reasoning: undefined, isThinking: false };
          return next;
        });
        ui.setStreamingContent("");
        ui.setStreamStatus("Reading the image…");
        try {
          await analyzeImagesInBrowser();
          return;
        } catch (visionErr) {
          if (!isActive()) return;
          if (isPuterCreditsError(visionErr)) puterCreditsExhaustedRef.current.add("GPT-5.6 Luna");
          addDebugLog("Puter.visionFallbackFailed", { reqId, error: visionErr?.message });
          throw new Error("Couldn't read the image right now — the image-reading models are unavailable. Please try again in a moment, or describe what's in it.");
        }
      }

      if (backendFailure) {
        if (selectedMode === "web_search" && fileCount === 0 && !notALookup) {
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: "", reasoning: undefined, isThinking: false };
            return next;
          });
          ui.setStreamingContent("");
          if (await answerWithDirectSearch()) return;
          if (!isActive()) return;
        }

        // Files only reach a model through the backend, so an attachment turn
        // has nowhere left to go. A plain text turn does: retry it on a browser
        // model that hasn't already been tried this turn.
        // (Puter loads on first use: wait for it before asking if it's there.)
        if (PUTER_MODEL_IDS[requestProvider]) await window.whenPuter?.();
        const browserRetry = pickBrowserRetryProvider({
          attempted: [...puterAttempted],
          preferCodex: shouldUseCodex(userQuery, selectedMode),
          // Readable documents can go to a browser model now; images or
          // unreadable files still can't.
          hasFiles: fileCount > 0 && (!newDocs || attachedImages.length > 0),
          // Only a turn that picked a browser model may fall back to one: Auto and
          // backend models stay off Puter, and a browser model can't search.
          puterAvailable: Boolean(PUTER_MODEL_IDS[requestProvider]) && selectedMode !== "web_search" && Boolean(window.puter?.ai?.chat),
        });

        if (browserRetry) {
          addDebugLog("Backend.exhausted", { reqId, error: backendFailure.message, retry: browserRetry });
          ui.addToast("Backend models are busy — answering with a browser model…", "info", 4000);
          putMessages((previous) => {
            const next = [...previous];
            next[next.length - 1] = { ...next[next.length - 1], content: "", reasoning: undefined, isThinking: false };
            return next;
          });
          ui.setStreamingContent("");
          try {
            const retryBot = await streamWithPuter(browserRetry, "", "", fileCount > 0 ? newDocs : null);
            if (!isActive() || retryBot === null) return;
            finishChat(retryBot);
            return;
          } catch (retryErr) {
            if (!isActive()) return;
            addDebugLog("Puter.retryFailed", { reqId, provider: browserRetry, error: retryErr?.message });
          }
        }

        throw backendFailure;
      }

      ui.setIsLoading(false);
      ui.setStreamStatus("idle");
      ui.setStreamingContent("");
      // A stream that reported a problem but still produced an answer: keep the
      // answer, and say what went wrong alongside it.
      if (streamError) ui.addToast(streamError, "error");

      if (!isActive()) return;

      const sportsData = await sportsPromise;
      if (sportsData && sportsData.length > 0) {
        putMessages(prev => {
          const u = [...prev];
          u[u.length - 1] = { ...u[u.length - 1], liveScores: sportsData };
          return u;
        });
      }

      const medicalData = await medicalPromise;
      if (medicalData) {
        putMessages(prev => {
          const u = [...prev];
          u[u.length - 1] = { ...u[u.length - 1], medicalData };
          return u;
        });
      }

      if (!replySpeaker && (voiceRef.current || autoSpeakRef.current)) ui.speak(bot);
      if (isFirstMsg) updateSessionTitle(typedQuery, bot);
      notifyResponseReady(bot);
      ui.generateFollowUps(bot, userQuery);

    } catch (err) {
      if (err.name === "AbortError") {
        putMessages(prev => {
          if (prev.length === 0) return prev;
          const last = prev[prev.length - 1];
          if (last.role === "assistant" && !last.content) {
            return prev.slice(0, -1);
          }
          return prev;
        });
        return;
      }
      if (err instanceof UsageLimitError) {
        showUsageLimit(err.message, err.usageLimit);
        return;
      }
      addDebugLog("Chat.catch", { reqId, error: err.message });
      ui.setIsLoading(false); ui.setStreamStatus("failed");
      ui.addToast(err.message || "Connection issue", "error");

      const ts2 = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      putMessages(prev => {
        const u = [...prev];
        const lastIdx = u.map(m => m.role).lastIndexOf("assistant");
        if (lastIdx !== -1 && !u[lastIdx].content) {
          u[lastIdx] = {
            role: "assistant",
            content: `I encountered an issue: "${err.message}". Please try again.`,
            timestamp: ts2
          };
        } else {
          u.push({
            role: "assistant",
            content: `I encountered an issue: "${err.message}". Please try again.`,
            timestamp: ts2
          });
        }
        return u;
      });
    } finally {
      reply.finished = true;
      if (inFlightReplyRef.current === reply) inFlightReplyRef.current = null;
      if (owner.sessionId && backgroundRepliesRef.current.get(owner.sessionId) === reply) backgroundRepliesRef.current.delete(owner.sessionId);
      // Aborted or failed mid-reply: stop speaking and let the mic come back.
      if (replySpeaker && !replySpeaker.finished) replySpeaker.stop();
      ui.clearFiles();
      // Aborted, failed or completed — the thinking panel must settle either way,
      // and a research log still running was stopped.
      putMessages(prev => {
        const last = prev[prev.length - 1];
        if (!last || (!last.isThinking && last.research === settleResearch(last.research, "failed"))) return prev;
        const u = [...prev];
        u[u.length - 1] = { ...last, isThinking: false, research: settleResearch(last.research, "failed") };
        return u;
      });
    }
  };

  const submitVoice = useCallback(txt => {
    // keepWanted: the mic should come back on once the reply has been spoken.
    stopMicRef.current?.({ keepWanted: true });
    transcriptRef.current = "";
    const ts   = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const hist = [...msgsRef.current, { role: "user", content: txt, timestamp: ts, sentAt: Date.now() }];
    setMessages(hist); setInput(""); triggerAIRef.current(hist);
  }, []);
  useEffect(() => { submitVoiceRef.current = submitVoice; }, [submitVoice]);
  // Voice mode's callbacks live as long as it's open: they get this render's
  // triggerAI, with the memories, Space and settings of now. (They had the
  // first render's, so a Space opened later was ignored.)
  useEffect(() => {
    triggerAIRef.current = triggerAI;
    // What the server needs to begin the reply while the words are still on
    // their way back: the same things triggerAI sends for a voice turn.
    voiceHeadRef.current = () => {
      const turnEffort = effortForTurn({ selected: selectedEffort, voice: true, documentTurn: false });
      return {
        messages: historyForServer([...msgsRef.current.slice(-19), { role: "user", content: "" }]).slice(0, -1).map(({ role, content, files }) => ({ role, content, ...(files ? { files } : {}) })),
        systemPrompt: baseSystemPrompt(turnEffort, true).trim(),
        memories: isMemoryEnabled() ? toPromptList(memories) : [],
        effort: turnEffort, temperature, clientTimeZone: userTimeZone(),
        voice: ttsVoiceRef.current, rate: VOICE_MODE_RATE,
      };
    };
  });
  useEffect(() => { stopMicRef.current = stopMic; }, [stopMic]);

  // + → Create image: starts the request in the message box ("Create an
  // image of "), so the person says what they want and sends it as usual.
  // Doodle → picture: the doodle goes into the chat as the person's message,
  // and the image model turns it into the chosen look, keeping its
  // composition (editImage, the doodle as the picture to work from). `again`:
  // More like this, a fresh take on the same doodle.
  const runDoodleJob = async ({ image, description = "", style, again = false }) => {
    const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const look = doodleStyleOf(style);
    const text = again ? `More like this: ${doodleRequestText({ description, style: look.id }).replace(/^Turn my doodle into /, "my doodle as ")}` : doodleRequestText({ description, style: look.id });
    const userMsg = {
      role: "user", content: text, timestamp: ts, sentAt: Date.now(),
      files: [{ name: "doodle.png", size: Math.round(image.length * 0.75), preview: image }],
    };
    const pendingBotMsg = {
      role: "assistant", content: "Turning your doodle into a picture...", timestamp: ts,
      isImageGen: true, isPending: true, imageMode: "edit", sourceImageUrl: image,
    };
    setMessages((prev) => [...prev, userMsg, pendingBotMsg]);
    if (messages.length === 0) updateSessionTitle(description ? `Doodle: ${description}` : "Doodle");
    const replace = (next) => setMessages((prev) => {
      const u = [...prev];
      const idx = u.lastIndexOf(pendingBotMsg);
      if (idx !== -1) u[idx] = next;
      return u;
    });
    try {
      const url = await editImage(doodlePrompt({ description, style: look.id, again }), [image]);
      replace({
        role: "assistant",
        content: `Here's your doodle as ${look.short}:`,
        generatedImageUrl: url,
        generatedImagePrompt: description || `your doodle as ${look.short}`,
        doodle: { image, description, style: look.id },
        timestamp: ts, isImageGen: true,
      });
    } catch (err) {
      replace({ role: "assistant", content: `Couldn't turn the doodle into a picture: ${err.message}`, timestamp: ts });
    }
  };

  const startImageRequest = () => {
    setInput((current) => (detectImagePrompt(current) ? current : `Create an image of ${current.trim()}`.replace(/\s+$/, " ")));
    requestAnimationFrame(() => {
      const box = textareaRef.current;
      if (!box || box.disabled) return;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    });
  };

  // Makes an image with Gemini 3.1 Flash Lite Image, or edits sourceUrl when
  // given, showing the animated placeholder until it arrives. `apiPrompt`,
  // when given, is what the image model is asked (a variation's wording);
  // `prompt` is what the reply shows.
  const runImageJob = async ({ userText, prompt, sourceUrl, apiPrompt }) => {
    const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const isEdit = Boolean(sourceUrl);
    const userMsg = { role: "user", content: userText, timestamp: ts, sentAt: Date.now() };
    const pendingBotMsg = {
      role: "assistant", content: isEdit ? "Editing your image..." : "Generating your image...", timestamp: ts,
      isImageGen: true, isPending: true, imageMode: isEdit ? "edit" : "create", sourceImageUrl: sourceUrl,
    };
    setMessages(prev => [...prev, userMsg, pendingBotMsg]);
    if (messages.length === 0) updateSessionTitle(userText);
    const replace = (next) => setMessages(prev => {
      const u = [...prev];
      const idx = u.lastIndexOf(pendingBotMsg);
      if (idx !== -1) u[idx] = next;
      return u;
    });
    // A picture of a real person ("Kajal Agarwal", "virat kohli as a
    // superhero"): VetroAI doesn't make AI pictures of real people; it shows
    // real photos of them instead (lib/photos.js, checked on Wikipedia).
    const name = !isEdit && !apiPrompt ? personCandidate(prompt) : null;
    if (name) {
      const found = await fetchPhotos(name, { person: true }).catch(() => null);
      if (found?.person) {
        replace({ role: "assistant", content: photosReply(found.name, found.images, { realPerson: true }), timestamp: ts });
        return;
      }
    }
    try {
      const imgUrl = isEdit
        ? await editImage(`Edit the supplied image. Keep everything that isn't mentioned exactly the same. Make this change: ${prompt}`, [sourceUrl])
        : await generateImage(apiPrompt || prompt);
      replace({
        role: "assistant",
        content: isEdit ? "Here's your edited image:" : `Here's your generated image of **"${prompt}"**:`,
        generatedImageUrl: imgUrl,
        generatedImagePrompt: prompt,
        timestamp: ts, isImageGen: true,
      });
    } catch (err) {
      replace({ role: "assistant", content: `Image ${isEdit ? "edit" : "generation"} failed: ${err.message}`, timestamp: ts });
    }
  };

  // A reply that asks for a picture (a ```image block: the chat model saw a
  // request for one that the message check above missed, in any wording or
  // language; see PICTURES_IN_CHAT): once the reply is complete, the picture
  // is made and shown in it, like one asked for directly, and kept with the
  // chat.
  // Replies already handled, so a picture is made once (an effect can run twice).
  const imageBlockRepliesRef = useRef(new WeakSet());
  useEffect(() => {
    if (isLoading) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || last.isImageGen || last.imageBlockDone) return;
    const prompt = imageBlockPrompt(last.content);
    if (!prompt || imageBlockRepliesRef.current.has(last)) return;
    imageBlockRepliesRef.current.add(last);
    const words = withoutImageBlock(last.content);
    const pending = { ...last, content: words, imageBlockDone: true, isImageGen: true, isPending: true, imageMode: "create", generatedImagePrompt: prompt };
    const swap = (from, to) => setMessages((prev) => {
      const i = prev.lastIndexOf(from);
      if (i === -1) return prev;
      const next = [...prev];
      next[i] = to;
      return next;
    });
    queueMicrotask(() => swap(last, pending));
    generateImage(prompt)
      .then((url) => swap(pending, { ...pending, isPending: false, generatedImageUrl: url }))
      .catch((err) => swap(pending, { ...pending, isPending: false, isImageGen: false, content: `${words}\n\n_Couldn't make the picture: ${err.message}_`.trim() }));
  }, [messages, isLoading]);

  // A quiz asked for but written out as text (questions, then an answer
  // key) is made into the playable quiz card (lib/quizRepair.js). The text
  // is hidden meanwhile, so the answers aren't seen first; if it can't be
  // done, the text comes back as it was.
  const quizRepliesRef = useRef(new WeakSet());
  useEffect(() => {
    if (isLoading) return;
    const last = messages[messages.length - 1];
    const asked = messages[messages.length - 2];
    if (!last || last.role !== "assistant" || last.quizRepair || !asked?.quizBrief) return;
    if (!looksLikeTextQuiz(last.content) || quizRepliesRef.current.has(last)) return;
    quizRepliesRef.current.add(last);
    const original = last.content;
    const pending = { ...last, content: "_Making your quiz playable…_", quizRepair: "pending" };
    const swap = (from, to) => setMessages((prev) => {
      const i = prev.lastIndexOf(from);
      if (i === -1) return prev;
      const next = [...prev];
      next[i] = to;
      return next;
    });
    queueMicrotask(() => swap(last, pending));
    requestQuizCard(API, { text: original, brief: asked.quizBrief })
      .then((quiz) => swap(pending, { ...pending, content: quizCardReply(quiz), quizRepair: "done" }))
      .catch((err) => {
        addDebugLog("QuizCard.failed", { error: err?.message });
        swap(pending, { ...pending, content: original, quizRepair: "failed" });
      });
  }, [messages, isLoading]);

  const sendMessage = async (e, prefill, quizSettings) => {
    e?.preventDefault();
    setPluginMention((previous) => ({ ...previous, open: false, query: "", start: -1, index: 0 }));
    const typed = (prefill || input).trim();
    // "/score India" from an installed plugin becomes that command's prompt,
    // and brings its plugin along (plugins/catalog.js).
    const slash = prefill ? null : expandSlashCommand(typed, pluginState);
    const text = slash ? slash.text : typed;
    if (!text && !selFiles.length) return;
    // A usage limit that's used up: say so now and keep the message in the
    // box, instead of sending it to be refused after "Thinking… Done".
    const stopped = activeBlock(usageBlock, selectedProvider);
    if (stopped) {
      setUsageNotice({ ...stopped, model: stopped.model || selectedProvider });
      return;
    }
    if (usageNotice) setUsageNotice(null);
    // The plugins this message uses by name: the chips in the box, and the
    // command's plugin. Kept on the user message, so a retry uses them too.
    const draftPlugins = [...new Set([...(prefill ? [] : composerPlugins), ...(slash ? [slash.pluginId] : [])])];
    // "Make a quiz from these photos": first ask how tough and how many
    // marks (lib/quizSetup.js). The message and files stay in the box.
    if (!quizSettings && !prefill && !quizSetupSkipRef.current && shouldAskQuizSettings({ text, plugins: draftPlugins, fileCount: selFiles.length })) {
      setQuizSetupOpen(true);
      return;
    }
    quizSetupSkipRef.current = false;
    setQuizSetupOpen(false);
    // The chosen settings go to the model with the message (quizBrief, read
    // when the request is made); the bubble keeps what the person typed.
    // A quiz from files made without the panel (settings typed) still has
    // to cover every photo and everything in them.
    const quizBrief = quizSettings
      ? quizSettingsText({ ...quizSettings, photoCount: selFiles.length })
      : !prefill && asksForQuiz(text, draftPlugins) ? typedQuizBrief(text, selFiles.length) : "";
    // Of those, the ones whose answer should come as a file: chips, and a
    // command that makes one (/sheet, not /formula).
    const filePlugins = [...new Set([...(prefill ? [] : composerPlugins), ...(slash?.file ? [slash.pluginId] : [])])];
    if (!prefill) setComposerPlugins([]);
    stopMic({ keepWanted: voiceRef.current });
    transcriptRef.current = "";

    // "Remember my name is X" — save the fact, then let the message send
    // normally so the assistant still acknowledges it. Only an explicit
    // instruction stores anything; see lib/memory.js.
    const remembered = isMemoryEnabled() ? extractMemory(text) : null;
    if (remembered && !isIncognito) {
      if (isDuplicate(memories, remembered)) {
        addToast("Already remembered", "info", 2000);
      } else if (addMemory(remembered, "chat")) {
        addToast(`Remembered: ${remembered.slice(0, 60)}${remembered.length > 60 ? "…" : ""}`, "success", 3500);
      }
    } else if (isMemoryEnabled() && !isIncognito && PUTER_MODEL_IDS[selectedProvider]) {
      // Auto-capture runs on Puter, so only when the user already chose a Puter model.
      // No explicit "remember" instruction — still let the background auto
      // capture take a look, the same way ChatGPT's memory works without
      // being asked. Fire-and-forget: never awaited, never blocks sending.
      runAutoMemoryExtraction(text);
    }

    // Image generation intercept
    const imagePluginInvoked = pluginMentioned(pluginState, text, "image-studio", draftPlugins);
    const cleanImagePrompt = imagePluginInvoked ? removePluginMention(text, "image-studio") : text;
    const imgPrompt = imagePluginInvoked ? (detectImagePrompt(cleanImagePrompt) || cleanImagePrompt) : detectImagePrompt(text);
    // Right after an image, "make the sky orange" / "add a hat" edits that
    // image (like ChatGPT) instead of starting a new chat answer.
    const lastMsg = messages[messages.length - 1];
    if (!imgPrompt && !selFiles.length && lastMsg?.isImageGen && lastMsg.generatedImageUrl && isImageFollowUpEdit(text)) {
      setInput("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      await runImageJob({ userText: text, prompt: text, sourceUrl: lastMsg.generatedImageUrl });
      return;
    }
    if (imgPrompt && !selFiles.length) {
      setInput("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      await runImageJob({ userText: text, prompt: imgPrompt });
      return;
    }

    // Video generation intercept
    const vidPrompt = detectVideoPrompt(text);
    if (vidPrompt && !selFiles.length) {
      const ts      = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const userMsg = { role: "user", content: text, timestamp: ts, sentAt: Date.now() };
      const pendingBotMsg = {
        role: "assistant", content: "🎬 Generating your video... This may take a few minutes.", timestamp: ts, isVideoGen: true, isPending: true,
      };
      setMessages(prev => [...prev, userMsg, pendingBotMsg]);
      setInput("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      if (messages.length === 0) updateSessionTitle(text);

      try {
        const videoTaskId = await generateVideoViaAgnes(vidPrompt);
        setMessages(prev => {
          const u = [...prev];
          const idx = u.lastIndexOf(pendingBotMsg);
          if (idx !== -1) u[idx] = { ...u[idx], content: "🎬 Video queued — generating... (0%)" };
          return u;
        });
        const videoUrl = await pollVideoStatus(videoTaskId, (progress) => {
          setMessages(prev => {
            const u = [...prev];
            const lastPending = u.findLastIndex(m => m.isVideoGen && m.isPending);
            if (lastPending !== -1) u[lastPending] = { ...u[lastPending], content: `🎬 Generating video... (${progress}%)` };
            return u;
          });
        });
        setMessages(prev => {
          const u = [...prev];
          const lastPending = u.findLastIndex(m => m.isVideoGen && m.isPending);
          if (lastPending !== -1) {
            u[lastPending] = {
              role: "assistant",
              content: `Here's your generated video of **"${vidPrompt}"**:\n\n<video controls width="100%" src="${videoUrl}"></video>\n\n[Download Video](${videoUrl})\n\n*Generated by VetroAI*`,
              timestamp: ts, isVideoGen: true,
            };
          }
          return u;
        });
      } catch (err) {
        setMessages(prev => {
          const u = [...prev];
          const lastPending = u.findLastIndex(m => m.isVideoGen && m.isPending);
          if (lastPending !== -1) {
            u[lastPending] = { role: "assistant", content: `Video generation failed: ${err.message}`, timestamp: ts };
          }
          return u;
        });
      }
      return;
    }

    // "Write a research paper on X" (or from attached papers): read, sourced
    // from real published work, planned and written section by section, then
    // offered as PDF, Word, LaTeX, BibTeX and Markdown (lib/paper.js,
    // /api/paper). Pictures (a scanned paper) go to the normal chat instead.
    const paperDocs = selFiles.filter(isTextDocument);
    if (isPaperRequest(text, { attachedDocs: paperDocs.length }) && paperDocs.length === selFiles.length && !isWebMode && !isDeepSearch) {
      const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const paperId = `paper_${Date.now()}`;
      const papers = (await Promise.all(paperDocs.map(async (f) => ({ name: f.name, text: (await f.text().catch(() => "")).slice(0, 60000) })))).filter((p) => p.text.trim());
      const fileAttachments = paperDocs.length ? await Promise.all(paperDocs.map(async (f) => {
        const saved = await documentText(f);
        const source = sourceMeta(f);
        return { name: f.name, size: f.size, ...(saved ? { text: saved } : {}), ...(source ? { source } : {}) };
      })) : null;
      const userMsg = { role: "user", content: text, timestamp: ts, sentAt: Date.now(), ...(fileAttachments ? { files: fileAttachments } : {}) };
      const botMsg = { role: "assistant", content: "", timestamp: ts, paper: { id: paperId, phase: "running", title: "", sections: [], status: papers.length ? "Reading your papers…" : "Finding sources…" } };
      setMessages(prev => [...prev, userMsg, botMsg]);
      setInput("");
      clearFiles();
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      if (messages.length === 0) updateSessionTitle(text);
      const update = (change) => setMessages(prev => {
        const u = [...prev];
        const i = u.findLastIndex(m => m.paper?.id === paperId);
        if (i !== -1) u[i] = change(u[i]);
        return u;
      });
      let paper = botMsg.paper;
      try {
        const res = await fetch(`${API}/paper`, {
          method: "POST",
          headers: { ...authHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ topic: paperTopic(text), papers, provider: selectedProvider, modelLabel: selectedProvider }),
        });
        if (!res.ok || !res.body) throw new Error(`Server error: ${res.status}`);
        await readPaperEvents(res, (event) => {
          paper = applyPaperEvent(paper, event);
          update(m => ({ ...m, paper }));
        });
        if (paper.phase === "running") paper = applyPaperEvent(paper, { type: "error", data: "The connection closed before the paper was finished. Please try again." });
      } catch (err) {
        paper = applyPaperEvent(paper, { type: "error", data: `The paper couldn't be written: ${err.message}` });
      }
      // The whole paper is readable in the chat too; the files are above it.
      update(m => ({
        ...m,
        paper,
        content: paper.phase === "done" && paper.markdown
          ? `Your review paper is ready in ${paper.styleName || "APA"} format. Add your name and institution in the card above, then download it as a PDF, Word, LaTeX or BibTeX file. Every figure in it was checked against its source; please still read the cited papers, and check your target journal's policy on AI-assisted writing, before you submit it.\n\n${paper.markdown}`
          : "",
      }));
      return;
    }

    // "Teach me X from start to end": a whole course, chapter by chapter, as
    // a PDF and Word file (lib/course.js, /api/course) instead of one reply.
    if (isCourseRequest(text) && !selFiles.length && !isWebMode && !isDeepSearch) {
      const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const courseId = `course_${Date.now()}`;
      const userMsg = { role: "user", content: text, timestamp: ts, sentAt: Date.now() };
      const botMsg = { role: "assistant", content: "", timestamp: ts, course: { id: courseId, phase: "running", title: "", chapters: [], status: "Planning the course…" } };
      setMessages(prev => [...prev, userMsg, botMsg]);
      setInput("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      if (messages.length === 0) updateSessionTitle(text);
      // Every event replaces the course on its own message, found by id.
      const update = (change) => setMessages(prev => {
        const u = [...prev];
        const i = u.findLastIndex(m => m.course?.id === courseId);
        if (i !== -1) u[i] = change(u[i]);
        return u;
      });
      let course = botMsg.course;
      try {
        const res = await fetch(`${API}/course`, {
          method: "POST",
          headers: { ...authHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ topic: courseTopic(text), provider: selectedProvider, modelLabel: selectedProvider }),
        });
        if (!res.ok || !res.body) throw new Error(`Server error: ${res.status}`);
        await readCourseEvents(res, (event) => {
          course = applyCourseEvent(course, event);
          update(m => ({ ...m, course }));
        });
        if (course.phase === "running") course = applyCourseEvent(course, { type: "error", data: "The connection closed before the course was finished. Please try again." });
      } catch (err) {
        course = applyCourseEvent(course, { type: "error", data: `The course couldn't be made: ${err.message}` });
      }
      // The first chapter is readable right in the chat; the rest is in the files.
      const first = course.chapters?.find(c => c.markdown);
      const written = course.chapters?.filter(c => c.markdown).length || 0;
      update(m => ({
        ...m,
        course,
        content: course.phase === "done" && first
          ? `Your course **${course.title}** is ready: ${written} chapters. Download it as a PDF or Word file above. Here's the first chapter to get you started.\n\n${first.markdown}`
          : "",
      }));
      return;
    }

    // YouTube URL intercept
    const videoId  = extractVideoId(text);
    const isYtMode = selectedMode === "youtube";
    if (videoId) {
      const ts      = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const userMsg = { role: "user", content: text, timestamp: ts, ytVideoId: videoId, ...(groundedMode ? { grounded: true } : {}) };
      const hist      = [...messages, userMsg];
      const info    = await fetchYouTubeInfo(videoId);
      setYtVideoData(prev => ({ ...prev, [videoId]: info }));
      setMessages(hist);
      setInput("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      const wantsNotes = isYtMode || /\b(notes|summarize|summary|analyze|explain|key points|study)\b/i.test(text);
      setIsYtFetching(true);
      let transcript = transcriptCacheRef.current.get(videoId);
      if (!transcript) {
        transcript = await fetchYouTubeTranscript(videoId);
        if (transcript) transcriptCacheRef.current.set(videoId, transcript);
      }
      setIsYtFetching(false);
      const ytContext = { videoId, title: info?.title || "YouTube Video", author: info?.author || "", transcript: transcript ? transcript.slice(0, 60000) : null, wantsNotes };
      if (hist.length === 1) updateSessionTitle(text);
      triggerAI(hist, null, ytContext);
      return;
    }

    const ts   = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    // Diagnostic Command: /test-visual
    if (text === "/test-visual") {
      const testContent = `# Diagnostic Analysis: Infrastructure & Logistics\n\nThis is a premium diagnostic summary of the VetroAI visualization engine.\n\n> [!IMPORTANT]\n> The execution pipeline is active. All components below are rendered dynamically from structured JSON blocks.\n\n## Market Performance Comparison\n\n\`\`\`json\n{\n  "type": "chart",\n  "chartType": "bar",\n  "library": "recharts",\n  "title": "Cloud Infrastructure Revenue (Q4 2023)",\n  "data": [\n    {"label": "AWS", "value": 24.2},\n    {"label": "Azure", "value": 18.5},\n    {"label": "Google Cloud", "value": 9.1}\n  ]\n}\n\`\`\`\n\n## Global Logistics Route\n\n\`\`\`json\n{\n  "type": "route",\n  "origin": "Chennai, Tamil Nadu",\n  "destination": "Bangalore, Karnataka",\n  "summary": "Critical industrial corridor connecting the automobile hub to the tech capital.",\n  "waypoints": ["Vellore", "Hosur"],\n  "details": [\n    {"label": "Distance", "value": "346 km"},\n    {"label": "Est. Time", "value": "6h 15m"}\n  ]\n}\n\`\`\`\n\n## Key Metrics\n\n## Performance Analytics\n\n- **Uptime**: 99.99%\n- **Latency**: 45ms\n- **Throughput**: 1.2GB/s\n\n## Implementation Roadmap\n\n1. **Design System**\nInitial UI/UX tokens and architecture.\n2. **Component Build**\nDeveloping modular structured blocks.\n3. **Orchestration**\nConnecting the AI intent to the rendering layer.\n`;
      setMessages(prev => [...prev,
        { role: "user", content: text, timestamp: ts, sentAt: Date.now() },
        { role: "assistant", content: testContent, timestamp: ts }
      ]);
      setInput("");
      return;
    }

    const filesToSend = selFiles.length ? [...selFiles] : null;
    // Image previews are read in the background when attached; one sent
    // straight after pasting may not be ready yet, so it is read here. The
    // message needs it to show the picture and, after a reload, for Retry.
    const fileAttachments = selFiles.length ? await Promise.all(selFiles.map(async f => {
      const preview = filePreviews.find(fp => fp.name === f.name && fp.size === f.size)?.src
        || (f.type.startsWith("image/") ? await fileToDataUrl(f).catch(() => null) : null);
      // A small copy for the on-device chat cache, which drops big previews.
      const thumb = preview ? await makeThumbnail(preview) : null;
      // A document's text, so later turns (and Retry after a reload) still
      // have it: lib/documentHistory.js.
      const text = await documentText(f);
      // The file the user picked, when this one was made from it (a PDF's text).
      const source = sourceMeta(f);
      return { name: f.name, size: f.size, preview: source ? null : (preview || null), ...(thumb && thumb !== preview && !source ? { thumb } : {}), ...(text ? { text } : {}), ...(source ? { source } : {}) };
    })) : null;
    const userMsg = { role: "user", content: text, files: fileAttachments, timestamp: ts, sentAt: Date.now(), ...(draftPlugins.length ? { plugins: draftPlugins } : {}), ...(filePlugins.length ? { filePlugins } : {}), ...(groundedMode ? { grounded: true } : {}), ...(quizBrief ? { quizBrief } : {}) };
    rememberTurnFiles(userMsg, filesToSend);
    const hist = [...messages, userMsg];
    setMessages(hist); setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    if (filesToSend) clearFiles();

    triggerAI(hist, filesToSend);
  };

  const handleKeyDown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!isLoading) sendMessage(); } };

  // Also "Retry" (the same message sent again, for a new answer).
  const submitEdit = (idx, content = editInput) => {
    if (!String(content || "").trim()) return; stopSpeak();
    const ts   = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const currentMessages = messagesRef.current;
    // The edited message keeps the original's attachments (a picture, a file).
    const original = currentMessages[idx];
    if (!original || original.role !== "user") return;
    const edited = { role: "user", content, files: original?.files || null, timestamp: ts, sentAt: Date.now() };
    carryTurnFiles(original, edited);
    const hist = [...currentMessages.slice(0, idx), edited];
    // Replace the edited turn and all later answers, then regenerate into a
    // fresh assistant message immediately after the edited user message.
    messagesRef.current = hist;
    setMessages(hist);
    setEditIdx(null);
    setEditInput("");
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    triggerAI(hist, filesOfTurn(edited));
  };

  // ── AI message copy / share ──────────────────────────────────────────────────
  const copyAiMsg   = (i, content) => {
    navigator.clipboard.writeText(cleanForCopy(content));
    setCopiedAiIdx(i);
    setTimeout(() => setCopiedAiIdx(null), 2000);
  };
  const copyUserMsg = (i, content) => {
    navigator.clipboard.writeText(content);
    setCopiedUserIdx(i);
    setTimeout(() => setCopiedUserIdx(null), 2000);
  };

  const handleRegen = idx => {
    if (idx === 0) return;
    const hist = messages.slice(0, idx);
    // Send the question's attachments again, or the retried answer can't see them.
    setMessages(hist); triggerAI(hist, filesOfTurn(hist[hist.length - 1]));
    addToast("🔄 Regenerating response…", "info", 2000);
  };

  const handleFeedback = (idx, type) => {
    setMsgFeedback(prev => ({ ...prev, [idx]: type }));
    addToast(type === "up" ? "👍 Thanks for the feedback!" : "👎 Thanks! We'll improve.", "success", 2000);
  };

  // Manual "continue" — kept as fallback for edge cases
  const requestContinuation = (idx) => {
    const upto = messages.slice(0, idx + 1);
    const prompt = "Your previous answer was cut off. Continue exactly from where you stopped. Return only the remaining part with no repetition, and ensure all SQL/code blocks are complete.";
    const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const hist = [...upto, { role: "user", content: prompt, timestamp: ts }];
    setMessages(hist);
    triggerAI(hist);
  };

  const addRxn    = (i, r) => setReactions(p => ({ ...p, [i]: [...(p[i] || []).filter(x => x !== r), r] }));
  const removeRxn = (i, r) => setReactions(p => ({ ...p, [i]: (p[i] || []).filter(x => x !== r) }));

  const [profileData, setProfileData] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("vetroai_profile") || 'null');
      if (stored && typeof stored === 'object') return stored;
      return { name: "", avatar: "🧑" };
    }
    catch { return { name: "", avatar: "🧑" }; }
  });
  const charCount   = input.length;
  const tokenEst    = Math.ceil(charCount / 4);
  const isEmpty     = !input.trim() && !selFiles.length;
  const avatarEl    = <span>{profileData?.avatar || "🧑"}</span>;
  // On a festival day the empty chat wears that festival's look, and is back
  // to normal by itself afterwards (lib/festivals.js).
  const festival    = useFestival();
  const canBeFestive = Boolean(festival.festival) && messages.length === 0 && !isDeepSearch && !isIncognito;
  const isFestive   = canBeFestive && festival.on;

  // ── AUTH PAGE ──────────────────────────────────────────────────────────────────


  const getDynamicGreeting = () => {
    const hrs = new Date().getHours();
    if (hrs >= 21 || hrs < 5) return "Hello, night owl";
    if (hrs >= 5 && hrs < 12) return "Good morning";
    if (hrs >= 12 && hrs < 17) return "Good afternoon";
    return "Good evening";
  };

  const toggleDictation = () => {
    // Dictation and voice mode both want the microphone; running them together
    // makes the browser cut one of them off.
    if (voiceRef.current) {
      addToast("Close voice mode before dictating.", "info");
      return;
    }
    dictation.toggle();
  };

  // A clarifying ```choices question in the newest reply docks its options
  // above the input box until it is answered or closed.
  const renderChoicePanel = () => {
    const last = messages[messages.length - 1];
    if (isLoading || last?.role !== "assistant" || closedChoiceFor === last.content) return null;
    const data = findChoices(last.content);
    return data && <ChoicePanel key={last.content} data={data} onSend={(text) => sendMessage(null, text)} onClose={() => setClosedChoiceFor(last.content)} />;
  };

  // Shown when there's material to answer from: an attached document, or a
  // YouTube link in the box. Stays visible while on, so it can be turned off.
  const renderGroundedToggle = () => {
    const hasDoc = selFiles.some((f) => f.source || !String(f.type || "").startsWith("image/"));
    const hasVideo = YOUTUBE_REGEX.test(input);
    if (!groundedMode && !hasDoc && !hasVideo) return null;
    const what = hasVideo && !hasDoc ? "this video" : "my files";
    return (
      <div className="vc-grounded-row">
        <button
          type="button"
          className={`vc-grounded${groundedMode ? " is-on" : ""}`}
          aria-pressed={groundedMode}
          onClick={() => setGroundedMode((v) => !v)}
          title={groundedMode ? "Answers use only your material, with page or time citations. Tap to turn off." : "Answer only from your material, citing pages or video times"}
        >
          <BookOpen size={14} /> Only from {what}{groundedMode && <Check size={13} strokeWidth={2.6} />}
        </button>
      </div>
    );
  };

  const renderInputBox = () => {
    return (
      <>
        {usageNotice && (
          <div className="vc-usage-notice">
            <UsageLimitNotice limit={usageNotice} onOpenUsage={openUsageSettings} />
            <button type="button" className="vc-usage-notice-x" onClick={() => setUsageNotice(null)} aria-label="Dismiss"><X size={14} /></button>
          </div>
        )}
        {renderChoicePanel()}
        {quizSetupOpen && selFiles.length > 0 && !isLoading && (
          <QuizSetupPanel initialType={askedType(input) || "both"} onMake={(settings) => sendMessage(null, undefined, settings)} onClose={() => { quizSetupSkipRef.current = true; setQuizSetupOpen(false); }} />
        )}
        {lockModelPerChat && messages.length > 0 && (
          <div className="claude-banner">
            <span>This chat is locked to <strong>{currentMode.name}</strong>.</span>
            <button type="button" className="claude-banner-link" onClick={() => setMessages([])}>Start a new chat</button>
          </div>
        )}
        <form style={{ position: "relative" }} className={`claude-input-box vc-composer${isDragOver ? " drag-over" : ""}${isDictating ? " is-dictating" : ""}`} onSubmit={sendMessage} onPaste={handlePaste} onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave}>
        {isPdfLoading && (
          <p role="status" style={{ margin: "10px 14px 0", fontSize: 13, color: "var(--ink-2)" }}>Reading the document…</p>
        )}
        <input type="file" ref={fileInputRef} style={{ display: "none" }} onChange={handleFileChange} accept={FILE_ACCEPT} multiple />
        {selFiles.length > 0 && (
          <div className="multi-file-previews">
            {selFiles.map((f, idx) => {
              // A file sent in another form shows as the file the user picked,
              // once (a scanned PDF's page pictures are one PDF card).
              if (f.source && selFiles.findIndex(sf => sf.source === f.source) !== idx) return null;
              const shown = selFiles.filter((sf, i) => !sf.source || selFiles.findIndex(x => x.source === sf.source) === i);
              const preview = f.source ? null : filePreviews.find(fp => fp.name === f.name && fp.size === f.size);
              const openSelected = () => setViewer({
                items: shown.map(sf => (sf.source
                  ? { name: sf.source.name, size: sf.source.size, file: sf.source, src: null }
                  : { name: sf.name, size: sf.size, file: sf, src: filePreviews.find(fp => fp.name === sf.name && fp.size === sf.size)?.src || null })),
                index: shown.indexOf(f),
              });
              if (f.source) return <FileCard key={idx} name={f.source.name} size={f.source.size} pages={f.sourcePages} onRemove={() => removeFile(idx)} onOpen={openSelected} />;
              return preview ? (
                <div key={idx} className="file-prev">
                  <img src={preview.src} alt={f.name} onClick={openSelected} />
                  <button type="button" onClick={() => removeFile(idx)}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                  </button>
                </div>
              ) : (
                <FileCard key={idx} name={f.name} size={f.size} onRemove={() => removeFile(idx)} onOpen={openSelected} />
              );
            })}
          </div>
        )}
        {renderGroundedToggle()}
        {renderComposerPluginChips()}

        <textarea
          ref={textareaRef}
          className="claude-input-textarea"
          aria-autocomplete="list"
          aria-expanded={pluginMention.open}
          aria-controls={pluginMention.open ? "vc-composer-menu" : undefined}
          aria-activedescendant={pluginMention.open && composerMenuRows.length ? `vc-menu-row-${Math.min(pluginMention.index, composerMenuRows.length - 1)}` : undefined}
          rows="1"
          placeholder={
            dictation.phase === "transcribing" ? "Typing out what you said…" :
            isDictating  ? (t.listening || "Listening…") :
            isYtMode     ? "Paste a YouTube URL here (e.g. https://youtube.com/watch?v=...)…" :
            isDeepSearch ? "Ask a research question…" :
            isWebMode    ? "Search the web with AI — I fetch real page content…" :
            messages.length ? "Reply to VetroAI" : "Chat with VetroAI"
          }
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            updatePluginMention(e.target.value, e.target.selectionStart);
            e.target.style.height = 'auto';
            e.target.style.height = Math.min(e.target.scrollHeight, 150) + 'px';
          }}
          onBlur={() => {
            window.setTimeout(() => {
              setPluginMention((previous) => ({ ...previous, open: false, query: "", start: -1, index: 0 }));
            }, 120);
          }}
          onKeyDown={(e) => {
            if (handleComposerMenuKey(e)) return;
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              sendMessage(e);
            }
          }}
          disabled={isLoading}
        />
        {renderPluginMentionMenu()}

        {/* The toolbar, laid out like Claude's: + and the model on the left;
            the microphone and one round button on the right that starts
            voice mode, sends once there is something to send, and stops a
            reply while it is being written.
            While dictating it becomes the recording bar: discard, live
            waveform, time, done. */}
        {isDictating ? (
          <div className="vc-footer vc-dictation" role="status" aria-live="polite">
            <button type="button" className="vc-round vc-fill" onClick={dictation.cancel} title="Discard recording (Esc)" aria-label="Discard recording">
              <X size={18} strokeWidth={2} />
            </button>
            {dictation.phase === "transcribing" ? (
              <div className="vc-dictation-status"><span className="vc-spinner" aria-hidden="true" />Typing out what you said…</div>
            ) : dictation.usingBrowser ? (
              <div className="vc-dictation-status vc-dictation-live">
                <span className="vc-rec-dot" aria-hidden="true" />
                <span className="vc-dictation-interim">{dictation.interim || "Listening…"}</span>
              </div>
            ) : (
              <div className={`vc-wave${dictation.phase === "starting" ? " is-starting" : ""}`} ref={dictation.meterRef} aria-hidden="true">
                {Array.from({ length: WAVE_BARS }, (_, i) => <span key={i} />)}
              </div>
            )}
            <label className="vc-lang" title="The language you're speaking">
              <span aria-hidden="true">{SPEECH_LANGUAGES.find((l) => l.code === speechLang)?.short || "Auto"}</span>
              <select
                aria-label="The language you're speaking"
                value={speechLang}
                onChange={(e) => changeSpeechLang(e.target.value)}
                disabled={dictation.phase === "transcribing"}
              >
                {SPEECH_LANGUAGES.map((l) => <option key={l.code || "auto"} value={l.code}>{l.label}</option>)}
              </select>
            </label>
            <span className="vc-time" aria-label="Recording time">{formatElapsed(dictation.elapsed)}</span>
            <button
              type="button"
              className="vc-round vc-primary"
              onClick={dictation.finish}
              disabled={dictation.phase !== "recording"}
              title="Done — add what I said to the message"
              aria-label="Done — add what I said to the message"
            >
              {dictation.phase === "transcribing" || dictation.phase === "starting"
                ? <span className="vc-spinner" aria-hidden="true" />
                : <Check size={18} strokeWidth={2.5} />}
            </button>
          </div>
        ) : (
          <div className="vc-footer">
            <div className="vc-footer-left">
              <PlusMenu onAddFiles={() => fileInputRef.current?.click()} onCreateImage={startImageRequest} onCameraTranslate={() => setShowCameraTranslate(true)} onDoodle={() => setShowDoodle(true)} />
              <div className="vc-model-wrap">
                {showModelPicker && <WorkspacePopup
                  currentProvider={selectedProvider}
                  currentEffort={selectedEffort}
                  onSelectProvider={(p) => { setSelectedProvider(p); try { localStorage.setItem("vetroai_provider", p); } catch {} }}
                  onSelectEffort={setSelectedEffort}
                  onClose={() => setShowModelPicker(false)}
                />}
                <button type="button" className="mode-pill mode-pill-btn vc-model" data-model={selectedProvider} onClick={() => setShowModelPicker(p => !p)} title="Choose model and effort" aria-expanded={showModelPicker}>
                  <span className="mode-pill-name">{selectedProvider}</span>
                  <em className="mode-pill-effort">{EFFORT_LEVELS.find((item) => item.id === selectedEffort)?.name}</em>
                </button>
              </div>
            </div>

            <div className="vc-footer-right">
              <button type="button" className="vc-round vc-fill vc-mic" onClick={toggleDictation} title="Dictate" aria-label="Dictate — speak and I'll type it">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8.6" y="2.75" width="6.8" height="11.5" rx="3.4" /><path d="M5.25 11.25a6.75 6.75 0 0 0 13.5 0" /><path d="M12 18v3" /></svg>
              </button>

              {isLoading ? (
                <button type="button" className="vc-round vc-primary" onClick={stopGeneration} title="Stop generating" aria-label="Stop generating">
                  <Square size={13} fill="currentColor" strokeWidth={0} />
                </button>
              ) : (input.trim() || selFiles.length) ? (
                <button type="submit" className="vc-round vc-primary vc-send" title="Send message" aria-label="Send message">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>
                </button>
              ) : isVoiceOpen ? (
                <button type="button" className="vc-round vc-primary" onClick={closeVoice} title="Close voice mode" aria-label="Close voice mode">
                  <X size={18} strokeWidth={2.25} />
                </button>
              ) : (
                <button
                  type="button"
                  className="vc-round vc-primary vc-voice"
                  onClick={openVoice}
                  title={speechSupported || canListen() ? "Start Voice Mode" : "Voice mode needs microphone access"}
                  aria-label="Start voice mode"
                  aria-disabled={!speechSupported && !canListen()}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4.75 12h.01M8.4 9.75v4.5M12 5.5v13M15.6 9.75v4.5M19.25 12h.01" /></svg>
                </button>
              )}
            </div>
          </div>
        )}
      </form>
      </>
    );
  };

  // ── Perplexity-style layout helpers ──────────────────────────────────────────

  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [isAgenticMode, setIsAgenticMode] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  // An attachment opened full screen: { items: [{ name, size, src?, file? }], index }.
  const [viewer, setViewer] = useState(null);
  const [showPlugins, setShowPlugins] = useState(false);
  const [showComputer, setShowComputer] = useState(false);
  // A phone that scanned a computer's Dispatch QR code opens straight into
  // Computer → Dispatch (ComputerUI picks the pairing up from the tab).
  useEffect(() => {
    const pair = readPairLink(window.location.search);
    if (!pair) return;
    stashPair(pair);
    const params = new URLSearchParams(window.location.search);
    for (const k of [PAIR_PARAM, "acct", "as"]) params.delete(k);
    window.history.replaceState({}, "", window.location.pathname + (params.toString() ? `?${params}` : ""));
    setActiveNav("computer");
    setShowComputer(true);
  }, []);
  const [pluginState, setPluginState] = useState(loadPluginState);
  const [pluginMention, setPluginMention] = useState({ open: false, kind: "mention", query: "", start: -1, index: 0 });
  // Plugins picked from the "@" menu for the next message (chips in the box).
  const [composerPlugins, setComposerPlugins] = useState([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [activeNav, setActiveNav] = useState('chats');
  // A side-menu item stays highlighted only while its panel is open: closing
  // Artifacts (X, Escape or a tap outside) puts the highlight back on Chats.
  const navPanelOpen = {
    projects: showSpaces, artifacts: showArtifactsGallery, customize: showSysPrompt,
    plugins: showPlugins, code: showPlayground, design: showDesign, computer: showComputer,
  }[activeNav];
  useEffect(() => {
    if (navPanelOpen === false) setActiveNav("chats");
  }, [navPanelOpen]);
  // Set when Computer was opened from the header switch, so shrinking the
  // window to phone/tablet width can return to Chat. Computer opened from a
  // Dispatch pairing (a phone that scanned a QR code) is left alone.
  const computerFromSwitchRef = useRef(false);
  useEffect(() => {
    const mq = window.matchMedia(COMPUTER_HIDDEN_MQ);
    const onViewportChange = (e) => {
      if (!e.matches || !computerFromSwitchRef.current) return;
      computerFromSwitchRef.current = false;
      setShowComputer(false);
      setActiveNav("chats");
    };
    mq.addEventListener("change", onViewportChange);
    return () => mq.removeEventListener("change", onViewportChange);
  }, []);
  const [recentsSortOpen, setRecentsSortOpen] = useState(false);
  const [recentsSortMode, setRecentsSortMode] = useState('recent');
  const [openRecentMenuId, setOpenRecentMenuId] = useState(null);
  // Where the open "⋯" menu sits on screen. It floats (position: fixed) next to
  // its button instead of living inside the Recents list: inside the list it
  // made the list scroll to fit it, so the chat you clicked jumped away.
  const [recentMenuPos, setRecentMenuPos] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const messagesEndRef = useRef(null);

  const enabledPlugins = useMemo(
    () => PLUGIN_CATALOG.filter((plugin) => pluginState[plugin.id]?.installed && pluginState[plugin.id]?.enabled !== false),
    [pluginState]
  );



  // The "@" and "/" menu above the composer (components/chat/ComposerMenu).
  // "@…" searches the whole plugin catalog, installed first; "/…" at the
  // start of the box lists the commands of installed plugins.
  const composerMenuRows = useMemo(() => {
    if (!pluginMention.open) return [];
    if (pluginMention.kind === "slash") {
      return searchCommands(pluginMention.query, pluginState).map((row) => ({ type: "command", ...row }));
    }
    const { installed, available } = searchPlugins(pluginMention.query, pluginState, { limit: 6 });
    const notChipped = (plugin) => !composerPlugins.includes(plugin.id);
    return [
      ...installed.filter(notChipped).map((plugin) => ({ type: "plugin", plugin, installed: true, enabled: pluginState[plugin.id]?.enabled !== false })),
      ...available.filter(notChipped).map((plugin) => ({ type: "plugin", plugin, installed: false, enabled: false })),
    ];
  }, [pluginState, pluginMention.open, pluginMention.kind, pluginMention.query, composerPlugins]);

  const updatePluginMention = useCallback((value, cursorPosition) => {
    const beforeCursor = value.slice(0, cursorPosition ?? value.length);
    const slash = /^\/([a-z0-9-]*)$/i.exec(beforeCursor);
    if (slash) {
      setPluginMention((previous) => ({ open: true, kind: "slash", query: slash[1], start: 0, index: previous.open && previous.kind === "slash" && previous.query === slash[1] ? previous.index : 0 }));
      return;
    }
    const match = beforeCursor.match(/(^|\s)@([^@\n]*)$/);
    // A long run of words after "@" is a sentence, not a search.
    if (!match || match[2].trim().split(/\s+/).length > 5) {
      setPluginMention((previous) => (previous.open ? { ...previous, open: false } : previous));
      return;
    }
    const query = match[2].trimStart();
    setPluginMention((previous) => ({ open: true, kind: "mention", query, start: beforeCursor.length - match[2].length - 1, index: previous.open && previous.query === query ? previous.index : 0 }));
  }, []);

  const closeComposerMenu = useCallback(() => {
    setPluginMention((previous) => ({ ...previous, open: false, query: "", start: -1, index: 0 }));
  }, []);

  // Picking a plugin installs and turns it on if needed, takes the "@query"
  // out of the box and adds the plugin as a chip; picking a command puts
  // "/command " in the box, ready for its arguments.
  const pickComposerMenuRow = useCallback((row) => {
    if (!row) return;
    const box = textareaRef.current;
    const cursor = box?.selectionStart ?? input.length;
    const start = pluginMention.start >= 0 ? pluginMention.start : cursor;
    let next;
    let caret;
    if (row.type === "command") {
      next = `/${row.command.name} ${input.slice(cursor).trimStart()}`;
      caret = row.command.name.length + 2;
    } else {
      const { plugin } = row;
      const status = pluginState[plugin.id] || {};
      if (!status.installed || status.enabled === false) {
        setPluginState((previous) => {
          const updated = { ...previous, [plugin.id]: { ...(previous[plugin.id] || {}), installed: true, enabled: true } };
          savePluginState(updated);
          return updated;
        });
        addToast(status.installed ? `${plugin.name} turned on` : `${plugin.name} installed`, "success", 2200);
      }
      setComposerPlugins((previous) => (previous.includes(plugin.id) ? previous : [...previous, plugin.id]));
      const head = input.slice(0, start).replace(/\s+$/, "");
      const tail = input.slice(cursor).replace(/^\s+/, "");
      next = head && tail ? `${head} ${tail}` : head || tail;
      caret = head.length + (head && tail ? 1 : 0);
    }
    setInput(next);
    closeComposerMenu();
    setTimeout(() => {
      box?.focus();
      // Only if nothing was typed since: moving the caret after a fast
      // typist's first letter put the rest of the words in front of it.
      if (box && box.value === next) box.setSelectionRange(caret, caret);
    }, 0);
  }, [input, pluginMention.start, pluginState, addToast, closeComposerMenu]);

  // The composer's keys while the menu is open: ↑/↓ move, Enter/Tab pick,
  // Esc closes. Backspace at the very start of the box removes the last
  // plugin chip. True when the key was handled.
  const handleComposerMenuKey = useCallback((e) => {
    if (pluginMention.open) {
      const count = composerMenuRows.length;
      if (count && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setPluginMention((previous) => ({ ...previous, index: (Math.min(previous.index, count - 1) + step + count) % count }));
        return true;
      }
      if (count && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey))) {
        e.preventDefault();
        pickComposerMenuRow(composerMenuRows[Math.min(pluginMention.index, count - 1)]);
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeComposerMenu();
        return true;
      }
    }
    const box = e.currentTarget;
    if (e.key === "Backspace" && composerPlugins.length && box?.selectionStart === 0 && box?.selectionEnd === 0) {
      e.preventDefault();
      setComposerPlugins((previous) => previous.slice(0, -1));
      return true;
    }
    return false;
  }, [pluginMention.open, pluginMention.index, composerMenuRows, composerPlugins.length, pickComposerMenuRow, closeComposerMenu]);

  const renderPluginMentionMenu = () => pluginMention.open && (
    <ComposerMenu
      kind={pluginMention.kind}
      query={pluginMention.query}
      rows={composerMenuRows}
      activeIndex={Math.min(pluginMention.index, Math.max(0, composerMenuRows.length - 1))}
      onPick={pickComposerMenuRow}
      onHover={(index) => setPluginMention((previous) => ({ ...previous, index }))}
      onBrowse={() => { closeComposerMenu(); setActiveNav("plugins"); setShowPlugins(true); }}
    />
  );

  // The plugins picked for the next message, shown as chips in the box.
  const renderComposerPluginChips = () => composerPlugins.length > 0 && (
    <div className="vc-plugin-chips" aria-label="Plugins for this message">
      {composerPlugins.map((id) => {
        const plugin = getPlugin(id);
        if (!plugin) return null;
        return (
          <span key={id} className="vc-plugin-chip" style={{ "--plugin-color": plugin.color }}>
            <PluginIcon plugin={plugin} size={12} className="vc-plugin-chip-icon" />
            {plugin.name}
            <button type="button" aria-label={`Remove ${plugin.name}`} onClick={() => setComposerPlugins((previous) => previous.filter((x) => x !== id))}>
              <X size={12} />
            </button>
          </span>
        );
      })}
    </div>
  );

  // Plugin state is saved on the device (savePluginState) and, signed in,
  // to the account's preferences so other devices get it too.
  // Not the state this device started with: on a new device that is empty,
  // and saving it would wipe the account's copy before it loads.
  const initialPluginStateRef = useRef(pluginState);
  useEffect(() => {
    if (!userKey || pluginState === initialPluginStateRef.current) return;
    persistPref(userKey, "plugin_state", JSON.stringify(pluginState));
  }, [pluginState, userKey]);

  const updatePluginState = useCallback((pluginId, updater) => {
    setPluginState((previous) => {
      const next = { ...previous, [pluginId]: updater(previous[pluginId] || {}) };
      savePluginState(next);
      return next;
    });
  }, []);

  const installPlugin = useCallback((pluginId) => {
    updatePluginState(pluginId, () => ({ installed: true, enabled: true }));
    const plugin = PLUGIN_CATALOG.find((item) => item.id === pluginId);
    addToast(`${plugin?.name || "Plugin"} installed and enabled`, "success");
  }, [addToast, updatePluginState]);

  const togglePlugin = useCallback((pluginId) => {
    updatePluginState(pluginId, (status) => ({ ...status, installed: true, enabled: status.enabled === false }));
  }, [updatePluginState]);

  const uninstallPlugin = useCallback((pluginId) => {
    setPluginState((previous) => {
      const next = { ...previous };
      delete next[pluginId];
      savePluginState(next);
      return next;
    });
  }, []);

  const displaySessions = React.useMemo(() => {
    // No placeholder chats: the old sample rows ("how to reverse a linked
    // list" …) appeared once everything was deleted and could not be deleted,
    // so it looked as if deleting had left chats behind.
    if (sessions && sessions.length > 0) {
      const sorted = [...sessions].sort((a, b) => {
        const ta = parseInt(a.id, 10) || 0, tb = parseInt(b.id, 10) || 0;
        return recentsSortMode === 'oldest' ? ta - tb : tb - ta;
      });
      // Pinned chats always stay at the top and are never cut off by the 10-row limit.
      const pinned = sorted.filter(s => pinnedIds.includes(s.id));
      const rest = sorted.filter(s => !pinnedIds.includes(s.id));
      // Select mode lists every chat, so old ones can be found and removed.
      return [...pinned, ...(selectingChats ? rest : rest.slice(0, 10))].map(s => ({
        id: s.id,
        title: s.title || 'Untitled',
        pinned: pinnedIds.includes(s.id),
      }));
    }
    return [];
  }, [sessions, recentsSortMode, pinnedIds, selectingChats]);

  const goToChatsHome = () => {
    setShowBookmarks(false); setShowPlayground(false); setShowSysPrompt(false);
    setActiveNav('chats');
    newChat();
  };

  useEffect(() => {
    const handler = (e) => {
      if (e.target.closest('.claude-popover, [data-popover-trigger]')) return;
      setRecentsSortOpen(false);
      setOpenRecentMenuId(null);
      setShowAccountMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const renderHomeSearchBox = () => (
    <div className="w-full max-w-[800px] mx-auto px-4">
      <div className={`bg-white border border-solid border-gray-200/80 rounded-[24px] flex flex-col transition-all duration-300 ${isDragOver ? "ring-2 ring-teal-400 border-teal-300" : ""}`}
           onPaste={handlePaste} onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave}
           style={{
             backgroundColor: "#ffffff",
             position: "relative",
             border: isDragOver ? "1px solid #2dd4bf" : "1px solid #e5e7eb",
             borderRadius: "24px",
             padding: "20px 20px 14px 20px",
             boxShadow: isDragOver ? "0 0 0 3px rgba(45,212,191,0.15)" : "0 10px 40px rgba(20, 184, 166, 0.04), 0 2px 12px rgba(0, 0, 0, 0.01)"
           }}>
        {selFiles.length > 0 && (
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            {selFiles.map((f, idx) => {
              const preview = filePreviews.find(fp => fp.name === f.name && fp.size === f.size);
              return preview ? (
                <div key={idx} className="relative group">
                  <img src={preview.src} alt={f.name} className="h-14 rounded-lg border border-gray-200 object-cover" />
                  <button type="button" className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-white border border-gray-200 rounded-full flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 text-xs shadow-sm" onClick={() => removeFile(idx)}>×</button>
                </div>
              ) : (
                <div key={idx} className="bg-purple-50 text-purple-700 text-xs px-3 py-1.5 rounded-full flex items-center gap-2 font-medium border border-purple-100">
                  <span className="truncate max-w-[150px]">{f.name}</span>
                  <button type="button" className="hover:text-purple-900 font-bold" onClick={() => removeFile(idx)}>×</button>
                </div>
              );
            })}
          </div>
        )}
        {enabledPlugins.length > 0 && (
          <div className="plugin-active-row" aria-label="Enabled plugins">
            {enabledPlugins.slice(0, 4).map((plugin) => (
              <button
                type="button"
                key={plugin.id}
                className="plugin-active-chip"
                style={{ "--chip-color": plugin.color }}
                onClick={() => setShowPlugins(true)}
                title={`@${plugin.name} is enabled`}
              >
                <Puzzle size={11} /> {plugin.name}
              </button>
            ))}
            {enabledPlugins.length > 4 && (
              <button type="button" className="plugin-active-chip" onClick={() => setShowPlugins(true)}>+{enabledPlugins.length - 4}</button>
            )}
          </div>
        )}
        <textarea
          ref={textareaRef}
          rows="1"
          placeholder="Ask anything..."
          value={input}
          onChange={(e) => { setInput(e.target.value); updatePluginMention(e.target.value, e.target.selectionStart); e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px'; }}
          onKeyDown={(e) => {
            if (handleComposerMenuKey(e)) return;
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(e); }
          }}
          className="w-full bg-transparent border-none outline-none resize-none text-[16px] md:text-lg text-gray-800 placeholder-gray-400 py-1"
          style={{ minHeight: '40px' }}
        />
        {renderPluginMentionMenu()}
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button type="button" onClick={() => fileInputRef.current?.click()} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors flex-shrink-0" title="Attach file">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
            </button>
            <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept={FILE_ACCEPT} multiple />
            <button type="button" className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-solid border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-600 transition-colors flex-shrink-0">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              Search <span className="text-gray-400 text-[9px]">&#9660;</span>
            </button>
            <button type="button" onClick={() => setIsAgenticMode(v => !v)} className={"flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-solid text-xs font-semibold transition-all flex-shrink-0 " + (isAgenticMode ? "bg-purple-50 border-purple-200 text-purple-700 shadow-sm" : "bg-gray-50 border-gray-200 hover:bg-gray-100 text-gray-600")}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2" ry="2"/><line x1="8" y1="20" x2="16" y2="20"/><line x1="12" y1="16" x2="12" y2="20"/></svg>
              Computer
            </button>
            <button type="button" onClick={() => setShowPlugins(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-solid border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-600 transition-colors flex-shrink-0" title="Manage plugins">
              <Puzzle size={12} /> Plugins
              {enabledPlugins.length > 0 && <span className="plugin-toolbar-count">{enabledPlugins.length}</span>}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-solid border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-600 transition-colors flex-shrink-0">
              Model <span className="text-gray-400 text-[9px]">&#9660;</span>
            </button>
            <button type="button" onClick={toggleDictation} className={"p-2 rounded-full transition-colors flex-shrink-0 " + (isDictating ? "bg-red-100 text-red-500 animate-pulse" : "text-gray-400 hover:text-gray-600 hover:bg-gray-100")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>
            </button>
            <button type="submit" onClick={(e) => { e.preventDefault(); sendMessage(e); }} disabled={!input.trim() && !selFiles.length} className="w-9 h-9 bg-[#1a1a1a] hover:bg-black text-white rounded-full disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center justify-center flex-shrink-0 shadow-sm">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <rect x="4" y="14" width="3" height="6" rx="1.5" fill="currentColor" opacity="0.6"/>
                <rect x="10.5" y="8" width="3" height="12" rx="1.5" fill="currentColor"/>
                <rect x="17" y="4" width="3" height="16" rx="1.5" fill="currentColor" opacity="0.8"/>
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // Firebase restores a persisted session asynchronously. Rendering the
  // sign-in form before it answers makes returning users see a login flash and,
  // worse, start typing credentials they do not need.
  if (!user && !authReady) return (
    <div className="auth-page-v3" style={{ display: "grid", placeItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <div
          style={{
            width: 28, height: 28, borderRadius: "50%",
            border: "3px solid currentColor", borderTopColor: "transparent",
            opacity: 0.35, animation: "spin .8s linear infinite",
          }}
        />
        <span style={{ opacity: 0.6, fontSize: 14 }}>Restoring your session…</span>
      </div>
    </div>
  );

  // A shared chat can be read without signing in (read-only).
  if (!user && !sharedView) return (
    <div className="auth-page-v3">
      {/* Hero side: an interactive dawn horizon under the content */}
      <div className="auth-hero-side auth-hero-sunrise">
        <AuthDawn />
        <div className="ahs-layer ahs-top">
          <VetroLogo width={170} />
          <span className="ahs-ver">v2.3</span>
        </div>
        <div className="ahs-layer ahs-main">
          <h1 className="ahs-headline">Your AI study<br /><em>companion.</em></h1>
          <p className="ahs-sub">Smart answers, live web search, YouTube notes, image generation and a code playground — with memory that carries across chats.</p>
          <div className="ahs-pills">
            {[[<Zap size={15} />,"Instant answers"],[<Globe size={15} />,"Live web search"],[<Play size={15} />,"YouTube notes"],[<Terminal size={15} />,"Code playground"],[<Paintbrush size={15} />,"AI image gen"],[<Brain size={15} />,"Memory across chats"]].map(([ic,lb]) => (
              <span key={lb} className="ahs-pill">{ic}{lb}</span>
            ))}
          </div>
        </div>
        <div className="ahs-layer ahs-foot">
          <span>© 2026 VetroAI</span>
          <a href="https://vetroai-frontend.pages.dev/privacy" target="_blank" rel="noopener noreferrer">Privacy</a>
          <a href="https://vetroai-frontend.pages.dev/terms" target="_blank" rel="noopener noreferrer">Terms</a>
          <a href="mailto:support@vetroai.app">Help</a>
          <span className="ahs-hint">Move across the light · click for a ripple</span>
        </div>
      </div>

      {/* Form side */}
      <div className="auth-form-side auth-form-pro">
        <div className="auth-form-card">
          {pendingVerify !== null ? (
            <div className="auth-verify">
              <div className="auth-verify-icon" aria-hidden="true"><MailCheck size={28} strokeWidth={1.8} /></div>
              <h2 className="auth-verify-title">Check your email</h2>
              <p className="auth-verify-sub">We sent a verification link to</p>
              <div className="auth-verify-email">{pendingVerify || "your email"}</div>
              <p className="auth-verify-hint">Open the link in that email to verify your account, then come back here to continue.</p>
              {authNotice && <div className="auth-notice auth-notice-ok">{authNotice}</div>}
              {authError && <div className="auth-notice auth-notice-err">{authError}</div>}
              <button className="auth-submit-btn" type="button" onClick={handleCheckVerified} disabled={authLoading}>
                {authLoading ? <><div className="auth-spin" />Checking…</> : "I've verified my email"}
              </button>
              <p className="auth-verify-resend">
                Didn't get it? Check your spam folder, or{" "}
                {resendIn > 0
                  ? <span className="auth-verify-wait">resend in {resendIn}s</span>
                  : <button type="button" onClick={handleResendVerification} disabled={authLoading}>resend the link</button>}
              </p>
              <button type="button" className="auth-verify-back" onClick={handleUseAnotherAccount} disabled={authLoading}>
                <ArrowLeft size={15} /> Use a different email
              </button>
            </div>
          ) : (<>
          <div className="auth-form-header">
            <div className="afp-brand"><VetroLogo width={128} /></div>
            <h2 className="auth-form-title">{authMode === "login" ? "Welcome back" : "Create your account"}</h2>
            <p className="auth-form-sub">{authMode === "login" ? "Sign in to pick up right where you left off." : "Free forever. Set up in under a minute."}</p>
          </div>

          <div className="afp-tabs" role="tablist" data-mode={authMode}>
            <span className="afp-tab-pill" aria-hidden="true" />
            {[["login", "Sign in"], ["signup", "Create account"]].map(([mode, label]) => (
              <button key={mode} type="button" role="tab" aria-selected={authMode === mode}
                className={`afp-tab${authMode === mode ? " on" : ""}`}
                onClick={() => { if (authMode !== mode) { setAuthMode(mode); setAuthError(""); setAuthNotice(""); } }}>
                {label}
              </button>
            ))}
          </div>

          {/* Google Sign In */}
          {GOOGLE_SIGNIN_ENABLED ? (
            <>
              <div className="afp-google">
                <GoogleLoginButton
                  onLogin={handleGoogleLogin}
                  onError={(message) => setAuthError(message)}
                  theme="light"
                  disabled={authLoading}
                />
              </div>
              <div className="auth-divider-row"><span /><em>or with email</em><span /></div>
            </>
          ) : null}

          <form onSubmit={handleAuthSubmit} className="afp-form">
            {authMode === "signup" && (
              <label className="afp-field">
                <span className="afp-label">Full name</span>
                <span className="afp-control">
                  <User size={16} className="afp-icon" />
                  <input className="auth-input" type="text" placeholder="Your name" autoComplete="name" value={authName} onChange={e => setAuthName(e.target.value)} required autoFocus />
                </span>
              </label>
            )}
            <label className="afp-field">
              <span className="afp-label">Email</span>
              <span className="afp-control">
                <Mail size={16} className="afp-icon" />
                <input className="auth-input" type="email" placeholder="you@example.com" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required autoFocus={authMode === "login"} />
              </span>
            </label>
            <label className="afp-field">
              <span className="afp-label-row">
                <span className="afp-label">Password</span>
                {authMode === "login" && (
                  <button type="button" className="auth-forgot-link" onClick={handleForgotPassword} disabled={authLoading}>Forgot password?</button>
                )}
              </span>
              <span className="afp-control">
                <Lock size={16} className="afp-icon" />
                <input className="auth-input" type={showPass ? "text" : "password"} placeholder={authMode === "signup" ? "At least 8 characters" : "Your password"} autoComplete={authMode === "signup" ? "new-password" : "current-password"} value={authPassword} onChange={e => setAuthPassword(e.target.value)} required minLength={authMode === "signup" ? 8 : 1} />
                <button type="button" className="afp-eye" onClick={() => setShowPass(v => !v)} aria-label={showPass ? "Hide password" : "Show password"}>
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>
            {authMode === "login" && (
              <label className="afp-check">
                <input type="checkbox" checked={keepSignedIn} onChange={e => setKeepSignedIn(e.target.checked)} />
                <span className="afp-box" aria-hidden="true" />
                Keep me signed in
              </label>
            )}
            {authNotice && <div className="auth-notice auth-notice-ok">{authNotice}</div>}
            {authError && (
              <div className={`auth-notice ${authError.includes("created") ? "auth-notice-ok" : "auth-notice-err"}`}>{authError}</div>
            )}
            <button className="auth-submit-btn" type="submit" disabled={authLoading}>
              {authLoading ? <><div className="auth-spin" />Please wait…</> : <>{authMode === "login" ? "Sign in" : "Create account"}<ArrowRight size={16} /></>}
            </button>
          </form>

          <p className="afp-legal">By continuing you agree to VetroAI’s <a href="https://vetroai-frontend.pages.dev/terms" target="_blank" rel="noopener noreferrer">Terms</a> and <a href="https://vetroai-frontend.pages.dev/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</p>
          </>)}
        </div>
      </div>
    </div>
  );

  // ── MAIN UI ────────────────────────────────────────────────────────────────────
  return (
    <div className={`vetro-app-shell flex w-screen overflow-hidden font-sans${activeArtifact ? " artifact-workspace-open" : ""}`} style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <Toast toasts={toasts} />
      {showGlobalSearch && (
        <Suspense fallback={<ScreenLoader />}>
          <GlobalSearch
            sessions={sessions}
            spaces={spaces}
            artifacts={namedArtifacts}
            onOpenChat={(id) => { loadSession(id); setActiveNav("chats"); setSidebarMobileOpen(false); }}
            onOpenSpace={(id) => { handleSwitchSpace(id); setSidebarMobileOpen(false); }}
            onOpenArtifact={(artifact) => setActiveArtifact(artifact)}
            onClose={() => setShowGlobalSearch(false)}
          />
        </Suspense>
      )}
      {viewer && <Suspense fallback={null}><AttachmentViewer items={viewer.items} index={viewer.index} onClose={() => setViewer(null)} /></Suspense>}
      {/* Above full-screen products too (Computer offers Pro from inside). */}
      {showUpgrade && <div style={{ position: "relative", zIndex: 200 }}><Suspense fallback={<ScreenLoader />}><UpgradeModal onClose={() => setShowUpgrade(false)} currentPlan={userInfo?.plan || "free"} /></Suspense></div>}
      {showPlugins && (
        <Suspense fallback={<ScreenLoader />}>
          <PluginHub
            pluginState={pluginState}
            onInstall={installPlugin}
            onToggle={togglePlugin}
            onUninstall={uninstallPlugin}
            apiBase={API}
            onClose={() => { setShowPlugins(false); if (activeNav === "plugins") setActiveNav("chats"); }}
          />
        </Suspense>
      )}
{showProfile && (
        <ProfileModal
          initialTab={profileTab}
          api={API}
          onClose={() => { setShowProfile(false); setProfileTab("profile"); }}
          t={t}
          langCode={langCode}
          setLangCode={setLangCode}
          theme={theme}
          setTheme={setTheme}
          userInfo={userInfo}
          onProfileSaved={setProfileData}
          sessionCount={sessions.length}
          memoryCount={memories.length}
          onClearAllSessions={deleteAllSessions}
          onExportData={exportAllData}
          onLogout={() => { logout(); setShowProfile(false); }}
        />
      )}
      {showBookmarks && <BookmarksPanel bookmarks={bookmarks} onSelect={(bm) => { navigator.clipboard?.writeText(bm.content).then(() => addToast("Bookmark copied", "success", 1500), swallowError); }} onRemove={removeBookmark} onClose={() => setShowBookmarks(false)} t={t} />}
      {showPlayground && <CodePlayground onClose={() => setShowPlayground(false)} />}
      {showSysPrompt && (
        <SysPromptModal
          onClose={() => setShowSysPrompt(false)}
          t={t}
          value={systemPrompt}
          setValue={setSystemPrompt}
          memories={memories}
          onAddMemory={addMemory}
          onDeleteMemory={deleteMemory}
          onClearMemories={clearMemories}
        />
      )}
      {confirmDelete && <ConfirmDialog message={confirmDelete.message} onConfirm={confirmDeleteSession} onCancel={() => setConfirmDelete(null)} />}
      {showSpaces && (
        <SpacesPanel
          spaces={spaces}
          currentSpaceId={currentSpaceId}
          onOpenSpace={(id) => { handleSwitchSpace(id); setShowSpaces(false); }}
          onNewSpace={() => { setEditingSpace(null); setShowSpaceModal(true); }}
          onEditSpace={(sp) => { setEditingSpace(sp); setShowSpaceModal(true); }}
          onDeleteSpace={deleteSpaceById}
          onClose={() => setShowSpaces(false)}
        />
      )}
      {showSpaceModal && (
        <SpaceModal
          space={editingSpace}
          onSave={saveSpace}
          onDelete={deleteSpaceById}
          onClose={() => { setShowSpaceModal(false); setEditingSpace(null); }}
        />
      )}
      {showArtifactsGallery && (
        <ArtifactsGallery
          artifacts={artifacts}
          onOpen={(a) => { setActiveArtifact(a); setShowArtifactsGallery(false); }}
          onClose={() => setShowArtifactsGallery(false)}
        />
      )}
      {activeArtifact && <ArtifactsPanel artifact={activeArtifact} artifacts={artifacts} onSelect={setActiveArtifact} onUpdate={updateArtifact} onDelete={deleteArtifact} onClose={() => setActiveArtifact(null)} />}
      {showDesign && <DesignCanvas onClose={() => setShowDesign(false)} />}

      {/* LEFT SIDEBAR */}
      {sidebarMobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={() => setSidebarMobileOpen(false)} />
      )}
      <nav className={`claude-sidebar flex-shrink-0 h-full z-50 transition-all duration-200 overflow-hidden fixed md:relative inset-y-0 left-0 ${sidebarMobileOpen ? "flex w-[240px]" : "hidden"} md:flex ${sidebarCollapsed ? "md:w-0" : "md:w-[240px]"}`} style={{ backgroundColor: "var(--bg-sidebar)", borderRight: "1px solid rgba(28,25,23,0.04)" }}>
      <div className="flex flex-col h-full" style={{ width: 240, minWidth: 240, padding: "0 8px" }} onClick={(e) => { if (e.target.closest('button') && !e.target.closest('[data-popover-trigger]') && !e.target.closest('.claude-popover')) setSidebarMobileOpen(false); }}>
        {/* Logo + icons row */}
        <div className="px-2 pt-3 pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center cursor-pointer min-w-0 vetro-brand-link" onClick={goToChatsHome}>
            <VetroLogo width={130} />
          </div>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            <button onClick={() => setShowGlobalSearch(true)} title="Search chats" className="claude-sb-icon-btn flex items-center justify-center rounded-md" style={{ width: 30, height: 30, color: 'var(--ink-3)' }}>
              <Search size={15} />
            </button>
            <button onClick={() => { setSidebarCollapsed(true); setSidebarMobileOpen(false); }} title="Close sidebar" className="claude-sb-icon-btn flex items-center justify-center rounded-md" style={{ width: 30, height: 30, color: 'var(--ink-3)' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
            </button>
          </div>
        </div>

        {/* New chat */}
        <div className="px-1 pb-1">
          <button onClick={goToChatsHome} className="claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-[13.5px] font-semibold rounded-lg transition-colors">
            <span className="flex items-center justify-center rounded-full flex-shrink-0" style={{ width: 24, height: 24, background: "var(--bg-active)" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </span>
            New chat
          </button>
        </div>

        {/* Nav, Products and Recents scroll together. Recents used to be the only
            shrinkable block, so on a laptop-height window the fixed rows above it
            squeezed chat history down to nothing. */}
        <div className="claude-sb-recents-scroll flex-1 min-h-0 overflow-y-auto flex flex-col" onScroll={() => { if (openRecentMenuId) setOpenRecentMenuId(null); }}>
        {/* Main nav */}
        <div className="px-1 flex flex-col gap-0.5">
          <button onClick={() => { setActiveNav('chats'); setShowBookmarks(false); setShowPlayground(false); setShowSysPrompt(false); setShowSpaces(false); setShowArtifactsGallery(false); setShowDesign(false); setShowComputer(false); }} className={`claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'chats' && !currentSessionId ? 'active' : ''}`}>
            <MessageSquare size={17} /> Chats
          </button>
          <button onClick={() => { setActiveNav('projects'); setShowSpaces(true); }} className={`claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'projects' ? 'active' : ''}`}>
            <FolderClosed size={17} /> Projects
          </button>
          <button onClick={() => { setActiveNav('artifacts'); setShowArtifactsGallery(true); }} className={`claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'artifacts' ? 'active' : ''}`}>
            <LayoutGrid size={17} /> Artifacts
          </button>
          <button onClick={() => { setActiveNav('customize'); setShowSysPrompt(true); }} className={`claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'customize' ? 'active' : ''}`}>
            <SlidersHorizontal size={17} /> Customize
          </button>
          <button onClick={() => { setActiveNav('plugins'); setShowPlugins(true); }} className={`claude-sb-item flex items-center justify-between gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'plugins' ? 'active' : ''}`}>
            <span className="flex items-center gap-3"><Puzzle size={17} /> Plugins</span>
            {installedCount(pluginState) > 0 && <span className="plugin-toolbar-count" aria-label={`${installedCount(pluginState)} installed`}>{installedCount(pluginState)}</span>}
          </button>
        </div>

        {/* Products section */}
        <div className="px-1 flex flex-col gap-0.5" style={{ marginTop: 12 }}>
          <p className="claude-sb-group-label text-[11.5px] font-medium px-3 py-1" style={{ color: 'var(--ink-4)' }}>Products</p>
          {/* Code and Design are for a computer, Camera translate for a phone (styles/polish.css). */}
          <button onClick={() => { setActiveNav('code'); setShowPlayground(true); }} className={`claude-sb-item sb-product-desktop flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'code' ? 'active' : ''}`}>
            <Code size={17} /> Code
          </button>
          <button onClick={() => { setSidebarMobileOpen(false); setShowFlashcards(true); }} className="claude-sb-item flex items-center justify-between gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors">
            <span className="flex items-center gap-3"><Layers size={17} /> Flashcards</span>
            {flashcardsDue > 0 && <span className="plugin-toolbar-count" title={`${flashcardsDue} to review`}>{flashcardsDue}</span>}
          </button>
          <button onClick={() => { setSidebarMobileOpen(false); setShowStudy(true); }} className="claude-sb-item flex items-center justify-between gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors">
            <span className="flex items-center gap-3"><GraduationCap size={17} /> Study</span>
            {studyTasksToday > 0 && <span className="plugin-toolbar-count" title={`${studyTasksToday} study task${studyTasksToday === 1 ? "" : "s"} today`}>{studyTasksToday}</span>}
          </button>
          <button onClick={() => { setSidebarMobileOpen(false); setShowCameraTranslate(true); }} className="claude-sb-item sb-product-mobile flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors">
            <ScanText size={17} /> Camera translate
          </button>
          <button onClick={() => { setSidebarMobileOpen(false); setOverviewFor({}); }} className="claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors">
            <AudioLines size={17} /> Audio overview
          </button>
          <button onClick={() => { setSidebarMobileOpen(false); setShowDoodle(true); }} className="claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors">
            <Paintbrush size={17} /> Doodle to picture
          </button>
          <button onClick={() => { setActiveNav('design'); setShowDesign(true); }} className={`claude-sb-item sb-product-desktop flex items-center gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'design' ? 'active' : ''}`}>
            <Palette size={17} /> Design
          </button>
          {/* Chess Arena is its own page (chess.html): it is served cross-origin
              isolated so Stockfish can use several threads, and that isolation
              would cut off the sign-in popups the rest of the app needs. */}
          <button onClick={() => { window.location.assign("/chess"); }} className={`claude-sb-item flex items-center justify-between gap-3 w-full px-3 py-2 text-[13.5px] rounded-lg transition-colors ${activeNav === 'chess' ? 'active' : ''}`}>
            <span className="flex items-center gap-3"><Swords size={17} /> Chess Arena</span>
            <FlaskConical size={13} style={{ color: "var(--ink-4)" }} />
          </button>
        </div>

        {/* Recents section */}
        <div className="px-1 flex flex-col" style={{ marginTop: 12, gap: 2 }}>
          {displaySessions.length > 0 && (
            <div className="flex items-center justify-between px-3 py-1 mb-0.5 relative">
              <p className="claude-sb-group-label text-[11.5px] font-medium" style={{ color: 'var(--ink-4)' }}>Recents</p>
              <span className="flex items-center gap-1">
                <button onClick={() => { setSelectingChats(v => !v); setSelectedChatIds([]); setOpenRecentMenuId(null); }} className={`claude-sb-select-btn${selectingChats ? " on" : ""}`} title={selectingChats ? "Done selecting" : "Select chats to delete"}>
                  {selectingChats ? "Done" : "Select"}
                </button>
                <button onClick={() => setRecentsSortOpen(o => !o)} title="Sort recents" data-popover-trigger className="claude-sb-icon-btn flex items-center justify-center rounded-md" style={{ width: 22, height: 22, color: "var(--ink-4)" }}>
                  <SlidersHorizontal size={14} />
                </button>
              </span>
              {recentsSortOpen && (
                <div className="claude-popover" style={{ position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 30 }}>
                  <button onClick={() => { setRecentsSortMode('recent'); setRecentsSortOpen(false); }} className={`claude-popover-item ${recentsSortMode === 'recent' ? 'active' : ''}`}>Most recent</button>
                  <button onClick={() => { setRecentsSortMode('oldest'); setRecentsSortOpen(false); }} className={`claude-popover-item ${recentsSortMode === 'oldest' ? 'active' : ''}`}>Oldest</button>
                </div>
              )}
            </div>
          )}
          {selectingChats && displaySessions.length > 0 && (
            <div className="claude-sb-selectbar">
              <label className="claude-sb-selectall">
                <input type="checkbox"
                  checked={selectedChatIds.length === displaySessions.length}
                  ref={(el) => { if (el) el.indeterminate = selectedChatIds.length > 0 && selectedChatIds.length < displaySessions.length; }}
                  onChange={(e) => setSelectedChatIds(e.target.checked ? displaySessions.map(x => x.id) : [])} />
                <span>{selectedChatIds.length ? `${selectedChatIds.length} selected` : "Select all"}</span>
              </label>
              <button className="claude-sb-delete-selected" disabled={!selectedChatIds.length} onClick={() => deleteSessions(selectedChatIds)}>
                <Trash2 size={13} /> Delete
              </button>
            </div>
          )}
          {displaySessions.length === 0 && (
            <p className="claude-sb-empty">No chats yet</p>
          )}
          {displaySessions.map((session) => {
            const isActive = activeNav === 'chats' && currentSessionId === session.id;
            if (selectingChats) {
              const checked = selectedChatIds.includes(session.id);
              return (
                <label key={session.id} className={`claude-sb-recent-row claude-sb-select-row${checked ? " checked" : ""}`}>
                  <input type="checkbox" checked={checked}
                    onChange={() => setSelectedChatIds(prev => (prev.includes(session.id) ? prev.filter(x => x !== session.id) : [...prev, session.id]))} />
                  <span className="truncate">{session.pinned && <span aria-hidden="true" style={{ marginRight: 5 }}>📌</span>}{session.title}</span>
                </label>
              );
            }
            const isRenaming = renamingId === session.id;
            return (
              <div key={session.id} className="claude-sb-recent-row group relative">
                {isRenaming ? (
                  <input
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { renameSession(session.id, renameValue.trim() || session.title); setRenamingId(null); }
                      if (e.key === 'Escape') setRenamingId(null);
                    }}
                    onBlur={() => setRenamingId(null)}
                    className="claude-sb-recent-input text-left px-3 py-2 text-[13px] rounded-md w-full"
                  />
                ) : (
                  <button onClick={() => { loadSession(session.id); setActiveNav('chats'); }} className={`claude-sb-recent text-left px-3 py-[9px] text-[13px] rounded-md truncate transition-colors w-full pr-8 ${isActive ? 'active' : ''}`}>
                    {session.pinned && <span aria-hidden="true" style={{ marginRight: 5 }}>📌</span>}{session.title}
                  </button>
                )}
                {!isRenaming && (
                  <button onClick={(e) => {
                    e.stopPropagation();
                    if (openRecentMenuId === session.id) { setOpenRecentMenuId(null); return; }
                    const r = e.currentTarget.getBoundingClientRect();
                    const MENU_H = 120;
                    const openUp = r.bottom + 4 + MENU_H > window.innerHeight;
                    setRecentMenuPos({ left: r.right, ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
                    setOpenRecentMenuId(session.id);
                  }} title="More" data-popover-trigger className={`claude-sb-recent-more ${openRecentMenuId === session.id ? "opacity-100" : "opacity-0"} group-hover:opacity-100 flex items-center justify-center rounded-md`}>
                    <MoreHorizontal size={14} />
                  </button>
                )}
                {openRecentMenuId === session.id && recentMenuPos && createPortal(
                  <div className="claude-popover" style={{ position: "fixed", left: recentMenuPos.left, top: recentMenuPos.top, bottom: recentMenuPos.bottom, transform: "translateX(-100%)", zIndex: 60 }}>
                    <button onClick={(e) => { togglePin(e, session.id); setOpenRecentMenuId(null); }} className="claude-popover-item">
                      <Star size={13} /> {session.pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button onClick={() => { setRenamingId(session.id); setRenameValue(session.title); setOpenRecentMenuId(null); }} className="claude-popover-item">
                      <Pencil size={13} /> Rename
                    </button>
                    <button onClick={() => { deleteSession(session.id); setOpenRecentMenuId(null); }} className="claude-popover-item danger">
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>,
                  document.body
                )}
              </div>
            );
          })}
        </div>
        </div>
        <div className="claude-sb-footer p-3 flex flex-col gap-0.5 relative">
          {userInfo?.plan !== "pro" && (
            <button onClick={() => setShowUpgrade(true)} className="claude-sb-item flex items-center gap-3 w-full px-3 py-2 text-sm font-semibold rounded-lg transition-colors">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg> Upgrade plan
            </button>
          )}
          <div onClick={() => setShowAccountMenu(o => !o)} data-popover-trigger className="claude-sb-item flex items-center gap-2 w-full px-3 py-2 text-sm font-semibold rounded-lg transition-colors mt-1 cursor-pointer">
            <UserAvatar user={userInfo} size={36} rounded={8} className="flex-shrink-0" />
            <span className="flex flex-col items-start flex-1 min-w-0 leading-tight">
              <span className="truncate w-full text-left">{userInfo?.name || "User"}</span>
              <span className="truncate w-full text-left text-[11px] font-normal" style={{ color: "var(--ink-4)" }}>
                {userInfo?.plan === "team" ? "Team plan" : userInfo?.plan === "pro" ? "Pro plan" : "Free plan"}
                {typeof userInfo?.credits === "number" && (
                  <span className={`sb-credit-pill${userInfo.credits <= 5 ? " low" : ""}`}>{userInfo.credits} credits</span>
                )}
              </span>
            </span>
            <button onClick={(e) => { e.stopPropagation(); addToast("Coming soon", "info", 1500); }} title="Get the app" className="claude-footer-icon-btn" style={{ color: "var(--ink-4)" }}>
              <Download size={15} />
            </button>
            {showAccountMenu ? <ChevronUp size={16} style={{ color: "var(--ink-4)" }} className="flex-shrink-0" /> : <ChevronDown size={16} style={{ color: "var(--ink-4)" }} className="flex-shrink-0" />}
          </div>
          {showAccountMenu && (
            <div className="claude-popover" style={{ position: "absolute", bottom: "calc(100% - 4px)", left: 8, right: 8, zIndex: 30 }}>
              <button onClick={() => { setShowProfile(true); setShowAccountMenu(false); }} className="claude-popover-item"><Settings size={14} /> Settings</button>
              <button onClick={() => { addToast("Coming soon", "info", 1500); setShowAccountMenu(false); }} className="claude-popover-item"><HelpCircle size={14} /> Help</button>
              <button onClick={() => { logout(); setShowAccountMenu(false); }} className="claude-popover-item danger"><LogOut size={14} /> Log out</button>
            </div>
          )}
        </div>
      </div>
      </nav>

      {/* MAIN CONTENT */}
      <main className={`flex-1 flex flex-col relative h-full w-full overflow-hidden${isFestive ? " is-festive" : ""}`} style={{ backgroundColor: "var(--bg)" }}
        data-festival={isFestive ? festival.festival.id : undefined} data-tone={isFestive ? festival.festival.tone : undefined}>
        {isFestive && <FestivalScene key={festival.festival.id} festival={festival.festival} />}
        {showComputer && (
          <div className="fixed inset-0 z-[120] flex" style={{ background: "var(--bg)" }}>
            {/* While Computer loads, its top bar is already there, so the switch doesn't jump. */}
            <Suspense fallback={<header className="chat-header" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 60, borderBottom: 0 }}><div className="ch-left"><span style={{ width: 34, height: 30 }} /></div><div className="ch-center"><ModeSwitch mode="computer" /></div></header>}>
              <ComputerUI onClose={() => { setShowComputer(false); setActiveNav("chats"); }} onUpgrade={() => setShowUpgrade(true)} memories={isMemoryEnabled() ? toPromptList(memories) : []} />
            </Suspense>
          </div>
        )}

        <header className="chat-header">
          <div className="ch-left" style={{ position: "relative" }}>
            <button type="button" onClick={() => setSidebarMobileOpen(true)} title="Open menu" aria-label="Open menu" className="claude-sb-item claude-sb-icon-btn flex md:hidden items-center justify-center rounded-md" style={{ marginRight: 4, width: 30, height: 30 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            </button>
            {sidebarCollapsed && (
              <button type="button" onClick={() => setSidebarCollapsed(false)} title="Open sidebar" className="claude-sb-item claude-sb-icon-btn hidden md:flex items-center justify-center rounded-md" style={{ marginRight: 4 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
              </button>
            )}
            {currentSpaceId && (() => {
              const sp = spaces.find(s => s.id === currentSpaceId);
              if (!sp) return null;
              const Icon = (SPACE_ICONS.find(i => i.id === sp.icon) || SPACE_ICONS[0]).icon;
              return (
                <div className="active-space-pill" style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 20, background: `${sp.color || SPACE_COLORS[0]}1a`, color: sp.color || SPACE_COLORS[0], fontSize: 12.5, fontWeight: 600 }}>
                  <Icon size={13} />
                  <span>{sp.name}</span>
                  <button onClick={() => handleSwitchSpace(null)} title="Exit project" style={{ background: "none", border: "none", color: "inherit", display: "flex", alignItems: "center", cursor: "pointer", opacity: 0.7, padding: 0 }}>
                    <X size={12} />
                  </button>
                </div>
              );
            })()}
          </div>
          {/* Chat and Computer, side by side in the middle of the top bar — the way Perplexity puts Search and Computer.
              Computer is desktop-only: below COMPUTER_MIN_WIDTH the switch is replaced by the standalone Chat pill (ModeSwitch)
              and this guard keeps Computer unreachable. */}
          <div className="ch-center">
            <ModeSwitch
              mode="chat"
              onComputer={() => {
                if (window.matchMedia(COMPUTER_HIDDEN_MQ).matches) return;
                computerFromSwitchRef.current = true;
                setActiveNav('computer');
                setShowComputer(true);
              }}
            />
          </div>
          <div className="ch-right">
            {/* No inline color on the inactive state — these four used to force
                var(--ink-4) here, and an inline style always wins over a class,
                which is enough on its own to make an icon read as much fainter
                than the rest of the toolbar next to it. Leaving color unset
                lets the normal .claude-sb-item cascade apply, in whichever
                theme/palette is live. */}
            <button type="button" className="claude-sb-item claude-sb-icon-btn flex items-center justify-center rounded-md" onClick={() => setShowJobs(true)} title="Jobs">
              <Briefcase size={18} />
            </button>
            {canBeFestive && <FestivalButton festival={festival.festival} on={festival.on} onToggle={festival.toggle} />}
            <button type="button" className="claude-sb-item claude-sb-icon-btn flex items-center justify-center rounded-md" onClick={() => setShowNews(true)} title="News">
              <Newspaper size={18} />
            </button>
            <button type="button" className="claude-sb-item claude-sb-icon-btn flex items-center justify-center rounded-md ch-incognito" onClick={() => { setMessages([]); setCurrentSessionId(null); setIsIncognito(true); addToast("Incognito mode — this chat won't be saved.", "info", 2500); }} title="Incognito chat" style={isIncognito ? { color: "var(--accent)" } : undefined}>
              <Ghost size={18} />
            </button>
            {messages.length > 0 && !sharedView && (
              <button type="button" className="share-btn" onClick={() => setShowShare(true)} title="Share chat">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                <span>Share</span>
              </button>
            )}
          </div>
        </header>
        {showShare && <ShareModal onClose={() => setShowShare(false)} t={t} messages={messages} />}
        {showNews && (
          <NewsPanel
            onClose={() => setShowNews(false)}
            userKey={userKey}
            onAskAI={(prompt) => { setShowNews(false); sendMessage(null, prompt); }}
          />
        )}
        {showJobs && <Suspense fallback={<ScreenLoader />}><JobSearchPanel onClose={() => setShowJobs(false)} /></Suspense>}
        {showDoodle && (
          <Suspense fallback={<ScreenLoader />}>
            <DoodlePad
              onClose={() => setShowDoodle(false)}
              onSubmit={(doodle) => { setShowDoodle(false); runDoodleJob(doodle); }}
            />
          </Suspense>
        )}
        {showCameraTranslate && (
          <Suspense fallback={<ScreenLoader />}>
            <CameraTranslate
              apiBase={API}
              onClose={() => setShowCameraTranslate(false)}
              onAsk={(prompt) => { setShowCameraTranslate(false); sendMessage(null, prompt); }}
            />
          </Suspense>
        )}
        {overviewFor && (
          <Suspense fallback={<ScreenLoader />}>
            <AudioOverview
              apiBase={API}
              initial={overviewFor.text ? overviewFor : null}
              timeZone={userTimeZone()}
              readFile={knowledgeFileText}
              accept={KNOWLEDGE_ACCEPT}
              onClose={closeOverview}
            />
          </Suspense>
        )}
        {showFlashcards && (
          <Suspense fallback={<ScreenLoader />}>
            <FlashcardsPanel cards={flashcards} onChange={saveFlashcards} onDelete={deleteFlashcards} onClose={() => setShowFlashcards(false)} />
          </Suspense>
        )}
        {showStudy && (
          <Suspense fallback={<ScreenLoader />}>
            <StudyPanel
              plans={studyPlans}
              results={quizResults}
              cards={flashcards}
              onSavePlans={saveStudyPlans}
              onStart={(prompt) => { setShowStudy(false); sendMessage(null, prompt); }}
              onOpenFlashcards={() => { setShowStudy(false); setShowFlashcards(true); }}
              onClose={() => setShowStudy(false)}
            />
          </Suspense>
        )}

        {/* Incognito banner — derived from var(--accent-soft)/var(--accent)
            rather than a fixed dark-purple gradient, which only ever looked
            right against a dark page; this way it picks up whichever theme
            or palette is currently live instead of clashing with it. */}
        {isIncognito && (
          <div style={{ background: 'var(--accent-soft)', borderBottom: '1px solid var(--accent-mid)', padding: '6px 20px', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <Ghost size={14} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 12, color: 'var(--ink-2)', fontFamily: "'Inter', sans-serif" }}>Incognito — this conversation won't be saved to history</span>
            <button onClick={() => { setIsIncognito(false); addToast("Incognito off", "info", 1500); }} style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', borderRadius: 4, fontWeight: 600 }}>Turn off</button>
          </div>
        )}

        {/* Content Area */}
        <div className={`flex-1 flex flex-col w-full relative ${messages.length === 0 ? 'items-center overflow-y-auto px-4' : 'overflow-hidden'}${isFestive ? ' fest-content' : ''}`}
          style={isIncognito && messages.length > 0 ? { background: 'linear-gradient(180deg, var(--accent-soft) 0%, transparent 120px)' } : {}}>
             {messages.length === 0 ? (
                <div className="vetro-empty flex flex-col items-center justify-center w-full max-w-3xl mx-auto py-10" style={{ marginTop: "auto", marginBottom: "auto" }}>
                  <div className="vetro-empty-greeting mb-8 text-center animate-fade-in w-full mt-10 md:mt-16">
                    {isDeepSearch
                      ? <DeepSearchIntro />
                      : isFestive
                      ? <FestivalGreeting festival={festival.festival} />
                      : <h2 className="text-[30px] sm:text-[40px] md:text-[44px] font-normal px-2" style={{ fontFamily: "var(--font-serif)", color: "var(--ink)" }}>{getDynamicGreeting()}</h2>}
                    {/* The reminder: cards come back just before they'd be forgotten. */}
                    {flashcardsDue > 0 && !isDeepSearch && (
                      <button type="button" className="fc-reminder" onClick={() => setShowFlashcards(true)}>
                        <Layers size={15} /> {flashcardsDue} flashcard{flashcardsDue === 1 ? "" : "s"} to review
                      </button>
                    )}
                    {studyTasksToday > 0 && !isDeepSearch && (
                      <button type="button" className="fc-reminder" onClick={() => setShowStudy(true)}>
                        <GraduationCap size={15} /> {studyTasksToday} study task{studyTasksToday === 1 ? "" : "s"} today
                      </button>
                    )}
                  </div>
                  <div className="vetro-empty-input w-full">
                    {renderInputBox()}
                  </div>
                  {isDeepSearch && <DeepSearchExamples examples={suggestionOptions} onPick={(question) => sendMessage(null, question)} />}
                  {!isDeepSearch && suggestionOptions.length > 0 && (
                    <div className="vetro-empty-pills claude-suggestion-pills-row">
                      <div className="claude-suggestion-pills" style={{ justifyContent: "center", padding: 0 }}>
                        {!(isYtMode || isDeepSearch || isWebMode) && suggestionOptions.length >= 5
                          ? claudeStylePills.map(({ label, icon: Icon, srcIdx, pick }) => (
                              <button key={label} type="button" className="claude-pill" onClick={() => sendMessage(null, pick ? pick() : suggestionOptions[srcIdx])}>
                                <Icon size={16} />
                                <span>{label}</span>
                              </button>
                            ))
                          : suggestionOptions.slice(0, 5).map((s, idx) => {
                              const Icon = [GraduationCap, Paintbrush, Terminal, Coffee, Compass][idx % 5];
                              return (
                                <button key={idx} type="button" className="claude-pill" onClick={() => sendMessage(null, s)}>
                                  <Icon size={16} />
                                  <span className="truncate" style={{ maxWidth: 220 }}>{s}</span>
                                </button>
                              );
                            })}
                      </div>
                    </div>
                  )}
                </div>
             ) : (
               <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
                 <div className="claude-feed-scroll" style={{ flex: 1, overflowY: 'auto', paddingBottom: composerSpace, '--composer-space': `${composerSpace}px` }} ref={feedRef} onScroll={handleScroll}
                   onWheel={markUserScroll} onTouchStart={markUserScroll} onTouchMove={markUserScroll} onPointerDown={markUserScroll} onKeyDown={markUserScroll}>
                   <div style={{ maxWidth: 720, margin: '0 auto', paddingTop: 32 }} className="px-4 sm:px-6">
                   {messages.map((m, i) => (
                     <div key={i} className={`flex w-full mb-6 ${m.role === 'user' ? 'justify-end' : 'justify-start gap-3'}`}>

                       {/* ── AI avatar ── */}
                       {m.role !== 'user' && (
                         <div className="flex-shrink-0 mt-1">
                           <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg, #4F7CFF 0%, #8B5CF6 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                             <VetroSparkWhite size={22} />
                           </div>
                         </div>
                       )}

                       {/* ── USER MESSAGE ── */}
                       {m.role === 'user' ? (
                         <div className="flex flex-col items-end gap-1 group/user">
                           {editIdx === i ? (
                             <div className="user-edit-wrap cl-edit">
                               <textarea
                                 className="user-edit-textarea"
                                 value={editInput}
                                 onChange={e => setEditInput(e.target.value)}
                                 onKeyDown={e => {
                                   if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (editInput.trim() && editInput !== m.content) submitEdit(i); }
                                   if (e.key === 'Escape') setEditIdx(null);
                                 }}
                                 onFocus={e => { const v = e.target.value; e.target.setSelectionRange(v.length, v.length); }}
                                 autoFocus
                                 aria-label="Edit your message"
                               />
                               <div className="user-edit-actions">
                                 <span className="cl-edit-info" title="Saving sends the edited message and replaces the answers after it." aria-label="Saving sends the edited message and replaces the answers after it."><Info size={17} /></span>
                                 <button type="button" className="cl-edit-btn" onClick={() => setEditIdx(null)}>Cancel</button>
                                 <button type="button" className="cl-edit-btn save" disabled={!editInput.trim() || editInput === m.content} onClick={() => submitEdit(i)}>Save</button>
                               </div>
                             </div>
                           ) : (
                             <>
                               {m.files && m.files.length > 0 && (
                                 <div className="user-attached-files">
                                   {(() => {
                                     // The sent File objects, while this page is open, so PDFs and documents can be shown too.
                                     const sent = filesOfTurn(m) || [];
                                     // One card per file the user picked: a PDF sent as its text
                                     // (or a scanned one as page pictures) shows as that PDF.
                                     const shown = m.files.filter((f, fi) => !f.source || m.files.findIndex(x => x.source?.name === f.source.name && x.source?.size === f.source.size) === fi);
                                     const items = shown.map(f => {
                                       const file = sent.find(x => x.name === f.name && (!f.size || x.size === f.size)) || null;
                                       return f.source
                                         ? { name: f.source.name, size: f.source.size, src: null, file: file?.source || null }
                                         : { name: f.name, size: f.size, src: f.preview || null, file };
                                     });
                                     const open = (index) => setViewer({ items, index });
                                     return shown.map((f, fi) => f.source
                                       ? <FileCard key={fi} name={f.source.name} size={f.source.size} pages={f.source.pages} compact onOpen={() => open(fi)} />
                                       : f.preview
                                         ? <img key={fi} src={f.preview} alt={f.name} className="user-att-img" role="button" tabIndex={0} onClick={() => open(fi)} onKeyDown={e => { if (e.key === "Enter") open(fi); }} />
                                         : <FileCard key={fi} name={f.name} size={f.size} compact onOpen={() => open(fi)} />
                                     );
                                   })()}
                                 </div>
                               )}
                               {Array.isArray(m.plugins) && m.plugins.length > 0 && (
                                 <div className="vai-msg-plugins" aria-label="Plugins used">
                                   {m.plugins.map(getPlugin).filter(Boolean).map((plugin) => (
                                     <span key={plugin.id} className="vc-plugin-chip" style={{ "--plugin-color": plugin.color }}>
                                       <PluginIcon plugin={plugin} size={12} className="vc-plugin-chip-icon" />{plugin.name}
                                     </span>
                                   ))}
                                 </div>
                               )}
                               <div className="chat-user-bubble">{m.content}</div>
                               <div className="user-msg-acts">
                                 <MessageTime ts={m.sentAt} fallback={m.timestamp} />
                                 {!isLoading && !sharedView && (
                                   <button className="msg-action-btn user-msg-icon" onClick={() => submitEdit(i, m.content)} title="Retry" aria-label="Retry this message">
                                     <RotateCcw size={14} />
                                   </button>
                                 )}
                                 {!sharedView && (
                                   <button className="msg-action-btn user-msg-icon" onClick={() => { setEditIdx(i); setEditInput(m.content); }} title="Edit" aria-label="Edit message">
                                     <Pencil size={14} strokeWidth={1.8} />
                                   </button>
                                 )}
                                 <button className="msg-action-btn user-msg-icon" onClick={() => copyUserMsg(i, m.content)} title={copiedUserIdx === i ? "Copied" : "Copy"} aria-label="Copy message">
                                   {copiedUserIdx === i ? <Check size={14} /> : <CopyIcon />}
                                 </button>
                               </div>
                             </>
                           )}
                         </div>

                       /* ── NORMAL AI MESSAGE ── */
                       ) : (
                         <div className="flex-1 min-w-0 msg-row" data-answered-by={m.answeredBy || undefined}>
                           {m.liveScores && m.liveScores.length > 0 && (
                             <LiveScoreWidget scores={m.liveScores} title="Live Scores" />
                           )}
                           {m.medicalData && (
                             <MedicalInfoCard data={m.medicalData} />
                           )}
                           {m.nearby && <NearbyMapCard data={m.nearby} />}
                           {/* The model that answered, quietly. The auto-router's
                               mode/effort/provider choice is internal and not shown. */}
                           {(m.answeredBy || m.usedPlugins?.length > 0) && (
                             <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "6px" }}>
                               {m.answeredBy && (
                                 <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "2px 8px", borderRadius: "12px", fontSize: "11px", fontWeight: 600, background: "var(--surface-2, rgba(0,0,0,0.06))", color: "var(--ink-secondary, #64748b)" }}>
                                   {m.answeredBy}
                                 </span>
                               )}
                               {m.usedPlugins?.length > 0 && (
                                 <span className="vai-using-plugins" title="Plugins used for this reply">
                                   <Puzzle size={11} aria-hidden="true" />Using {m.usedPlugins.join(", ")}
                                 </span>
                               )}
                             </div>
                           )}
                           {!m.usageLimit && ((m.content && !m.research) || m.reasoning || m.isThinking || m.searchQuery || m.sources?.length > 0 || m.council?.members?.length > 0 || m.agents?.agents?.length > 0 || (isLoading && i === messages.length - 1 && !m.research)) && (
                             <ResponseProcess
                               council={m.council}
                               agents={m.agents}
                               writer={m.answeredBy}
                               completed={Boolean(m.content) && !(isLoading && i === messages.length - 1) && !m.research}
                               status={isLoading && i === messages.length - 1 && !m.research ? streamStatus : ""}
                               activity={getStatusLabel(streamStatus, selectedMode, requestActivity)}
                               reasoning={m.reasoning}
                               isThinking={Boolean(m.isThinking)}
                               durationMs={m.thinkingMs}
                               searchQuery={m.searchQuery}
                               searchPlan={m.searchPlan}
                               sources={m.sources}
                               searching={!m.sources?.length && Boolean(m.searchQuery) && isLoading && i === messages.length - 1}
                               live={isLoading && i === messages.length - 1}
                               answering={Boolean(m.content)}
                             />
                           )}
                           {m.research && (
                             <ResearchActivity
                               research={m.research}
                               live={isLoading && i === messages.length - 1}
                               answering={Boolean(m.content)}
                             />
                           )}
                           <div className="claude-prose" data-read-body={i} style={{ color: "var(--ink)", fontFamily: "'Inter', system-ui, sans-serif", fontSize: '15px', lineHeight: '1.7' }}>
                             {m.usageLimit
                               ? <UsageLimitNotice limit={m.usageLimit} onOpenUsage={openUsageSettings} />
                               : m.paper
                               ? <>
                                   <PaperCard paper={m.paper} />
                                   {m.content && <AssistantBody content={m.content} autoOpen={false} onSaveArtifact={saveArtifact} isStreaming={false} />}
                                 </>
                               : m.course
                               ? <>
                                   <CourseCard course={m.course} />
                                   {m.content && <AssistantBody content={m.content} autoOpen={false} onSaveArtifact={saveArtifact} isStreaming={false} />}
                                 </>
                               : m.isPending && m.isImageGen
                               ? <ImageGenLoader mode={m.imageMode} sourceUrl={m.sourceImageUrl} />
                               : m.isPending && m.isVideoGen
                               ? <MediaGenCard type="video" text={m.content} />
                               : m.isImageGen && m.generatedImageUrl
                               ? <div className="generated-image-result">
                                   <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                                   <GeneratedImage
                                     src={m.generatedImageUrl}
                                     prompt={m.generatedImagePrompt}
                                     busy={isLoading || messages.some(x => x.isPending && x.isImageGen)}
                                     onNotify={addToast}
                                     onEdit={(changes) => runImageJob({ userText: changes, prompt: changes, sourceUrl: m.generatedImageUrl })}
                                     onVariation={m.doodle ? () => runDoodleJob({ ...m.doodle, again: true }) : m.generatedImagePrompt ? () => runImageJob({
                                       userText: `More like this: ${m.generatedImagePrompt}`,
                                       prompt: m.generatedImagePrompt,
                                       apiPrompt: `${m.generatedImagePrompt}. A fresh take on it: a different composition, angle and details from any earlier version.`,
                                     }) : undefined}
                                   />
                                 </div>
                               : m.isMultiAi
                               ? (() => {
                                  const doneCount = m.models.filter(md => md.status === 'done').length;
                                  const totalCount = m.models.length;
                                  const allDone = doneCount === totalCount;
                                  const isSynthesizing = m.phase === 'synthesizing';
                                  const isComplete = m.phase === 'complete';
                                  return (
                                  <div className="mai-container">
                                    {/* Phase indicator */}
                                    <div className="mai-phase-bar">
                                      <div className="mai-phase-track">
                                        <div className="mai-phase-fill" style={{ width: isComplete ? '100%' : isSynthesizing ? '75%' : `${(doneCount / totalCount) * 60}%` }} />
                                      </div>
                                      <span className="mai-phase-label">
                                        {isComplete ? <><Check size={12} /> Complete — 5 AI models + Web consulted</>
                                          : isSynthesizing ? <><Brain size={12} className="animate-pulse" /> Synthesizing best answer from all sources…</>
                                          : <><Zap size={12} /> Querying 5 AI + Web… ({doneCount}/{totalCount})</>}
                                      </span>
                                    </div>

                                    {/* Model status chips — compact row */}
                                    <div className="mai-model-row">
                                      {m.models.map((mod, midx) => (
                                        <div key={midx} className={`mai-chip ${mod.status}`} style={{ '--mc': mod.color }}>
                                          <span className="mai-chip-dot" />
                                          <span className="mai-chip-name">{mod.name}</span>
                                          {mod.status === 'done' && mod.elapsed && <span className="mai-chip-time">{mod.elapsed}s</span>}
                                          {mod.status === 'streaming' && <span className="mai-chip-time">…</span>}
                                          {mod.status === 'error' && <span className="mai-chip-time">failed</span>}
                                        </div>
                                      ))}
                                    </div>

                                    {/* Best Answer — the hero section */}
                                    {m.consensus && (
                                      <div className="mai-best-answer">
                                        <div className="mai-best-glow" />
                                        <div className="mai-best-header">
                                          <div className="mai-best-badge">
                                            <div className="mai-best-icon"><VetroSparkWhite size={16} /></div>
                                            <span>Best Answer</span>
                                            <span className="mai-best-tag">5 AI + Web</span>
                                          </div>
                                        </div>
                                        <div className="mai-best-body claude-prose">
                                          {m.consensus === 'generating'
                                            ? <div className="mai-synth-loading">
                                                <div className="mai-synth-dots"><span /><span /><span /></div>
                                                <span>Analyzing all 5 AI + Web responses to build the definitive answer…</span>
                                              </div>
                                            : <MultiAiBody content={m.consensus} />
                                          }
                                        </div>
                                      </div>
                                    )}

                                    {/* Expandable individual model responses */}
                                    {allDone && m.models.some(md => md.content) && (
                                      <details className="mai-sources">
                                        <summary className="mai-sources-toggle">
                                          <ChevronRight size={14} className="mai-sources-chevron" />
                                          View individual model responses
                                          <span className="mai-sources-count">{m.models.filter(md => md.content).length}</span>
                                        </summary>
                                        <div className="mai-sources-grid">
                                          {m.models.filter(md => md.content).map((mod, midx) => {
                                            const contentToRender = mod.content;
                                            return (
                                              <div key={midx} className="mai-source-card" style={{ '--mc': mod.color }}>
                                                <div className="mai-source-header">
                                                  <div className="mai-source-provider">
                                                    <span className="mai-source-dot" />
                                                    <span>{mod.name}</span>
                                                  </div>
                                                  {mod.elapsed && <span className="mai-source-time">{mod.elapsed}s</span>}
                                                </div>
                                                <div className="mai-source-body claude-prose">
                                                  <MultiAiBody content={contentToRender} highlight />
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </details>
                                    )}
                                  </div>
                                  );
                               })()
                               // Waiting on the first words: the process line above says
                               // what's happening (ResponseProcess), as Claude's does.
                               : !m.content && isLoading && i === messages.length - 1
                               ? null
                               : <ErrorBoundary resetKey={m.content} fallback={() => <div style={{ whiteSpace: "pre-wrap" }}>{String(m.content || "")}</div>}>
                                   <ReplyContext.Provider value={{ canReply: i === messages.length - 1 && !isLoading, reply: messages[i + 1]?.role === "user" ? messages[i + 1].content : "" }}>
                                     <AssistantBody
                                       content={m.content}
                                       autoOpen={i === messages.length - 1 && !isLoading}
                                       onSaveArtifact={saveArtifact}
                                       isStreaming={isLoading && i === messages.length - 1}
                                       sources={m.sources}
                                     />
                                   </ReplyContext.Provider>
                                 </ErrorBoundary>
                             }
                           </div>
                           {m.realtimeNotice && (
                             <div className="realtime-notice">
                               <AlertTriangle size={13} />
                               <span>{m.realtimeNotice}</span>
                             </div>
                           )}
                           {m.content && Array.isArray(m.pluginLive) && m.pluginLive.some((p) => p.connected && p.source) && (
                             <div className="vai-live-source" aria-label="Where the live data came from">
                               {m.pluginLive.filter((p) => p.connected && p.source).map((p) => (
                                 <span key={p.kind}>
                                   <Radio size={11} aria-hidden="true" />
                                   {p.kind === "page" ? <>Read: {p.source.replace(/^https?:\/\//, "").slice(0, 60)}</> : <>Live data · {p.source}{p.fetchedAt ? ` · fetched ${p.fetchedAt}` : ""}</>}
                                 </span>
                               ))}
                             </div>
                           )}
                           {m.content && m.interrupted && (
                             <div className="vai-live-source"><span>You interrupted this reply</span></div>
                           )}
                           {m.content && (m.codeCheck?.status === "passed" || m.codeCheck?.status === "fixed") && (
                             <div className="vai-live-source vai-code-check" aria-label="How the code was tested">
                               <span title={m.codeCheck.bug ? `Fixed: ${m.codeCheck.bug}` : undefined}>
                                 <CheckIcon />
                                 {m.codeCheck.status === "fixed"
                                   ? <>Code tested · a bug was found and fixed{m.codeCheck.bug ? `: ${m.codeCheck.bug.replace(/\.$/, "")}` : ""}</>
                                   : <>Code tested · {m.codeCheck.checks} {m.codeCheck.checks === 1 ? "check" : "checks"} passed</>}
                               </span>
                             </div>
                           )}
                           {m.content && !isLoading && messages[i - 1]?.role === "user" && filesAskedBy(messages[i - 1]).length > 0 && (
                             <DocumentDownloads variant="card" content={m.content} requested={filesAskedBy(messages[i - 1])} />
                           )}
                           {m.content && readingIdx === i && (
                             <ReadAloudBar
                               paused={readPaused}
                               speed={readSpeed}
                               onToggle={toggleReadPause}
                               onBack={() => readerRef.current?.skip(-1)}
                               onForward={() => readerRef.current?.skip(1)}
                               onSpeed={changeReadSpeed}
                               onStop={stopSpeak}
                             />
                           )}
                           {m.content && !isLoading && !sharedView && (
                             <div className="msg-action-row">
                               <button className="msg-action-btn" onClick={() => copyAiMsg(i, m.content)} title={copiedAiIdx === i ? "Copied" : "Copy"} aria-label="Copy response">
                                 {copiedAiIdx === i ? <CheckIcon /> : <CopyIcon />}
                               </button>
                               <button className={`msg-action-btn${readingIdx === i ? ' is-reading' : ''}`} onClick={() => readAloud(i, m.content)} title={readingIdx === i ? "Stop reading" : "Read aloud"} aria-label={readingIdx === i ? "Stop reading" : "Read aloud"} aria-pressed={readingIdx === i}>
                                 {readingIdx === i ? <Square size={14} fill="currentColor" /> : <Volume2 size={16} />}
                               </button>
                               <button className="msg-action-btn" onClick={() => openOverview(i, m.content)} title="Audio overview" aria-label="Make an audio overview of this answer">
                                 <AudioLines size={16} />
                               </button>
                               <button className="msg-action-btn" onClick={() => makeFlashcards(i, m.content)} title="Make flashcards" aria-label="Make flashcards from this answer" disabled={makingCardsFor !== null}>
                                 {makingCardsFor === i ? <Loader2 size={16} className="animate-spin" /> : <Layers size={16} />}
                               </button>
                               <button className={`msg-action-btn${msgFeedback[i] === 'up' ? ' feedback-up' : ''}`} onClick={() => handleFeedback(i, 'up')} title="Good response" aria-label="Good response" aria-pressed={msgFeedback[i] === 'up'}>
                                 <ThumbsUpIcon />
                               </button>
                               <button className={`msg-action-btn${msgFeedback[i] === 'down' ? ' feedback-down' : ''}`} onClick={() => handleFeedback(i, 'down')} title="Bad response" aria-label="Bad response" aria-pressed={msgFeedback[i] === 'down'}>
                                 <ThumbsDnIcon />
                               </button>
                               <button className="msg-action-btn" onClick={() => handleRegen(i)} title="Retry" aria-label="Retry" disabled={isLoading}>
                                 <ReloadIcon />
                               </button>
                             </div>
                           )}
                         </div>
                       )}
                     </div>
                   ))}
                   {isLoading && !(messages.length > 0 && messages[messages.length - 1].role === 'assistant') && (
                     // Before the reply has a message of its own: the same
                     // process line it will have (Claude's look).
                     <div className="w-full mb-6">
                       <ResponseProcess live status={streamStatus} activity={getStatusLabel(streamStatus, selectedMode, requestActivity)} />
                     </div>
                   )}

                   {/* Related questions for the latest answer */}
                   {!isLoading && messages.length > 0 && messages[messages.length - 1].role === "assistant" && (followUpsLoading || followUps.length > 0) && (
                     <section className="related-block" aria-label="Related questions">
                       <h3 className="related-heading"><Layers size={13} /> Related</h3>
                       <ul className="related-list">
                         {followUpsLoading
                           ? [0, 1, 2].map(i => (
                             <li key={i} className="related-item is-loading" style={{ "--d": `${i * 0.08}s` }}>
                               <span className="related-skeleton" />
                             </li>
                           ))
                           : followUps.map((q, i) => (
                             <li key={`${i}_${q}`} className="related-item" style={{ "--d": `${i * 0.05}s` }}>
                               <button
                                 type="button"
                                 className="related-btn"
                                 onClick={() => { setFollowUps([]); sendMessage(null, q); }}
                               >
                                 <CornerDownRight size={15} className="related-icon" aria-hidden="true" />
                                 <span className="related-text">{q}</span>
                               </button>
                             </li>
                           ))}
                       </ul>
                     </section>
                   )}

                   <div ref={messagesEndRef} />
                   </div>
                 </div>
                 {showScrollDn && (
                   <button
                     type="button"
                     className="scroll-btn vc-scroll-btn"
                     style={{ "--vc-dock": `${Math.max(0, composerSpace - 24)}px` }}
                     onClick={scrollToBottom}
                     title="Jump to latest"
                     aria-label="Scroll to latest message"
                   >
                     <ArrowDown size={16} />
                   </button>
                 )}
                 <div ref={composerOverlayRef} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, paddingTop: 0, paddingBottom: 'max(12px, env(safe-area-inset-bottom, 12px))', background: 'none', pointerEvents: 'none' }} className="px-4 sm:px-6 vc-composer-dock">
                   <div style={{ maxWidth: 720, margin: '0 auto', pointerEvents: 'auto' }}>
                    {sharedView ? (
                      <div className="vc-shared-banner" role="status">
                        <span className="vc-shared-banner-text">Viewing a shared conversation</span>
                        <div className="vc-shared-banner-actions">
                          <button type="button" className="vc-shared-btn" onClick={() => newChat()}>New chat</button>
                          {user ? (
                            <button type="button" className="vc-shared-btn primary" onClick={() => { setSharedView(false); addToast("Saved to your chats. Reply to carry on.", "info", 2500); }}>Continue this chat</button>
                          ) : (
                            <button type="button" className="vc-shared-btn primary" onClick={() => { setSharedView(false); setMessages([]); }}>Sign in to chat</button>
                          )}
                        </div>
                      </div>
                    ) : renderInputBox()}
                  </div>
                 </div>
               </div>
             )}
      {locationAskOpen && <LocationPermissionSheet onChoose={answerLocationAsk} />}
      {/* Voice Mode Overlay */}
      {isVoiceOpen && (
        <Suspense fallback={null}>
          <VoiceMode
            listening={isListening && !voiceTranscribing}
            hearing={voiceHearing}
            speaking={isSpeaking}
            thinking={(isLoading || voiceTranscribing || voicePreparing) && !isSpeaking}
            canInterrupt={voicePreparing && !isLoading}
            muted={voiceMuted}
            voice={ttsVoice}
            onVoiceChange={setTtsVoice}
            onOrb={handleOrb}
            onMute={toggleVoiceMute}
            onClose={closeVoice}
            caption={[...messages].reverse().find((m) => m?.role === "assistant" && !m.isThinking)?.content || ""}
            onTutor={(ask) => { if (isTTSActive()) cutReplyShort(); submitVoiceRef.current?.(ask); }}
          />
        </Suspense>
      )}
      </div>
      </main>
    </div>
  );
}
