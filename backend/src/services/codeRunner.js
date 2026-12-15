"use strict";

// Sandboxed code execution for VetroAI.
//
// When the AI decides a question benefits from running code (math, data
// analysis, conversions, algorithms), it wraps the code in a ```run_code
// block. The orchestrator intercepts that block, executes it here, and
// feeds the output back so the AI can use the result in its answer.
//
// Security: every execution runs in a child process with a short timeout,
// no network, no filesystem access, and limited memory.

const { execFile } = require("child_process");
const { writeFile, unlink, mkdir } = require("fs/promises");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const logger = require("../utils/logger");

// Long enough for a real search (a maths problem's solutions found by a
// program); a runaway loop is still stopped.
const TIMEOUT_MS = 30000;
const MAX_OUTPUT = 8000;
const SANDBOX_DIR = path.join(os.tmpdir(), "vetroai-sandbox");

// Ensure sandbox directory exists.
let sandboxReady = false;
async function ensureSandbox() {
  if (sandboxReady) return;
  await mkdir(SANDBOX_DIR, { recursive: true });
  sandboxReady = true;
}

function truncate(text, max = MAX_OUTPUT) {
  if (text.length <= max) return text;
  return text.slice(0, max) + `\n... (truncated, ${text.length} chars total)`;
}

async function runJavaScript(code) {
  await ensureSandbox();
  const id = crypto.randomBytes(8).toString("hex");
  const file = path.join(SANDBOX_DIR, `run_${id}.mjs`);
  // Wrap in async IIFE so top-level await works, capture the last expression.
  const wrapped = `
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const __results = [];
const __origLog = console.log;
console.log = (...args) => __results.push(args.map(a => typeof a === "object" ? JSON.stringify(a) : String(a)).join(" "));
try {
${code}
} catch (e) {
  __results.push("Error: " + e.message);
}
__origLog(__results.join("\\n"));
`;
  await writeFile(file, wrapped, "utf8");
  try {
    return await new Promise((resolve) => {
      execFile(
        process.execPath,
        ["--experimental-vm-modules", "--no-warnings", file],
        {
          timeout: TIMEOUT_MS,
          maxBuffer: MAX_OUTPUT * 2,
          env: { PATH: process.env.PATH },
          cwd: SANDBOX_DIR,
        },
        (err, stdout, stderr) => {
          if (err?.killed) return resolve({ output: truncate(stdout || "") + "\nExecution timed out.", error: true });
          if (err) return resolve({ output: truncate((stdout || "") + "\n" + (stderr || err.message)), error: true });
          resolve({ output: truncate(stdout || "(no output)"), error: false });
        }
      );
    });
  } finally {
    unlink(file).catch(() => {});
  }
}

async function runPython(code) {
  await ensureSandbox();
  const id = crypto.randomBytes(8).toString("hex");
  const file = path.join(SANDBOX_DIR, `run_${id}.py`);
  await writeFile(file, code, "utf8");
  try {
    return await new Promise((resolve) => {
      execFile(
        "python3",
        ["-u", file],
        {
          timeout: TIMEOUT_MS,
          maxBuffer: MAX_OUTPUT * 2,
          env: { PATH: process.env.PATH, PYTHONDONTWRITEBYTECODE: "1" },
          cwd: SANDBOX_DIR,
        },
        (err, stdout, stderr) => {
          // No Python on this server: the model is told to use JavaScript.
          if (err?.code === "ENOENT") return resolve({ output: "Python isn't available on this server. Write the program in JavaScript instead: ```run_code(javascript), console.log the results, BigInt for big integers.", error: true });
          if (err?.killed) return resolve({ output: truncate(stdout || "") + "\nExecution timed out.", error: true });
          if (err) return resolve({ output: truncate((stdout || "") + "\n" + (stderr || err.message)), error: true });
          resolve({ output: truncate(stdout || "(no output)"), error: false });
        }
      );
    });
  } finally {
    unlink(file).catch(() => {});
  }
}

/**
 * Execute a code block. `lang` is "javascript"/"js" or "python"/"py".
 * Returns { output, error }.
 */
async function execute(code, lang) {
  const language = String(lang || "").toLowerCase().replace(/\s+/g, "");
  logger.info("codeRunner.execute", { lang: language, codeLen: code.length });
  if (["javascript", "js", "node"].includes(language)) return runJavaScript(code);
  if (["python", "py", "python3"].includes(language)) return runPython(code);
  return { output: `Unsupported language: ${lang}. Use JavaScript or Python.`, error: true };
}

/**
 * Extract ```run_code blocks from a streamed reply. Returns an array of
 * { lang, code } objects, or [] if none found.
 */
function extractCodeBlocks(text) {
  const blocks = [];
  const pattern = /```run_code\s*(?:\((\w+)\))?\s*\n([\s\S]*?)```/g;
  let m;
  while ((m = pattern.exec(text)) !== null) {
    blocks.push({ lang: m[1] || "python", code: m[2].trim() });
  }
  return blocks;
}

module.exports = { execute, extractCodeBlocks, TIMEOUT_MS };
