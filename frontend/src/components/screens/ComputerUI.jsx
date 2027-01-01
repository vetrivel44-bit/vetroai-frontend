import React, { useEffect, useMemo, useRef, useState } from "react";
import { speakText } from "../../lib/tts.js";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import StructuredResponseRenderer from "../structured/StructuredResponseRenderer";
import { splitVisualBlocks, visualsToMarkdown } from "../../lib/structuredSegments";
import "./ComputerUI.css";
import { resolveApiBase } from "../../lib/apiBase";
import { resolveSiteImages } from "../../lib/siteImages";
import { partialHtml, buildStage, buildSteps, analyzeSite } from "../../lib/siteBuild";
import {
  AI_PLAN_INSTRUCTIONS, SUMMARY_COLUMNS, SUMMARY_INSTRUCTIONS, applyPlan, exifDate, formatStamp, groupDuplicates, hashFile, isImage,
  manifest, parseAiPlan, parseSummaryRows, planDuplicates, planOrganizeByType, planRenameByDate, scanFolder, undoPlan, validatePlan, writeFile,
} from "../../lib/folderOps";
import { READABLE_DOC, extractFileText } from "../../lib/fileText";
import { askModel } from "../../lib/computerChat";
import { xlsxBlob } from "../../lib/documentExport";
import { FolderActions, FolderPlanCard, FolderReportCard } from "./FolderTools";
import ResearchRun from "./ResearchRun";
import LiveBrowser from "./LiveBrowser";
import ModeSwitch from "../ModeSwitch";
import { settleInterruptedTasks } from "../../lib/computerTasks";
import { publishSite } from "../../lib/sitePublish";
import ScheduledPanel from "./ScheduledPanel";
import DispatchPanel from "./DispatchPanel";
import { claimDispatch, dispatchReady, getDeviceId, heartbeat, updateDispatch, watchDevices, watchDispatches } from "../../lib/dispatch";
import { isLiveSiteRequest } from "../../lib/liveSites";
import { FINISHED, HEARTBEAT_MS, deviceLabel, dispatchTask, isOnline, nextQueued, orphanedRuns, peekPair, toDispatchUpdate } from "../../lib/dispatchCore";
import { watchAuthState } from "../../lib/firebaseAuth";
import { SCHEDULE_REQUEST, schedulesApi } from "../../lib/schedules";
import { startComputerRun } from "../../lib/usageClient";
import { SHEET_INSTRUCTIONS, deckInput, isResearchFileRequest, sheetInput, sheetMarkdown, slidesCode, topicTitle, wantedFiles } from "../../lib/researchDeliverables";
import { settleResearch } from "../../lib/research";
import { mergeBrowseEvent } from "../../lib/browseLog";
import { MAX_BUSY_WAITS, busyWait,
  ACTION_ONLY_PROMPT, CONFIRM_PROMPT, FINISH_INSTRUCTIONS, GRID_INSTRUCTIONS, OPEN_INSTRUCTIONS, EXPECT_INSTRUCTIONS, USER_MOVED_NOTE, checkLastAction, KEEP_GOING_NOTE, MAX_ACTION_ERRORS, MAX_MOUSE_EXCUSES, MAX_UNREADABLE_REPLIES, STEP_RETRY_DELAYS_MS, STUCK_NOTE, CANT_SEE_NEEDS, THUMB, isBlank, lookPatiently, showedUp, untilSettled, UNCHANGED_AT_MOST, CHANGED_BY_HAND, actionErrorText, blamesMouse, changedPixels, describeAgentAction,
  directBrowseUrl, scriptedDesktopPlan, doneVerdict, finalMessage, grayscale, screenMovedOn, GRID, gridToPixels, isControlStopped, isStuck, normalizeKeyAction, parseAgentAction, performDesktopAction, prepareTypeAction, TYPE_INSTRUCTIONS, retryableStatus, stepLabel,
  youtubePlayQuery, mailComposeUrl, whatsAppJob, whatsAppSteps, appTaskNote,
  TASK_INSTRUCTIONS, BLOCKER_INSTRUCTIONS, situationNotes,
} from "../../lib/screenAgent";
import { SCREEN_TABS, tabsNote,
  BROWSER_INSTRUCTIONS, decideInstructions, NEAREST_INSTRUCTIONS, actionChain, batchInstructions, browserHands, carriedOnGoal, chatContext, earlierNote,
  asksHere, isOwnBrowserJob, itemList, personNote, roundPlace, startPage, wantsPlace, withItem,
} from "../../lib/ownBrowser";
import { DOC_INSTRUCTIONS, NEW_GOOGLE_SHEET, SHEET_INSTRUCTIONS as SHEET_ON_SCREEN, isDocJob, isSheetJob, mayReplace, needsFacts, newSheetApp, sheetBook, sheetDone, sheetReady, sheetSubject, tableNote, writeFresh, writeLines, writeTable } from "../../lib/sheetWork";
import { aboutWithWeather, lookUpTable } from "../../lib/sheetFacts";
import { NOTE_INSTRUCTIONS, loopWatch, noteBook } from "../../lib/loopWatch";
import { reviewCheck, reviewInstructions, seatInstructions } from "../../lib/bestChoice";
import { chessNote, chessRefusal, chessInstructions, engineFor, fullFen, isChessJob, playChess } from "../../lib/chessPlayer";
import { AHEAD_INSTRUCTIONS, WRITE_AHEAD, earlyAction, isPayPage, runAhead } from "../../lib/liveSteps";
import { MAX_FRESH_LOOKS, MAX_FRESH_LOOKS_IN_ALL, pageChanged, pageSign, watchWhileThinking } from "../../lib/liveEye";
import { CAREFUL_RULES, QUICK_RULES, handsOver, hasSeats, isChoosing, needsCare } from "../../lib/quickStep";
import AgentPointer from "./AgentPointer";
import { steadySleep } from "../../lib/steadyTimer";
import { BOOKING_CHECK, EXACT_INSTRUCTIONS, isBookingJob, wrongSeat } from "../../lib/exactBooking";
import { CARE_INSTRUCTIONS, WHOSE_WORDS, carefulSteps } from "../../lib/carefulSteps";
import { BEGIN_NOTE, CHAT_DONE_CHECK, chatJob, chatRules, conversation, patienceFor, silentEnd, waitForNews } from "../../lib/chatForThem";
import { FACTS_INSTRUCTIONS, askFor, madeUp, saidBy } from "../../lib/personFacts";
import {
  MAX_SITE_REFUSALS, NEEDS_LINK, OFFICIAL_JOB_INSTRUCTIONS, SITE_ON_SCREEN_INSTRUCTIONS, STRICT_INSTRUCTIONS, TRUSTED_SITE_INSTRUCTIONS, addressTyped, hostOf, leftForThem, isOfficialJob, isStrictJob, officialStart, refusedNote, siteGate,
  NO_SEARCH_NOTE, firstThatOpens, otherWww, isSearchEngine, isTempleJob, pickTempleSite, templeName, templeNote, templeSites, givenLinks,
} from "../../lib/trustedSites";
import { DESKTOP_CONTROL_REQUEST, LIVE_BROWSE_REQUEST, decideScreenTask, wantsScreenControl } from "../../lib/screenIntent";
import { humanStep, isFollowUp, lastGoal, threadFor, youTubeShortcut } from "../../lib/computerRouting";
import ScreenRunCard from "./ScreenRunCard";
import { FOLDER_ACTIONS } from "../../lib/folderActions";
import {
  ArrowLeft, Bot, CalendarClock, History, SquarePen, Check, CheckCircle2, ChevronDown, Circle, Clock3, Copy as CopyIcon, ExternalLink, MousePointerClick, Share2,
  Download, File, FolderOpen, Globe2, HardDrive, Image as ImageIcon, LayoutTemplate, Loader2, LockKeyhole, MapPin,
  Maximize2, Mic, Minimize2, Monitor, MoreHorizontal, Paperclip, Pause, Play, Plus, RotateCcw, Search, Send, ShieldCheck,
  Smartphone, Sparkles, Square, Trash2, X, Zap
} from "lucide-react";

const PROD_API = "https://ai-chatbot-backend-gvvz.onrender.com/api";
// Replies can mix prose with visual JSON blocks (timeline, chart, metrics…).
// Draw each block with the chat's visual renderer, in place, instead of
// showing the raw JSON.
function TaskReply({ content }) {
  const segments = useMemo(() => splitVisualBlocks(content), [content]);
  return segments.map((segment, i) => segment.kind === "visual"
    ? <div key={i} className="cowork-visual not-prose"><StructuredResponseRenderer response={segment.raw} /></div>
    : <ReactMarkdown key={i} remarkPlugins={[remarkGfm]} components={{ pre: CodeBlock }}>{segment.text}</ReactMarkdown>);
}

const textOf = (node) => {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return textOf(node.props?.children);
};

// Code in a task reply. A generated website is hundreds of lines of HTML/CSS
// that used to be dumped into the thread as plain text; long blocks now start
// collapsed behind a compact card (language, line count, copy), since the
// live preview and the download button are what the reader actually wants.
function CodeBlock({ children }) {
  const code = textOf(children).replace(/\n+$/, "");
  const langClass = Array.isArray(children) ? children[0]?.props?.className : children?.props?.className;
  const lang = /language-([\w+-]+)/.exec(langClass || "")?.[1] || "code";
  const lines = code ? code.split("\n").length : 0;
  // Decided from the current length until the reader toggles it: a block
  // that is still streaming starts short, and fixing the choice then left
  // every long website expanded.
  const [choice, setChoice] = useState(null);
  const open = choice ?? lines <= 24;
  const setOpen = (fn) => setChoice(fn(open));
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable */ }
  };
  return (
    <div className="cowork-code not-prose">
      <div className="cowork-code-head">
        <span className="cowork-code-lang">{lang.toUpperCase()}</span>
        <span className="cowork-code-lines">{lines} line{lines === 1 ? "" : "s"}</span>
        <button type="button" onClick={copy}>{copied ? <><Check size={13} /> Copied</> : "Copy"}</button>
        <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}>
          {open ? "Hide code" : "Show code"} <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : "none" }} />
        </button>
      </div>
      {open && <pre className="cowork-code-body"><code>{code}</code></pre>}
    </div>
  );
}

