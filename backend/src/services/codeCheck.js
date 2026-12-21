"use strict";

// Testing the code in an answer before the user relies on it.
//
// A small model can write a program that looks right and isn't: asked for a
// JavaScript deepClone, Auto's first model wrote Date and RegExp branches
// that built the copy and never returned it. So after a coding answer, the
// main program in it is tested:
//
//   1. the model writes a short test for it, with the results the task
//      calls for (not the ones the code happens to give);
//   2. the program and the test are run in the sandbox (codeRunner.js);
//   3. if a test fails, the model is shown the failure and either fixes the
//      program (the fix is run against the same test before it's used) or
//      says the test was wrong.
//
// Only a program that can run on its own is tested: plain JavaScript or
// Python that defines a function or class, needs no input, files, network,
// page or outside library. Anything else is left as it was.

const codeRunner = require("./codeRunner");
const logger = require("../utils/logger");

const PASS_MARK = "ALL TESTS PASSED";
const MAX_LINES = 300;

const LANGS = { javascript: "javascript", js: "javascript", node: "javascript", mjs: "javascript", python: "python", py: "python", python3: "python" };
const LABEL = { javascript: "JavaScript", python: "Python" };

// Python modules that come with Python and touch nothing outside the program.
const PY_STDLIB = new Set(["math", "cmath", "random", "re", "json", "collections", "itertools", "functools", "heapq", "bisect",
  "string", "datetime", "typing", "dataclasses", "copy", "operator", "statistics", "fractions", "decimal", "enum", "abc",
  "sys", "time", "textwrap", "unicodedata", "array", "numbers", "types", "contextlib", "calendar", "struct", "hashlib",
  "base64", "binascii", "secrets", "uuid", "pprint", "reprlib", "weakref", "queue", "graphlib", "zlib", "__future__"]);
// Node modules that touch nothing outside the program.
const NODE_SAFE = new Set(["assert", "node:assert", "util", "node:util", "crypto", "node:crypto", "buffer", "node:buffer", "events", "node:events", "string_decoder", "node:string_decoder", "url", "node:url", "querystring", "node:querystring"]);

