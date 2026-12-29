// Names for artifacts (the code and pages a reply opens in the side panel).
//
// An artifact used to be named only after its language ("Python code",
// "HTML snippet"), so a gallery of eight looked like eight copies of one
// thing. Now a name comes from what's inside: a web page's <title>, the
// comment at the top of a program, or its main function or class. Two
// artifacts never show the same name ("Deep clone function 2"), and older
// saved names ("python snippet", "Run_code code") are shown the new way.

const CODE_LANG_LABELS = {
  js: "JavaScript", javascript: "JavaScript", jsx: "JSX", ts: "TypeScript", typescript: "TypeScript", tsx: "TSX",
  py: "Python", python: "Python", java: "Java", c: "C", cpp: "C++", "c++": "C++", cs: "C#", csharp: "C#",
  go: "Go", rust: "Rust", rb: "Ruby", ruby: "Ruby", php: "PHP", swift: "Swift", kotlin: "Kotlin", dart: "Dart",
  html: "HTML", css: "CSS", scss: "SCSS", json: "JSON", yaml: "YAML", yml: "YAML", xml: "XML", svg: "SVG",
  sql: "SQL", bash: "Bash", sh: "Shell", shell: "Shell", zsh: "Shell", powershell: "PowerShell",
  markdown: "Markdown", md: "Markdown", text: "Plain text", txt: "Plain text", plaintext: "Plain text", dockerfile: "Dockerfile",
};

