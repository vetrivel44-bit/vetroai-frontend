"use strict";

// A calculator for the agents (services/agentTeam.js). They read web pages,
// and text on a page can try to make a model write a harmful program, so they
// don't get the code runner: only lines like "stay = 3 * 2500", read by this
// small parser, which can do nothing but arithmetic.

const FUNCTIONS = {
  round: (x, digits = 0) => { const f = 10 ** Math.max(0, Math.min(10, digits)); return Math.round((x + Number.EPSILON) * f) / f; },
  min: Math.min, max: Math.max, abs: Math.abs, ceil: Math.ceil, floor: Math.floor, sqrt: Math.sqrt,
  sum: (...xs) => xs.reduce((a, b) => a + b, 0),
  avg: (...xs) => xs.reduce((a, b) => a + b, 0) / xs.length,
};
const MAX_LINES = 40;
const TOKEN = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([a-z_]\w*)|(\*\*|[-+*/%^(),]))/iy;

function tokens(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  const src = text.trimEnd();
  while (TOKEN.lastIndex < src.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(src);
    if (!m) throw new Error(`can't read "${src.slice(at, at + 12).trim()}"`);
    out.push(m[1] !== undefined ? { n: Number(m[1]) } : m[2] !== undefined ? { name: m[2].toLowerCase() } : { op: m[3] === "**" ? "^" : m[3] });
  }
  return out;
}

function evaluate(text, known) {
  const list = tokens(text);
  let i = 0;
  let depth = 0;
  const is = (op) => list[i]?.op === op;
  const need = (op) => { if (!is(op)) throw new Error(`"${op}" expected`); i++; };
  const value = () => {
    const t = list[i++];
    if (!t) throw new Error("the line is incomplete");
    if (t.n !== undefined) return t.n;
    if (t.op === "(") { const v = add(); need(")"); return v; }
    if (t.name !== undefined) {
      if (is("(")) {
        if (!Object.hasOwn(FUNCTIONS, t.name)) throw new Error(`no function "${t.name}"`);
        i++;
        const args = [add()];
        while (is(",")) { i++; args.push(add()); }
        need(")");
        return FUNCTIONS[t.name](...args);
      }
      if (!known.has(t.name)) throw new Error(`"${t.name}" has no value yet`);
      return known.get(t.name);
    }
    throw new Error(`"${t.op}" isn't expected here`);
  };
  const power = () => { const base = value(); if (is("^")) { i++; return base ** sign(); } return base; };
  const sign = () => { if (is("-")) { i++; return -sign(); } if (is("+")) { i++; return sign(); } return power(); };
  const times = () => {
    let v = sign();
    while (is("*") || is("/") || is("%")) { const { op } = list[i++]; const r = sign(); v = op === "*" ? v * r : op === "/" ? v / r : v % r; }
    return v;
  };
  function add() {
    if (++depth > 100) throw new Error("too many brackets");
    let v = times();
    while (is("+") || is("-")) { const { op } = list[i++]; const r = times(); v = op === "+" ? v + r : v - r; }
    depth--;
    return v;
  }
  const result = add();
  if (i < list.length) throw new Error("the line has something left over");
  if (!Number.isFinite(result)) throw new Error("the result isn't a number");
  return result;
}

/** "1,20,000" → "120000", inside a line that isn't calling a function with it. */
const plainNumbers = (line) => line.replace(/(?<![\w.])\d{1,3}(?:,\d{2,3})+(?![\d])/g, (n) => n.replace(/,/g, "")).replace(/[₹$€£×÷]/g, (c) => ({ "×": "*", "÷": "/" }[c] || ""));

/** Works out lines of "name = expression" (or just an expression). Resolves to { output, error }. */
function calculate(text) {
  const known = new Map();
  const out = [];
  let error = false;
  for (const raw of String(text || "").split(/\r?\n/).map((l) => l.replace(/#.*$/, "").trim()).filter(Boolean).slice(0, MAX_LINES)) {
    const m = raw.slice(0, 500).match(/^([a-z_][\w ]*?)\s*=\s*(.+)$/i);
    const name = m ? m[1].trim() : "";
    try {
      const v = Math.round(evaluate(plainNumbers(m ? m[2] : raw.slice(0, 500)), known) * 1e6) / 1e6;
      if (name) known.set(name.toLowerCase().replace(/\s+/g, "_"), v);
      out.push(`${name || raw} = ${v}`);
    } catch (err) {
      error = true;
      out.push(`${raw}: ${err.message}`);
    }
  }
  return { output: out.join("\n") || "nothing to work out", error: error || !out.length };
}

module.exports = { calculate };