const NEEDS_OUTSIDE = {
  python: /\binput\s*\(|sys\.stdin|\bopen\s*\(|os\.|subprocess|socket|urllib|requests|tkinter|turtle|pygame|threading|multiprocessing|asyncio\.run\b|time\.sleep\s*\(\s*[1-9]|while\s+True\s*:/,
  javascript: /\bdocument\.|\bwindow\.|\blocalStorage\b|\bfetch\s*\(|\bXMLHttpRequest\b|\bprompt\s*\(|\balert\s*\(|process\.stdin|readline|\bfs\.|setInterval\s*\(|require\(\s*["'](?:fs|http|https|net|child_process|express|axios|react)\b|<\/?[A-Z][A-Za-z]*[\s>]|\bReact\b|while\s*\(\s*true\s*\)/,
};
const DEFINES = {
  python: /^\s*(?:async\s+)?def\s+\w+\s*\(|^\s*class\s+\w+/m,
  javascript: /\bfunction\s*\*?\s*\w*\s*\(|=>|^\s*class\s+\w+/m,
};

function importsAreSafe(code, lang) {
  if (lang === "python") {
    const mods = [...code.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w., ]+))/gm)]
      .flatMap((m) => (m[1] ? [m[1]] : m[2].split(",").map((x) => x.trim().split(/\s+as\s+/)[0])))
      .map((m) => m.split(".")[0]);
    return mods.every((m) => PY_STDLIB.has(m));
  }
  const mods = [...code.matchAll(/(?:require\(\s*|from\s+|^\s*import\s+)["']([^"']+)["']/gm)].map((m) => m[1]);
  return mods.every((m) => NODE_SAFE.has(m));
}

/** The program in an answer worth testing: { lang, code } or null. */
function testableBlock(answer) {
  const blocks = [];
  const fence = /```([\w+-]*)[^\n]*\n([\s\S]*?)```/g;
  let m;
  while ((m = fence.exec(String(answer || "")))) {
    const lang = LANGS[m[1].toLowerCase()];
    if (!lang) continue;
    const code = m[2].replace(/\s+$/, "");
    const lines = code.split("\n").length;
    if (lines < 4 || lines > MAX_LINES) continue;
    if (!DEFINES[lang].test(code) || NEEDS_OUTSIDE[lang].test(code) || !importsAreSafe(code, lang)) continue;
    blocks.push({ lang, code, lines });
  }
  if (!blocks.length) return null;
  // The biggest program is the answer's; the others are usually examples.
  const { lang, code } = blocks.sort((a, b) => b.lines - a.lines)[0];
  return { lang, code };
}

// Runs as a plain script: `export` and CommonJS exports would stop it.
function runnable(code, lang) {
  if (lang !== "javascript") return code;
  return code
    .replace(/^\s*export\s+default\s+(?=(?:async\s+)?function|class)/gm, "")
    .replace(/^\s*export\s+default\s+[\w$]+\s*;?\s*$/gm, "")
    .replace(/^\s*export\s+(?=(?:const|let|var|function|class|async)\b)/gm, "")
    .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, "")
    .replace(/^\s*module\.exports\s*=[\s\S]*?;\s*$/gm, "")
    .replace(/^\s*(?:module\.)?exports\.\w+\s*=.*$/gm, "");
}

const fenced = (text, lang) => {
  const all = [...String(text || "").matchAll(/```([\w+-]*)[^\n]*\n([\s\S]*?)```/g)];
  const own = all.find((m) => LANGS[m[1].toLowerCase()] === lang) || all[0];
  return own ? own[2].trim() : "";
};

function testPrompt(question, lang, code) {
  const L = LABEL[lang];
  return `Test this ${L} code from an answer before the user relies on it.

The user asked: ${String(question || "").slice(0, 800)}

The code:
\`\`\`${lang}
${code}
\`\`\`

Write a short ${L} test program that checks the code does what the user asked. Call its main functions on 5 to 8 cases: typical inputs and the edge cases the task means to cover (empty or nested input, the special types or values the task names). For each, work out the correct result from the task itself, not from what this code happens to return, and compare.
${lang === "python"
    ? `- Use: assert actual == expected, "what was checked: got %r" % (actual,)`
    : `- Use a helper check(name, ok) that throws new Error(name) when ok is false. Compare objects and arrays with JSON.stringify or a deep-equal you write; compare a Date by getTime() and instanceof, a RegExp by source and flags.`}
- The code is already loaded above your test: call its functions directly. Don't copy, paste or redefine any of it.
- No input, files, network, randomness or timing.
- Count the cases you check, and end with ${lang === "python" ? `print(f"${PASS_MARK} ({count})")` : `console.log(\`${PASS_MARK} (\${count})\`)`}.
Reply with only one \`\`\`${lang} block.`;
}

function fixPrompt(question, lang, code, test, output) {
  return `This ${LABEL[lang]} code from an answer was run with a test, and the test failed.

The user asked: ${String(question || "").slice(0, 800)}

The code:
\`\`\`${lang}
${code}
\`\`\`

The test:
\`\`\`${lang}
${test}
\`\`\`

What happened:
${String(output || "").slice(0, 2000)}

Decide which is wrong.
- If the code has a bug: reply with the whole corrected code in one \`\`\`${lang} block (same names, same style, change only what the bug needs), then one line starting "Bug:" saying in plain words what was wrong.
- If the code is right and the test expected the wrong thing: reply only TEST_WRONG.`;
}

// Names the program defines at its top level.
function definedNames(code, lang) {
  const re = lang === "python"
    ? /^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/gm
    : /^(?:export\s+)?(?:(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=)/gm;
  return new Set([...String(code).matchAll(re)].map((m) => m[1] || m[2] || m[3]).filter(Boolean));
}

// Where the statement starting at `from` ends: its braces closed (strings
// and comments skipped), or the end of its line when it opens none.
function statementEnd(text, from) {
  let depth = 0;
  let opened = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "/" && text[i + 1] === "/") { const nl = text.indexOf("\n", i); if (nl < 0) return text.length; i = nl - 1; continue; }
    if (c === "/" && text[i + 1] === "*") { const end = text.indexOf("*/", i + 2); if (end < 0) return text.length; i = end + 1; continue; }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      i = j;
      continue;
    }
    if (c === "{") { depth++; opened = true; } else if (c === "}") depth--;
    if (opened && depth === 0) return i + 1;
    if (!opened && c === "\n" && depth === 0 && !/[=(,]\s*$/.test(text.slice(from, i))) return i;
  }
  return text.length;
}

// Models often paste the program into its test as well, which redeclares it
// (a SyntaxError) or tests their own copy instead of the answer's. Those
// copies are taken out, so the test calls the answer's own code.
function withoutCopies(test, code, lang) {
  const names = definedNames(code, lang);
  if (!names.size) return test;
  if (lang === "python") {
    const lines = test.split("\n");
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const m = /^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/.exec(lines[i]);
      if (m && names.has(m[1])) {
        while (out.length && /^\s*@/.test(out[out.length - 1])) out.pop();
        while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || (!lines[i + 1].trim() && /^\s+\S/.test(lines[i + 2] || "")))) i++;
        continue;
      }
      out.push(lines[i]);
    }
    return out.join("\n");
  }
  let out = test;
  for (let guard = 0; guard < 50; guard++) {
    const re = /^(?:export\s+)?(?:(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=)/gm;
    let m;
    let found = null;
    while ((m = re.exec(out))) if (names.has(m[1] || m[2] || m[3])) { found = m; break; }
    if (!found) break;
    out = out.slice(0, found.index) + out.slice(statementEnd(out, found.index));
  }
  return out;
}

const passed = (run) => !run.error && run.output.includes(PASS_MARK) && !/^Error: /m.test(run.output);
const countChecks = (test, lang) => (lang === "python"
  ? (test.match(/^\s*assert\b/gm) || []).length
  : (test.match(/\bcheck\s*\(/g) || []).length - (/function\s+check\s*\(|const\s+check\s*=/.test(test) ? 1 : 0));
// How many cases the test checked: the count it printed, else its asserts.
const checksRun = (run, test, lang) => {
  const printed = Number(new RegExp(`${PASS_MARK}\\s*\\((\\d+)\\)`).exec(run.output || "")?.[1]);
  return printed > 0 ? printed : Math.max(countChecks(test, lang), 1);
};
const noPython = (run) => /Python isn't available on this server/.test(run.output || "");

/**
 * Test the program in an answer.
 *   ask(prompt) → the model's reply (string)
 * Returns { status: "passed" | "fixed" | "unverified" | "skipped", lang, checks, code?, bug? }.
 */
async function checkCode({ question, block, ask, run = codeRunner.execute, signal } = {}) {
  const { lang, code } = block;
  const stopped = () => signal?.aborted;
  const test = withoutCopies(fenced(await ask(testPrompt(question, lang, code)), lang), code, lang);
  if (!test || !test.includes(PASS_MARK) || stopped()) return { status: "skipped", lang };
  const first = await run(`${runnable(code, lang)}\n\n${test}`, lang);
  if (noPython(first)) return { status: "skipped", lang };
  if (passed(first)) return { status: "passed", lang, checks: checksRun(first, test, lang) };
  if (stopped()) return { status: "unverified", lang };

  const reply = await ask(fixPrompt(question, lang, code, test, first.output));
  if (/^\s*TEST_WRONG\b/.test(reply) || stopped()) return { status: "unverified", lang };
  const fixedCode = fenced(reply, lang);
  if (!fixedCode || fixedCode === code.trim()) return { status: "unverified", lang };
  const second = await run(`${runnable(fixedCode, lang)}\n\n${test}`, lang);
  if (!passed(second)) {
    logger.info("codeCheck.fixFailed", { lang, output: String(second.output || "").slice(0, 300) });
    return { status: "unverified", lang };
  }
  const bug = (/^\s*Bug:\s*(.+)$/im.exec(reply)?.[1] || "").trim().slice(0, 200);
  return { status: "fixed", lang, checks: checksRun(second, test, lang), code: fixedCode, bug };
}

/**
 * The answer with the tested program swapped for the fixed one (same fence,
 * same place), or null when the program can't be found in it.
 */
function withFixedCode(answer, block, fixedCode) {
  const at = String(answer).indexOf(block.code);
  if (at < 0) return null;
  return answer.slice(0, at) + fixedCode + answer.slice(at + block.code.length);
}

module.exports = { testableBlock, checkCode, withFixedCode, runnable, withoutCopies, PASS_MARK };