// The display name of a fence tag: "javascript" → "JavaScript".
export function codeLangLabel(lang) {
  const key = String(lang || "text").toLowerCase();
  return CODE_LANG_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

// "run_code" / "run_code(python)" is the tag of a program the app runs for a
// maths answer, not a language: name the language it's written in.
export function artifactLanguage(lang, code = "") {
  const raw = String(lang || "text").trim().toLowerCase();
  const m = /^run_code(?:\((\w+)\))?$/.exec(raw);
  if (!m) return raw || "text";
  if (m[1]) return m[1];
  return /\b(console\.log|const|let|function)\b|=>/.test(code) && !/^\s*(def|import|print)\b/m.test(code) ? "javascript" : "python";
}

// A name saved only from the language, or left empty: worth replacing with
// one taken from the content.
const GENERIC_TITLE = /^(?:[\w#+.-]+(?: [\w#+.-]+)? (?:snippet|code)|untitled artifact|artifact|web page|drawing|code)$/i;
export const isGenericTitle = (title) => !String(title || "").trim() || GENERIC_TITLE.test(String(title).trim());

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
const tidy = (s) => decode(String(s || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

// Shorten to a name: at most 60 characters, cut at a word, no closing
// punctuation, first letter capital.
function asName(text) {
  let s = tidy(text).replace(/[\s.:;,–—-]+$/, "");
  if (s.length > 60) s = s.slice(0, 60).replace(/\s+\S*$/, "") + "…";
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

// "deepClone" / "deep_clone" / "DeepClone" → "Deep clone".
function humanise(identifier) {
  const words = String(identifier)
    .replace(/^_+|_+$/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((w, i) => (/^[A-Z0-9]{2,}$/.test(w) ? w : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()));
  return words.join(" ");
}

// Comments that say nothing about what the code does.
const NOT_A_DESCRIPTION = /^(?:!|-\*-|coding[:=]|vim?:|type:|@ts-|(?:eslint|prettier|noqa|pylint|spdx|copyright|license|include|pragma|region|endregion)\b|(?:todo|fixme|note|usage|example|example usage|output|input|tests?|imports?|main|code|solution|answer|driver code)\s*(?::|$)|\d+[.)]|step \d)/i;

function leadingComment(code) {
  const lines = String(code).split("\n");
  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const line = lines[i].trim();
    if (!line || /^#!/.test(line) || /^(?:'use strict'|"use strict");?$/.test(line)) continue;
    let text = null;
    const m = /^(?:\/\/+|#+(?!include|define|pragma|import)|--|\/\*+|\*+(?!\/)|<!--|"""|''')\s*(.*?)\s*(?:\*\/|-->|"""|''')?$/.exec(line);
    if (m) text = m[1];
    if (text == null) return "";
    text = text.replace(/^[*#/\s-]+/, "").replace(/^(?:file(?:name)?|title|name|program|script)\s*[:=-]\s*/i, "");
    if (!text || text.length < 4 || NOT_A_DESCRIPTION.test(text) || /^[\w.-]+\.\w{1,5}$/.test(text) || !/[a-z]{3}/i.test(text)) continue;
    return asName(text);
  }
  return "";
}

// Function and class names too general to tell one program from another.
const GENERIC_IDENT = /^(?:main|init|__init__|setup|run|test\w*|helper|helpers|solve|solution|start|app|App|index|handler|callback|cb|fn|func|foo|bar|example|demo|constructor|render|get|set|print\w*|Main|Program|Solution)$/;

function mainDefinition(code) {
  const patterns = [
    [/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+|public\s+|final\s+|data\s+)*class\s+([A-Za-z_]\w*)/m, "class"],
    [/^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/m, "function"],
    [/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/m, "function"],
    [/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/m, "function"],
    [/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/m, "function"],
    [/^\s*(?:pub\s+)?fn\s+([A-Za-z_]\w*)/m, "function"],
    [/^\s*(?:(?:public|private|protected|internal|static|final|override|virtual|async)\s+)+[\w<>[\],?]+\s+([A-Za-z_]\w*)\s*\(/m, "function"],
    [/^\s*(?:static\s+|inline\s+)?(?:unsigned\s+|const\s+)?(?:int|void|long|double|float|char|bool|string|size_t|std::\w+(?:<[^>]*>)?|vector<[^>]*>|auto)\s*[*&]?\s+([A-Za-z_]\w*)\s*\([^;]*$/m, "function"],
    [/^\s*CREATE\s+(?:TABLE|VIEW|FUNCTION|PROCEDURE)\s+(?:IF NOT EXISTS\s+)?[`"[]?([A-Za-z_]\w*)/im, "table"],
  ];
  const found = [];
  for (const [re, kind] of patterns) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    let m;
    while ((m = g.exec(code))) {
      if (!GENERIC_IDENT.test(m[1])) found.push({ at: m.index, name: m[1], kind });
    }
  }
  if (!found.length) return "";
  found.sort((a, b) => a.at - b.at);
  // A class that holds the functions names the program better than its
  // first method, so a class anywhere wins.
  const pick = found.find((f) => f.kind === "class") || found[0];
  if (pick.kind === "table") return `${humanise(pick.name)} table`;
  return `${humanise(pick.name)} ${pick.kind}`;
}

const FALLBACK = { html: "Web page", svg: "Drawing", css: "Stylesheet", scss: "Stylesheet", sql: "SQL query", json: "JSON data", yaml: "YAML settings", yml: "YAML settings", bash: "Shell script", sh: "Shell script", shell: "Shell script", zsh: "Shell script", powershell: "PowerShell script", markdown: "Document", md: "Document", text: "Text", txt: "Text", plaintext: "Text", dockerfile: "Dockerfile" };

// A name for a piece of code, from what it contains.
export function nameFromCode(code, lang) {
  const language = artifactLanguage(lang, code);
  const src = String(code || "");
  if (language === "html" || language === "svg" || language === "xml") {
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(src)?.[1]
      || /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(src)?.[1]
      || /\baria-label\s*=\s*"([^"]{4,})"/i.exec(src)?.[1];
    const name = asName(title || "");
    if (name) return name;
    const comment = /<!--\s*([\s\S]*?)\s*-->/.exec(src)?.[1];
    if (comment && comment.length < 80 && /[a-z]{3}/i.test(comment)) return asName(comment);
  } else if (language === "markdown" || language === "md") {
    const heading = /^#{1,3}\s+(.+)$/m.exec(src)?.[1];
    if (heading) return asName(heading);
  } else if (language === "text" || language === "txt" || language === "plaintext") {
    const first = src.split("\n").map((l) => l.trim()).find((l) => /[a-z]{3}/i.test(l));
    if (first) return asName(first);
  } else {
    const named = leadingComment(src) || mainDefinition(src);
    if (named) return named;
  }
  return FALLBACK[language] || `${codeLangLabel(language)} code`;
}

// "Deep clone function" when free, otherwise "Deep clone function 2", 3, …
export function uniqueName(name, taken) {
  const used = new Set([...taken].map((t) => String(t).toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const next = `${name} ${n}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

// The name an artifact is shown under: the name it was saved with, unless
// that was only its language, in which case one from its content.
export function artifactName(artifact) {
  const title = String(artifact?.title || "").trim();
  if (!isGenericTitle(title)) return title;
  return nameFromCode(artifact?.code, artifact?.language);
}

// Names for a whole list, oldest first, so two artifacts never share one.
export function artifactNames(artifacts = []) {
  const names = new Map();
  const taken = new Set();
  const byAge = [...artifacts].sort((a, b) => (a?.createdAt || 0) - (b?.createdAt || 0));
  for (const a of byAge) {
    const name = uniqueName(artifactName(a), taken);
    taken.add(name);
    names.set(a.id, name);
  }
  return names;
}

// The name a new artifact is saved with.
export function newArtifactTitle(code, lang, title, existing = []) {
  const base = isGenericTitle(title) ? nameFromCode(code, lang) : String(title).trim();
  return uniqueName(base, artifactNames(existing).values());
}

// "16 Dec 2026": the day first and the month in words, so it reads the same
// everywhere (12/16/2026 is 16 December only to American readers).
export function artifactDate(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