const API = resolveApiBase(import.meta.env.VITE_API_BASE_URL, import.meta.env.PROD, PROD_API);
const STORE_KEY = "vetroai_cowork_tasks_v2";
// Mouse/keyboard/app control needs the local companion — a page served from
// any web host is sandboxed away from those OS APIs no matter where it runs.
// CI publishes a ready-to-run installer per desktop-v* tag, so this points at
// a download rather than asking anyone to build it.
const COMPANION_DOWNLOAD_URL = "https://github.com/vetrivel44-bit/vetroai-frontend/releases/latest";
const RISKY_ACTION = /\b(send|email|message|post|publish|buy|purchase|pay|book|delete|remove|upload|submit|login|sign in|change password|share)\b/i;
const NEARBY_REQUEST = /\b(near me|nearby|nearest|closest|around me|current location|near my location)\b/i;
const YOUTUBE_REQUEST = /(?:\b(?:open|go to)\s+(?:youtube|yt)\b[\s\S]*?\bplay\s+(.+)|\bplay\s+(.+?)\s+(?:on|in)\s+(?:youtube|yt)\b|\b(?:youtube|yt)\s+(?:play|search)\s+(.+))/i;
const WORD_REQUEST = /\b(?:word document|word doc|microsoft word)\b|\.docx?\b/i;
const SHEET_REQUEST = /\b(?:spreadsheet|excel|csv|google sheets?)\b|\.xlsx?\b/i;
const WEBSITE_REQUEST = /\b(?:build|make|create|design|generate|code)\b[\s\S]{0,40}\b(?:website|web ?site|site|landing page|web ?page|home ?page|web ?app|online (?:store|shop)|e-?commerce|storefront)\b/i;
const WEBSITE_CHANGE = /\b(?:fix|change|make|add|remove|update|replace|bigger|smaller|colou?rs?|page|site|website|button|header|footer|section)\b/i;
// Asks that need a real mouse and keyboard are recognised in lib/screenIntent.js.
// Content the browser workspace can genuinely work with, even when the
// sentence starts with "open" — these must not be diverted to the desktop app.
const FILE_CONTENT_REQUEST = /\b(?:file|files|document|documents|doc|docs|spreadsheet|sheet|attachment|attached|upload(?:ed)?|pdf)\b/i;
const HTML_BLOCK = /```html\s*([\s\S]*?)```/i;
// With a folder open: requests to reorganise its files, or to summarise its documents.
const FOLDER_REORGANIZE_REQUEST = /\b(rename|organi[sz]e|sort|tidy|clean ?up|arrange|group|categori[sz]e|move|put)\b[\s\S]{0,80}\b(files?|folders?|photos?|pictures?|images?|documents?|pdfs?|downloads?|videos?|songs?|music|invoices?|receipts?|everything|them|it)\b|\bduplicates?\b/i;
const FOLDER_SUMMARY_REQUEST = /\b(summari[sz]e|summary|summaries|spreadsheet|table|extract|list)\b[\s\S]{0,60}\b(documents?|docs|pdfs?|files?|invoices?|receipts?|bills?|letters?|statements?|resumes?|cvs?)\b/i;
const SUMMARY_MAX_DOCS = 25;
const SUMMARY_DOC_CHARS = 2500;
// A long reply the model stopped mid-code is continued at most this often.
const MAX_CONTINUATIONS = 4;
const CONTINUE_PROMPT = "Your previous message was cut off in the middle of the code. Continue EXACTLY from the last character you wrote — no greeting, no explanation, do not repeat anything already written, and do not open a new code block; just write the rest, then close the code block with ``` and finish.";
const isCutOffInCode = (text) => ((String(text || "").match(/```/g) || []).length % 2) === 1;
// Some models restart their continuation with a fresh ```html fence even
// when told not to; inside an open block that would split the document.
const stripRepeatedFence = (text) => String(text || "").replace(/^\s*```[\w-]*\s*\n/, "");
// A single "open an app, download something, click through an installer"
// task easily runs 30-60+ small steps. This is a runaway backstop, not a
// realistic budget — the stop button and Ctrl+Shift+X both work at any step.
const MAX_AGENT_STEPS = 80;
// The model points on a 0-1000 grid, and now and then in the picture's own
// pixels instead: 724 for 905 on a 1280x800 picture, so the click missed. The
// picture is therefore always 1000x1000, where both are the same point. (As
// many pixels as the 1280x800 one before it, and small text reads as well.)
// Only the last few steps are actually useful context for "what's the next
// move" — including all 80 possible steps in every prompt would make the
// request (and therefore each round trip) slower as a run goes on. Enough of
// them that a booking's last summary can still name what was chosen.
const AGENT_LOG_WINDOW = 20;

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read the screenshot."));
    img.src = src;
  });
}

// The picture sent to the model, and the real screenshot's own size.
async function prepareScreenshotForModel(dataUrl) {
  const img = await loadImageElement(dataUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const canvas = document.createElement("canvas");
  canvas.width = GRID;
  canvas.height = GRID;
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(img, 0, 0, GRID, GRID);
  const resized = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
  // Couldn't be drawn: the original, rather than losing the step.
  return { blob: resized || await (await fetch(dataUrl)).blob(), width, height };
}

// The board on the screen, played by the chess engine (lib/chessPlayer.js).
// Resolves to what the AI is told about it.
async function chessOnScreen({ action, seenAt, own, look, hands, signal, onMove, onLook, onEngine }) {
  const [{ Chess }, { stockfishMove, stopStockfishPondering }, { getFullEngineStatus }] = await Promise.all([import("chess.js"), import("../../utils/stockfish"), import("../../utils/stockfishFull")]);
  const used = { full: 0, lite: 0 };
  const me = /black/i.test(String(action.me)) ? "black" : "white";
  const edges = (Array.isArray(action.board) ? action.board : []).map(Number);
  if (edges.length !== 4 || edges.some(n => !Number.isFinite(n))) return 'Give "board" as [left, top, right, bottom] on the 0-1000 grid';
  const fen = fullFen(action.fen, /black/i.test(String(action.turn)) ? "black" : "white");
  let chess;
  try { chess = new Chess(fen); } catch { return 'That "fen" isn\'t a position: give the pieces again, rank by rank'; }
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  let shown = 0;
  const picture = async () => {
    const shot = await look();
    const img = await loadImageElement(shot);
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    pen.drawImage(img, 0, 0);
    if (Date.now() - shown > 1000) { shown = Date.now(); onLook(shot); }
    return pen.getImageData(0, 0, canvas.width, canvas.height);
  };
  const click = async (x, y, last) => {
    // Its own browser waits for the page to be still, and a ticking clock never is.
    if (!own) return performDesktopAction(hands, { action: "click", x: Math.round(x), y: Math.round(y) });
    const done = performDesktopAction(hands, { action: "click", x: Math.round(x), y: Math.round(y) });
    done.catch(() => {});
    return Promise.race([done, steadySleep(last ? 60 : 340)]);
  };
  const gameSeed = `screen-${Date.now()}`;
  try {
    const result = await playChess({
      chess, me, look: picture, click, onMove, stopped: () => signal.aborted, sleep: steadySleep,
      board: (img) => [edges[0] * img.width / GRID, edges[1] * img.height / GRID, edges[2] * img.width / GRID, edges[3] * img.height / GRID],
      clock: Number(action.clock) > 0 ? Math.max(1, Number(action.clock) - (Date.now() - seenAt) / 1000) : null,
      think: async (game, movetime) => {
        const best = await stockfishMove(game, { movetime, signal, gameSeed, engine: engineFor(getFullEngineStatus().state), ponder: true });
        if (best) used[best.engine]++;
        return best;
      },
    });
    if (used.full + used.lite) onEngine(used.full >= used.lite ? "Stockfish 19, full strength" : "Stockfish 19, small version while the full one loaded");
    return chessNote(result, chess, me);
  } finally {
    stopStockfishPondering();
  }
}

// The top YouTube video for a search, opened playing; the results page when
// it can't be found.
async function youTubeWatchUrl(query, signal) {
  const q = youtubePlayQuery(query).trim().slice(0, 180);
  try {
    const res = await fetch(`${API}/youtube/resolve?q=${encodeURIComponent(q)}`, { signal });
    const payload = res.ok ? await res.json() : null;
    if (payload?.success && payload.data?.watchUrl) return `${payload.data.watchUrl}&autoplay=1`;
  } catch (error) {
    if (error.name === "AbortError") throw error;
  }
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

// A smaller grayscale copy of a screenshot, to tell whether the last action
// changed anything on the screen (lib/screenAgent.js changedPixels).
async function screenThumb(dataUrl) {
  try {
    const img = await loadImageElement(dataUrl);
    const canvas = document.createElement("canvas");
    canvas.width = THUMB.width;
    canvas.height = THUMB.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    // Averaged, not sampled: a thin caret or a check mark mustn't fall between samples.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, THUMB.width, THUMB.height);
    return grayscale(ctx.getImageData(0, 0, THUMB.width, THUMB.height).data);
  } catch {
    return null;
  }
}

function extractHtmlDocument(markdown) {
  const match = HTML_BLOCK.exec(String(markdown || ""));
  return match ? match[1].trim() : null;
}

// The site as it should be shown and downloaded: photos asked for by subject
// point at real, matching pictures (lib/siteImages.js).
function siteHtml(markdown) {
  const html = extractHtmlDocument(markdown);
  return html ? resolveSiteImages(html, API) : null;
}

// How far each of these places is from the person (backend nearestPlaces.js).
// With no places, only the name of the area they are in.
async function nearestPlaces(body, signal) {
  const res = await fetch(`${API}/maps/nearest`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const payload = res.ok ? await res.json() : null;
  return payload?.success ? payload.data : null;
}
/** Is this host the official website of a known organisation? null: couldn't be looked up. */
async function verifySite(host, signal) {
  const res = await fetch(`${API}/site-check`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ host }), signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(9000)]) : signal });
  const payload = res.ok ? await res.json() : null;
  return payload?.data?.verified ?? null;
}
/** The official addresses for a temple job, best first, one that answers in front. */
async function officialTempleSites(goal, signal) {
  if (!isTempleJob(goal)) return [];
  let urls = templeSites(goal);
  const within = (ms) => (AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : signal);
  if (!urls.length) {
    const name = templeName(goal);
    if (!name) return [];
    try {
      const res = await fetch(`${API}/site-find`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }), signal: within(9000) });
      urls = [pickTempleSite(name, (await res.json())?.data?.results)].filter(Boolean);
    } catch { signal.throwIfAborted?.(); }
    return urls;
  }
  // Any answer will do, even one that can't be read from here.
  const best = await firstThatOpens(urls.flatMap(u => [u, otherWww(u)]), (u) => fetch(u, { mode: "no-cors", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: within(4500) }).then(() => true));
  signal.throwIfAborted?.();
  return [best, ...urls.filter(u => hostOf(u) !== hostOf(best))];
}
// Aimed at by position, a button or field still has the words the model read on it.
const named = (a) => {
  const words = String(a.on || a.field || "").replace(/\s+/g, " ").trim().slice(0, 80);
  return words && !a.item && ["click", "type", "paste"].includes(a.action) ? { ...a, item: words } : a;
};
const nearestNote = (found) => {
  if (!found?.places?.length) return " — couldn't be measured: where they are isn't known, or the map has none of these. Choose by the area they live in or named, else the main one, and say so in the summary.";
  const unknown = found.unknown?.length ? ` Not on the map: ${found.unknown.join(", ")}.` : "";
  return ` — nearest first${found.area ? ` from ${found.area}` : ""}: ${found.places.map(p => `${p.name} ${p.km} km`).join(", ")}.${unknown} Choose the first one that is offered.`;
};

const formatElapsed = (ms) => {
  const total = Math.max(0, Math.round(ms / 1000));
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
};

// A ticking "0m 42s" while a task runs; frozen at the final time once `until` is set.
function Elapsed({ since, until }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return <>{formatElapsed((until || now) - since)}</>;
}

// Preview-only instrumentation so the agent can actually "see" what it just
// built: without this, computer mode hands back an HTML string and never
// knows whether the page even renders — any script error, missing element,
// or broken layout is invisible to it. This script forwards runtime errors
// out of the sandboxed iframe via postMessage so the UI can show them and
// feed them back to the model for a fix pass.
const PREVIEW_ERROR_CAPTURE = `<script>(function(){
  // The preview frame is sandboxed without same-origin access, where merely
  // reading localStorage/sessionStorage throws — so a shop's cart or a saved
  // theme crashed the page. Give it working in-memory storage instead.
  function memoryStorage(){ var d = {}; return {
    getItem: function(k){ k = String(k); return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
    setItem: function(k, v){ d[String(k)] = String(v); },
    removeItem: function(k){ delete d[String(k)]; },
    clear: function(){ d = {}; },
    key: function(i){ return Object.keys(d)[i] || null; },
    get length(){ return Object.keys(d).length; }
  }; }
  ["localStorage", "sessionStorage"].forEach(function(name){
    try { window[name].getItem("x"); } catch (e) {
      try { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }); } catch (e2) {}
    }
  });
  function report(message){ try { window.parent.postMessage({ source: "vetroai-preview", type: "error", message: String(message) }, "*"); } catch (e) {} }
  window.addEventListener("error", function(e){ report((e.message || "Script error") + (e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : "")); });
  window.addEventListener("unhandledrejection", function(e){ report("Unhandled promise rejection: " + (e.reason && e.reason.message ? e.reason.message : e.reason)); });
  var origError = console.error;
  console.error = function(){ report(Array.prototype.slice.call(arguments).map(String).join(" ")); origError.apply(console, arguments); };
  // "Click to edit": while the parent turns it on, hovering outlines an
  // element and a click picks it (instead of following links or buttons).
  var editing = false, hovered = null;
  var style = document.createElement("style");
  style.textContent = ".__vetro-hover{outline:2px solid #D97757 !important;outline-offset:2px !important;cursor:crosshair !important;}";
  function setHover(el){ if (hovered) hovered.classList.remove("__vetro-hover"); hovered = el; if (el) el.classList.add("__vetro-hover"); }
  window.addEventListener("message", function(e){
    if (!e.data || e.data.source !== "vetroai-parent" || e.data.type !== "edit-mode") return;
    editing = !!e.data.on;
    if (editing && !style.parentNode) (document.head || document.documentElement).appendChild(style);
    if (!editing) setHover(null);
  });
  document.addEventListener("mouseover", function(e){ if (editing && e.target !== document.body && e.target !== document.documentElement) setHover(e.target); }, true);
  document.addEventListener("click", function(e){
    if (!editing) return;
    e.preventDefault(); e.stopPropagation();
    var el = e.target;
    setHover(null);
    var clone = el.cloneNode(true);
    try { window.parent.postMessage({ source: "vetroai-preview", type: "pick", tag: el.tagName.toLowerCase(), text: (el.innerText || el.getAttribute("alt") || "").trim().slice(0, 160), html: clone.outerHTML.slice(0, 1800) }, "*"); } catch (err) {}
  }, true);
})();</script>`;

function withPreviewErrorCapture(html) {
  const doc = String(html || "");
  if (/<head[^>]*>/i.test(doc)) return doc.replace(/<head[^>]*>/i, (tag) => `${tag}${PREVIEW_ERROR_CAPTURE}`);
  if (/<html[^>]*>/i.test(doc)) return doc.replace(/<html[^>]*>/i, (tag) => `${tag}${PREVIEW_ERROR_CAPTURE}`);
  return `${PREVIEW_ERROR_CAPTURE}${doc}`;
}

// Speaks each step as the agent takes it, so a run reads as something
// actually doing the work instead of a silent, unwatchable black box.
// Cancels any utterance still in flight rather than queuing — narration for
// the step 4 steps ago finishing mid-run-6 would be confusing, not helpful.
function narrateAction(text) {
  if (typeof window === "undefined") return;
  // Google's free voice via the backend; the browser voice if that fails.
  speakText(text, { rate: 1.05 });
}
function safeFilename(value, fallback) { return String(value || fallback).replace(/[^a-z0-9-_ ]/gi, "").trim().replace(/\s+/g, "-").slice(0, 54) || fallback; }
function downloadBlob(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename;
  document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadWordDocument(title, markdown) {
  const escaped = String(markdown || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/^### (.+)$/gm, "<h3>$1</h3>").replace(/^## (.+)$/gm, "<h2>$1</h2>").replace(/^# (.+)$/gm, "<h1>$1</h1>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
  const html = "<!doctype html><html><head><title>" + title + "</title><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;margin:42px;color:#222}h1{font-size:22pt}h2{font-size:16pt;margin-top:24px}h3{font-size:13pt;margin-top:18px}</style></head><body>" + escaped + "</body></html>";
  downloadBlob(html, "application/msword", safeFilename(title, "VetroAI-document") + ".doc");
}
function markdownTableToCsv(markdown) {
  const rows = String(markdown || "").split("\n").filter(line => /^\s*\|.*\|\s*$/.test(line))
    .map(line => line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim()));
  const data = rows.filter(row => !row.every(cell => /^:?-{3,}:?$/.test(cell)));
  return data.length ? data : [["VetroAI result"], [String(markdown || "").replace(/[#*_]/g, "")]];
}
function downloadSpreadsheet(title, markdown) {
  const csv = markdownTableToCsv(markdown).map(row => row.map(cell => JSON.stringify(String(cell))).join(",")).join("\r\n");
  downloadBlob("\ufeff" + csv, "text/csv;charset=utf-8", safeFilename(title, "VetroAI-spreadsheet") + ".csv");
}
async function requestCurrentLocation() {
  if (!window.isSecureContext || !navigator.geolocation) return { location: null, reason: "unsupported" };
  return new Promise(resolve => navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ location: { lat: Number(coords.latitude), lng: Number(coords.longitude), accuracy: Number(coords.accuracy) || null }, reason: null }),
    error => resolve({ location: null, reason: error?.code === 1 ? "denied" : error?.code === 3 ? "timeout" : "unavailable" }),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }
  ));
}
const READABLE_FILE = /\.(txt|md|csv|json|js|jsx|ts|tsx|py|java|cpp|c|html|css|xml|ya?ml)$/i;
const MAX_WORKSPACE_FILES = 200;

const DISPATCH_ACCEPT_KEY = "vetroai_dispatch_accept";

const makeTask = (title = "New task") => ({
  id: crypto.randomUUID?.() || String(Date.now()),
  title,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  messages: [],
  steps: [],
  status: "ready",
  files: []
});

const starterTasks = [
  { icon: Search, title: "Research, then the files", blurb: "A sourced report, a slide deck and a comparison sheet.", prompt: "Research the best electric scooters in India under ₹1.5 lakh. Cite the sources, then make a slide deck and a comparison spreadsheet with price, range, top speed and the catch." },
  { icon: LayoutTemplate, title: "Build a finished website", blurb: "A complete page you can preview, fix and download.", prompt: "Build a modern online store for a sneaker brand: sticky nav, hero, 8 products with photos, prices and ratings, a working cart, reviews, and a newsletter. It must look finished on a phone and a desktop. End with a closed HTML document." },
  { icon: FolderOpen, title: "Read the files I give you", blurb: "Summaries and a plan, not a dump of the text.", prompt: "Review the files I attach. Summarize what matters, list anything that conflicts, and give me a short action plan." },
  { icon: CalendarClock, title: "A job that runs itself", blurb: "Set once. It runs even when this tab is closed.", prompt: "Every morning at 8, send me today's top news in India and the cricket scores." },
];

const buildPlan = (prompt, files) => {
  const steps = [
    { id: "understand", label: "Understand the goal and constraints", status: "pending" },
    ...(files.length ? [{ id: "files", label: `Read ${files.length} attached file${files.length > 1 ? "s" : ""}`, status: "pending" }] : []),
    { id: "research", label: "Gather the required context and sources", status: "pending" },
    { id: "work", label: "Complete the requested work", status: "pending" },
    { id: "review", label: "Review the result and prepare delivery", status: "pending" }
  ];
  if (/\b(code|app|website|debug|fix|build)\b/i.test(prompt)) {
    steps[steps.length - 2] = { id: "work", label: "Build, inspect, and validate the solution", status: "pending" };
  }
  return steps;
};

function StepIcon({ status }) {
  if (status === "done") return <CheckCircle2 size={16} className="text-emerald-600" />;
  if (status === "active") return <Loader2 size={16} className="animate-spin text-amber-600" />;
  if (status === "failed") return <X size={16} className="text-red-500" />;
  return <Circle size={16} className="text-stone-300" />;
}

function safeLoadTasks() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
    return Array.isArray(parsed) ? settleInterruptedTasks(parsed) : [];
  } catch {
    return [];
  }
}

export default function ComputerUI({ onClose, onUpgrade, memories = [] }) {
  const [tasks, setTasks] = useState(safeLoadTasks);
  const [activeId, setActiveId] = useState(() => safeLoadTasks()[0]?.id || null);
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState([]);
  const [permission, setPermission] = useState("ask");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // Phones: the task list opens as a drawer over the page.
  const [drawer, setDrawer] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [dictating, setDictating] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [workspace, setWorkspace] = useState(null);
  const [workspaceFiles, setWorkspaceFiles] = useState([]);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [showCapabilities, setShowCapabilities] = useState(false);
  // "tasks" (the thread) or "scheduled" (Computer → Scheduled).
  // Opened from a Dispatch pairing link → start on Dispatch.
  const [view, setView] = useState(() => (peekPair() ? "dispatch" : "tasks"));
  const [scheduleDraft, setScheduleDraft] = useState("");
  const [scheduledUnread, setScheduledUnread] = useState(0);
  // The Pro offer when the usage limits run out.
  const [proGate, setProGate] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [screenControl, setScreenControl] = useState(false);
  const [narrate, setNarrate] = useState(() => {
    try { return localStorage.getItem("vetroai_computer_narrate") === "1"; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem("vetroai_computer_narrate", narrate ? "1" : "0"); } catch { /* storage unavailable */ }
  }, [narrate]);
  // Live view of what the screen-control agent is doing right now — deliberately
  // kept out of `tasks` state (which gets persisted to localStorage) so a run of
  // screenshots never gets written to disk or blows the storage quota.
  const [agentView, setAgentView] = useState(null);
  const hasDesktop = typeof window !== "undefined" && Boolean(window.vetroDesktop);
  const textareaRef = useRef(null);
  const fileRef = useRef(null);
  const endRef = useRef(null);
  const abortRef = useRef(null);
  const recognitionRef = useRef(null);

  const activeTask = useMemo(() => tasks.find(t => t.id === activeId) || null, [tasks, activeId]);
  const running = activeTask?.status === "running";
  const [starting, setStarting] = useState(false);
  const paused = activeTask?.status === "paused";

  useEffect(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify(tasks.map(t => ({ ...t, files: [] }))));
  }, [tasks]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeTask?.messages, activeTask?.steps]);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 170)}px`;
  }, [query]);

  useEffect(() => {
    if (view === "scheduled") return undefined;
    const api = schedulesApi(API);
    const check = () => api.list().then(d => setScheduledUnread(d.unread || 0)).catch(() => {});
    check();
    const id = setInterval(check, 120000);
    return () => clearInterval(id);
  }, [view]);

  /** Counts one run against the usage limits, or offers Pro and says no. */
  const allowRun = async () => {
    // Shown on the send button straight away, while the usage limits are checked.
    setStarting(true);
    const result = await startComputerRun(API).finally(() => setStarting(false));
    if (!result.allowed) {
      setProGate({ message: result.message, plan: result.plan, resetsAt: result.resetsAt });
      return false;
    }
    return true;
  };

  const patchTask = (id, updater) => {
    setTasks(prev => prev.map(t => t.id === id
      // The chat for tasks from the phone keeps its name, whatever runs in it.
      ? { ...(typeof updater === "function" ? updater(t) : { ...t, ...updater }), ...(t.dispatchThread ? { title: t.title } : {}), updatedAt: Date.now() }
      : t));
  };

  const newTask = () => {
    setView("tasks");
    setDrawer(false);
    const task = makeTask();
    setTasks(prev => [task, ...prev]);
    setActiveId(task.id);
    setQuery("");
    setFiles([]);
  };

  const removeTask = (id) => {
    if (running && id === activeId) abortRef.current?.abort();
    setTasks(prev => {
      const next = prev.filter(t => t.id !== id);
      if (id === activeId) setActiveId(next[0]?.id || null);
      return next;
    });
  };

  // `prefix` is the text already shown for this reply: a continuation of a
  // cut-off answer streams onto the end of it. `stepsFor`, when given, works
  // out the task's progress steps from the text so far.
  // `quiet`: nothing is shown as it streams (a screen-control step's raw JSON).
  const readStream = async (response, taskId, assistantId, prefix = "", stepsFor = null, { quiet = false, onText = null } = {}) => {
    const reader = response.body?.getReader();
    if (!reader) throw new Error("The server did not return a stream.");
    const decoder = new TextDecoder();
    let buffer = "";
    let content = prefix;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const rawLine of lines) {
        if (!rawLine.startsWith("data:")) continue;
        const raw = rawLine.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;
        try {
          const event = JSON.parse(raw);
          const type = event.type || (event.content ? "content" : "");
          const data = event.data ?? event.content;
          if (type === "content" && data) {
            content += data;
            onText?.(content);
            // The whole action is here: carry it out now, not when the
            // connection closes.
            if (quiet && /\}\s*(?:```\s*)?$/.test(content) && parseAgentAction(content)) {
              reader.cancel().catch(() => {});
              return content;
            }
            if (!quiet) patchTask(taskId, t => ({
              ...t,
              ...(stepsFor ? { steps: stepsFor(content, t.steps) } : {}),
              messages: t.messages.map(m => m.id === assistantId ? { ...m, content } : m)
            }));
          } else if (type === "clear") {
            // Backend is retrying with a fallback provider after the previous
            // one failed or stalled — drop whatever partial text it streamed.
            content = prefix;
            if (!quiet) patchTask(taskId, t => ({
              ...t,
              messages: t.messages.map(m => m.id === assistantId ? { ...m, content: prefix } : m)
            }));
          } else if (type === "sources" && Array.isArray(data)) {
            patchTask(taskId, t => ({
              ...t,
              messages: t.messages.map(m => m.id === assistantId ? { ...m, sources: data } : m)
            }));
          } else if (type === "browse" && data?.id) {
            // Each step of the browsing as the backend does it (lib/browseLog.js).
            patchTask(taskId, t => ({
              ...t,
              messages: t.messages.map(m => m.id === assistantId ? { ...m, browse: mergeBrowseEvent(m.browse, data) } : m)
            }));
          } else if (type === "status" && data) {
            patchTask(taskId, t => {
              const activeIndex = t.steps.findIndex(s => s.status === "active");
              if (activeIndex < 0) return t;
              return { ...t, steps: t.steps.map((s, i) => i === activeIndex ? { ...s, detail: String(data) } : s) };
            });
          } else if (type === "error" && data) {
            throw new Error(String(data));
          }
        } catch (error) {
          if (error instanceof SyntaxError) continue;
          throw error;
        }
      }
    }
    return content;
  };

  // `opts.task` / `opts.files` let a Dispatch request run in a task of its own,
  // without the composer's attachments; `opts.preApproved` means its run was
  // already been counted against the usage limits.
  const execute = async (prompt, display = "", opts = {}) => {
    // A fix or an edit of something already built continues that run.
    if (!display && !opts.preApproved && !(await allowRun())) return;
    const runFiles = opts.files ?? files;
    let task = opts.task || activeTask;
    if (!task) {
      task = makeTask(prompt.slice(0, 54));
      setTasks(prev => [task, ...prev]);
      setActiveId(task.id);
    }
    const taskId = task.id;
    const assistantId = `a-${Date.now()}`;
    const userMessage = { id: `u-${Date.now()}`, role: "user", content: prompt, ...(display ? { display } : {}) };
    const contextMessages = chatContext([...task.messages, userMessage]);
    // Once a task has produced a website, keep routing follow-ups (e.g. "fix
    // these errors") through Design mode even if the fix prompt itself
    // doesn't say "build a website" — otherwise a fix request silently
    // drops back to a plain code-chat reply instead of a full HTML redo.
    // The chat for tasks from the phone holds many things: there, only a
    // change asked for right after a website was built is about that website.
    const isSite = (m) => Boolean(m?.exports?.includes("website"));
    const hasWebsiteContext = task.dispatchThread
      ? isSite([...task.messages].reverse().find(m => m.role === "assistant")) && WEBSITE_CHANGE.test(prompt)
      : task.messages.some(isSite);
    const isWebsiteRequest = WEBSITE_REQUEST.test(prompt) || hasWebsiteContext;
    // A website build reports what is really being written (styling, each
    // section, scripts); other tasks move to "working" once the answer starts.
    // "do now", "go ahead": carry on from the thread, never research the words.
    const followUp = !display && isFollowUp(prompt);
    const plan = isWebsiteRequest
      ? buildSteps("")
      : buildPlan(prompt, runFiles).filter(s => !(followUp && s.id === "research")).map((s, i) => ({ ...s, status: i === 0 ? "active" : "pending" }));
    const workIndex = plan.findIndex(s => s.id === "work");
    const stepsFor = isWebsiteRequest
      ? (content) => buildSteps(content)
      : (_content, steps) => steps.map((s, i) => ({ ...s, status: i < workIndex ? "done" : i === workIndex ? "active" : s.status === "done" ? "done" : "pending", detail: i === workIndex ? s.detail : undefined }));
    const startedAt = Date.now();

    patchTask(taskId, t => ({
      ...t,
      title: t.messages.length ? t.title : (display || prompt).slice(0, 54),
      kind: "chat",
      goal: followUp || display ? t.goal : prompt,
      status: "running",
      files: runFiles.map(f => ({ name: f.name, size: f.size, type: f.type })),
      steps: plan,
      messages: [...t.messages, userMessage, { id: assistantId, role: "assistant", content: "", startedAt, website: isWebsiteRequest }]
    }));
    setQuery("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let taskPrompt = prompt;
      if (NEARBY_REQUEST.test(prompt)) {
        setLocationNotice("Requesting your precise location…");
        const result = await requestCurrentLocation();
        if (result.location) {
          const accuracy = Math.round(result.location.accuracy || 0);
          setLocationNotice("Location allowed" + (accuracy ? " (accuracy about " + accuracy + " m)." : "."));
          taskPrompt += "\n\n[USER-APPROVED CURRENT LOCATION] Latitude: " + result.location.lat + ", Longitude: " + result.location.lng + ". Use these coordinates only for this nearby request.";
        } else {
          const instruction = result.reason === "denied"
            ? "Location is blocked. Click the lock/site-controls icon beside the address bar, set Location to Allow, then retry."
            : "Location is unavailable. Check Windows Location Services or provide your city, locality, or PIN code.";
          setLocationNotice(instruction);
          taskPrompt += "\n\n[LOCATION UNAVAILABLE] " + instruction + " Do not guess the user's location.";
        }
      }
      const youtubeMatch = prompt.match(YOUTUBE_REQUEST);
      if (youtubeMatch) {
        const musicQuery = youtubePlayQuery(youtubeMatch[1] || youtubeMatch[2] || youtubeMatch[3] || "");
        const desktop = window.vetroDesktop;
        if (desktop?.playYouTube) {
          let status = await desktop.getStatus();
          if (!status?.enabled) status = await desktop.requestControl();
          if (status?.enabled) {
            const result = await desktop.playYouTube(musicQuery);
            taskPrompt += "\n\n[ACTION RESULT] The VetroAI desktop companion opened YouTube and " +
              (result.clicked ? "clicked the first video for: " : "opened search results for: ") +
              musicQuery + ". Report this result accurately.";
          } else {
            taskPrompt += "\n\n[ACTION RESULT] Desktop control was not approved, so VetroAI did not click YouTube. Ask the user to approve computer control.";
          }
        } else {
          // No companion, so nothing can click a search result — a web page is
          // not allowed to click inside youtube.com. Resolve the first result
          // on the backend instead and open the video itself, which plays with
          // no click at all. Falls back to the search page if that fails, so a
          // YouTube layout change degrades instead of breaking the feature.
          // Opened before the lookup, and blank: window.open only succeeds
          // inside the click's user activation, and awaiting a round trip to
          // the backend first outlives it. A blocked popup used to fall
          // through to navigating this whole app away mid-task.
          const tab = window.open("about:blank", "_blank");
          // Same protection "noopener" would give, but keeps the handle so the
          // tab can be pointed at the video once it's resolved.
          if (tab) tab.opener = null;

          let resolved = null;
          try {
            const lookup = await fetch(`${API}/youtube/resolve?q=${encodeURIComponent(musicQuery)}`, { signal: controller.signal });
            if (lookup.ok) {
              const payload = await lookup.json();
              if (payload?.success && payload.data?.watchUrl) resolved = payload.data;
            }
          } catch (error) {
            if (error.name === "AbortError") { tab?.close(); throw error; }
          }

          const youtubeUrl = resolved
            ? `${resolved.watchUrl}&autoplay=1`
            : "https://www.youtube.com/results?search_query=" + encodeURIComponent(musicQuery);
          if (tab) {
            tab.location.replace(youtubeUrl);
            taskPrompt += resolved
              ? `\n\n[ACTION RESULT] The video "${resolved.title || musicQuery}" was opened and is playing for: ${musicQuery}. Report that it is playing now — the user does not need to click anything.`
              : "\n\n[ACTION RESULT] The first video could not be resolved, so YouTube search results were opened for: " + musicQuery +
                ". The browser cannot click a result for the user — a web page is not allowed to click inside youtube.com. Do not claim the video was clicked or that it is playing." +
                " Tell the user plainly that they need to click the video themselves here, and that VetroAI's desktop app (" + COMPANION_DOWNLOAD_URL + ") can click it automatically instead.";
          } else {
            patchTask(taskId, t => ({
              ...t,
              status: "completed",
              steps: t.steps.map(step => ({ ...step, status: "done" })),
              messages: t.messages.map(message => message.id === assistantId
                ? { ...message, content: "Opening YouTube search for **" + musicQuery + "** in this tab…" }
                : message)
            }));
            window.location.assign(youtubeUrl);
            return;
          }
        }
      }
      // A whole single-file website runs well past the backend's default
      // 2,048-token reply, which cut it off mid-code (no closing fence, so no
      // preview). Ask for room up front.
      const searching = !isWebsiteRequest && (Boolean(directBrowseUrl(prompt)) || /\b(search|look up|find out|latest|news|compare)\b/i.test(prompt));
      const maxTokens = isWebsiteRequest ? "16384" : "8192";
      const sendChat = async (input, messages, first) => {
        const body = new FormData();
        body.append("provider", "gemini");
        // A full-site build gets routed through Design mode's battle-tested
        // single-file HTML system prompt instead of the generic task prompt below.
        body.append("mode", isWebsiteRequest ? "design" : searching ? "deep_search" : "code_exec");
        body.append("input", input);
        body.append("messages", JSON.stringify(messages));
        body.append("maxTokens", maxTokens);
        body.append("webSearch", first && !followUp ? "true" : "false");
        // When it searches, the backend opens and reads the pages too, and
        // reports each one as it goes (backend browseService.js). Not for a
        // website: its answer is a page, not a cited write-up.
        body.append("browse", first && !isWebsiteRequest && !followUp ? "true" : "false");
        // Continuations go to the backend like the first half did, not to
        // the in-browser Gemini bridge (public/gemini-puter-bridge.js).
        if (!first) body.append("route", "backend");
        body.append("safeMode", "true");
        body.append("systemPrompt", [
          "You are VetroAI Computer, a careful Cowork-style task agent.",
          "Work through the user's multi-step task and produce finished, useful deliverables.",
          "State what you actually did; never pretend to click, send, purchase, log in, edit local files, or access connected apps unless a real tool result proves it.",
          "For actions unavailable in this browser workspace, provide the exact next action for the user.",
          "Never ask the user to share a screenshot or to describe their screen: you cannot see it from here. If the task needs apps or the mouse and keyboard used, say in one line that turning on Screen control in the composer (VetroAI desktop app) does it for them, then do every part you can.",
          "A short follow-up such as \"do it now\", \"go ahead\" or \"continue\" means: carry on with the task already in this conversation. Never treat those words as a new topic.",
          "Prefer concise progress, source-aware research, and a final review checklist."
        ].join(" "));
        if (first) runFiles.forEach(file => body.append("files", file));
        const response = await fetch(`${API}/chat`, { method: "POST", body, signal: controller.signal });
        if (!response.ok) {
          let message = `Server error: ${response.status}`;
          try {
            const data = await response.json();
            message = data.message || data.error || message;
          } catch {}
          throw new Error(message);
        }
        return response;
      };

      patchTask(taskId, t => ({ ...t, steps: t.steps.map((s, i) => i === 0 ? { ...s, status: "done" } : i === 1 ? { ...s, status: "active" } : s) }));
      let reply = await readStream(await sendChat(taskPrompt, contextMessages, true), taskId, assistantId, "", stepsFor);

      // Still cut off inside a code block (odd number of fences): ask the
      // model to carry on from the exact point it stopped, and append that
      // to the same reply, so the website comes out whole.
      for (let pass = 0; pass < MAX_CONTINUATIONS && isCutOffInCode(reply); pass++) {
        patchTask(taskId, t => ({ ...t, steps: t.steps.map(s => s.status === "active" ? { ...s, detail: "Continuing the long response…" } : s) }));
        let more;
        try {
          more = await readStream(
            await sendChat(CONTINUE_PROMPT, [...contextMessages, { role: "assistant", content: reply }, { role: "user", content: CONTINUE_PROMPT }], false),
            taskId, assistantId, reply, stepsFor
          );
        } catch (error) {
          if (error.name === "AbortError") throw error;
          // Keep what was already written rather than failing the task.
          patchTask(taskId, t => ({ ...t, messages: t.messages.map(m => m.id === assistantId ? { ...m, content: reply } : m) }));
          break;
        }
        const added = stripRepeatedFence(more.slice(reply.length));
        if (!added.trim()) break;
        reply = reply + added;
        patchTask(taskId, t => ({ ...t, messages: t.messages.map(m => m.id === assistantId ? { ...m, content: reply } : m) }));
      }
      patchTask(taskId, t => ({
        ...t,
        status: "completed",
        steps: t.steps.map(s => ({ ...s, status: "done" })),
        messages: t.messages.map(message => message.id === assistantId ? {
          ...message,
          finishedAt: Date.now(),
          exports: [
            ...(WORD_REQUEST.test(prompt) ? ["word"] : []),
            ...(SHEET_REQUEST.test(prompt) ? ["spreadsheet"] : []),
            ...(isWebsiteRequest ? ["website"] : [])
          ]
        } : message)
      }));
      if (!opts.files) setFiles([]);
    } catch (error) {
      const stopped = error.name === "AbortError";
      patchTask(taskId, t => ({
        ...t,
        status: stopped ? "stopped" : "failed",
        steps: t.steps.map(s => s.status === "active" ? { ...s, status: stopped ? "pending" : "failed" } : s),
        messages: t.messages.map(m => m.id !== assistantId ? m
          : !m.content
            ? { ...m, finishedAt: Date.now(), content: stopped ? "Task stopped. You can edit the instruction and run it again." : `I couldn't complete this task: ${error.message}` }
            : { ...m, finishedAt: Date.now() })
      }));
    } finally {
      abortRef.current = null;
    }
  };

  // Feeds browser-observed errors from the live preview back to the model so
  // it can actually see and fix what it built, instead of the task ending the
  // moment the HTML is generated regardless of whether it works.
  const requestWebsiteFix = (html, errors) => {
    if (running || !errors.length) return;
    const errorList = errors.map((message, i) => `${i + 1}. ${message}`).join("\n");
    const prompt = [
      "The website you generated has runtime errors, caught live in the browser preview. Fix them and output the full corrected HTML document again in a single ```html code block — no diff, no explanation-only reply.",
      "",
      "Browser console errors:",
      errorList,
      "",
      "Current HTML:",
      "```html",
      html,
      "```"
    ].join("\n");
    execute(prompt, `Fix the ${errors.length} error${errors.length === 1 ? "" : "s"} in the preview`);
  };

  // "Click to edit": the user clicked part of the preview and said what to change.
  const requestWebsiteEdit = (html, pick, instruction) => {
    if (running || !instruction.trim()) return;
    const prompt = [
      `Change this part of the website: ${instruction.trim()}`,
      "",
      `The part I clicked (a <${pick.tag}>${pick.text ? ` showing "${pick.text}"` : ""}), as it is now:`,
      "```html",
      pick.html,
      "```",
      "",
      "Make this change (and only what it needs to stay consistent), keep everything else exactly as it is, and output the full updated HTML document in a single ```html code block.",
      "",
      "Current HTML:",
      "```html",
      html,
      "```",
    ].join("\n");
    execute(prompt, `${instruction.trim()} — on the ${pick.text ? `“${pick.text.slice(0, 40)}${pick.text.length > 40 ? "…" : ""}”` : pick.tag} I clicked`);
  };

  // One live link per task: publishing a newer version updates the same site.
  const publishWebsite = async (taskId, messageId, html) => {
    const task = tasks.find(t => t.id === taskId);
    patchMessage(taskId, messageId, m => ({ ...m, published: { ...m.published, status: "publishing", error: "" } }));
    try {
      const { id, url } = await publishSite({ html, title: task?.title || "Website", id: task?.siteId });
      patchTask(taskId, t => ({
        ...t,
        siteId: id,
        messages: t.messages.map(m => m.id === messageId ? { ...m, published: { status: "done", id, url, at: Date.now() } } : m),
      }));
    } catch (error) {
      patchMessage(taskId, messageId, m => ({ ...m, published: { ...m.published, status: "failed", error: error.message } }));
    }
  };

  // Drives the real mouse/keyboard through the VetroAI desktop companion:
  // screenshot -> ask the model for exactly one next action -> perform it -> repeat.
  // The companion's own permission dialog (desktop/main.cjs) is the actual consent
  // gate — approving it there is what lets any of computer:* IPC calls succeed at
  // all, and Ctrl+Shift+X always stops it immediately regardless of this loop.
  const lastPlace = useRef(null);
  const placeHere = useRef(null);
  const runComputerAgent = async (goal, opts = {}) => {
    if (!opts.preApproved && !(await allowRun())) return;
    // A job on a website is done in VetroAI's own browser window, with a mouse
    // and keyboard of its own: nothing the person does with theirs touches it.
    const browser = window.vetroDesktop.browser;
    const own = Boolean(browser) && isOwnBrowserJob(goal);
    const desktop = own ? browserHands(browser) : window.vetroDesktop;
    let task = opts.task || activeTask;
    if (!task) {
      task = makeTask(goal.slice(0, 54));
      setTasks(prev => [task, ...prev]);
      setActiveId(task.id);
    }
    const taskId = task.id;
    const assistantId = `a-${Date.now()}`;
    // `opts.shown`: what the person typed when it re-runs the last goal ("do it now").
    const userMessage = { id: `u-${Date.now()}`, role: "user", content: goal, ...(opts.shown ? { display: opts.shown } : {}) };
    const earlier = earlierNote(task.messages);
    const plan = [
      { id: "control", label: own ? "Open VetroAI's own browser" : "Get permission to use your screen", status: "active" },
      { id: "agent", label: own ? "Work on the page" : "Work on your screen", status: "pending" },
      // Not "Ready for your review" — a completed task already renders a
      // banner with exactly that wording, so the two read as a duplicate.
      { id: "review", label: "Report what was done", status: "pending" }
    ];

    patchTask(taskId, t => ({
      ...t,
      title: t.messages.length ? t.title : goal.slice(0, 54),
      kind: "screen",
      goal,
      status: "running",
      steps: plan,
      // The step history shows this run, not every run the task has had.
      actionHistory: [],
      messages: [...t.messages, userMessage, { id: assistantId, role: "assistant", content: "" }]
    }));
    setQuery("");

    const controller = new AbortController();
    abortRef.current = controller;

    const fail = (message) => {
      patchTask(taskId, t => ({
        ...t,
        status: "failed",
        steps: t.steps.map(s => s.status === "active" ? { ...s, status: "failed" } : s),
        messages: t.messages.map(m => m.id === assistantId ? { ...m, content: message, screenRun: { outcome: "failed", summary: message, steps: [], goal } } : m)
      }));
    };

    if (opts.place || !opts.carryOn) lastPlace.current = roundPlace(opts.place);
    if (!lastPlace.current && !placeHere.current && asksHere(goal, opts)) {
      const stopped = new Promise(resolve => controller.signal.addEventListener("abort", () => resolve(null), { once: true }));
      const found = await Promise.race([requestCurrentLocation(), stopped]);
      if (!found) {
        fail("Stopped.");
        abortRef.current = null;
        return;
      }
      placeHere.current = roundPlace(found.location);
    }

    if (own) {
      // No screen control to ask for: this window can't reach the person's
      // mouse, keyboard, files or other apps.
      try {
        await browser.start("Opening the page", { carryOn: Boolean(opts.carryOn) });
      } catch (error) {
        fail(`VetroAI's browser couldn't be opened: ${actionErrorText(error)}.`);
        abortRef.current = null;
        return;
      }
    } else {
      let status = await desktop.getStatus();
      if (!status?.enabled) status = await desktop.requestControl();
      if (!status?.enabled) {
        fail("Screen control wasn't approved, so VetroAI didn't touch your mouse or keyboard. Open the desktop companion and allow control when prompted, then try again.");
        abortRef.current = null;
        return;
      }
    }
    // Where the person is, when the task turns on it. The phone sends its own.
    // Here it is asked for before the work starts, once, and only when they
    // asked for something near them: a question in the middle covered the
    // screen being worked on.
    // (An answer sent later goes on from the place the task itself came with.)
    // It is set above, before anything is opened.
    let place = null;
    let area = "";
    const placeAsked = !wantsPlace(goal) ? Promise.resolve() : (async () => {
      place = lastPlace.current || placeHere.current;
      if (place) area = (await nearestPlaces({ places: [], ...place }, controller.signal))?.area || "";
    })().catch(() => {});
    patchTask(taskId, t => ({ ...t, steps: t.steps.map((s, i) => i === 0 ? { ...s, status: "done" } : i === 1 ? { ...s, status: "active" } : s) }));
    // The screen glows and the pill says what VetroAI is doing, only while it
    // works; Stop there (or Ctrl+Shift+X) ends the run at once, as "Stopped".
    const setWorking = (label) => desktop.setWorking?.(true, label).catch(() => {});
    setWorking("Looking at the screen…");
    const stopWatch = window.vetroDesktop.onStatus?.((s) => { if (own ? s?.stopped : !s?.enabled) controller.abort(); });
    // VetroAI steps aside so the agent sees the desktop and its apps, not
    // VetroAI's own window (with its live copy of the screen inside it).
    if (desktop.stepAside) await desktop.stepAside().catch(() => {});

    const log = [];
    const said = [];
    // A web search opens on the results page first. Clicking the search box
    // and typing was the step that missed. A mail opens Gmail compose already
    // filled in, so the only click left is Send. WhatsApp is opened so the
    // search is of chats, not of the web.
    const talk = own ? null : chatJob(goal); // a conversation to hold for them
    const waJob = own ? null : talk ? (talk.app === "whatsapp" ? { contact: talk.contact, message: "" } : null) : whatsAppJob(goal);
    const mailUrl = own || talk ? "" : mailComposeUrl(goal);
    // A spreadsheet or a document to fill in: the facts for it are looked up
    // all at once while it opens, and written in one go (lib/sheetWork.js).
    const sheetJob = !own && !talk && !mailUrl && isSheetJob(goal);
    const listJob = sheetJob || (!own && !talk && !mailUrl && isDocJob(goal));
    const book = sheetBook(goal);
    let facts = listJob && !opts.carryOn && needsFacts(goal) ? lookUpTable(API, sheetSubject(goal), { signal: controller.signal }) : null;
    facts?.catch(() => {});
    const newSheet = listJob && !opts.carryOn && (sheetJob || facts) ? newSheetApp(goal) : null;
    let tablesMissed = 0;
    let sheetOpened = null; // { google } once the new sheet was opened
    const searchUrl = own || listJob || mailUrl || talk || isTempleJob(goal) ? "" : directBrowseUrl(goal);
    // An application begins on the official website, not on whatever a search shows.
    // A temple's official website is known, or found, before anything is opened.
    const templeUrls = talk || waJob || givenLinks(goal).length ? [] : await officialTempleSites(goal, controller.signal);
    const officialUrl = own || listJob || mailUrl || searchUrl || waJob || talk ? "" : templeUrls[0] || officialStart(goal);
    const openUrl = mailUrl || searchUrl || officialUrl;
    // Only trusted websites, or one whose link the person gave in this chat.
    const gate = siteGate({
      words: [goal, ...task.messages.filter(m => m.role === "user").map(m => m.display || m.content)],
      strict: isStrictJob(goal),
      verify: (host) => verifySite(host, controller.signal),
    });
    let refusals = 0;
    let searches = 0;
    let leftButtons = 0;
    let otherSeats = 0;
    let chessTurns = 0;
    // Its download is done by the time the board is on the screen.
    if (isChessJob(goal)) import("../../utils/stockfish").then(m => { m.warmUpStockfish("lite"); m.warmUpStockfish("full"); }).catch(() => {});
    const reviewsSeen = reviewCheck(goal);
    const careful = carefulSteps(goal, { check: isBookingJob(goal) ? BOOKING_CHECK : "", official: isOfficialJob(goal) });
    let heldBack = 0;
    const chat = talk ? conversation(goal, talk, { said: task.messages.filter(m => m.role === "user").map(m => m.content).join("\n") }) : null;
    let quietSince = Date.now();
    let notBegun = 0;
    let falseAlarms = 0; // looked at the chat again, and nothing new was there
    const askedFor = new Map(); // details it wanted to make up -> how often
    let lastSafe = "";
    let leaving = false;
    let openedWhatsApp = false;
    if (own) {
      // Straight to the site. Carrying on, the page it stopped at is still
      // open, with everything filled in so far.
      const page = opts.carryOn ? await browser.look().catch(() => null) : null;
      const first = page?.url ? "" : (templeUrls[0] || startPage(goal));
      if (first) {
        try {
          gate.opened(first);
          await browser.act({ action: "open", url: first });
          log.push(`Opened ${first}`);
          said.push(`Opened ${first}`);
        } catch (error) {
          log.push(`Open ${first} — failed: ${actionErrorText(error)}`);
        }
      }
    } else if (openUrl && desktop.openApp) {
      setWorking(mailUrl ? "Opening Gmail" : officialUrl ? "Opening the website" : "Opening the search");
      try {
        await performDesktopAction(desktop, { action: "open", url: openUrl });
        log.push(mailUrl ? `Opened Gmail compose: ${mailUrl}` : officialUrl ? `Opened ${officialUrl}` : `Opened the search directly: ${searchUrl}`);
        said.push(mailUrl ? "Opened the email, ready to send" : officialUrl ? `Opened ${officialUrl}` : "Opened the search results");
      } catch { /* the model can still open it */ }
    } else if (newSheet && desktop.openApp) {
      const what = sheetJob ? "a spreadsheet" : newSheet.app || "a document";
      setWorking(`Opening ${what}`);
      const open = (one) => performDesktopAction(desktop, { action: "open", ...one }).then(() => {
        log.push(`Opened ${one.app || one.url} for a new empty ${sheetJob ? "sheet" : "document"}`);
        said.push(`Opened ${what}`);
        if (sheetJob) sheetOpened = { google: Boolean(one.url) };
      });
      try {
        await open(newSheet);
      } catch (error) {
        log.push(`Open ${newSheet.app || newSheet.url} — failed: ${actionErrorText(error)}`);
        // No Excel on this computer, and they didn't ask for Excel: Google Sheets does the same.
        if (sheetJob && newSheet.app && !/\b(?:excel|libre ?office)\b/i.test(goal)) await open({ url: NEW_GOOGLE_SHEET }).catch(() => {});
      }
    } else if (!openUrl && waJob && desktop.openApp) {
      setWorking("Opening WhatsApp");
      try {
        await performDesktopAction(desktop, { action: "open", app: "WhatsApp" });
        openedWhatsApp = true;
        log.push("Opened WhatsApp");
        said.push("Opened WhatsApp");
      } catch { /* the model can still open it */ }
    }
    const live = () => ({ outcome: "running", summary: "", steps: [...said], goal });
    const renderLog = () => {
      const tail = said.length > 25 ? said.slice(said.length - 25) : said;
      const skipped = said.length - tail.length;
      const lines = tail.map((line, i) => `${skipped + i + 1}. ${line}`);
      return (skipped ? `_(${skipped} earlier step${skipped > 1 ? "s" : ""} not shown)_\n` : "") + lines.join("\n");
    };
    // Each action taken (in the model's grid coordinates) and whether the
    // next screenshot showed any change, for spotting a run that is stuck.
    const history = [];
    let previousThumb = null;
    let previousPage = "";
    // The model said it's finished: the next step looks at a fresh screenshot
    // before that is believed.
    let confirming = false;
    let busy = 0; // waits in a row for a busy model or a lost connection
    let unreadable = 0; // replies in a row that weren't an action
    let outcome = null; // { kind: "done" | "failed", summary }
    let actionErrors = 0;
    let replans = 0;
    let mouseExcuses = 0;
    let waits = 0;
    let stuckAt = 0; // how many actions there were when it was told so
    let careAsked = false; // the quick model left this step to the careful one
    let freshLooks = 0; // in a row: the screen became another one while the model thought
    let freshInAll = 0;
    const begunAt = new Date(); // (the same words every step: the model needn't read them anew)
    const notes = noteBook(); // what it saw on screens that are gone
    const loops = loopWatch(goal); // scrolling on and on, or going round in circles

    try {
      // "Open Notepad and write …" is open, then type. No screenshot, no model
      // call — that call is what died once the vision model used its daily cap.
      const seen = async () => screenThumb(await desktop.screenshot());
      let beforeTyping = null;
      let keysRan = false; // WhatsApp's quick keys, all of them
      const script = !own && !openUrl && !newSheet && desktop.openApp && !talk ? scriptedDesktopPlan(goal) : null;
      const waSteps = !script && openedWhatsApp && waJob?.contact ? whatsAppSteps(waJob) : null;
      if (script) {
        try {
          for (const action of script) {
            if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
            if (action.action === "done") {
              outcome = { kind: "done", summary: action.summary || "" };
              said.push("Done");
              break;
            }
            setWorking(action.action === "open" ? `Opening ${action.app}` : "Typing");
            await performDesktopAction(desktop, action);
            said.push(action.action === "open" ? `Opened ${action.app}` : "Wrote the text");
            patchTask(taskId, t => ({
              ...t,
              messages: t.messages.map(m => m.id === assistantId ? { ...m, content: renderLog(), screenRun: live() } : m),
            }));
            if (action.action === "open") beforeTyping = await untilSettled(seen);
            else {
              await new Promise(resolve => setTimeout(resolve, 300));
              // Something over the app took the keys: not done, so look.
              if (!showedUp(beforeTyping, await seen())) throw new Error("the text didn't show up");
            }
          }
        } catch (error) {
          if (error?.name === "AbortError" || isControlStopped(error)) throw error;
          log.push(`The direct steps didn't finish (${actionErrorText(error)}): something may be in the way`);
          said.push("The direct steps didn't finish, so it looked at the screen");
        }
      } else if (waSteps) {
        // Search and send with WhatsApp's own keys. The screenshot afterwards
        // still has to show the right chat, so this does not finish the run.
        const label = {
          wait: "Waiting for WhatsApp",
          key: "Opening the chat",
          type: "Typing in WhatsApp",
        };
        try {
          for (const action of waSteps) {
            if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
            if (action.action === "settle") {
              setWorking("Waiting for WhatsApp");
              beforeTyping = await untilSettled(seen);
              continue;
            }
            if (action.action === "landed") {
              if (!showedUp(beforeTyping, await seen())) throw new Error("the name didn't show up");
              continue;
            }
            setWorking(action.action === "type" ? (action.text === waJob.contact ? `Searching ${waJob.contact}` : "Typing the message") : (label[action.action] || "WhatsApp"));
            await performDesktopAction(desktop, action);
          }
          keysRan = true;
          const line = waJob.message
            ? `Searched WhatsApp for "${waJob.contact}", opened the chat, and pressed Enter to send "${waJob.message}"`
            : `Searched WhatsApp for "${waJob.contact}" and opened the chat`;
          log.push(line);
          said.push(line);
          patchTask(taskId, t => ({
            ...t,
            messages: t.messages.map(m => m.id === assistantId ? { ...m, content: renderLog(), screenRun: live() } : m),
          }));
        } catch (error) {
          if (error?.name === "AbortError" || isControlStopped(error)) throw error;
          log.push("Something is in the way in WhatsApp: the search didn't work and the message is not sent yet");
          said.push("Something was in the way in WhatsApp, so it looked at the screen");
        }
      }
      // One step past the limit only to check a "done" given on the last step.
      // (Waiting for an update or a download doesn't use the steps up; loopWatch limits it.)
      if (facts) {
        setWorking("Looking up the facts for the table");
        // The sheet is made ready meanwhile, so the rows go in the moment they are there.
        const ready = sheetOpened && !mayReplace(goal) ? sheetReady(desktop, { ...sheetOpened, stopped: () => controller.signal.aborted }).catch(() => false) : null;
        const table = await facts;
        facts = null;
        if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
        if (table) {
          book.give(table);
          said.push(`Looked up ${table.rows.length - 1} rows${table.source ? ` (${table.source.split(",")[0]})` : ""}`);
          if (await ready) {
            const { rows } = book.rowsFor({ rows: "ready" });
            setWorking(`Writing ${rows.length} rows`);
            const quickly = () => writeFresh(desktop, { rows, ...sheetOpened }, {
              stopped: () => controller.signal.aborted,
              onRows: (n) => setWorking(`Wrote ${n} of ${rows.length} rows`),
            });
            const wrote = await quickly().then(async (first) => {
              // Nothing went in (it was still opening): once more, when it is still an empty sheet.
              if (first.ok || first.written || !await sheetReady(desktop, { ...sheetOpened, forMs: 4000, stopped: () => controller.signal.aborted })) return first;
              return quickly();
            }).catch((error) => {
              if (isControlStopped(error) || controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
              return { ok: false, written: 0, error: actionErrorText(error) };
            });
            book.wrote(rows.slice(0, wrote.written), true);
            if (wrote.written) said.push(`Wrote ${wrote.written} rows${wrote.ok ? " and checked them" : ""}`);
            // (Not a new sheet after all: the agent looks at the screen, as before.)
            if (wrote.fresh !== false) log.push(describeAgentAction({ action: "write_table", rows }) + tableNote(wrote, rows));
            const finished = wrote.ok && book.whole ? sheetDone(goal, book.whole) : "";
            if (finished) outcome = { kind: "done", summary: finished };
          }
        } else log.push("The facts for the table couldn't be looked up in one go: try get_table with other words, or look on a trusted website");
      }

      for (let step = 0; (step - waits < MAX_AGENT_STEPS || confirming) && !outcome; step++) {
        if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");

        // Its own browser also says what is on the page: each button, link
        // and field by name, so nothing has to be aimed at.
        let page = own ? await lookPatiently(() => browser.look(), { tries: 3 }) : null;
        // A click, an advert or a redirect may have led anywhere. A site that
        // can't be trusted is left before anything on it is read or filled in.
        if (own) {
          let place = await gate.landed(page.url);
          if (!place.ok) {
            // It may only be passing through on the way to the real page.
            await new Promise(resolve => setTimeout(resolve, 1200));
            page = await lookPatiently(() => browser.look(), { tries: 3 });
            place = await gate.landed(page.url);
          }
          if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
          if (!place.ok) {
            log.push(refusedNote(place.host));
            // The click did something: this isn't being stuck on the same page.
            const led = history[history.length - 1];
            if (led && led.changed === null) led.changed = true;
            said.push(`Left ${place.host}: not a website it can trust`);
            setWorking("Leaving a website it can't trust");
            if (++refusals >= MAX_SITE_REFUSALS) {
              outcome = { kind: "failed", summary: "I couldn't find a website for this that I can trust, so I stopped.", needs: NEEDS_LINK };
              break;
            }
            // Back keeps what was filled in; when that doesn't leave it, the last good page is opened again.
            const back = page.tabs?.length > 1 ? { action: "close_tab" } : leaving ? { action: "open", url: lastSafe || "https://www.google.com/" } : { action: "key", key: "LEFT", modifiers: ["ALT"] };
            leaving = !leaving;
            await browser.act(back).catch(() => {});
            continue;
          }
          leaving = false;
          if (page.url) lastSafe = page.url;
        }
        let shotDataUrl = page ? page.image : await lookPatiently(() => desktop.screenshot(), { ready: async (shot) => !isBlank(await screenThumb(shot)) });
        const shotAt = Date.now();
        // The pointer stays where it was until the next move, so it glides on from there.
        setAgentView(prev => ({ taskId, own, screenshot: shotDataUrl, action: null, step: step + 1, target: prev?.taskId === taskId && !prev.done ? prev.target : null }));
        let [{ blob: shotBlob, width: shotWidth, height: shotHeight }, thumb] = await Promise.all([
          prepareScreenshotForModel(shotDataUrl),
          screenThumb(shotDataUrl),
        ]);
        // Looked at so soon that the last action may not show yet: a moment
        // more, before it is called a click that missed.
        if (!own && history.at(-1)?.changed === null && thumb && previousThumb && changedPixels(previousThumb, thumb) <= UNCHANGED_AT_MOST) {
          await new Promise(resolve => setTimeout(resolve, 200));
          shotDataUrl = await lookPatiently(() => desktop.screenshot(), { ready: async (shot) => !isBlank(await screenThumb(shot)) });
          [{ blob: shotBlob, width: shotWidth, height: shotHeight }, thumb] = await Promise.all([prepareScreenshotForModel(shotDataUrl), screenThumb(shotDataUrl)]);
        }
        // Its own browser also shows changes a picture can't (further down the page).
        const pageKey = page ? JSON.stringify([page.url, page.title, page.items.map(({ x, y, ...item }) => item)]) : "";
        // Did the last action change anything? The model is told, so a click
        // that missed isn't taken for one that worked.
        const last = history[history.length - 1];
        if (last && last.changed === null && thumb && previousThumb) {
          last.changed = changedPixels(previousThumb, thumb) > UNCHANGED_AT_MOST || pageKey !== previousPage;
          if (!last.changed) {
            log[last.logIndex] += " — nothing on the screen changed";
            if (typeof last.saidIndex === "number") said[last.saidIndex] += " (nothing changed)";
            if (last.line) chat.unsent(last.line); // the click missed: that message never went out
          }
        }
        previousThumb = thumb;
        previousPage = pageKey;
        // The model is told once to go about it another way before the run ends.
        if (isStuck(history) && (!stuckAt || history.length >= stuckAt + 3)) {
          stuckAt = history.length;
          log.push(STUCK_NOTE);
        } else if (isStuck(history) && history.length > stuckAt) {
          const tried = humanStep(history[history.length - 1].action).toLowerCase();
          outcome = { kind: "failed", summary: `the same step (${tried}) changed nothing three times, so it stopped instead of guessing.` };
          setAgentView(prev => (prev ? { ...prev, action: "Stopped: the same action changed nothing three times", target: null } : prev));
          break;
        }

        const recentLog = log.length > AGENT_LOG_WINDOW ? log.slice(log.length - AGENT_LOG_WINDOW) : log;
        const skippedCount = log.length - recentLog.length;
        // The page where they pay: checked against the goal now, not a step later.
        const atPayment = own && !confirming && step >= 1 && isBookingJob(goal) && isPayPage(page);
        // What stays the same all along comes first, and the model is told
        // where it ends, so that it is read once and not every step.
        const quick = !needsCare({ own, goal, page, log, confirming, atPayment, unreadable, asked: careAsked });
        careAsked = false;
        // An everyday job in its own browser: the short rules, and what this
        // page calls for. Official papers and temples keep the long ones.
        const brief = own && !quick && !isOfficialJob(goal) && !isStrictJob(goal) && !templeUrls.length && !sheetJob && !listJob && !isChessJob(goal);
        const steady = (brief ? [
          CAREFUL_RULES, `Goal: ${goal}`, earlier, personNote({ memories, place, area, now: begunAt }),
          isChoosing(page) && !atPayment ? reviewInstructions(goal) : "",
          hasSeats(page) && !atPayment ? seatInstructions(goal) : "",
          ...situationNotes(goal),
        ] : quick ? [QUICK_RULES, `Goal: ${goal}`, earlier, personNote({ memories, place, area, now: begunAt })] : [
          `Goal: ${goal}`,
          earlier,
          personNote({ memories, place, area, now: begunAt }),
          GRID_INSTRUCTIONS,
          ...(own ? [BROWSER_INSTRUCTIONS] : [...(desktop.openApp ? [OPEN_INSTRUCTIONS] : []), TYPE_INSTRUCTIONS, TASK_INSTRUCTIONS, BLOCKER_INSTRUCTIONS]),
          batchInstructions(own),
          ...(own ? [AHEAD_INSTRUCTIONS] : []),
          EXPECT_INSTRUCTIONS,
          NOTE_INSTRUCTIONS,
          FINISH_INSTRUCTIONS,
          decideInstructions(goal),
          WHOSE_WORDS,
          FACTS_INSTRUCTIONS,
          ...(own || isOfficialJob(goal) || isBookingJob(goal) ? [CARE_INSTRUCTIONS] : []),
          ...(isBookingJob(goal) ? [EXACT_INSTRUCTIONS] : []),
          reviewInstructions(goal),
          seatInstructions(goal),
          TRUSTED_SITE_INSTRUCTIONS,
          ...(own ? [] : [SITE_ON_SCREEN_INSTRUCTIONS]),
          ...(isOfficialJob(goal) ? [OFFICIAL_JOB_INSTRUCTIONS] : []),
          ...(isStrictJob(goal) ? [STRICT_INSTRUCTIONS] : []),
          ...(templeUrls.length ? [templeNote(templeUrls)] : []),
          ...(own || wantsPlace(goal) ? [NEAREST_INSTRUCTIONS] : []),
          ...situationNotes(goal),
          sheetJob ? SHEET_ON_SCREEN : listJob ? DOC_INSTRUCTIONS : "",
          isChessJob(goal) ? chessInstructions(goal) : "",
        ]).filter(Boolean).join("\n\n");
        const stepPrompt = [
          steady,
          recentLog.length
            ? `${skippedCount ? `(${skippedCount} earlier step${skippedCount > 1 ? "s" : ""} omitted)\n` : ""}Most recent actions:\n${recentLog.map((line, i) => `${skippedCount + i + 1}. ${line}`).join("\n")}`
            : "No actions taken yet — this is the first step.",
          officialUrl ? `${officialUrl} is already open in the browser: go on from there.` : "",
          searchUrl ? `The search is already open at ${searchUrl}. Do not click a search box and do not search again. Read what is on screen and finish the rest of the goal.` : "",
          mailUrl ? "Gmail compose is already open with the recipient and their exact words. Click Send. Do not change the words and do not search again." : "",
          talk ? chatRules(goal, talk, { opened: keysRan, begun: chat.lines.length > 0 }) : "",
          appTaskNote(goal, { keysRan, chat: Boolean(talk) }),
          // The last action is held to what the model said it would do.
          ...(confirming ? [CONFIRM_PROMPT, ...(talk ? [CHAT_DONE_CHECK] : []), ...(isBookingJob(goal) ? [BOOKING_CHECK] : [])] : [checkLastAction(history[history.length - 1]), atPayment ? BOOKING_CHECK : ""].filter(Boolean)),
          ...(page ? [`THE PAGE: ${page.title || "(no title)"} — ${page.url || "(nothing open yet)"}\nON THE PAGE:\n${itemList(page.items) || "(nothing to click yet; use the picture, or wait)"}`] : []),
          own ? ((quick || brief) && !(page?.tabs?.length > 1) ? "" : tabsNote(page?.tabs)) : SCREEN_TABS,
          page?.downloads?.length ? `FILES: ${page.downloads.map(d => `${d.name} (${d.state})`).join("; ")}. Nothing has to be saved by hand.` : "",
          notes.text(),
          listJob ? book.text() : "",
          loops.warning(),
          unreadable ? ACTION_ONLY_PROMPT : "",
          own && !quick && !brief ? WRITE_AHEAD : "",
          "Reply with exactly one JSON object for the next step, per your instructions."
        ].filter(Boolean).join("\n\n");

        const body = new FormData();
        // NOT "gemini" — public/gemini-puter-bridge.js globally intercepts any
        // /api/chat request with provider=gemini and reroutes it through
        // client-side Puter.js, which never sees the `files` field at all. That
        // would silently blind the agent — it'd "decide" actions without ever
        // actually seeing the screenshot. AIOrchestrator already forces the
        // real backend Gemini adapter for mode=computer_use regardless of what
        // provider is requested (see isComputerUse in processRequest), so leave
        // this as "auto" and let the backend choose.
        body.append("provider", "auto");
        body.append("mode", "computer_use");
        body.append("steady", String(steady.length));
        if (own) body.append("step", quick ? "quick" : "own");
        body.append("messages", JSON.stringify([{ role: "user", content: stepPrompt }]));
        body.append("safeMode", "true");
        body.append("files", shotBlob, "screen.jpg");

        // One busy moment (a 429, a server waking up, a dropped connection)
        // used to end the whole run; the step is tried again first.
        let response = null;
        let raw = "";
        let rest = null; // the end of a reply already being acted on
        let movedOn = null;
        // While it thinks the screen is watched on. When it becomes another
        // one, this question is dropped and the new picture is asked about.
        const thisStep = new AbortController();
        const stopToo = () => thisStep.abort();
        controller.signal.addEventListener("abort", stopToo, { once: true });
        const stopEye = freshLooks >= MAX_FRESH_LOOKS || freshInAll >= MAX_FRESH_LOOKS_IN_ALL || confirming ? () => {} : watchWhileThinking({
          sleep: steadySleep, everyMs: own ? 700 : 300, forMs: own ? 2200 : 4000,
          look: own ? () => browser.look() : async () => { const image = await desktop.screenshot(); return { image, thumb: await screenThumb(image) }; },
          changed: (frame) => (own ? pageChanged(page, frame) : changedPixels(thumb, frame.thumb) > CHANGED_BY_HAND),
          still: (a, b) => (own ? pageSign(a) === pageSign(b) : changedPixels(a.thumb, b.thumb) <= CHANGED_BY_HAND / 4),
          onFrame: (frame) => setAgentView(prev => (prev && !prev.done ? { ...prev, screenshot: frame.image } : prev)),
          onChange: stopToo,
        });
        try {
        for (let attempt = 0; ; attempt++) {
          let retryable = false;
          try {
            response = await fetch(`${API}/chat`, { method: "POST", body, signal: thisStep.signal });
            if (response.ok) break;
            retryable = retryableStatus(response.status);
            if (!retryable || attempt >= STEP_RETRY_DELAYS_MS.length) {
              const data = await response.json().catch(() => ({}));
              throw new Error(data.message || `Server error: ${response.status}`);
            }
          } catch (error) {
            if (error.name === "AbortError" || thisStep.signal.aborted) throw error;
            // fetch itself failing is the network; anything else is final.
            if (!(retryable || error instanceof TypeError) || attempt >= STEP_RETRY_DELAYS_MS.length) throw error;
          }
          setWorking("Connection busy, trying again…");
          await new Promise(resolve => setTimeout(resolve, STEP_RETRY_DELAYS_MS[attempt]));
          if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
        }
        // Acted on while it is still being written: what comes last only says
        // what the next picture will show.
        let onEarly = null;
        const early = new Promise(resolve => { onEarly = resolve; });
        const whole = readStream(response, taskId, assistantId, "", null, {
          quiet: true,
          onText: (text) => {
            // (Is their screen still the one it looked at? Asked while it writes.)
            if (!own) movedOn ??= replans < 1 ? screenMovedOn(desktop, thumb, screenThumb) : null;
            const ready = own ? earlyAction(text, parseAgentAction) : null;
            // A choice by reviews says so in the reply: read it all when it isn't there yet.
            if (ready && (quick || !(ready.action === "click" && !ready.reviewed && reviewInstructions(goal)))) onEarly(JSON.stringify(ready));
          },
        });
        raw = await Promise.race([whole, early]);
        rest = whole.catch(() => "");
        busy = 0;
        freshLooks = 0;
        } catch (error) {
          if (thisStep.signal.aborted && !controller.signal.aborted) {
            freshLooks++;
            freshInAll++;
            waits++;
            // (The last action did do something, only later than the look.)
            const led = history.at(-1);
            if (led && !led.line && led.changed === false) {
              led.changed = true;
              log[led.logIndex] = log[led.logIndex].replace(/ — nothing on the screen changed$/, "");
              if (typeof led.saidIndex === "number") said[led.saidIndex] = said[led.saidIndex].replace(/ \(nothing changed\)$/, "");
            }
            continue;
          }
          // Busy for a minute, or the internet gone for a moment: the task waits
          // and goes on where it was, instead of ending half done.
          const pause = controller.signal.aborted || error?.name === "AbortError" ? 0 : busyWait(error);
          if (!pause || ++busy > MAX_BUSY_WAITS) throw error;
          waits++;
          setWorking("The AI is busy. Going on in a moment…");
          for (let ms = 0; ms < pause && !controller.signal.aborted; ms += 1000) await steadySleep(1000);
          continue;
        } finally {
          stopEye();
        }
        const parsed = parseAgentAction(raw);
        if (!parsed) {
          // Words instead of an action: nothing was done, so it is asked again
          // with a fresh look before the run is given up.
          if (++unreadable > MAX_UNREADABLE_REPLIES) throw new Error("VetroAI didn't return a usable action, so it stopped rather than guess.");
          continue;
        }
        unreadable = 0;
        notes.add(parsed.note);
        // Not a step for the quick model: the careful one looks at the same page.
        if (quick && handsOver(parsed)) {
          careAsked = true;
          waits++;
          continue;
        }
        // A retyped field is replaced, not added to; a sum's × is typed as *.
        const chain = [];
        for (const one of actionChain(parsed, { ahead: own })) {
          chain.push(named(withItem(prepareTypeAction(normalizeKeyAction(one), [...history.flatMap(h => h.chain || [h.action]), ...chain], { keep: listJob }), page?.items)));
        }
        // (A line break would send a chat message in halves.)
        if (chat) for (const a of chain) if (a.action === "type") a.text = String(a.text || "").replace(/\s*\n+\s*/g, " ");
        let action = chain[0];

        // "The user is moving the mouse, so I stopped" isn't an ending.
        if (blamesMouse(action) && mouseExcuses < MAX_MOUSE_EXCUSES) {
          mouseExcuses++;
          log.push(KEEP_GOING_NOTE);
          continue;
        }

        if (action.action === "done" && doneVerdict(action) !== "failure") {
          const why = listJob ? book.unfinished() : "";
          if (why) { log.push(why); continue; }
        }
        if (action.action === "done") {
          const failed = doneVerdict(action) === "failure";
          // The screen it just looked at already shows its last step working:
          // a second look is one more slow round trip for the same picture.
          const lastStep = history[history.length - 1];
          // (Its own browser waits for each action to finish, so the picture
          // the model just judged is already a fresh one.)
          // A booking is always held against what was asked for once more.
          const settled = !failed && !confirming && !talk && (!isBookingJob(goal) || atPayment) && (own ? step >= 1 : lastStep?.changed === true && step >= 2);
          const needs = failed ? String(action.needs || "").replace(/\s+/g, " ").trim().slice(0, 300) : "";
          const description = needs ? `Needs from you: ${needs}` : failed ? `Stopped: ${action.summary || "it couldn't go on"}`
            : confirming || settled ? "Checked the screen: the goal is reached"
            : "Said the goal is reached — checking the screen again";
          log.push(description);
          if (failed || confirming || settled) said.push(needs ? "Stopped to ask you for something" : failed ? "Stopped" : "Checked the screen: done");
          setAgentView(prev => (prev ? { ...prev, action: description, target: null } : prev));
          patchTask(taskId, t => ({
            ...t,
            steps: t.steps.map(s => s.id === "agent" ? { ...s, detail: description } : s),
            messages: t.messages.map(m => m.id === assistantId ? { ...m, content: renderLog(), screenRun: live() } : m),
            actionHistory: [...(t.actionHistory || []), { index: step + 1, description, screenshot: shotDataUrl }]
          }));
          if (failed) outcome = { kind: "failed", summary: action.summary || (needs ? "" : "it couldn't go on."), needs };
          else if (confirming || settled) outcome = { kind: "done", summary: action.summary || "" };
          else {
            // Believed only when a fresh screenshot shows it too.
            confirming = true;
            await new Promise(resolve => setTimeout(resolve, 600));
          }
          continue;
        }
        confirming = false;

        // An address it wants to open, and the one it says it is on, are
        // checked first. On a site that can't be trusted it may only leave.
        const wanted = chain.map(a => (a.action === "open" ? a.url : a.action === "type" ? addressTyped(a.text) : "")).find(Boolean);
        const leaves = action.action === "wait" || action.action === "open" || (action.action === "key" && action.modifiers?.length > 0);
        const onSite = !own && !leaves ? addressTyped(parsed.site) : "";
        let refused = "";
        // A temple is never looked for with a search engine: that is where the copies are.
        if (wanted && isSearchEngine(wanted) && isTempleJob(goal)) {
          log.push(NO_SEARCH_NOTE(templeUrls));
          if (++searches >= 5) outcome = { kind: "failed", summary: "The official website couldn't be opened.", needs: NEEDS_LINK };
          continue;
        }
        for (const address of [onSite, wanted].filter(Boolean)) {
          const verdict = await gate.check(address);
          if (!verdict.ok) { refused = verdict.host || String(address).slice(0, 80); break; }
        }
        if (refused) {
          log.push(refusedNote(refused));
          said.push(`Didn't use ${refused}: not a website it can trust`);
          if (++refusals >= MAX_SITE_REFUSALS) outcome = { kind: "failed", summary: "I couldn't find a website for this that I can trust, so I stopped.", needs: NEEDS_LINK };
          continue;
        }
        if (wanted) gate.opened(wanted);
        // Paying, and the last step of an application, are for the person.
        const theirs = chain.findIndex(a => leftForThem(a, goal));
        if (theirs === 0) {
          log.push(leftForThem(action, goal));
          said.push(`Left “${action.item}” for you`);
          if (++leftButtons >= 3) outcome = { kind: "failed", summary: "everything I can do is filled in.", needs: `check the page and press “${action.item}” yourself` };
          continue;
        }
        if (theirs > 0) chain.length = theirs;
        // Final, harmful or costly buttons: held back, with the reason. What
        // comes before one in the same reply is still done.
        for (let i = 0; i < chain.length; i++) {
          const why = careful.judge(chain[i]) || reviewsSeen(chain[i]);
          if (!why) continue;
          log.push(why);
          chain.length = i;
          heldBack++;
        }
        if (!chain.length) {
          if (heldBack >= 12) outcome = { kind: "failed", summary: "I couldn't finish this safely, so I stopped.", needs: "a look at the page: tell me how to go on" };
          continue;
        }
        const otherSeat = chain.map(a => wrongSeat(a, goal)).find(Boolean);
        if (otherSeat) {
          log.push(otherSeat);
          if (++otherSeats >= 4) outcome = { kind: "failed", summary: "The seat you asked for couldn't be chosen.", needs: "another seat number, or “any seat”" };
          continue;
        }
        // A detail about the person that they never gave isn't filled in. The
        // other fields still are; nothing is pressed after a gap like that.
        const personSaid = saidBy({ goal, messages: task.messages.filter(m => m.role === "user").map(m => m.content), memories: memories.map(m => (typeof m === "string" ? m : m?.text || "")), area });
        const invented = chain.map(a => madeUp(a, { items: page?.items, said: personSaid, mayGuessGender: !isOfficialJob(goal) }));
        const firstGap = invented.findIndex(Boolean);
        if (firstGap >= 0) {
          let missing = "";
          chain.forEach((a, i) => {
            if (!invented[i]) return;
            log.push(invented[i]);
            const ask = askFor(a);
            askedFor.set(ask, (askedFor.get(ask) || 0) + 1);
            if (askedFor.get(ask) >= 3) missing = [...askedFor.keys()].join(", ");
          });
          if (missing) {
            outcome = { kind: "failed", summary: "Everything I know is filled in.", needs: missing };
            continue;
          }
          const rest = chain.filter((a, i) => !invented[i] && (i < firstGap || (["type", "select"].includes(a.action) && (!own || a.id !== undefined))));
          if (!rest.length) continue;
          chain.length = 0;
          chain.push(...rest);
          action = chain[0];
        }

        if (chat) {
          // Only waiting for their answer: watched here, without the model, as long as people take.
          // The conversation is theirs to begin, even when an old message of theirs is the last.
          if (chain.every(a => a.action === "wait") && talk.starts && !chat.lines.length && notBegun < 4) {
            notBegun++;
            log.push(BEGIN_NOTE);
            continue;
          }
          if (chain.every(a => a.action === "wait")) {
            waits++;
            setWorking(`Waiting for ${talk.contact || "their"}${talk.contact ? " to reply" : " reply"}`);
            const patience = patienceFor(goal);
            const came = await waitForNews({ sleep: steadySleep, look: seen, baseline: thumb, isNew: showedUp, until: quietSince + patience, notBefore: Math.min(30000, falseAlarms * 5000), stopped: () => controller.signal.aborted });
            if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
            falseAlarms++;
            if (came === "silent") outcome = { kind: "done", summary: silentEnd(talk, chat.lines, patience) };
            else chat.heard();
            continue;
          }
          const why = chat.judge(chain);
          if (why) {
            log.push(why);
            if (++heldBack >= 12) outcome = { kind: "failed", summary: "I stopped the chat, because I couldn't go on with it safely.", needs: "a look at the chat: tell me what to answer" };
            continue;
          }
        }

        const judged = loops.judge(chain, { thumb, page: pageKey, lastChanged: history[history.length - 1]?.changed ?? null });
        if (!judged.ok) {
          log.push(`${chain.map(describeAgentAction).join(", then ")} — ${judged.note}`);
          if (judged.stop) outcome = { kind: "failed", summary: `${judged.stop} Tell me what to choose, or what to look for, and I'll go on from here.` };
          continue;
        }
        if (action.action === "wait") waits++;

        // The screen itself changed while this step was being planned (the
        // person opened or closed something): look again at once and go on
        // from there. Their mouse moving is no reason to, and it never waits
        // for them. Once in a row, so a playing video can't hold it up.
        if (action.action !== "wait" && replans < 1 && await (movedOn ?? screenMovedOn(desktop, thumb, screenThumb))) {
          replans++;
          log.push(`${describeAgentAction(action)} — not done yet: the screen changed just before it. Go by this new picture and carry on`);
          setWorking("Looking at the screen…");
          continue;
        }
        replans = 0;

        // Chess: the engine plays it from here, a move in a second or less.
        if (action.action === "play_chess") {
          const refusal = chessRefusal(action, goal);
          if (refusal) {
            outcome = { kind: "failed", ...refusal };
            continue;
          }
          said.push("Playing chess");
          log.push("Handed the board to the chess engine");
          const note = await chessOnScreen({
            action, seenAt: shotAt, own, look: () => (own ? browser.look().then(p => p.image) : desktop.screenshot()), hands: desktop, signal: controller.signal,
            onMove: ({ san, mine, moves }) => {
              const text = `Chess, move ${Math.ceil(moves.length / 2)}: ${mine ? "I played" : "they played"} ${san}`;
              setWorking(text);
              said[said.length - 1] = `Played chess: ${Math.ceil(moves.length / 2)} moves`;
              setAgentView(prev => (prev ? { ...prev, action: text } : prev));
            },
            onEngine: (name) => { said[said.length - 1] += ` (${name})`; },
            onLook: (image) => setAgentView(prev => (prev ? { ...prev, screenshot: image, target: null } : prev)),
          }).catch((error) => {
            if (isControlStopped(error) || controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
            return `The engine couldn't play here: ${actionErrorText(error)}`;
          });
          if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
          log[log.length - 1] += `. ${note}`;
          if (/YOU WON/.test(note)) said[said.length - 1] += ", and won by checkmate";
          // A person may think for minutes: only turns that got nowhere count.
          if (/^Played/.test(note)) chessTurns = 0;
          if (++chessTurns > 14 && !/YOU WON|Checkmate|draw/i.test(note)) outcome = { kind: "failed", summary: "I couldn't follow the board well enough to finish the game." };
          continue;
        }

        // A whole table: looked up in one go, and written in one go below what
        // is there, never over it. Row by row it lost its place and began again.
        if (action.action === "get_table") {
          const about = aboutWithWeather(String(action.about || "").trim() || sheetSubject(goal), sheetSubject(goal));
          setWorking("Looking up the facts for the table");
          said.push(humanStep({ ...action, about }));
          log.push(describeAgentAction({ ...action, about }));
          const table = await lookUpTable(API, about, { signal: controller.signal });
          if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
          if (table) book.give(table);
          log[log.length - 1] += table ? " — found: see THE TABLE IS READY" : ` — not found in one go. ${++tablesMissed > 1 ? "Look for it on a trusted website yourself, or say in the summary that it couldn't be found; never make up a figure" : "Ask again with other words or for a smaller part"}`;
          continue;
        }
        if (action.action === "write_table") {
          const { rows, ready, again } = book.rowsFor(action);
          log.push(describeAgentAction({ ...action, rows }));
          if (!rows.length) {
            log[log.length - 1] += again ? " — not needed: these rows are all in already. Go on with the next ones" : " — not done: give the rows, or get them with get_table first";
            continue;
          }
          setWorking(`Writing ${rows.length} rows`);
          said.push(`Writing ${rows.length} rows`);
          const spot = gridToPixels(action, shotWidth, shotHeight);
          const write = listJob && !sheetJob ? writeLines : writeTable;
          // Still the new sheet with nothing in it: the quick way, from A1.
          const fresh = sheetOpened && sheetJob && !book.count && !mayReplace(goal)
            ? await writeFresh(desktop, { rows, ...sheetOpened }, { stopped: () => controller.signal.aborted }).catch((error) => {
              if (isControlStopped(error) || controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
              return null;
            }) : null;
          const wrote = fresh && (fresh.ok || fresh.written) ? fresh : await write(desktop, { x: spot.x, y: spot.y, rows, replace: mayReplace(goal) && (action.replace === true || action.replace === "true") }, {
            stopped: () => controller.signal.aborted, first: !book.count,
            onRows: (n) => setWorking(`Wrote ${n} of ${rows.length} rows`),
          }).catch((error) => {
            if (isControlStopped(error) || controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
            return { ok: false, written: 0, error: actionErrorText(error) };
          });
          book.wrote(rows.slice(0, wrote.written), ready);
          log[log.length - 1] += tableNote(wrote, rows, again);
          said[said.length - 1] = wrote.written ? `Wrote ${wrote.written} rows${wrote.ok && !wrote.unchecked ? " and checked them" : ""}` : "Couldn't write the rows there";
          const finished = wrote.ok && !wrote.unchecked && book.whole ? sheetDone(goal, book.whole) : "";
          if (finished) outcome = { kind: "done", summary: finished };
          if (wrote.ok) tablesMissed = 0;
          else if (++tablesMissed >= 6) outcome = { kind: "failed", summary: "The rows couldn't be written into the spreadsheet.", needs: "open an empty spreadsheet on this computer, then say “go on”" };
          patchTask(taskId, t => ({ ...t, messages: t.messages.map(m => m.id === assistantId ? { ...m, content: renderLog(), screenRun: live() } : m) }));
          await new Promise(resolve => setTimeout(resolve, 200));
          continue;
        }
        const byHand = listJob ? book.byHand(chain) : "";
        if (byHand) {
          log.push(byHand);
          if (++heldBack >= 12) outcome = { kind: "failed", summary: "I couldn't fill in the spreadsheet properly, so I stopped." };
          continue;
        }

        // Which of these places is nearest: measured on the map, and told to
        // the model in the log for its next step.
        if (action.action === "nearest") {
          setWorking("Finding the nearest one");
          said.push(humanStep(action));
          log.push(describeAgentAction(action));
          await Promise.race([placeAsked, new Promise(resolve => setTimeout(resolve, 15000))]);
          const found = await nearestPlaces({ places: action.places, city: action.city, near: action.near, ...(place || {}) }, controller.signal).catch((error) => {
            if (controller.signal.aborted) throw error;
            return null;
          });
          log[log.length - 1] += nearestNote(found);
          if (found?.places?.length) said[said.length - 1] = `Nearest to you${found.area ? ` (${found.area})` : ""}: ${found.places[0].name}, ${found.places[0].km} km`;
          continue;
        }

        // Described in the model's own grid coordinates: this line goes back to
        // it in "Most recent actions", and a scaled-up copy there gets repeated
        // and scaled again every step — clicks ran off the screen.
        const description = chain.map(describeAgentAction).join(", then ");
        // Grid -> real screenshot pixels.
        const toScreen = (a) => gridToPixels(a, shotWidth, shotHeight);

        log.push(description);
        said.push(chain.map(humanStep).map((s, i) => (i ? s.charAt(0).toLowerCase() + s.slice(1) : s)).join(", then "));
        if (narrate) narrateAction(description);
        // Where the pointer is drawn on the live picture, in real screenshot
        // pixels. None for actions with no place (a key, a scroll), which
        // clears the one left from the step before.
        const target = toScreen(typeof action.itemX === "number" ? { x: action.itemX, y: action.itemY } : action);
        const marker = typeof target.x === "number" && typeof target.y === "number"
          ? { x: target.x, y: target.y, naturalWidth: shotWidth, naturalHeight: shotHeight }
          : null;
        setAgentView(prev => (prev ? { ...prev, action: description, target: marker } : prev));
        // Kept on the task (not just `log`) so the step list survives a
        // completed/failed run and can still be rewound afterward — the
        // screenshot is the *before* frame, taken at the top of this loop.
        const historyEntry = { index: step + 1, description: said[said.length - 1], screenshot: shotDataUrl };
        patchTask(taskId, t => ({
          ...t,
          steps: t.steps.map(s => s.id === "agent" ? { ...s, detail: said[said.length - 1] } : s),
          messages: t.messages.map(m => m.id === assistantId ? { ...m, content: renderLog(), screenRun: live() } : m),
          actionHistory: [...(t.actionHistory || []), historyEntry]
        }));

        setWorking(stepLabel(action, description));
        let result = null;
        let failedAt = -1;
        // In its own browser the page is watched between the steps, so one
        // reply can go through several pages (lib/liveSteps.js). Every step is
        // still held to the same rules, by what is really on the button.
        if (own) {
          const planned = chain.length;
          let run = null;
          try {
            run = await runAhead(chain, {
              page, stopped: () => controller.signal.aborted,
              look: () => browser.look(),
              landed: async (url) => (await gate.landed(url)).ok,
              judge: (a, items, { changed }) => leftForThem(a, goal) || (changed ? careful.judge(a) || reviewsSeen(a) : "") || wrongSeat(a, goal)
                || madeUp(a, { items, said: personSaid, mayGuessGender: !isOfficialJob(goal) }),
              act: async (a) => {
                const act = toScreen(a);
                if (act.action === "open" && act.youtube && !act.url) {
                  act.url = await youTubeWatchUrl(String(act.youtube), controller.signal);
                  delete act.app;
                }
                return performDesktopAction(desktop, act);
              },
              onStep: ({ action: now, page: at, n }) => {
                if (n === 0 && at === page) return;
                const spot = toScreen(typeof now.itemX === "number" ? { x: now.itemX, y: now.itemY } : now);
                setAgentView(prev => (prev ? { ...prev, screenshot: at.image || prev.screenshot, action: describeAgentAction(now), target: typeof spot.x === "number" ? { x: spot.x, y: spot.y, naturalWidth: shotWidth, naturalHeight: shotHeight } : null } : prev));
              },
            });
          } catch (error) {
            if (isControlStopped(error) || controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
            run = { done: error.at ?? 0, error, picked: [], note: "" };
          }
          if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
          result = run.result;
          if (run.picked.length) log[log.length - 1] += ` (took the suggestion${run.picked.length > 1 ? "s" : ""} ${run.picked.map(p => `"${p}"`).join(", ")})`;
          if (run.error) {
            log[log.length - 1] += ` — failed${planned > 1 ? ` at "${describeAgentAction(chain[run.done])}"` : ""}: ${actionErrorText(run.error)}${run.done < planned - 1 ? "; the actions after it were not done" : ""}`;
          } else if (run.note) log[log.length - 1] += ` — ${run.note}${run.done < planned - 1 ? ". The steps after it were not done either" : ""}`;
          if (run.done < planned) {
            const did = chain.slice(0, run.done).map(humanStep).map((s, i) => (i ? s.charAt(0).toLowerCase() + s.slice(1) : s)).join(", then ");
            said[said.length - 1] = did || `${said[said.length - 1]} (didn't work)`;
          }
          if (run.done) actionErrors = 0;
          else if (++actionErrors >= MAX_ACTION_ERRORS) throw new Error(`${MAX_ACTION_ERRORS} actions in a row failed (last: ${run.error ? actionErrorText(run.error) : run.note})`);
          // What it noted and expected, when it was still writing that.
          const written = parseAgentAction(await Promise.race([rest, new Promise(resolve => setTimeout(resolve, 1500, ""))]) || "");
          notes.add(written?.note);
          if (written?.expect) action.expect = run.done < planned ? "" : written.expect;
          if (!run.done) continue;
          chain.length = run.done;
        }
        for (let n = 0; !own && n < chain.length && failedAt < 0; n++) {
          if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
          const act = toScreen(chain[n]);
          // "Play a video about X": the top result is found here and opened
          // playing, instead of the agent aiming at a thumbnail.
          if (act.action === "open" && act.youtube && !act.url) {
            act.url = await youTubeWatchUrl(String(act.youtube), controller.signal);
            delete act.app;
          }
          try {
            const done = await performDesktopAction(desktop, act);
            result = done ?? result;
            actionErrors = 0;
            if (done?.userMoved && !log[log.length - 1].endsWith(USER_MOVED_NOTE)) log[log.length - 1] += USER_MOVED_NOTE;
            // The next one is in the same form: a moment is enough for it.
            if (!own && n < chain.length - 1) await new Promise(resolve => setTimeout(resolve, 150));
          } catch (error) {
            if (isControlStopped(error) || controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
            // A key it can't press, a bad position: the model is told and tries
            // another way, instead of the whole run ending on one refusal.
            failedAt = n;
            actionErrors++;
            const which = chain.length > 1 ? ` at "${describeAgentAction(chain[n])}"` : "";
            const rest = n < chain.length - 1 ? "; the actions after it were not done" : "";
            log[log.length - 1] += ` — failed${which}: ${actionErrorText(error)}${rest}`;
            said[said.length - 1] += " (didn't work)";
            if (actionErrors >= MAX_ACTION_ERRORS) throw new Error(`${MAX_ACTION_ERRORS} actions in a row failed (last: ${actionErrorText(error)})`);
          }
        }
        if (failedAt >= 0) continue;
        const line = chat?.sent(chain);
        if (line) {
          quietSince = Date.now();
          falseAlarms = 0;
          said[said.length - 1] = `${line.they ? `${talk.contact || "They"}: “${line.they.slice(0, 200)}” → ` : ""}You: “${line.you.slice(0, 300)}”`;
        }
        // A copy changes the clipboard, not the screen, and a wait is allowed
        // to change nothing: neither is checked for a change.
        if (action.action !== "copy" && action.action !== "wait") history.push({ action, chain, expect: action.expect, changed: null, line, logIndex: log.length - 1, saidIndex: said.length - 1 });
        // Lets the model see what it actually copied on the next step, instead
        // of guessing blindly at what a Ctrl+C grabbed.
        if (chain.some(a => a.action === "copy") && result?.text) {
          log.push(`Clipboard now contains: "${result.text.slice(0, 200)}"`);
        }
        // An app or a page needs a moment to appear; a keypress or a click less.
        // (Its own browser has already waited for the page.)
        if (!own) await new Promise(resolve => setTimeout(resolve, action.action === "open" ? 400 : 100));
      }

      // Running out of steps is not finishing.
      if (!outcome) outcome = { kind: "failed", summary: `it took ${MAX_AGENT_STEPS} steps without reaching the goal, so it stopped.` };
      const succeeded = outcome.kind === "done";
      patchTask(taskId, t => ({
        ...t,
        status: succeeded ? "completed" : "failed",
        steps: t.steps.map(s => s.id === "agent" ? { ...s, status: succeeded ? "done" : "failed" } : s.status === "active" || s.id === "review" ? { ...s, status: "done" } : s),
        messages: t.messages.map(m => m.id === assistantId ? { ...m, content: finalMessage({ outcome: outcome.kind, summary: outcome.summary, needs: outcome.needs, steps: said }), screenRun: { outcome: outcome.kind, summary: outcome.summary, ...(outcome.needs ? { needs: outcome.needs } : {}), steps: [...said], goal }, finishedAt: Date.now() } : m)
      }));
    } catch (error) {
      // Stop in the app, on the pill, or Ctrl+Shift+X: "Stopped", not a failure.
      const stopped = error.name === "AbortError" || isControlStopped(error);
      const needs = error.cantSee ? CANT_SEE_NEEDS : "";
      patchTask(taskId, t => ({
        ...t,
        status: stopped ? "stopped" : "failed",
        steps: t.steps.map(s => s.status === "active" ? { ...s, status: stopped ? "pending" : "failed" } : s),
        messages: t.messages.map(m => m.id === assistantId
          ? { ...m, content: finalMessage({ outcome: stopped ? "stopped" : "failed", summary: stopped ? "" : error.message, needs, steps: said }), screenRun: { outcome: stopped ? "stopped" : "failed", summary: stopped ? "" : error.message, ...(needs ? { needs } : {}), steps: [...said], goal }, finishedAt: Date.now() }
          : m)
      }));
    } finally {
      abortRef.current = null;
      stopWatch?.();
      // The glow goes, and VetroAI comes back to the front with what it did.
      // Its own browser is handed over as it is, ready for them to pay or sign
      // in. A task from the phone doesn't take the front from whoever is here.
      if (own) browser.finish(!opts.fromPhone && !controller.signal.aborted).catch(() => {});
      else desktop.setWorking?.(false).catch(() => {});
      if (desktop.comeBack) desktop.comeBack().catch(() => {});
      // Leave the last frame on screen for a moment so you can see how it
      // ended, then clear it — an old screenshot lingering after the run is
      // over reads as "still working" when it isn't.
      setTimeout(() => setAgentView(prev => (prev ? { ...prev, done: true } : prev)), 0);
      setTimeout(() => setAgentView(null), 4000);
    }
  };

  // Says plainly that an ask needs the companion app, instead of handing it to
  // the generic task path — which would describe the steps as if it had done
  // them, or open a page and leave the user wondering why nothing was clicked.
  const explainDesktopRequired = (prompt) => {
    let task = activeTask;
    if (!task) {
      task = makeTask(prompt.slice(0, 54));
      setTasks(prev => [task, ...prev]);
      setActiveId(task.id);
    }
    patchTask(task.id, t => ({
      ...t,
      title: t.messages.length ? t.title : prompt.slice(0, 54),
      status: "failed",
      steps: [{ id: "desktop", label: "Needs the desktop app for mouse and keyboard control", status: "failed" }],
      messages: [
        ...t.messages,
        { id: `u-${Date.now()}`, role: "user", content: prompt },
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: [
            "I can't do this from a browser tab. Moving your mouse, typing, and opening apps needs VetroAI's desktop app — a web page is blocked from touching your operating system, and no website can get around that.",
            "",
            `**[Download the desktop app](${COMPANION_DOWNLOAD_URL})** — one file, no setup, no admin rights. Open VetroAI there, turn on **Screen control** in the composer, and send this same request again.`,
            "",
            "Everything else here — building websites, research, documents, file analysis — works fine in this tab.",
          ].join("\n"),
        },
      ],
    }));
    setQuery("");
  };

  const submit = async (event, suggestion = "") => {
    event?.preventDefault();
    const prompt = (suggestion || query).trim();
    if (!prompt || running || starting) return;
    // "do it now" after a screen run runs that goal again; everything else
    // stays in this chat too.
    const route = threadFor(activeTask, prompt);
    // The answer to what the last run asked for ("9876543210, 21"), or a word
    // on what it chose ("make it a sleeper"): that job goes on from there.
    const carried = hasDesktop && !files.length ? carriedOnGoal(activeTask, prompt) : "";
    if (carried) {
      runComputerAgent(carried, { shown: prompt, carryOn: true });
      return;
    }
    if (route === "continue" && hasDesktop && !files.length) {
      const goal = lastGoal(activeTask);
      if (activeTask.kind === "screen" || screenControl || wantsScreenControl(goal)) {
        runComputerAgent(goal, { shown: prompt, carryOn: true });
        return;
      }
    }
    if (screenControl && hasDesktop) {
      runComputerAgent(prompt);
      return;
    }
    // In the desktop app, an ask to work the computer ("open telegram", "go to
    // chrome and search …", "open a new tab") goes to the screen agent even
    // with Screen control off; it asks to allow control first. As a chat
    // answer it could only describe doing it. Only a plain "play X on
    // YouTube" keeps its one-step shortcut below.
    if (hasDesktop && !files.length && !youTubeShortcut(prompt, YOUTUBE_REQUEST) && wantsScreenControl(prompt)) {
      runComputerAgent(prompt);
      return;
    }
    // YouTube is excluded deliberately: that path opens the video itself, so
    // diverting it to the desktop app would disable a feature that works here.
    // Attachments and file/document wording are excluded for the same reason.
    const needsDesktop = !hasDesktop
      && (DESKTOP_CONTROL_REQUEST.test(prompt) || LIVE_BROWSE_REQUEST.test(prompt) || isLiveSiteRequest(prompt))
      && !YOUTUBE_REQUEST.test(prompt)
      && !FILE_CONTENT_REQUEST.test(prompt)
      && !files.length;
    if (needsDesktop) {
      explainDesktopRequired(prompt);
      return;
    }
    if (workspace?.handle && !files.length) {
      if (FOLDER_SUMMARY_REQUEST.test(prompt)) { startFolderTask(prompt, "summarize"); return; }
      if (FOLDER_REORGANIZE_REQUEST.test(prompt)) { startFolderTask(prompt, "ai"); return; }
    }
    if (!files.length && SCHEDULE_REQUEST.test(prompt)) {
      setView("scheduled");
      setScheduleDraft(prompt);
      setQuery("");
      return;
    }
    if (!files.length && !WEBSITE_REQUEST.test(prompt) && isResearchFileRequest(prompt)) {
      startResearchTask(prompt);
      return;
    }
    // Anything the patterns above didn't recognise, in whatever words it came
    // ("pull up spotify and put on some lofi", "chrome la weather paaru"): a
    // small model on the server says whether it needs the computer worked.
    // As a chat answer it could only have described doing it.
    if (!files.length && route !== "continue" && !youTubeShortcut(prompt, YOUTUBE_REQUEST) && !WEBSITE_REQUEST.test(prompt)) {
      setStarting(true);
      const decision = await decideScreenTask(API, prompt).finally(() => setStarting(false));
      if (decision.screen && hasDesktop) {
        runComputerAgent(prompt);
        return;
      }
      if (decision.screen && !directBrowseUrl(prompt)) {
        explainDesktopRequired(prompt);
        return;
      }
    }
    if (permission === "ask" && RISKY_ACTION.test(prompt)) {
      setPendingAction(prompt);
      return;
    }
    execute(prompt);
  };

  const stopTask = () => abortRef.current?.abort();

  // --- Dispatch: tasks sent from your phone run here (Computer → Dispatch) ---
  // With "Accept tasks" on, this computer says it is online, takes queued
  // requests one at a time, runs each as an ordinary task in this list, and
  // writes its progress and result back for the phone to see.
  const [uid, setUid] = useState(null);
  useEffect(() => watchAuthState(user => setUid(user?.uid || null)), []);
  const deviceId = useMemo(getDeviceId, []);
  const isComputer = hasDesktop || !/Android|iPhone|iPad|Mobile/i.test(typeof navigator === "undefined" ? "" : navigator.userAgent);
  const [accepting, setAccepting] = useState(() => {
    try { return localStorage.getItem(DISPATCH_ACCEPT_KEY) === "1"; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(DISPATCH_ACCEPT_KEY, accepting ? "1" : "0"); } catch { /* storage unavailable */ }
  }, [accepting]);
  const hosting = accepting && isComputer && Boolean(uid) && dispatchReady();
  const [remote, setRemote] = useState(null);
  // The latest requests, for a run already under way to look at (a Cancel
  // pressed on the phone while this computer was asking to allow control).
  const remoteRef = useRef(null);
  useEffect(() => { remoteRef.current = remote; }, [remote]);
  const [dispatchPending, setDispatchPending] = useState(0);
  // { id, taskId } of the request running here. A ref, so a second snapshot
  // arriving mid-start can't start a second run.
  const hostRun = useRef(null);
  const mirrored = useRef("");
  const orphansSettled = useRef(false);
  const releaseHostRun = () => { hostRun.current = null; mirrored.current = ""; };
  const anyRunning = tasks.some(t => t.status === "running");

  useEffect(() => {
    if (!hosting) return undefined;
    const device = { id: deviceId, name: deviceLabel(window.vetroDesktop?.platform || navigator.platform, hasDesktop), desktopApp: hasDesktop, accepting: true };
    const beat = () => heartbeat(uid, { ...device, busy: Boolean(hostRun.current) }).catch(() => {});
    beat();
    const id = setInterval(beat, HEARTBEAT_MS);
    return () => { clearInterval(id); heartbeat(uid, { ...device, accepting: false, busy: false }).catch(() => {}); };
  }, [hosting, uid, deviceId, hasDesktop]);

  useEffect(() => {
    orphansSettled.current = false;
    if (!hosting) { setRemote(null); return undefined; }
    return watchDispatches(uid, setRemote, () => setRemote(null));
  }, [hosting, uid]);

  // The account's other computers, to know whether one with the desktop app
  // is online to take a task this browser tab can't do.
  const [hostDevices, setHostDevices] = useState([]);
  useEffect(() => {
    if (!hosting || hasDesktop) { setHostDevices([]); return undefined; }
    return watchDevices(uid, setHostDevices, () => setHostDevices([]));
  }, [hosting, uid, hasDesktop]);
  // Requests this tab left for the desktop app; not picked up again here.
  const leftForDesktop = useRef(new Set());

  // The task list as it is now: a request can wait on the server before it starts.
  const tasksRef = useRef(tasks);
  useEffect(() => { tasksRef.current = tasks; }, [tasks]);

  const startDispatch = async (d) => {
    const fail = (error) => { releaseHostRun(); return updateDispatch(uid, d.id, { status: "failed", error }).catch(() => {}); };
    // A browser tab can't work the screen. With the desktop app online on
    // another computer (or this one), it leaves such a task for that app
    // instead of taking it and failing it.
    if (!hasDesktop && (d.target === "any" || !d.target)) {
      const desktopOnline = hostDevices.some(x => x.id !== deviceId && x.desktopApp && x.accepting && isOnline(x));
      if (desktopOnline && (YOUTUBE_REQUEST.test(d.text || "") || (await decideScreenTask(API, d.text || "")).screen)) {
        leftForDesktop.current.add(d.id);
        releaseHostRun();
        return;
      }
    }
    // Every task from the phone runs in one chat, so an answer or a correction
    // sent from there carries on the job it is about.
    const thread = tasksRef.current.find(t => t.dispatchThread);
    const again = isFollowUp(d.text || "") && thread?.kind === "screen" ? lastGoal(thread) : "";
    const carried = hasDesktop ? carriedOnGoal(thread, d.text || "") || again : "";
    // Anything that has to work the computer itself: apps, sites, tabs,
    // folders, live booking and shopping pages, YouTube. The patterns catch
    // the usual wording; the server's judge reads the rest, however it was
    // put on the phone ("pull up spotify", "chrome la weather paaru"), and is
    // asked while the request is being taken, not after.
    const researchJob = !carried && isResearchFileRequest(d.text || "");
    const webSearch = Boolean(directBrowseUrl(d.text || ""));
    const knownScreen = Boolean(carried) || (!researchJob && (YOUTUBE_REQUEST.test(d.text || "") || (webSearch && hasDesktop)));
    const judged = knownScreen || researchJob || webSearch ? Promise.resolve({ screen: knownScreen }) : decideScreenTask(API, d.text || "");
    judged.catch(() => {});
    const claimed = await claimDispatch(uid, d.id, deviceId).catch(() => null);
    if (!claimed) { releaseHostRun(); return; }
    const prompt = claimed.text;
    // The same "Ask before actions" gate as typing it here, except the person
    // who has to say yes is holding the phone, not sitting at this computer.
    if (permission === "ask" && RISKY_ACTION.test(prompt) && !claimed.approved) {
      releaseHostRun();
      await updateDispatch(uid, d.id, { status: "awaiting_approval", approvalReason: "This may open, send, post, buy, delete or change something for you." }).catch(() => {});
      return;
    }
    const wantsScreen = (await judged).screen;
    const goal = carried || prompt;
    // A job on a website runs in VetroAI's own browser, which needs no
    // control of this computer, so nobody has to be here to allow it.
    const own = hasDesktop && Boolean(window.vetroDesktop.browser) && isOwnBrowserJob(goal);
    // With control off, the computer asks "Allow this time / Block", as it does
    // for location, and the phone shows that it is waiting on that answer.
    let control = hasDesktop && wantsScreen && !own ? await window.vetroDesktop.getStatus().catch(() => null) : null;
    // Control this task's OK turned on goes off again when the task ends.
    let grantedForTask = false;
    const cancelledMeanwhile = () => Boolean(remoteRef.current?.find(x => x.id === d.id)?.cancelRequested);
    if (wantsScreen) {
      if (!hasDesktop) return fail("This needs mouse and keyboard control, which only the VetroAI desktop app can do — not a browser tab. Turn on Accept tasks in the desktop app, then send it again.");
      if (!own && !control?.enabled) {
        if (!window.vetroDesktop.allowForDispatch) return fail("This desktop app is too old to ask for screen control. Update VetroAI on your computer, then send this again.");
        await updateDispatch(uid, d.id, { status: "running", progress: "Waiting for you to allow screen control on your computer" }).catch(() => {});
        control = await window.vetroDesktop.allowForDispatch(prompt).catch(() => null);
        if (!control?.enabled) return fail("Screen control was blocked on your computer, so VetroAI didn't touch the mouse or keyboard.");
        grantedForTask = true;
      }
      // Cancelled on the phone while the computer was asking: nothing runs.
      if (cancelledMeanwhile()) {
        if (grantedForTask) window.vetroDesktop.disableControl().catch(() => {});
        window.vetroDesktop.comeBack?.().catch(() => {});
        releaseHostRun();
        await updateDispatch(uid, d.id, { status: "cancelled", progress: "" }).catch(() => {});
        return;
      }
    }
    if (!(await allowRun())) return fail("This week's Computer tasks are used up, so your computer didn't run this. VetroAI Pro has many more.");
    const task = dispatchTask(tasksRef.current, d.id, makeTask);
    setTasks(prev => [task, ...prev.filter(t => t.id !== task.id)]);
    setActiveId(task.id);
    hostRun.current = { id: d.id, taskId: task.id };
    // Not waited for: writes from here reach the phone in order. Where the
    // phone was is for this run only, so it isn't left on the request.
    updateDispatch(uid, d.id, { status: "running", taskId: task.id, progress: "Starting…", ...(claimed.place ? { place: null } : {}) }).catch(() => {});
    try {
      // runComputerAgent steps VetroAI aside, so the agent sees the apps.
      if (researchJob) await startResearchTask(prompt, { task, preApproved: true });
      else if (wantsScreen && (own || control?.enabled) && (carried || !YOUTUBE_REQUEST.test(prompt))) {
        await runComputerAgent(goal, { task, preApproved: true, fromPhone: true, place: claimed.place, ...(carried ? { shown: prompt, carryOn: true } : {}) });
      }
      else await execute(prompt, "", { task, files: [], preApproved: true });
    } finally {
      if (grantedForTask) window.vetroDesktop.disableControl().catch(() => {});
    }
  };

  useEffect(() => {
    if (!hosting || !remote) return;
    if (!orphansSettled.current) {
      orphansSettled.current = true;
      for (const d of orphanedRuns(remote, deviceId, hostRun.current?.id)) {
        updateDispatch(uid, d.id, { status: "failed", error: "Stopped — VetroAI was closed on your computer while this was running. Send it again to retry." }).catch(() => {});
      }
    }
    if (hostRun.current) {
      // Cancel pressed on the phone.
      const mine = remote.find(x => x.id === hostRun.current.id);
      if (mine?.cancelRequested && hostRun.current.taskId) abortRef.current?.abort();
      return;
    }
    if (anyRunning || starting) return;
    const next = nextQueued(remote.filter(x => !leftForDesktop.current.has(x.id)), deviceId);
    if (!next) return;
    hostRun.current = { id: next.id, taskId: null };
    startDispatch(next).catch((err) => {
      releaseHostRun();
      updateDispatch(uid, next.id, { status: "failed", error: err.message }).catch(() => {});
    });
  }, [hosting, remote, anyRunning, starting]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mirrors the running request's task back to the phone as it changes.
  useEffect(() => {
    const run = hostRun.current;
    if (!run?.taskId || !uid) return;
    const task = tasks.find(t => t.id === run.taskId);
    if (!task) {
      updateDispatch(uid, run.id, { status: "cancelled", error: "Removed on your computer." }).catch(() => {});
      releaseHostRun();
      return;
    }
    const update = toDispatchUpdate(task);
    if (!update) return;
    const key = JSON.stringify(update);
    if (key === mirrored.current) return;
    mirrored.current = key;
    updateDispatch(uid, run.id, update).catch(() => {});
    if (FINISHED.has(update.status)) releaseHostRun();
  }, [tasks, uid]);

  // Rewinds the agent's *context*, not the real desktop — a click already
  // happened on the actual screen and nothing here can un-happen it. What
  // this buys back is the conversation: prune the steps after a wrong turn
  // out of the action log the model sees, so its next move is planned fresh
  // off a real screenshot instead of "correcting" a chain of bad guesses.
  const rewindTo = (taskId, index) => {
    abortRef.current?.abort();
    patchTask(taskId, t => ({
      ...t,
      status: "ready",
      actionHistory: (t.actionHistory || []).slice(0, index),
    }));
    setActiveId(taskId);
    setQuery(`Continue the task from step ${index}. The screen may have changed since — take a fresh look before your next move rather than assuming it's still where step ${index} left it.`);
    textareaRef.current?.focus();
  };

  const togglePause = () => {
    if (!activeTask) return;
    if (running) {
      abortRef.current?.abort();
      patchTask(activeTask.id, { status: "paused" });
    } else if (paused) {
      patchTask(activeTask.id, { status: "ready" });
      setQuery("Continue the previous task from where it stopped.");
    }
  };

  const toggleDictation = () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return alert("Speech recognition is not supported in this browser.");
    if (dictating) return recognitionRef.current?.stop();
    const recognition = new Recognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => setDictating(true);
    recognition.onend = () => setDictating(false);
    recognition.onerror = () => setDictating(false);
    recognition.onresult = e => setQuery(q => `${q}${q ? " " : ""}${e.results[0][0].transcript}`);
    recognitionRef.current = recognition;
    recognition.start();
  };

  const onFiles = event => {
    const selected = Array.from(event.target.files || []).slice(0, 10);
    setFiles(prev => [...prev, ...selected].slice(0, 10));
    event.target.value = "";
  };

  const scanDirectory = async (directory, prefix = "", output = []) => {
    for await (const [name, handle] of directory.entries()) {
      if (output.length >= MAX_WORKSPACE_FILES) break;
      const path = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === "directory") {
        await scanDirectory(handle, path, output);
      } else {
        const file = await handle.getFile();
        output.push({ name, path, size: file.size, type: file.type, handle });
      }
    }
    return output;
  };

  const openWorkspace = async () => {
    if (!window.showDirectoryPicker) {
      alert("Folder access requires Chrome or Edge on HTTPS. You can still attach individual files.");
      return;
    }
    try {
      setWorkspaceBusy(true);
      const handle = await window.showDirectoryPicker({ mode: "readwrite", id: "vetroai-computer-workspace" });
      const permission = await handle.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") return;
      const entries = await scanDirectory(handle);
      setWorkspace({ name: handle.name, handle });
      setWorkspaceFiles(entries);
    } catch (error) {
      if (error.name !== "AbortError") alert(`Could not open folder: ${error.message}`);
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const attachWorkspaceFile = async entry => {
    try {
      const file = await entry.handle.getFile();
      setFiles(prev => [...prev.filter(item => item.name !== file.name), file].slice(0, 10));
    } catch (error) {
      alert(`Could not read ${entry.path}: ${error.message}`);
    }
  };

  // ── Folder tools ──────────────────────────────────────────────────────────
  // Plans are made from a fresh read of the folder, shown as a card of
  // changes with tick boxes, and applied only when the user says so.
  const patchMessage = (taskId, messageId, fn) => patchTask(taskId, t => ({
    ...t,
    messages: t.messages.map(m => m.id === messageId ? fn(m) : m),
  }));
  const patchFolder = (taskId, messageId, update) => patchMessage(taskId, messageId, m => ({ ...m, folder: { ...m.folder, ...(typeof update === "function" ? update(m.folder) : update) } }));

  const refreshWorkspace = async () => {
    if (!workspace?.handle) return;
    try { setWorkspaceFiles(await scanDirectory(workspace.handle)); } catch { /* keep the old list */ }
  };

  const startFolderTask = async (prompt, kind) => {
    if (!workspace?.handle || running) return;
    if (!(await allowRun())) return;
    let task = activeTask;
    if (!task) {
      task = makeTask(prompt.slice(0, 54));
      setTasks(prev => [task, ...prev]);
      setActiveId(task.id);
    }
    const taskId = task.id;
    const messageId = `a-${Date.now()}`;
    const root = workspace.handle;
    const folderName = workspace.name;
    const summarize = kind === "summarize";
    const steps = summarize
      ? [{ id: "read", label: "Read the documents", status: "active" }, { id: "work", label: "Summarise each one", status: "pending" }, { id: "save", label: "Save the spreadsheet in your folder", status: "pending" }]
      : [{ id: "read", label: "Read the folder", status: "active" }, { id: "work", label: "Plan the changes", status: "pending" }, { id: "review", label: "Wait for your approval", status: "pending" }];
    const setStep = (index) => patchTask(taskId, t => ({ ...t, steps: t.steps.map((s, i) => ({ ...s, status: i < index ? "done" : i === index ? "active" : "pending" })) }));
    patchTask(taskId, t => ({
      ...t,
      title: t.messages.length ? t.title : prompt.slice(0, 54),
      status: "running",
      steps,
      messages: [...t.messages, { id: `u-${Date.now()}`, role: "user", content: prompt },
        summarize
          ? { id: messageId, role: "assistant", content: "", startedAt: Date.now(), report: { status: "working", folderName, progress: { label: "Reading the folder…" } } }
          : { id: messageId, role: "assistant", content: "", startedAt: Date.now(), folder: { status: "planning", folderName, progress: { label: "Reading the folder…" } } }],
    }));
    setQuery("");
    const controller = new AbortController();
    abortRef.current = controller;
    const progress = (label, n = 0, total = 0) => summarize
      ? patchMessage(taskId, messageId, m => ({ ...m, report: { ...m.report, progress: { label, n, total } } }))
      : patchFolder(taskId, messageId, { progress: { label, n, total } });

    try {
      const entries = await scanFolder(root, { signal: controller.signal });
      if (!entries.length) throw new Error("This folder has no files to work on.");

      if (summarize) {
        const docs = entries.filter(e => READABLE_DOC.test(e.name) && e.size < 40 * 1024 * 1024).slice(0, SUMMARY_MAX_DOCS);
        if (!docs.length) throw new Error("There are no PDFs, Word, PowerPoint, Excel or text files in this folder to summarise.");
        const texts = [];
        for (let i = 0; i < docs.length; i++) {
          if (controller.signal.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" });
          progress(`Reading ${docs[i].name}`, i, docs.length);
          let text = "";
          try { text = await extractFileText(await docs[i].handle.getFile(), SUMMARY_DOC_CHARS); } catch { /* unreadable: summarised from its name */ }
          texts.push({ path: docs[i].path, text });
        }
        setStep(1);
        progress(`Summarising ${docs.length} document${docs.length === 1 ? "" : "s"}…`);
        const input = texts.map(({ path, text }, i) => `### Document ${i + 1}: ${path}\n${text.trim() || "(no readable text — a scan or an image; describe it from its file name only)"}`).join("\n\n");
        const reply = await askModel(API, { input, systemPrompt: SUMMARY_INSTRUCTIONS, maxTokens: 8192, signal: controller.signal });
        const rows = [SUMMARY_COLUMNS, ...parseSummaryRows(reply, texts.map(t => t.path))];
        setStep(2);
        const file = `VetroAI summary ${formatStamp(new Date()).slice(0, 10)}.xlsx`;
        let savedToFolder = false;
        try {
          await writeFile(root, file, await xlsxBlob(rows, "Documents"));
          savedToFolder = true;
          refreshWorkspace();
        } catch { /* offered as a download instead */ }
        patchTask(taskId, t => ({
          ...t,
          status: "completed",
          steps: t.steps.map(s => ({ ...s, status: "done" })),
          messages: t.messages.map(m => m.id === messageId ? { ...m, finishedAt: Date.now(), report: { status: "done", folderName, file, rows, savedToFolder } } : m),
        }));
        return;
      }

      let ops = [];
      let title = "";
      let summary = "";
      if (kind === "organize") {
        ops = planOrganizeByType(entries);
        title = "Sort files into folders by kind";
      } else if (kind === "photos") {
        const photos = entries.filter(e => isImage(e.name));
        if (!photos.length) throw new Error("There are no photos in this folder.");
        let exifCount = 0;
        for (let i = 0; i < photos.length; i++) {
          if (controller.signal.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" });
          if (i % 10 === 0) progress("Reading when each photo was taken", i, photos.length);
          const e = photos[i];
          let date = null;
          if (/\.jpe?g$/i.test(e.name)) {
            try { date = exifDate(await (await e.handle.getFile()).slice(0, 262144).arrayBuffer()); } catch { /* no EXIF */ }
          }
          if (date) exifCount++;
          e.date = date || new Date(e.lastModified);
          e.dateSource = date ? "exif" : "modified";
        }
        ops = planRenameByDate(photos);
        title = "Rename photos to the date they were taken";
        summary = exifCount === photos.length ? "" : `${photos.length - exifCount} photo${photos.length - exifCount === 1 ? " has" : "s have"} no camera date, so the date the file was last changed is used for ${photos.length - exifCount === 1 ? "it" : "them"}.`;
      } else if (kind === "duplicates") {
        const bySize = new Map();
        for (const e of entries) if (e.size > 0) bySize.set(e.size, [...(bySize.get(e.size) || []), e]);
        const candidates = [...bySize.values()].filter(g => g.length > 1).flat();
        for (let i = 0; i < candidates.length; i++) {
          if (controller.signal.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" });
          progress("Comparing file contents", i, candidates.length);
          try { candidates[i].hash = await hashFile(await candidates[i].handle.getFile()); } catch { /* unreadable */ }
        }
        const groups = groupDuplicates(candidates);
        ops = planDuplicates(groups);
        title = groups.length ? `${groups.length} set${groups.length === 1 ? "" : "s"} of identical files` : "No duplicates found";
        summary = groups.length ? "The first copy of each stays where it is; the extra copies move to a Duplicates folder so you can check them and delete them yourself." : "";
      } else {
        setStep(1);
        progress("Planning the changes…");
        const input = `Folder: ${folderName}\nFiles (path | size | modified):\n${manifest(entries)}\n\nWhat the user wants: ${prompt}`;
        const reply = await askModel(API, { input, systemPrompt: AI_PLAN_INSTRUCTIONS, maxTokens: 12000, signal: controller.signal });
        const parsed = parseAiPlan(reply);
        ops = parsed.ops;
        summary = parsed.summary;
        title = prompt.length > 70 ? `${prompt.slice(0, 67)}…` : prompt;
      }
      const checked = validatePlan(ops, entries);
      patchTask(taskId, t => ({
        ...t,
        status: "review",
        steps: t.steps.map((s, i) => ({ ...s, status: i < 2 ? "done" : "active" })),
        messages: t.messages.map(m => m.id === messageId ? {
          ...m,
          finishedAt: Date.now(),
          folder: { ...m.folder, status: "ready", title, summary, ops: checked.ops, selected: checked.ops.map(() => true), skipped: checked.skipped.length, progress: null },
        } : m),
      }));
    } catch (error) {
      const stopped = error.name === "AbortError";
      const text = stopped ? "Stopped." : error.message;
      patchTask(taskId, t => ({
        ...t,
        status: stopped ? "stopped" : "failed",
        steps: t.steps.map(s => s.status === "active" ? { ...s, status: stopped ? "pending" : "failed" } : s),
        messages: t.messages.map(m => m.id !== messageId ? m : summarize
          ? { ...m, finishedAt: Date.now(), report: { ...m.report, status: "failed", error: text } }
          : { ...m, finishedAt: Date.now(), folder: { ...m.folder, status: "failed", error: text } }),
      }));
    } finally {
      abortRef.current = null;
    }
  };

  // ── Research → finished files ─────────────────────────────────────────────
  // A full DeepSearch (its log streamed live), then the report turned into
  // the files that were asked for: a deck, a spreadsheet, Word and PDF.
  const startResearchTask = async (prompt, opts = {}) => {
    if (running && !opts.task) return;
    if (!opts.preApproved && !(await allowRun())) return;
    let task = opts.task || activeTask;
    if (!task) {
      task = makeTask(prompt.slice(0, 54));
      setTasks(prev => [task, ...prev]);
      setActiveId(task.id);
    }
    const taskId = task.id;
    const messageId = `a-${Date.now()}`;
    const want = wantedFiles(prompt);
    const title = topicTitle(prompt);
    const patchRun = (update) => patchMessage(taskId, messageId, m => ({ ...m, run: { ...m.run, ...(typeof update === "function" ? update(m.run) : update) } }));
    const steps = [
      { id: "research", label: "Research the web", status: "active" },
      { id: "write", label: "Write the report", status: "pending" },
      // Word and PDF are made from the report itself, so they are ready with it.
      { id: "files", label: "Prepare Word and PDF", status: "pending" },
      ...(want.slides ? [{ id: "slides", label: "Design the slide deck", status: "pending" }] : []),
      ...(want.sheet ? [{ id: "sheet", label: "Build the spreadsheet", status: "pending" }] : []),
    ];
    const setStep = (id, status) => patchTask(taskId, t => ({ ...t, steps: t.steps.map(s => s.id === id ? { ...s, status } : s) }));
    patchTask(taskId, t => ({
      ...t,
      title: t.messages.length ? t.title : title,
      status: "running",
      steps,
      messages: [...t.messages, { id: `u-${Date.now()}`, role: "user", content: prompt },
        { id: messageId, role: "assistant", content: "", startedAt: Date.now(), run: { status: "researching", title, want } }],
    }));
    setQuery("");
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      let research = null;
      const report = await askModel(API, {
        input: prompt,
        mode: "deep_search",
        provider: "auto",
        webSearch: true,
        maxTokens: 12000,
        signal: controller.signal,
        onEvent: (type, data) => {
          if (type === "research" && data) {
            research = data;
            patchRun({ research: data });
            if (data.phase === "writing") { setStep("research", "done"); setStep("write", "active"); }
          } else if (type === "sources" && Array.isArray(data)) {
            patchRun({ sources: data });
          }
        },
      });
      if (!report.trim()) throw new Error("The research didn't produce a report. Try again in a moment.");
      setStep("research", "done");
      setStep("write", "done");
      setStep("files", "done");
      patchRun({ report, research: settleResearch(research, "done"), status: "making" });

      // The files, side by side. Each gets one more try: a busy model or a
      // reply without the expected block shouldn't cost the user the file.
      const twice = (make) => make().catch(err => { if (err.name === "AbortError") throw err; return make(); });
      const jobs = [];
      if (want.slides) {
        setStep("slides", "active");
        patchRun({ slides: { status: "working" } });
        jobs.push(twice(() => askModel(API, { input: deckInput(prompt, report), mode: "normal", provider: "auto", maxTokens: 12000, signal: controller.signal })
          .then(text => {
            const code = slidesCode(text);
            if (!code) throw new Error("No slides came back.");
            return code;
          }))
          .then(code => {
            patchRun({ slides: { status: "done", code } });
            setStep("slides", "done");
          })
          .catch(err => {
            if (err.name === "AbortError") throw err;
            patchRun({ slides: { status: "failed", error: err.message } });
            setStep("slides", "failed");
          }));
      }
      if (want.sheet) {
        setStep("sheet", "active");
        patchRun({ sheet: { status: "working" } });
        // mode "normal": askModel's default, code_exec, had the model answer
        // with a script instead of the Markdown tables read here.
        jobs.push(twice(() => askModel(API, { input: sheetInput(prompt, report), systemPrompt: SHEET_INSTRUCTIONS, mode: "normal", provider: "auto", maxTokens: 8192, signal: controller.signal })
          .then(text => {
            const markdown = sheetMarkdown(text);
            if (!markdown) throw new Error("No table came back.");
            return markdown;
          }))
          .then(markdown => {
            patchRun({ sheet: { status: "done", markdown } });
            setStep("sheet", "done");
          })
          .catch(err => {
            if (err.name === "AbortError") throw err;
            patchRun({ sheet: { status: "failed", error: err.message } });
            setStep("sheet", "failed");
          }));
      }
      await Promise.all(jobs);
      patchRun({ status: "done" });
      patchTask(taskId, t => ({ ...t, status: "completed", messages: t.messages.map(m => m.id === messageId ? { ...m, finishedAt: Date.now() } : m) }));
    } catch (error) {
      const stopped = error.name === "AbortError";
      patchMessage(taskId, messageId, m => ({ ...m, finishedAt: Date.now(), run: { ...m.run, status: m.run?.report ? "done" : "failed", research: settleResearch(m.run?.research, "failed"), error: stopped ? "Stopped." : error.message } }));
      patchTask(taskId, t => ({ ...t, status: stopped ? "stopped" : "failed", steps: t.steps.map(s => s.status === "active" ? { ...s, status: stopped ? "pending" : "failed" } : s) }));
    } finally {
      abortRef.current = null;
    }
  };

  const runFolderAction = (id) => {
    const action = FOLDER_ACTIONS.find(a => a.id === id);
    if (action) startFolderTask(action.prompt, id);
  };

  const findFolderMessage = (taskId, messageId) => tasks.find(t => t.id === taskId)?.messages.find(m => m.id === messageId);

  const applyFolderPlan = async (taskId, messageId) => {
    const message = findFolderMessage(taskId, messageId);
    const f = message?.folder;
    if (!f || !workspace?.handle || workspace.name !== f.folderName) return;
    const ops = f.ops.filter((_, i) => f.selected[i]);
    patchTask(taskId, { status: "running" });
    patchFolder(taskId, messageId, { status: "applying", progress: { n: 0, total: ops.length } });
    const result = await applyPlan(workspace.handle, ops, { onProgress: (n, total) => patchFolder(taskId, messageId, { progress: { n, total } }) });
    patchFolder(taskId, messageId, { status: "applied", result, progress: null });
    patchTask(taskId, t => ({ ...t, status: "completed", steps: t.steps.map(s => ({ ...s, status: "done" })) }));
    refreshWorkspace();
  };

  const undoFolderPlan = async (taskId, messageId) => {
    const f = findFolderMessage(taskId, messageId)?.folder;
    if (!f?.result || !workspace?.handle || workspace.name !== f.folderName) return;
    patchFolder(taskId, messageId, { status: "undoing", progress: { n: 0, total: f.result.done.length } });
    await undoPlan(workspace.handle, f.result.done, f.result.createdDirs, { onProgress: (n, total) => patchFolder(taskId, messageId, { progress: { n, total } }) });
    patchFolder(taskId, messageId, { status: "undone", progress: null });
    refreshWorkspace();
  };

  const downloadReport = async (message) => {
    const r = message.report;
    if (!r?.rows) return;
    const url = URL.createObjectURL(await xlsxBlob(r.rows, "Documents"));
    const a = document.createElement("a");
    a.href = url;
    a.download = r.file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const deleteWorkspaceFile = async () => {
    if (!deleteTarget || !workspace?.handle) return;
    try {
      const segments = deleteTarget.path.split("/");
      const name = segments.pop();
      let parent = workspace.handle;
      for (const segment of segments) parent = await parent.getDirectoryHandle(segment);
      await parent.removeEntry(name);
      setWorkspaceFiles(prev => prev.filter(entry => entry.path !== deleteTarget.path));
      setDeleteTarget(null);
    } catch (error) {
      alert(`Could not delete ${deleteTarget.path}: ${error.message}`);
    }
  };

  return (
    <div className="cowork-shell">
      {drawer && <div className="cw-drawer-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}
      <aside className={`cowork-tasks-sidebar ${sidebarOpen ? "is-open" : "is-closed"}${drawer ? " is-drawer" : ""}`}>
        <div className="p-3 flex items-center gap-2">
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-stone-200" title="Back to chat"><ArrowLeft size={18} /></button>
          <span className="font-semibold text-sm flex-1">Computer</span>
          <button onClick={newTask} className="p-2 rounded-lg hover:bg-stone-200" title="New task"><Plus size={18} /></button>
        </div>
        <div className="px-3 pb-2">
          <button onClick={newTask} className="cw-new-task">
            <Plus size={16} /> New task
          </button>
        </div>
        <div className="px-3 pb-1">
          <button onClick={() => { setView("scheduled"); setDrawer(false); }} className={`cw-sched-nav${view === "scheduled" ? " is-on" : ""}`}>
            <CalendarClock size={16} /> <span>Scheduled</span>
            {scheduledUnread > 0 && <em>{scheduledUnread}</em>}
          </button>
          <button onClick={() => { setView("dispatch"); setDrawer(false); }} className={`cw-sched-nav${view === "dispatch" ? " is-on" : ""}`}>
            <Smartphone size={16} /> <span>Dispatch</span>
            {hosting ? <i className="cw-dsp-live" title="Accepting tasks on this computer" /> : dispatchPending > 0 && <em>{dispatchPending}</em>}
          </button>
        </div>
        <div className="px-3 py-2 text-[11px] uppercase tracking-wider text-stone-500 font-semibold">Your tasks</div>
        <div className="flex-1 overflow-y-auto px-2 space-y-1">
          {tasks.map(task => (
            <div key={task.id} className={`group flex items-center rounded-xl ${task.id === activeId ? "bg-white shadow-sm" : "hover:bg-stone-200/70"}`}>
              <button onClick={() => { setActiveId(task.id); setView("tasks"); setDrawer(false); }} className="flex-1 min-w-0 text-left px-3 py-2.5">
                <div className="truncate text-sm font-medium">{task.title}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-stone-500 mt-1">
                  {task.status === "running" ? <Loader2 size={11} className="animate-spin" /> : <Clock3 size={11} />}
                  <span className="capitalize">{task.status}</span>
                </div>
              </button>
              <button onClick={() => removeTask(task.id)} className="opacity-0 group-hover:opacity-100 p-2 mr-1 text-stone-400 hover:text-red-600"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="p-3 border-t border-stone-200 text-xs text-stone-500 flex items-center gap-2">
          <ShieldCheck size={15} /> Actions stay approval-gated
        </div>
      </aside>

      <main className="cowork-main">
        <header className="cowork-header">
          <button onClick={() => setSidebarOpen(v => !v)} className="hidden md:block p-2 rounded-lg hover:bg-stone-100"><Monitor size={18} /></button>

          <button onClick={() => setDrawer(true)} className="cw-mobile-only p-2 rounded-lg hover:bg-stone-100" aria-label="Your tasks" title="Your tasks">
            <History size={18} />{scheduledUnread > 0 && <span className="cw-dot-badge" />}
          </button>
          <ModeSwitch mode="computer" onChat={onClose} className="cw-mode-switch" />
          <div className="flex-1 min-w-0 cw-header-title">
            <div className="font-semibold text-sm truncate">{view === "scheduled" ? "Scheduled tasks" : view === "dispatch" ? "Dispatch" : activeTask?.title || "VetroAI Computer"}</div>
            <div className="cw-header-status">
              {view === "scheduled" ? "Runs on its own, even when the app is closed"
                : view === "dispatch" ? (hosting ? <><span className="cw-pulse-dot" /> This computer is accepting tasks</> : "Send tasks from your phone to your computer")
                : running
                ? <><span className="cw-pulse-dot" /> Working{activeTask.messages[activeTask.messages.length - 1]?.startedAt ? <> · <Elapsed since={activeTask.messages[activeTask.messages.length - 1].startedAt} /></> : null}</>
                : activeTask?.status === "completed" ? <><CheckCircle2 size={12} /> Done — ready for your review</>
                : activeTask?.status === "failed" ? "Needs attention"
                : "Plans, builds and checks the work for you"}
            </div>
          </div>
          {(activeTask?.messages.length > 0 || view !== "tasks") && (
            <button onClick={newTask} className="cw-new-chat" aria-label="New chat" title="New chat">
              <SquarePen size={17} /><span>New chat</span>
            </button>
          )}
          {activeTask && (running || paused) && (
            <div className="flex items-center gap-1">
              <button onClick={togglePause} className="p-2 rounded-lg hover:bg-stone-100" title={running ? "Pause" : "Resume"}>{running ? <Pause size={17} /> : <Play size={17} />}</button>
              <button onClick={stopTask} disabled={!running} className="p-2 rounded-lg hover:bg-red-50 text-red-600 disabled:opacity-30" title="Stop"><Square size={16} /></button>
            </div>
          )}
          <div className="relative cw-permission">
            <select value={permission} onChange={e => setPermission(e.target.value)} className="appearance-none bg-white border border-stone-200 rounded-xl pl-3 pr-8 py-2 text-xs font-medium outline-none">
              <option value="ask">Ask before actions</option>
              <option value="plan">Plan only</option>
            </select>
            <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-2.5 text-stone-500" />
          </div>
          <button onClick={() => setShowCapabilities(true)} className="p-2 rounded-lg hover:bg-stone-100" title="Capabilities"><MoreHorizontal size={18} /></button>
        </header>

        {locationNotice && (
          <div className="cowork-location-notice">
            <MapPin size={16} /><span>{locationNotice}</span>
            <button type="button" onClick={() => setLocationNotice("")} aria-label="Dismiss location message"><X size={14} /></button>
          </div>
        )}

        {view === "scheduled" ? (
          <ScheduledPanel api={API} draft={scheduleDraft} onDraftUsed={() => setScheduleDraft("")} onUnread={setScheduledUnread} />
        ) : view === "dispatch" ? (
          <DispatchPanel uid={uid} deviceId={deviceId} accepting={accepting} onAcceptingChange={setAccepting} isComputer={isComputer} onBusy={setDispatchPending} />
        ) : !activeTask || activeTask.messages.length === 0 ? (
          <section className="cowork-home-scroll">
            <div className="cowork-home">
              <h1 className="cowork-title">What should we work on?</h1>
              <Composer query={query} setQuery={setQuery} files={files} setFiles={setFiles} submit={submit} running={running || starting} textareaRef={textareaRef} fileRef={fileRef} onFiles={onFiles} dictating={dictating} toggleDictation={toggleDictation} hasDesktop={hasDesktop} screenControl={screenControl} setScreenControl={setScreenControl} narrate={narrate} setNarrate={setNarrate} />
              <div className="cowork-starter-grid">
                {starterTasks.map(({ icon: Icon, title, blurb, prompt }) => (
                  <button key={title} onClick={e => submit(e, prompt)} className="cowork-starter-card">
                    <span className="cw-starter-icon"><Icon size={16} /></span>
                    <span className="cw-starter-copy">
                      <span className="cw-starter-title">{title}</span>
                      <span className="cw-starter-blurb">{blurb}</span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="cowork-workspace-bar">
                <button type="button" onClick={openWorkspace} disabled={workspaceBusy} className="cowork-workspace-button">
                  {workspaceBusy ? <Loader2 size={16} className="animate-spin" /> : <FolderOpen size={16} />}
                  {workspace ? workspace.name : "Open a folder"}
                </button>
                <span>Only that folder. The browser asks before anything is read or changed.</span>
              </div>
              {workspace && <FolderActions folderName={workspace.name} onAction={runFolderAction} disabled={running} />}
              <p className="cowork-footnote">
                {hasDesktop
                  ? "This device can use the mouse and keyboard. Turn on screen control when the job is on your desktop."
                  : <>This tab can research, build pages and read files. <a href={COMPANION_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer">Get the desktop app</a> for mouse and keyboard.</>}
              </p>
            </div>
          </section>
        ) : (
          <>
            <section className="cowork-thread-scroll">
              <div className="cowork-thread-grid">
                <div className="space-y-7 min-w-0">
                  {activeTask.messages.map(message => (
                    <div key={message.id} className={message.role === "user" ? "flex justify-end" : "flex gap-3"}>
                      {message.role === "assistant" && <div className="cw-avatar"><Sparkles size={15} /></div>}
                      <div className={message.role === "user"
                        ? "max-w-[85%] rounded-2xl rounded-br-md bg-stone-900 text-white px-4 py-3 text-sm"
                        : "min-w-0 flex-1 prose prose-sm max-w-none text-stone-800 leading-7"}>
                        {message.role === "assistant" && message.folder
                          ? <FolderPlanCard
                              message={message}
                              workspaceName={workspace?.name}
                              onToggle={(i) => patchFolder(activeTask.id, message.id, f => ({ selected: f.selected.map((v, j) => j === i ? !v : v) }))}
                              onToggleAll={(on) => patchFolder(activeTask.id, message.id, f => ({ selected: f.selected.map(() => on) }))}
                              onApply={() => applyFolderPlan(activeTask.id, message.id)}
                              onUndo={() => undoFolderPlan(activeTask.id, message.id)}
                              onReconnect={openWorkspace}
                            />
                          : message.role === "assistant" && message.report
                          ? <FolderReportCard message={message} onDownload={() => downloadReport(message)} />
                          : message.role === "assistant" && message.screenRun
                          ? <ScreenRunCard
                              run={message.screenRun}
                              live={running && message.id === activeTask.messages[activeTask.messages.length - 1]?.id}
                              canRetry={hasDesktop && !running && message.id === activeTask.messages[activeTask.messages.length - 1]?.id}
                              onRetry={() => runComputerAgent(message.screenRun.goal || lastGoal(activeTask), { shown: "Try again", carryOn: true })}
                            />
                          : message.role === "assistant" && message.run
                          ? <ResearchRun message={message} live={running && message.id === activeTask.messages[activeTask.messages.length - 1]?.id} renderReport={(md) => <TaskReply content={md} />} />
                          : message.role === "assistant"
                          ? <AssistantTurn
                              message={message}
                              task={activeTask}
                              live={running && message.id === activeTask.messages[activeTask.messages.length - 1]?.id}
                              latest={message.id === activeTask.messages[activeTask.messages.length - 1]?.id}
                              disabled={running}
                              onFix={requestWebsiteFix}
                              onEdit={requestWebsiteEdit}
                              onPublish={(html) => publishWebsite(activeTask.id, message.id, html)}
                            />
                          : message.display || message.content}
                      </div>
                    </div>
                  ))}
                  <div ref={endRef} />
                </div>
                <aside className="lg:sticky lg:top-0 h-fit bg-white border border-stone-200 rounded-2xl p-4 shadow-sm">
                  {agentView && agentView.taskId === activeTask.id && (
                    <div className="mb-4 pb-4 border-b border-stone-100">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          {agentView.done ? "Screen — last frame" : agentView.own ? "VetroAI's own browser" : "Watching your screen"}
                        </span>
                        <span className="text-[10px] text-stone-400">Step {agentView.step}</span>
                      </div>
                      <div className="relative rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
                        <img data-testid="agent-screenshot" src={agentView.screenshot} alt={`Screen at step ${agentView.step}`} className="w-full h-auto block" />
                        {!agentView.done && (
                          <span className="absolute top-2 right-2 flex items-center gap-1 bg-red-600 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> LIVE
                          </span>
                        )}
                        {/* Where the real cursor is about to move/click, as a percentage of the
                            screenshot so it stays aligned regardless of how this panel is scaled.
                            No translate: the arrow's tip is at the SVG's own origin, so the
                            element's top-left corner is the click point. */}
                        {!agentView.done && agentView.target && (
                          <AgentPointer
                            x={(agentView.target.x / agentView.target.naturalWidth) * 100}
                            y={(agentView.target.y / agentView.target.naturalHeight) * 100}
                            clicked={Boolean(agentView.action)} step={agentView.step}
                          />
                        )}
                      </div>
                      <div className="mt-2 text-xs text-stone-600 flex items-start gap-1.5">
                        {agentView.action
                          ? <><Monitor size={13} className="mt-0.5 flex-shrink-0" /><span>{agentView.action}</span></>
                          : agentView.done
                            ? <><Monitor size={13} className="mt-0.5 flex-shrink-0" /><span>Stopped</span></>
                            : <><Loader2 size={13} className="mt-0.5 flex-shrink-0 animate-spin" /><span>Deciding the next move…</span></>}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                    <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">Task progress</span>
                    <span className={`text-[11px] rounded-full px-2 py-1 capitalize ${activeTask.status === "completed" ? "bg-emerald-50 text-emerald-700" : activeTask.status === "failed" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{activeTask.status}</span>
                  </div>
                  <div className="space-y-3 mt-4">
                    {activeTask.steps.map(step => (
                      <div key={step.id} className="flex gap-2.5 items-start">
                        <span className="mt-0.5"><StepIcon status={step.status} /></span>
                        <div className="min-w-0">
                          <div className={`text-xs leading-5 ${step.status === "active" ? "font-semibold text-stone-900" : "text-stone-600"}`}>{step.label}</div>
                          {step.detail && <div className="text-[10px] text-stone-400 truncate">{step.detail}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                  {activeTask.actionHistory?.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-stone-100">
                      <div className="text-[11px] font-semibold text-stone-500 mb-2 flex items-center justify-between">
                        <span>STEP HISTORY</span>
                        <span className="text-stone-400 normal-case font-normal">{activeTask.actionHistory.length} step{activeTask.actionHistory.length > 1 ? "s" : ""}</span>
                      </div>
                      <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                        {activeTask.actionHistory.map(entry => (
                          <div key={entry.index} className="group flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-stone-50">
                            <img src={entry.screenshot} alt="" className="w-9 h-6 object-cover rounded border border-stone-200 flex-shrink-0" />
                            <div className="min-w-0 flex-1 text-[11px] text-stone-600 truncate">{entry.index}. {entry.description}</div>
                            <button
                              type="button"
                              title={`Rewind to before step ${entry.index}`}
                              onClick={() => rewindTo(activeTask.id, entry.index - 1)}
                              className="opacity-0 group-hover:opacity-100 flex-shrink-0 p-1 rounded-md hover:bg-stone-200 text-stone-500"
                            >
                              <RotateCcw size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {activeTask.files?.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-stone-100">
                      <div className="text-[11px] font-semibold text-stone-500 mb-2">FILES</div>
                      {activeTask.files.map(file => <div key={file.name} className="flex items-center gap-2 text-xs text-stone-600 py-1"><File size={13} /> <span className="truncate">{file.name}</span></div>)}
                    </div>
                  )}
                  {activeTask.status === "completed" && <div className="mt-4 pt-4 border-t border-stone-100 flex items-center gap-2 text-xs text-emerald-700"><Check size={15} /> Ready for your review</div>}
                  <WorkspaceFiles entries={workspaceFiles} workspace={workspace} busy={workspaceBusy} openWorkspace={openWorkspace} attachFile={attachWorkspaceFile} requestDelete={setDeleteTarget} />
                  {workspace && <FolderActions folderName={workspace.name} onAction={runFolderAction} disabled={running} compact />}
                </aside>
              </div>
            </section>
            <div className="cowork-bottom-composer">
              <div className="max-w-4xl mx-auto">
                <Composer query={query} setQuery={setQuery} files={files} setFiles={setFiles} submit={submit} running={running || starting} textareaRef={textareaRef} fileRef={fileRef} onFiles={onFiles} dictating={dictating} toggleDictation={toggleDictation} hasDesktop={hasDesktop} screenControl={screenControl} setScreenControl={setScreenControl} narrate={narrate} setNarrate={setNarrate} />
              </div>
            </div>
          </>
        )}
      </main>

      {pendingAction && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mb-4"><ShieldCheck size={20} /></div>
            <h2 className="text-lg font-semibold mb-2">Review this task</h2>
            <p className="text-sm text-stone-600 leading-6 mb-3">This request may involve an external or irreversible action. VetroAI will prepare the work, but it will not claim the action was completed without a real connected tool and your approval.</p>
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 text-sm text-stone-700 mb-5">{pendingAction}</div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPendingAction(null)} className="px-4 py-2 rounded-xl text-sm hover:bg-stone-100">Cancel</button>
              <button onClick={() => { const prompt = pendingAction; setPendingAction(null); execute(prompt); }} className="px-4 py-2 rounded-xl text-sm bg-stone-900 text-white">Continue safely</button>
            </div>
          </div>
        </div>
      )}

      {proGate && (
        <div className="fixed inset-0 z-[210] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && setProGate(null)}>
          <div className="cw-pro-modal" role="dialog" aria-label="VetroAI Pro">
            <div className="cw-pro-badge"><Sparkles size={18} /></div>
            <h2>{proGate.plan === "free" ? "You've used this week's free Computer tasks" : "This week's Computer tasks are used up"}</h2>
            <p>{proGate.message}</p>
            {proGate.plan === "free" && (
              <ul className="cw-pro-list">
                <li><Check size={15} /> 100 Computer tasks a week — folder tools, research → files, websites</li>
                <li><Check size={15} /> 10 scheduled tasks running while you're away</li>
                <li><Check size={15} /> 10× higher chat limits and the most capable models</li>
              </ul>
            )}
            <div className="cw-pro-actions">
              <button type="button" className="is-ghost" onClick={() => setProGate(null)}>Maybe later</button>
              {proGate.plan === "free" && <button type="button" className="is-primary" onClick={() => { setProGate(null); onUpgrade?.(); }}><Sparkles size={15} /> Upgrade to Pro</button>}
            </div>
          </div>
        </div>
      )}

      {showCapabilities && <CapabilitiesModal close={() => setShowCapabilities(false)} workspaceReady={Boolean(workspace)} />}
      {deleteTarget && (
        <div className="fixed inset-0 z-[210] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-4"><Trash2 size={20} /></div>
            <h2 className="text-lg font-semibold mb-2">Permanently delete this file?</h2>
            <p className="text-sm text-stone-600 leading-6 mb-5">{deleteTarget.path}<br />This cannot be undone. VetroAI never deletes workspace files without this manual confirmation.</p>
            <div className="flex justify-end gap-2"><button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl text-sm hover:bg-stone-100">Cancel</button><button onClick={deleteWorkspaceFile} className="px-4 py-2 rounded-xl text-sm bg-stone-900 text-white">Delete permanently</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

// The reply while a task runs and once it is done: a live working card, a
// website being built in front of you, or the finished answer with its
// preview and downloads.
function PublishBar({ published, hasSite, disabled, onPublish }) {
  const [copied, setCopied] = useState(false);
  if (published?.status === "done") {
    const copy = async () => {
      try { await navigator.clipboard.writeText(published.url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable */ }
    };
    const share = () => navigator.share?.({ title: "My website", url: published.url }).catch(() => {});
    return (
      <div className="cw-published">
        <span className="cw-published-dot" />
        <span className="cw-published-text"><strong>Live</strong><a href={published.url} target="_blank" rel="noopener noreferrer">{published.url.replace(/^https?:\/\//, "")}</a></span>
        <button type="button" onClick={copy}><CopyIcon size={14} /> {copied ? "Copied" : "Copy link"}</button>
        {typeof navigator !== "undefined" && navigator.share && <button type="button" onClick={share}><Share2 size={14} /> Share</button>}
        <a className="cw-published-open" href={published.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Open</a>
      </div>
    );
  }
  return (
    <>
      <button type="button" className="is-primary" onClick={onPublish} disabled={disabled || published?.status === "publishing"}>
        {published?.status === "publishing" ? <Loader2 size={15} className="animate-spin" /> : <Globe2 size={15} />}
        {published?.status === "publishing" ? "Publishing…" : hasSite ? "Update the live site" : "Publish — get a link"}
      </button>
      {published?.status === "failed" && <span className="cw-publish-error">{published.error}</span>}
    </>
  );
}

function AssistantTurn(props) {
  const { message, task, live } = props;
  // The web work for this reply in a small browser: what was really searched
  // and read, step by step (message.browse), or, for tasks from before that
  // was recorded, a replay of the sources.
  if ((!message.browse?.length && !message.sources?.length) || message.website) return <AssistantTurnBody {...props} />;
  return (
    <>
      {message.browse?.length
        ? <LiveBrowser log={message.browse} running={live && !message.content} />
        : <LiveBrowser sources={message.sources} query={task.title} live={live && !message.content} />}
      <AssistantTurnBody {...props} />
    </>
  );
}

function AssistantTurnBody({ message, task, live, latest, disabled, onFix, onEdit, onPublish }) {
  const activeIndex = task.steps.findIndex(s => s.status === "active");
  if (!message.content) {
    if (!live) return null;
    return <WorkingCard step={task.steps[activeIndex]} index={activeIndex} count={task.steps.length} startedAt={message.startedAt} />;
  }
  if (message.website && live) {
    const caption = message.content.split(/```html/i)[0];
    return (
      <>
        {caption.trim() && <TaskReply content={caption} />}
        <LiveBuild content={message.content} startedAt={message.startedAt} />
      </>
    );
  }
  const html = message.exports?.includes("website") ? siteHtml(message.content) : null;
  return (
    <>
      <TaskReply content={message.content} />
      {live && (
        <div className="cw-still-working"><span className="cw-pulse-dot" /> {task.steps[activeIndex]?.label || "Working"}…{message.startedAt ? <> · <Elapsed since={message.startedAt} /></> : null}</div>
      )}
      {html && <SiteReport html={html} startedAt={message.startedAt} finishedAt={message.finishedAt} />}
      {message.exports?.length > 0 && (
        <div className="cowork-export-actions">
          {message.exports.includes("word") && <button type="button" onClick={() => downloadWordDocument(task.title, visualsToMarkdown(message.content))}><Download size={15} /> Download Word document</button>}
          {message.exports.includes("spreadsheet") && <button type="button" onClick={() => downloadSpreadsheet(task.title, visualsToMarkdown(message.content))}><Download size={15} /> Download spreadsheet</button>}
          {html && (
            <>
              <button type="button" onClick={() => downloadBlob(html, "text/html;charset=utf-8", safeFilename(task.title, "vetroai-site") + ".html")}><Download size={15} /> Download website (.html)</button>
              <PublishBar published={message.published} hasSite={!!task.siteId} disabled={disabled} onPublish={() => onPublish(html)} />
            </>
          )}
        </div>
      )}
      {html && latest && (
        <WebsitePreview
          key={message.id}
          html={html}
          title={task.title}
          disabled={disabled}
          onFix={(errors) => onFix(extractHtmlDocument(message.content), errors)}
          onEdit={(pick, instruction) => onEdit(extractHtmlDocument(message.content), pick, instruction)}
        />
      )}
    </>
  );
}

// Shown before the first words of a reply arrive: what step it is on, the
// latest thing the backend reported, and how long it has been going.
function WorkingCard({ step, index, count, startedAt }) {
  return (
    <div className="cw-working" role="status" aria-live="polite">
      <div className="cw-working-orb"><Sparkles size={16} /></div>
      <div className="cw-working-body">
        <div className="cw-working-title">{step?.label || "Getting started"}</div>
        <div className="cw-working-detail">{step?.detail || "Planning the work"}</div>
        <div className="cw-working-bar"><span /></div>
      </div>
      <div className="cw-working-meta">
        {index >= 0 && count > 0 && <span>Step {index + 1} of {count}</span>}
        {startedAt ? <span><Elapsed since={startedAt} /></span> : null}
      </div>
    </div>
  );
}

const STAGE_LABEL = {
  brief: "Reading your brief",
  design: "Choosing the layout, colors and fonts",
  style: "Styling the page",
  sections: "Building the page",
  script: "Wiring up the interactions",
  review: "Finishing up",
};

// The website taking shape while it is written: the HTML so far is drawn in
// a script-free frame every moment and scrolled to the newest part, with the
// sections it has built listed underneath.
function LiveBuild({ content, startedAt }) {
  const { stage, detail, lines, sections } = buildStage(content);
  const frameRef = useRef(null);
  const latestRef = useRef("");
  useEffect(() => { latestRef.current = partialHtml(content) || ""; }, [content]);
  const showPage = stage === "sections" || stage === "script" || stage === "review";

  useEffect(() => {
    const draw = () => {
      const frame = frameRef.current;
      const doc = frame?.contentDocument;
      if (!doc) return;
      const html = resolveSiteImages(latestRef.current, API);
      if (frame.dataset.drawn === String(html.length)) return;
      frame.dataset.drawn = String(html.length);
      // The frame is sandboxed without allow-scripts, so nothing in the
      // half-written page runs; allow-same-origin only lets this write it.
      doc.open();
      doc.write(html);
      doc.close();
      const scroller = doc.scrollingElement || doc.documentElement;
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    };
    draw();
    const id = setInterval(draw, 1400);
    return () => clearInterval(id);
  }, []);

  const stepIds = ["design", "style", "sections", "script", "review"];
  const current = stepIds.indexOf(stage);
  return (
    <div className="cw-build" aria-live="polite">
      <div className="cw-browser-bar">
        <span className="cw-dots"><i /><i /><i /></span>
        <span className="cw-build-status"><Loader2 size={13} className="animate-spin" /> {STAGE_LABEL[stage]}{detail ? <em> · {detail}</em> : null}</span>
        <span className="cw-build-meta">{lines > 0 && <>{lines} lines · </>}{startedAt ? <Elapsed since={startedAt} /> : null}</span>
      </div>
      <div className="cw-build-stage">
        <iframe ref={frameRef} title="Website being built" sandbox="allow-same-origin" className={`cw-build-frame${showPage ? " is-visible" : ""}`} />
        {!showPage && (
          <div className="cw-build-skeleton" aria-hidden="true">
            <div className="cw-sk cw-sk-nav" />
            <div className="cw-sk cw-sk-hero" />
            <div className="cw-sk-row"><div className="cw-sk" /><div className="cw-sk" /><div className="cw-sk" /></div>
            <div className="cw-build-caption"><Sparkles size={15} /> {stage === "style" ? `Designing the look${detail ? ` — ${detail}` : ""}` : "Planning the design"}</div>
          </div>
        )}
      </div>
      <div className="cw-build-steps">
        {["Design", "Style", "Sections", "Interactions", "Final check"].map((label, i) => (
          <span key={label} className={i < current ? "is-done" : i === current ? "is-active" : ""}>
            {i < current ? <Check size={12} /> : i === current ? <Loader2 size={12} className="animate-spin" /> : <Circle size={10} />} {label}
          </span>
        ))}
      </div>
      {sections.length > 0 && (
        <div className="cw-build-sections">
          {sections.map((section, i) => (
            <span key={section.name} className={i === sections.length - 1 && stage === "sections" ? "is-active" : ""}>
              {i === sections.length - 1 && stage === "sections" ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />} {section.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// What the finished page contains, read from the HTML itself.
function SiteReport({ html, startedAt, finishedAt }) {
  const info = useMemo(() => analyzeSite(html), [html]);
  const items = [
    { ok: info.sections.length > 0, icon: LayoutTemplate, text: `${info.sections.length} section${info.sections.length === 1 ? "" : "s"}` },
    { ok: info.images > 0, icon: ImageIcon, text: info.images ? `${info.images} photo${info.images === 1 ? "" : "s"} matched to the content` : "No photos" },
    { ok: info.responsive, icon: Smartphone, text: info.responsive ? "Phone-ready layout" : "No phone layout found" },
    { ok: info.mobileMenu, icon: Monitor, text: info.mobileMenu ? "Mobile menu" : "No mobile menu" },
    { ok: info.interactive, icon: Zap, text: info.interactive ? "Interactive" : "Static page" },
  ];
  return (
    <div className="cw-report">
      <div className="cw-report-head">
        <span className="cw-report-badge"><CheckCircle2 size={16} /></span>
        <div>
          <strong>Website ready</strong>
          <small>{startedAt && finishedAt ? <>Built in {formatElapsed(finishedAt - startedAt)} · </> : null}{info.lines} lines of code</small>
        </div>
      </div>
      <div className="cw-report-items">
        {items.map((item) => (
          <span key={item.text} className={item.ok ? "is-ok" : "is-warn"}><item.icon size={13} /> {item.text}</span>
        ))}
      </div>
      {info.sections.length > 0 && (
        <div className="cw-report-sections">{info.sections.map(s => <span key={s.name}>{s.name}</span>)}</div>
      )}
    </div>
  );
}

const DESKTOP_WIDTH = 1280;

// Renders the generated site in a sandboxed iframe and listens for the
// runtime errors PREVIEW_ERROR_CAPTURE forwards out of it — this is the
// "see" half of "see why and fix": without an actual render, computer mode
// has no way of knowing a script threw or a layout broke, only that text
// resembling HTML was produced.
//
// Desktop view draws the page at a real desktop width and scales it to fit,
// so the whole layout is visible even on a phone; Phone view shows it at
// phone width; Full screen gives it the whole display.
const PART_NAMES = { a: "link", button: "button", img: "image", picture: "image", svg: "icon", h1: "heading", h2: "heading", h3: "heading", h4: "heading", h5: "heading", h6: "heading", p: "text", span: "text", li: "list item", ul: "list", ol: "list", nav: "menu", header: "header", footer: "footer", form: "form", input: "field", textarea: "field", select: "field", table: "table", section: "section", div: "section", main: "section", article: "section", label: "label" };
const partName = (tag) => PART_NAMES[tag] || "part";

function WebsitePreview({ html, title, disabled, onFix, onEdit }) {
  const [errors, setErrors] = useState([]);
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState(null);
  const [instruction, setInstruction] = useState("");
  const boxRef = useRef(null);
  // Tells every preview frame (inline and full screen) whether clicks pick parts.
  const sendEditMode = (on) => boxRef.current?.querySelectorAll("iframe").forEach(f => f.contentWindow?.postMessage({ source: "vetroai-parent", type: "edit-mode", on }, "*"));
  useEffect(() => { sendEditMode(editing); }, [editing]);
  useEffect(() => {
    const onMessage = (event) => {
      if (event.data?.source !== "vetroai-preview" || event.data?.type !== "pick") return;
      setPick({ tag: String(event.data.tag || "element"), text: String(event.data.text || ""), html: String(event.data.html || "") });
      setInstruction("");
      // One part at a time: picking stops until this change is sent or cancelled.
      setEditing(false);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  const submitEdit = (e) => {
    e.preventDefault();
    if (!pick || !instruction.trim()) return;
    onEdit?.(pick, instruction);
    setPick(null);
    setEditing(false);
  };
  const [device, setDevice] = useState(() => (typeof window !== "undefined" && window.innerWidth < 640 ? "phone" : "desktop"));
  const [full, setFull] = useState(false);
  const srcDoc = useMemo(() => withPreviewErrorCapture(html), [html]);

  useEffect(() => {
    setErrors([]);
    const onMessage = (event) => {
      if (event.data?.source !== "vetroai-preview" || event.data?.type !== "error") return;
      setErrors(prev => (prev.includes(event.data.message) ? prev : [...prev, event.data.message].slice(-8)));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [html]);

  useEffect(() => {
    if (!full) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  const toolbar = (
    <div className="cw-preview-tools">
      <div className="cw-segment" role="group" aria-label="Preview size">
        <button type="button" className={device === "desktop" ? "is-on" : ""} onClick={() => setDevice("desktop")} aria-pressed={device === "desktop"} title="Desktop view"><Monitor size={14} /><span>Desktop</span></button>
        <button type="button" className={device === "phone" ? "is-on" : ""} onClick={() => setDevice("phone")} aria-pressed={device === "phone"} title="Phone view"><Smartphone size={14} /><span>Phone</span></button>
      </div>
      {onEdit && (
        <button type="button" className={`cw-edit-toggle${editing ? " is-on" : ""}`} onClick={() => { setEditing(v => !v); setPick(null); }} disabled={disabled} aria-pressed={editing} title="Click any part of the page, then say what to change">
          <MousePointerClick size={14} /><span>{editing ? "Click a part…" : "Click to edit"}</span>
        </button>
      )}
      <button type="button" className="cw-icon-btn" onClick={() => setFull(v => !v)} title={full ? "Exit full screen" : "Full screen"} aria-label={full ? "Exit full screen" : "Full screen"}>
        {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
      </button>
    </div>
  );

  const editPanel = pick && (
    <form className="cw-edit-panel" onSubmit={submitEdit}>
      <div className="cw-edit-target"><MousePointerClick size={14} /> Editing the <strong>{partName(pick.tag)}</strong>{pick.text ? <> “{pick.text.slice(0, 60)}{pick.text.length > 60 ? "…" : ""}”</> : null}</div>
      <div className="cw-edit-row">
        <input autoFocus value={instruction} onChange={e => setInstruction(e.target.value)} placeholder="What should change? e.g. make it green and bigger, say ‘Shop the sale’" />
        <button type="submit" disabled={!instruction.trim() || disabled}><Send size={14} /> Change it</button>
        <button type="button" className="is-ghost" onClick={() => setPick(null)} aria-label="Cancel"><X size={14} /></button>
      </div>
    </form>
  );

  return (
    <div className="cowork-website-preview" ref={boxRef}>
      <div className="cowork-website-preview-header">
        <span className="cw-dots"><i /><i /><i /></span>
        <span className="cw-preview-title"><Globe2 size={13} /> {title || "Live preview"}</span>
        {errors.length > 0 && <span className="cowork-website-preview-badge">{errors.length} error{errors.length > 1 ? "s" : ""}</span>}
        {toolbar}
      </div>
      {editPanel}
      {full ? (
        <div className="cw-preview-placeholder"><Maximize2 size={16} /> Showing in full screen</div>
      ) : (
        <PreviewFrame srcDoc={srcDoc} device={device} height="inline" onLoad={() => sendEditMode(editing)} />
      )}
      {full && (
        <div className="cw-fullscreen" role="dialog" aria-label="Website preview">
          <div className="cw-fullscreen-bar">
            <span className="cw-preview-title"><Globe2 size={14} /> {title || "Live preview"}</span>
            {toolbar}
          </div>
          {editPanel}
          <PreviewFrame srcDoc={srcDoc} device={device} height="fill" onLoad={() => sendEditMode(editing)} />
        </div>
      )}
      {errors.length > 0 && (
        <div className="cowork-website-preview-errors">
          <div className="cowork-website-preview-errors-title">VetroAI can see these errors in the preview:</div>
          <ul>{errors.map((message, i) => <li key={i}>{message}</li>)}</ul>
          <button type="button" onClick={() => onFix(errors)} disabled={disabled}>
            <RotateCcw size={13} /> Ask VetroAI to fix these
          </button>
        </div>
      )}
    </div>
  );
}

function PreviewFrame({ srcDoc, device, height, onLoad }) {
  const boxRef = useRef(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Narrower than a desktop: draw at desktop width and scale down to fit.
  const scale = device === "desktop" && box.width && box.width < DESKTOP_WIDTH ? box.width / DESKTOP_WIDTH : 1;
  const frameStyle = device === "phone"
    ? { width: Math.min(390, box.width || 390), height: "100%" }
    : scale < 1
      ? { width: DESKTOP_WIDTH, height: box.height ? box.height / scale : "100%", transform: `scale(${scale})`, transformOrigin: "0 0" }
      : { width: "100%", height: "100%" };

  return (
    <div ref={boxRef} className={`cw-frame-box is-${height} is-${device}`}>
      <iframe
        title="Website preview"
        sandbox="allow-scripts allow-forms allow-popups allow-modals"
        srcDoc={srcDoc}
        onLoad={onLoad}
        className="cowork-website-preview-frame"
        style={frameStyle}
      />
    </div>
  );
}

function WorkspaceFiles({ entries, workspace, busy, openWorkspace, attachFile, requestDelete }) {
  return <div className="cowork-workspace-panel">
    <div className="cowork-workspace-heading"><span><HardDrive size={14} /> Workspace</span><button onClick={openWorkspace}>{workspace ? "Change" : "Open"}</button></div>
    {!workspace ? <p>No local folder connected.</p> : <>
      <strong>{workspace.name}</strong><p>{entries.length}{entries.length >= MAX_WORKSPACE_FILES ? "+" : ""} files available</p>
      <div className="cowork-file-list">{entries.slice(0, 12).map(entry => <div key={entry.path} className="cowork-file-row"><button onClick={() => attachFile(entry)} title="Attach to task" disabled={!READABLE_FILE.test(entry.name) && entry.size > 15 * 1024 * 1024}><File size={13} /><span>{entry.path}</span></button><button onClick={() => requestDelete(entry)} title="Delete file"><Trash2 size={13} /></button></div>)}</div>
    </>}
    {busy && <p>Reading folder…</p>}
  </div>;
}

function CapabilitiesModal({ close, workspaceReady }) {
  const rows = [
    [FolderOpen, "Local folder access", workspaceReady ? "Ready" : "Connect folder", "Browser permission required"],
    [File, "Documents and file analysis", "Ready", "Attach or select workspace files"],
    [Globe2, "Web research", "Ready", "Runs through the chat backend"],
    [LockKeyhole, "Delete protection", "Ready", "Manual confirmation required"],
    [Monitor, "Mouse, keyboard, and app control", "Desktop required", "Download the desktop app — one file, no setup", COMPANION_DOWNLOAD_URL],
    [CalendarClock, "Scheduled tasks", "Ready", "Daily updates and watches that run while you're away"],
    [Zap, "Connectors and parallel sub-agents", "Backend required", "Needs authenticated tool adapters"]
  ];
  return <div className="fixed inset-0 z-[205] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"><div className="cowork-capabilities-modal"><div className="cowork-capabilities-header"><div><h2>Computer capabilities</h2><p>Only connected, verifiable tools are marked ready.</p></div><button onClick={close}><X size={18} /></button></div><div className="cowork-capability-list">{rows.map(([Icon, name, status, detail, href]) => <div key={name}><Icon size={18} /><span><strong>{name}</strong><small>{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline">{detail}</a> : detail}</small></span><em className={status === "Ready" ? "is-ready" : ""}>{status}</em></div>)}</div></div></div>;
}

function Composer({ query, setQuery, files, setFiles, submit, running, textareaRef, fileRef, onFiles, dictating, toggleDictation, hasDesktop, screenControl, setScreenControl, narrate, setNarrate }) {
  return (
    <form onSubmit={submit} className="cowork-composer">
      {files.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2">
          {files.map((file, index) => (
            <div key={`${file.name}-${index}`} className="flex items-center gap-2 bg-stone-100 rounded-xl px-3 py-2 text-xs flex-shrink-0">
              <File size={13} /><span className="max-w-[150px] truncate">{file.name}</span>
              <button type="button" onClick={() => setFiles(prev => prev.filter((_, i) => i !== index))}><X size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {hasDesktop && screenControl && (
        <div className="cowork-location-notice" style={{ marginBottom: 8 }}>
          <Monitor size={16} /><span>Screen control is on — VetroAI will move your mouse, click, and type on your real desktop after you approve the permission prompt.</span>
        </div>
      )}
      <textarea ref={textareaRef} value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(e); } }}
        placeholder={screenControl ? "Describe what you want VetroAI to do on your screen…" : "Describe a task for VetroAI Computer…"} rows={2}
        className="w-full resize-none border-0 outline-none bg-transparent px-2 py-1 text-[15px] placeholder:text-stone-400" />
      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-1">
          <input ref={fileRef} type="file" multiple className="hidden" onChange={onFiles} accept=".pdf,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.java,.cpp,.c,.html,.xml,.yaml,.yml,image/*" />
          <button type="button" onClick={() => fileRef.current?.click()} className="p-2 rounded-xl hover:bg-stone-100 text-stone-600" title="Attach files"><Paperclip size={18} /></button>
          <button type="button" className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl hover:bg-stone-100 text-xs text-stone-600"><Globe2 size={16} /> Web</button>
          {hasDesktop && (
            <button type="button" onClick={() => setScreenControl(v => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs ${screenControl ? "bg-stone-900 text-white" : "hover:bg-stone-100 text-stone-600"}`}
              title="Let VetroAI move your mouse and type, with your approval">
              <Monitor size={16} /> Screen control
            </button>
          )}
          {hasDesktop && screenControl && (
            <button type="button" onClick={() => setNarrate(v => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs ${narrate ? "bg-stone-900 text-white" : "hover:bg-stone-100 text-stone-600"}`}
              title="Speak each action out loud as the agent takes it">
              <Zap size={16} /> Narrate
            </button>
          )}
          <button type="button" onClick={toggleDictation} className={`p-2 rounded-xl hover:bg-stone-100 ${dictating ? "text-red-600 animate-pulse" : "text-stone-600"}`}><Mic size={17} /></button>
        </div>
        <button type="submit" disabled={!query.trim() || running} className="w-9 h-9 rounded-xl bg-stone-900 text-white flex items-center justify-center disabled:opacity-35">
          {running ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        </button>
      </div>
    </form>
  );
}
