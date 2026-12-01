// A reply laid out as a finished document — an assignment, a report, lab
// notes — the way a student or engineer would hand it in:
//   - a cover page (kicker, title, subtitle, a details table, a note box)
//     when the reply opens with "# Subject: Title" followed by a two-column
//     details table;
//   - a running header (subject | title) and footer (name | ID, Page X of Y);
//   - ## sections in navy, ### numbered subsections in red;
//   - "> **Question 3.** …" as a question box, other quotes as note boxes;
//   - figures: ```sketch / ```svg (redrawn cleanly from the safe shapes
//     lib/sketchSvg.js reads), ```mermaid, ```plot, ```geometry, ```circuit,
//     ```optics — each with its "*Fig. 1.1 …*" caption under it;
//   - tables with a dark header row and banded rows, split across pages with
//     the header repeated; formulas laid out by KaTeX.
// The browser lays every page out (any script, any formula), and each page
// is captured into the PDF with html-to-image.

import { parseMarkdownBlocks, parseInline, runsText, runsHtml, renderMath, escapeHtml, safeFileName } from "./documentExport.js";
import { parseSketch, isInkColor } from "./sketchSvg.js";
import { detectVisual, mightBeVisual } from "./visualDetect.js";
import { parseLooseJson } from "./looseJson.js";
import { normalizeDataset } from "../utils/dataNormalizer.js";

const CAPTION = /^\s*(fig(?:ure)?\.?\s*[\dA-Z][\w.-]*|figure)\b/i;
const QUESTION = /^\s*(question|q\.?)\s*\d/i;
const DRAWN_LANGS = new Set(["sketch", "plot", "geometry", "circuit", "optics", "raydiagram", "ortho", "orthographic", "molecule", "smiles"]);
const CHART_TYPES = { donut: "doughnut", doughnut: "doughnut", pie: "pie", line: "line", area: "line", bar: "bar", column: "bar", radar: "radar", scatter: "scatter", polararea: "polarArea" };

const tryJson = (text) => { try { return parseLooseJson(text); } catch { return undefined; } };

// The app's own {"type": "chart", "chartType": "pie", "data": [{label, value}]}
// block as a Chart.js config.
function structuredChartConfig(data) {
  const kind = String(data.chartType || data.chart_type || "bar").toLowerCase().replace(/[\s_-]/g, "");
  const horizontal = /horizontal/.test(kind);
  const type = CHART_TYPES[kind.replace(/horizontal/, "")] || "bar";
  const title = data.title ? { display: true, text: String(data.title) } : undefined;
  if (Array.isArray(data.data?.datasets)) return { type, data: data.data, options: { plugins: { title } } };
  const rows = normalizeDataset(Array.isArray(data.data) ? data.data : []);
  if (!rows.length) return null;
  // Axis titles, with units, when the block gives them.
  const axisTitle = (...keys) => {
    const text = keys.map((k) => data[k]).find((v) => typeof v === "string" && v.trim());
    return text ? { display: true, text: text.trim(), font: { size: 12, weight: "bold" } } : undefined;
  };
  const xTitle = axisTitle("xLabel", "xAxisLabel", "x_label", "xAxis");
  const yTitle = axisTitle("yLabel", "yAxisLabel", "y_label", "yAxis", "unit");
  const round = type === "pie" || type === "doughnut";
  return {
    type,
    data: { labels: rows.map((r) => r.label), datasets: [{ label: String(data.seriesLabel || data.label || data.title || "Value"), data: rows.map((r) => r.value) }] },
    options: {
      ...(horizontal ? { indexAxis: "y" } : {}),
      ...(round ? {} : { scales: { x: { title: horizontal ? yTitle : xTitle }, y: { beginAtZero: true, title: horizontal ? xTitle : yTitle } } }),
      plugins: { title, legend: { display: round } },
    },
  };
}

const cellText = (v) => (v === null || v === undefined ? "" : typeof v === "object" ? (Array.isArray(v) ? v : Object.values(v)).map(cellText).join(", ") : String(v));
const titleCase = (key) => String(key).replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^\w/, (c) => c.toUpperCase());
const bullet = (runs) => ({ level: 0, ordered: false, marker: "-", number: null, runs });

/** Any other visual's JSON as readable blocks: a table, a list. Never raw JSON. */
export function jsonToBlocks(data) {
  if (Array.isArray(data)) {
    if (!data.length) return [];
    if (data.every((row) => row && typeof row === "object" && !Array.isArray(row))) {
      const keys = [...new Set(data.flatMap((row) => Object.keys(row)))].filter((k) => k !== "type").slice(0, 6);
      return [{ type: "table", header: keys.map(titleCase), rows: data.map((row) => keys.map((k) => cellText(row[k]))) }];
    }
    return [{ type: "list", items: data.map((v) => bullet(parseInline(cellText(v)))) }];
  }
  if (!data || typeof data !== "object") return [{ type: "paragraph", runs: parseInline(cellText(data)) }];
  const out = [];
  if (data.title) out.push({ type: "paragraph", runs: [{ text: String(data.title), bold: true }] });
  let items = [];
  for (const [key, value] of Object.entries(data)) {
    if (key === "type" || key === "title" || value === null || value === undefined) continue;
    if (typeof value === "object") {
      if (items.length) { out.push({ type: "list", items }); items = []; }
      out.push(...jsonToBlocks(value));
    } else {
      items.push(bullet([{ text: `${titleCase(key)}: `, bold: true }, ...parseInline(String(value))]));
    }
  }
  if (items.length) out.push({ type: "list", items });
  return out;
}

/**
 * What a fenced block becomes in a document: { figure: { language, code } }
 * for anything drawn (a sketch, a flowchart, a graph, a chart in any of the
 * formats the chat draws), { blocks } for other visual JSON (a table or a
 * list, never raw JSON), or null for real code, which stays code.
 */
export function documentVisual(language = "", text = "") {
  const lang = String(language).toLowerCase();
  if (DRAWN_LANGS.has(lang)) return { figure: { language: lang, code: text } };
  if ((lang === "svg" || lang === "xml" || lang === "html") && /^\s*<svg[\s>]/i.test(text)) return { figure: { language: "sketch", code: text } };
  if (lang === "mermaid") return { figure: { language: "mermaid", code: text } };
  const data = tryJson(text);
  if (lang === "chartjs" && Array.isArray(data?.data?.datasets)) return { figure: { language: "chartjs", code: JSON.stringify(data) } };
  if (data && typeof data === "object" && !Array.isArray(data) && data.type === "chart") {
    const config = structuredChartConfig(data);
    return config ? { figure: { language: "chartjs", code: JSON.stringify(config) } } : { blocks: jsonToBlocks(data.data ?? data) };
  }
  if (!mightBeVisual(lang, text)) return null;
  const found = detectVisual(lang, text);
  if (found?.kind === "mermaid") return { figure: { language: "mermaid", code: found.code } };
  if (found?.kind === "chartjs") return { figure: { language: "chartjs", code: JSON.stringify(found.data) } };
  if (found) return { blocks: jsonToBlocks(found.data) };
  // Fenced as a chart or graph but not in a form the app knows: shown as data.
  return data && typeof data === "object" && !/^(json|jsonc|json5|javascript|js|typescript|ts|text)?$/i.test(lang) ? { blocks: jsonToBlocks(data) } : null;
}

// LaTeX commands a reader should never see as text.
const LATEX_COMMAND = /\\(frac|dfrac|tfrac|sqrt|sigma|tau|alpha|beta|gamma|delta|Delta|theta|phi|varphi|lambda|mu|pi|rho|omega|Omega|epsilon|varepsilon|eta|nu|times|cdot|div|pm|le|ge|leq|geq|neq|approx|infty|int|sum|prod|partial|nabla|left|right|text|mathrm|mathbf|vec|overline|hat|bar|Rightarrow|rightarrow|circ)\b|\^\{|_\{/;

/**
 * A formula written without its $…$ marks — a ```latex block, or a line of
 * bare LaTeX such as "\sigma = \frac{P}{A}" — as a typeset formula, never
 * as backslashes on the page.
 */
export function bareMath(block) {
  if (block.type === "code" && /^(latex|tex|math|katex)$/i.test(block.language) && block.text.trim()) {
    const latex = block.text.trim().replace(/^\$+|\$+$/g, "").replace(/^\\\[|\\\]$/g, "").trim();
    return { type: "math", latex, text: latex };
  }
  if (block.type === "paragraph" && block.runs.length === 1 && !block.runs[0].math && !block.runs[0].code) {
    const text = block.runs[0].text.trim();
    // Only a line that is a formula: LaTeX commands, an equals sign or an
    // operator, and few plain words.
    const words = text.replace(/\\[a-zA-Z]+|\{[^{}]*\}/g, " ").match(/[A-Za-z]{4,}/g) || [];
    if (LATEX_COMMAND.test(text) && /[=<>^_]|\\(le|ge|approx|times)/.test(text) && words.length <= 3 && text.length <= 300) {
      return { type: "math", latex: text, text };
    }
  }
  return null;
}

// A LaTeX piece inside a sentence ("where \sigma is the stress", "= \frac{P}{A}").
const INLINE_LATEX = /\\[a-zA-Z]+(?:\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})*(?:\s*[_^](?:\{[^{}]*\}|[A-Za-z0-9]))*/g;

/** Text runs with stray LaTeX split so each piece is typeset as a formula. */
export function typesetStrayLatex(runs = []) {
  if (!runs.some((run) => !run.math && !run.code && LATEX_COMMAND.test(run.text))) return runs;
  return runs.flatMap((run) => {
    if (run.math || run.code || !LATEX_COMMAND.test(run.text)) return [run];
    const out = [];
    let last = 0;
    for (const match of run.text.matchAll(INLINE_LATEX)) {
      if (match.index > last) out.push({ ...run, text: run.text.slice(last, match.index) });
      out.push({ text: match[0], math: match[0].trim() });
      last = match.index + match[0].length;
    }
    if (last < run.text.length) out.push({ ...run, text: run.text.slice(last) });
    return out;
  });
}

/** The blocks with every visual resolved: figures marked, other visual JSON replaced. */
export function resolveVisuals(blocks) {
  return blocks.flatMap((block) => {
    const math = bareMath(block);
    if (math) return [math];
    // A block is only replaced when it changed (plan.hasVisuals counts that).
    if (block.runs) {
      const runs = typesetStrayLatex(block.runs);
      if (runs !== block.runs) block = { ...block, runs };
    }
    if (block.items?.some((item) => typesetStrayLatex(item.runs) !== item.runs)) {
      block = { ...block, items: block.items.map((item) => ({ ...item, runs: typesetStrayLatex(item.runs) })) };
    }
    if (block.type !== "code") return [block];
    const visual = documentVisual(block.language, block.text);
    if (!visual) return [block];
    if (visual.figure) return [{ type: "code", language: visual.figure.language, text: visual.figure.code, figure: true }];
    return visual.blocks;
  });
}

const GENERIC_HEADER = /^(field|item|items|details?|key|value|particulars|information|info|description|property|-+|)$/i;
const NAME_LABEL = /^(submitted by|name|student(?:'s)? name|author|prepared by|written by|by|student)$/i;
const ID_LABEL = /^(usn|roll\s*(no\.?|number)?|reg(istration)?\.?\s*(no\.?|number)?|register\s*(no\.?|number)|student id|id|enrol?ment\s*(no\.?|number)?|admission\s*(no\.?|number)?)$/i;
const CODE_LABEL = /^((course|subject|paper)\s*code|code)$/i;

const plain = (text) => runsText(parseInline(String(text || ""))).trim();

/**
 * The document's parts, from the reply's Markdown: the cover (when the reply
 * opens with a # title and a two-column details table before its first
 * section), the running header and footer, and the body blocks with every
 * figure joined to its caption and every question quote marked.
 */
/**
 * A reply's blocks as a document: a model's ```run_code call is never part
 * of it, and neither is working-out written before the document's # title
 * ("Let me draw the heart…") when a real document (with ## sections)
 * follows that title.
 */
export function documentBlocks(markdown = "") {
  let blocks = parseMarkdownBlocks(markdown).filter((b) => !(b.type === "code" && /^run_code/i.test(b.language)));
  const title = blocks.findIndex((b) => b.type === "heading" && b.level === 1);
  if (title > 0 && blocks.slice(title + 1).some((b) => b.type === "heading" && b.level === 2)) blocks = blocks.slice(title);
  return blocks;
}

export function reportPlan(markdown = "") {
  const blocks = documentBlocks(markdown);
  const plan = { kicker: "", title: "", subtitle: null, details: [], note: null, coverExtra: [], hasCover: false, hasVisuals: false, header: "", footer: "", body: [] };
  let start = 0;
  if (blocks[0]?.type === "heading" && blocks[0].level === 1) {
    const full = runsText(blocks[0].runs).trim();
    const split = full.match(/^(.{3,80}?)\s*(?::|\s[|–—]\s)\s*(.{2,})$/);
    // "Subject: ..." copied from the example is a label, not a subject.
    plan.kicker = split && !/^(subject|title|topic|document|report|course|name)$/i.test(split[1].trim()) ? split[1].trim() : "";
    plan.title = split ? split[2].trim() : full;
    start = 1;
    let end = start;
    while (end < blocks.length && blocks[end].type !== "heading") end++;
    const front = blocks.slice(start, end);
    const table = front.find((b) => b.type === "table" && Math.max(b.header.length, ...b.rows.map((r) => r.length)) === 2);
    if (table) {
      // A header like "Field | Details" or "Course | Details" only names the columns.
      const rows = GENERIC_HEADER.test(plain(table.header[1])) ? table.rows : [table.header, ...table.rows];
      plan.details = rows.filter((row) => plain(row[0]) || plain(row[1])).map((row) => [row[0] || "", row[1] || ""]);
    }
    if (plan.details.length >= 2) {
      plan.hasCover = true;
      for (const block of front) {
        if (block === table) continue;
        if (block.type === "paragraph" && !plan.subtitle && !plan.note) plan.subtitle = block.runs;
        else if (block.type === "quote" && !plan.note) plan.note = block.runs;
        else plan.coverExtra.push(block);
      }
      start = end;
    }
  }

  const detail = (rx) => plain(plan.details.find(([label]) => rx.test(plain(label)))?.[1]);
  const code = detail(CODE_LABEL);
  const kicker = plan.kicker && code && !plan.kicker.includes(code) ? `${plan.kicker} (${code})` : plan.kicker;
  plan.header = [kicker, plan.title].filter(Boolean).join("  |  ");
  // A placeholder ("[Your name]") is for the cover, where it gets filled in;
  // it isn't repeated on every page.
  plan.footer = [detail(NAME_LABEL), detail(ID_LABEL)].filter((v) => v && !/^\[.*\]$/.test(v)).join("  |  ");

  const raw = blocks.slice(start);
  const rest = resolveVisuals(raw);
  // Visual JSON turned into a figure or a table: only the report layout shows it.
  plan.hasVisuals = rest.some((block) => !raw.includes(block));
  for (let i = 0; i < rest.length; i++) {
    const block = rest[i];
    if (block.type === "code" && block.figure) {
      const next = rest[i + 1];
      const caption = next?.type === "paragraph" && CAPTION.test(runsText(next.runs)) ? next.runs : null;
      plan.body.push({ type: "figure", language: block.language.toLowerCase(), code: block.text, caption });
      if (caption) i++;
    } else if (block.type === "quote") {
      plan.body.push({ ...block, kind: QUESTION.test(runsText(block.runs)) ? "question" : "note" });
    } else {
      plan.body.push(block);
    }
  }
  return plan;
}

/** Whether a reply should be laid out as a finished document. */
export const isReportDocument = (plan) => plan.hasCover || plan.hasVisuals || plan.body.some((b) => b.type === "figure");

// ── Figures ───────────────────────────────────────────────────────────────────

const INK = "#2b2b2b";
const num = (n, fallback = 0) => (Number.isFinite(n) ? +n.toFixed(2) : fallback);
const attr = (name, value) => (value === undefined || value === null || value === "" ? "" : ` ${name}="${escapeHtml(String(value))}"`);

/**
 * A ```sketch / ```svg drawing redrawn as a clean, printable SVG. Only the
 * shapes, text and attributes lib/sketchSvg.js lets through are used, so
 * nothing the model wrote can run or load anything. Returns null when the
 * block has no viewBox or no shapes.
 */
export function cleanSketchSvg(code) {
  const sketch = parseSketch(code);
  const vb = sketch.viewBox;
  if (!vb || vb.length !== 4 || !vb.every(Number.isFinite) || vb[2] <= 0 || vb[3] <= 0 || !sketch.items?.length) return null;
  const colour = (c, fallback) => (!c ? fallback : c === "none" ? "none" : isInkColor(c) ? INK : c);
  const parts = sketch.items.map((item) => {
    const a = item.attrs;
    const common = attr("transform", a.transform) + attr("opacity", a.opacity);
    if (item.tag === "text") {
      return `<text x="${num(a.x)}" y="${num(a.y)}" font-size="${num(Math.min(48, Math.max(8, a["font-size"] || 14)))}" font-family="Helvetica, Arial, sans-serif"`
        + ` fill="${escapeHtml(a.fill && a.fill !== "none" ? colour(a.fill, INK) : INK)}"${attr("text-anchor", a["text-anchor"])}${attr("font-weight", a["font-weight"])}${common}>${escapeHtml(item.text)}</text>`;
    }
    const style = ` stroke="${escapeHtml(colour(a.stroke, INK))}" stroke-width="${num(Math.min(6, Math.max(0.5, a["stroke-width"] ?? 1.4)))}"`
      + ` fill="${escapeHtml(a.fill ? colour(a.fill, "none") : "none")}"${attr("fill-opacity", a["fill-opacity"])}${attr("stroke-dasharray", a["stroke-dasharray"])}`
      + `${a["marker-end"] ? ' marker-end="url(#vr-arrow)"' : ""}${a["marker-start"] ? ' marker-start="url(#vr-arrow-start)"' : ""} stroke-linejoin="round" stroke-linecap="round"${common}`;
    const pts = (p) => (p || []).map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
    if (item.tag === "rect") return `<rect x="${num(a.x)}" y="${num(a.y)}" width="${num(a.width)}" height="${num(a.height)}"${attr("rx", a.rx)}${attr("ry", a.ry)}${style}/>`;
    if (item.tag === "circle") return `<circle cx="${num(a.cx)}" cy="${num(a.cy)}" r="${num(a.r)}"${style}/>`;
    if (item.tag === "ellipse") return `<ellipse cx="${num(a.cx)}" cy="${num(a.cy)}" rx="${num(a.rx)}" ry="${num(a.ry)}"${style}/>`;
    if (item.tag === "line") return `<line x1="${num(a.x1)}" y1="${num(a.y1)}" x2="${num(a.x2)}" y2="${num(a.y2)}"${style}/>`;
    if (item.tag === "polyline" && a.points) return `<polyline points="${pts(a.points)}"${style}/>`;
    if (item.tag === "polygon" && a.points) return `<polygon points="${pts(a.points)}"${style}/>`;
    if (item.tag === "path" && a.d) return `<path d="${escapeHtml(a.d)}"${style}/>`;
    return "";
  }).filter(Boolean);
  if (!parts.length) return null;
  const marker = (id, orient) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="${orient}"><path d="M0 1 L10 5 L0 9 z" fill="${INK}"/></marker>`;
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(" ")}" width="${vb[2]}" height="${vb[3]}"><defs>${marker("vr-arrow", "auto")}${marker("vr-arrow-start", "auto-start-reverse")}</defs>${parts.join("")}</svg>`,
    width: vb[2],
    height: vb[3],
  };
}

let mermaidReady = null;
async function mermaidSvg(code) {
  if (!mermaidReady) {
    mermaidReady = import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "strict", htmlLabels: false, flowchart: { htmlLabels: false }, fontFamily: "Helvetica, Arial, sans-serif" });
      return mermaid;
    });
  }
  const mermaid = await mermaidReady;
  const draw = async (source) => {
    const { svg } = await mermaid.render(`vrfig${Math.random().toString(36).slice(2, 9)}`, source);
    const vb = svg.match(/viewBox="([\d.\-\s]+)"/)?.[1].trim().split(/\s+/).map(Number);
    return { svg, width: vb?.[2] || 600, height: vb?.[3] || 400 };
  };
  let { svg, width, height } = await draw(code);
  // A long left-to-right flowchart shrinks to unreadable text on a page;
  // drawn top to bottom it keeps a size that reads.
  const sideways = /^\s*(flowchart|graph)\s+(LR|RL)(?![A-Za-z])/i;
  if (width > FIGURE_MAX.width * 1.3 && width / height > 2.2 && sideways.test(code)) {
    ({ svg, width, height } = await draw(code.replace(sideways, (m, kind) => `${kind} TD`)));
  }
  // Mermaid sizes its SVG to 100% of its box; an <img> needs real numbers.
  const sized = svg.replace(/<svg\b([^>]*)>/, (m, attrs) => `<svg${attrs.replace(/\s(width|height|style)="[^"]*"/g, "")} width="${width}" height="${height}">`);
  return { svg: sized, width, height };
}

/**
 * A figure block as a PNG for Word: { data, width, height } in CSS px, or
 * null when it isn't a figure or can't be drawn.
 */
export async function figurePng(language, code) {
  const visual = documentVisual(language, code);
  if (!visual?.figure) return null;
  const drawn = await figureSvg(visual.figure).catch(() => null);
  if (!drawn) return null;
  const scale = Math.min(FIGURE_MAX.width / drawn.width, FIGURE_MAX.height / drawn.height, Math.max(1, 300 / drawn.width));
  const width = Math.round(drawn.width * scale);
  const height = Math.round(drawn.height * scale);
  const img = new Image();
  img.src = imageSrc(drawn);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return { data: new Uint8Array(await blob.arrayBuffer()), width, height };
}

// An SVG shown as an image must be strict XML. The chat draws its figures
// as HTML, which forgives a repeated attribute or an unescaped "&"; an image
// doesn't, and the figure came out blank. Such an SVG is read the forgiving
// way and written back out as valid XML.
function strictSvg(svg) {
  if (typeof DOMParser === "undefined") return svg;
  if (!new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror")) return svg;
  const holder = document.createElement("div");
  holder.innerHTML = svg;
  const root = holder.querySelector("svg");
  if (!root) return svg;
  root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(root);
}

const imageSrc = (drawn) => drawn.png || `data:image/svg+xml;charset=utf-8,${encodeURIComponent(strictSvg(drawn.svg))}`;

// A ```chartjs graph of data, drawn by Chart.js in print colours on white,
// as a sharp PNG: { png, width, height }.
async function chartPng(code) {
  const [{ default: Chart }, { parseLooseJson }, { styleConfig }] = await Promise.all([import("chart.js/auto"), import("./looseJson.js"), import("./chartStyle.js")]);
  const config = parseLooseJson(code);
  if (!config || typeof config.type !== "string" || !Array.isArray(config.data?.datasets)) return null;
  const width = 640;
  const height = ["pie", "doughnut", "polarArea", "radar"].includes(config.type) ? 420 : 360;
  const styled = styleConfig(config, "light");
  const holder = document.createElement("div");
  holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;`;
  const canvas = document.createElement("canvas");
  holder.appendChild(canvas);
  document.body.appendChild(holder);
  try {
    const white = { id: "vrWhite", beforeDraw: (c) => { c.ctx.save(); c.ctx.fillStyle = "#fff"; c.ctx.fillRect(0, 0, c.width, c.height); c.ctx.restore(); } };
    // On paper nobody can hover a point to read it, so the values are marked:
    // a percentage on each slice, the value over each bar, and the value by
    // each point of a short line.
    const marks = {
      id: "vrMarks",
      afterDatasetsDraw: (c) => {
        const { ctx } = c;
        ctx.save();
        c.data.datasets.forEach((ds, d) => {
          const meta = c.getDatasetMeta(d);
          if (meta.hidden || !Array.isArray(ds.data)) return;
          const type = meta.type;
          const values = ds.data.map((v) => (typeof v === "object" && v ? v.y ?? v.r : v));
          const total = values.reduce((a, v) => a + (Number(v) || 0), 0);
          const many = values.length > 14;
          meta.data.forEach((el, i) => {
            const value = Number(values[i]);
            if (!Number.isFinite(value)) return;
            const text = Number.isInteger(value) ? String(value) : String(+value.toFixed(2));
            if (type === "pie" || type === "doughnut") {
              const share = total ? value / total : 0;
              if (share < 0.04) return;
              const { x, y } = el.tooltipPosition();
              ctx.font = "bold 13px Helvetica, Arial, sans-serif";
              ctx.fillStyle = "#fff";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(`${Math.round(share * 100)}%`, x, y);
            } else if (!many && (type === "bar" || (type === "line" && values.length <= 12))) {
              ctx.font = "11px Helvetica, Arial, sans-serif";
              ctx.fillStyle = "#333";
              const horizontal = c.options.indexAxis === "y";
              ctx.textAlign = horizontal ? "left" : "center";
              ctx.textBaseline = horizontal ? "middle" : "bottom";
              ctx.fillText(text, el.x + (horizontal ? 5 : 0), el.y - (horizontal ? 0 : 6));
            }
          });
        });
        ctx.restore();
      },
    };
    const options = styled.options || {};
    const chart = new Chart(canvas, {
      ...styled,
      options: {
        ...options,
        responsive: false, maintainAspectRatio: false, animation: false, devicePixelRatio: 3,
        layout: { padding: { top: 18, right: 16, left: 6, bottom: 4 }, ...(options.layout || {}) },
        plugins: {
          ...options.plugins,
          title: options.plugins?.title ? { font: { size: 14, weight: "bold" }, padding: { bottom: 12 }, ...options.plugins.title } : undefined,
          legend: { position: ["pie", "doughnut"].includes(config.type) ? "right" : "top", ...options.plugins?.legend, labels: { font: { size: 12 }, ...options.plugins?.legend?.labels } },
        },
      },
      plugins: [...(styled.plugins || []), white, marks],
    });
    chart.resize(width, height);
    chart.draw();
    const png = chart.toBase64Image("image/png", 1);
    chart.destroy();
    return { png, width, height };
  } finally {
    holder.remove();
  }
}

async function figureSvg(figure) {
  const lang = figure.language;
  if (lang === "chartjs") return chartPng(figure.code);
  if (lang === "ortho" || lang === "orthographic") {
    // An engineering drawing sheet, sized in millimetres: given pixel sizes
    // so it scales to the page like any other figure.
    const { renderOrtho } = await import("./ortho/index.js");
    const result = renderOrtho(figure.code);
    if (!result || result.error || !result.svg) return null;
    const width = Math.round(result.width * 2);
    const height = Math.round(result.height * 2);
    return { svg: result.svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${width}" height="${height}"`), width, height };
  }
  if (lang === "molecule" || lang === "smiles") {
    const [{ parseMolecules }, { drawMolecules }] = await Promise.all([import("./exact/molecule.js"), import("./exact/moleculeDraw.js")]);
    const { spec, error } = parseMolecules(figure.code);
    return error ? null : drawMolecules(spec);
  }
  if (lang === "sketch" || lang === "svg" || lang === "xml") return cleanSketchSvg(figure.code);
  if (lang === "mermaid") return mermaidSvg(figure.code);
  const loaders = {
    plot: () => import("./exact/plot.js").then((m) => m.renderPlot),
    geometry: () => import("./exact/geometry.js").then((m) => m.renderGeometry),
    circuit: () => import("./exact/circuit.js").then((m) => m.renderCircuit),
    optics: () => import("./exact/optics.js").then((m) => m.renderOptics),
    raydiagram: () => import("./exact/optics.js").then((m) => m.renderOptics),
  };
  const render = await loaders[lang]?.();
  const result = render?.(figure.code);
  return result && !result.error && result.svg ? result : null;
}

// ── Page layout ───────────────────────────────────────────────────────────────

const A4 = { widthPx: 794, heightPx: 1123, widthPt: 595.28, heightPt: 841.89 };
const PAD_X = 64;
const PAD_TOP = 76;
const PAD_BOTTOM = 72;
const FIGURE_MAX = { width: A4.widthPx - PAD_X * 2 - 40, height: 430 };

const NAVY = "#1f4e79";
const RED = "#b0392b";
const REPORT_CSS = `
  .vr-page { position: relative; box-sizing: border-box; width: ${A4.widthPx}px; height: ${A4.heightPx}px; overflow: hidden; background: #fff; color: #1f1f1f;
    font: 13.4px/1.56 "Helvetica Neue", Helvetica, Arial, "Noto Sans", "Nirmala UI", "Segoe UI", sans-serif; }
  .vr-body { position: absolute; left: ${PAD_X}px; right: ${PAD_X}px; top: ${PAD_TOP}px; }
  .vr-body > * { margin: 0 0 9px; }
  .vr-head, .vr-foot { position: absolute; left: ${PAD_X}px; right: ${PAD_X}px; display: flex; justify-content: space-between; font-size: 10.5px; color: #6b6b6b; }
  .vr-head { top: 30px; padding-bottom: 7px; border-bottom: 0.8px solid #c9c9c9; }
  .vr-foot { bottom: 30px; padding-top: 7px; border-top: 0.8px solid #c9c9c9; }
  .vr-body p { text-align: justify; hyphens: auto; }
  .vr-body h1 { font-size: 26px; color: ${NAVY}; margin: 2px 0 14px; padding-bottom: 8px; border-bottom: 3px solid ${RED}; display: inline-block; }
  .vr-body h2 { font-size: 18px; color: ${NAVY}; margin: 16px 0 8px; padding-bottom: 3px; }
  .vr-body h3 { font-size: 14px; color: ${RED}; margin: 13px 0 5px; }
  .vr-body h4, .vr-body h5, .vr-body h6 { font-size: 13.4px; color: ${NAVY}; margin: 10px 0 4px; }
  .vr-body h1, .vr-body h2, .vr-body h3, .vr-body h4, .vr-body h5, .vr-body h6, .vr-body strong, .vr-body th { font-weight: 700; }
  .vr-body em { font-style: italic; }
  .vr-body .li { position: relative; margin: 0 0 4px; text-align: justify; } .vr-body .mk { position: absolute; color: #555; }
  .vr-body .vr-question { background: #eef3f9; border-left: 3px solid ${NAVY}; padding: 8px 12px; font-style: italic; margin: 4px 0 12px; }
  .vr-body .vr-note { background: #f8f5ee; border: 1px solid #e4dccb; padding: 9px 12px; font-size: 12.4px; }
  .vr-body pre { background: #f4f5f7; border: 1px solid #e3e5e8; padding: 9px 12px; border-radius: 4px; font: 11.6px/1.5 Consolas, "Courier New", monospace; white-space: pre-wrap; }
  .vr-body code { font-family: Consolas, "Courier New", monospace; font-size: 0.92em; background: #f1f2f4; padding: 0 3px; border-radius: 2px; }
  .vr-body table { border-collapse: collapse; width: 100%; font-size: 12px; line-height: 1.4; }
  .vr-body th { background: #1f3a5f; color: #fff; text-align: left; padding: 6px 8px; border: 1px solid #1f3a5f; }
  .vr-body td { padding: 6px 8px; border: 1px solid #d6dbe2; vertical-align: top; text-align: left; }
  .vr-body tbody tr:nth-child(even) td { background: #f5f7fa; }
  .vr-body hr { border: 0; border-top: 1px solid #d2d2d2; }
  .vr-body a { color: #1a56a0; text-decoration: none; }
  .vr-body .math-block { text-align: center; margin: 6px 0 12px; }
  .vr-body .math-block .katex-display { margin: 0; }
  .vr-body .katex { font-size: 1.08em; }
  .vr-figure { text-align: center; margin: 10px 0 14px !important; }
  .vr-figure img { display: block; margin: 0 auto; }
  .vr-figure figcaption { margin-top: 8px; font-size: 11.2px; font-style: italic; color: #555; padding: 0 30px; }
  .vr-figure-missing { border: 1px dashed #c9c9c9; color: #888; padding: 18px; font-size: 12px; }
  .vr-cover { position: absolute; left: ${PAD_X}px; right: ${PAD_X}px; top: 150px; }
  .vr-kicker { font-size: 16px; letter-spacing: 0.3px; color: #333; text-transform: uppercase; }
  .vr-title { font-size: 36px; line-height: 1.15; font-weight: 700; color: ${NAVY}; margin: 8px 0 0; }
  .vr-bar { width: 230px; height: 3px; background: ${RED}; margin: 14px 0 20px; }
  .vr-subtitle { font-size: 15px; color: #333; margin-bottom: 34px; }
  .vr-details { width: 100%; border-collapse: collapse; font-size: 12.6px; }
  .vr-details td { padding: 9px 4px; border-bottom: 1px solid #e3e3e3; vertical-align: top; }
  .vr-details td:first-child { width: 31%; color: ${NAVY}; font-weight: 700; }
  .vr-cover .vr-note { margin-top: 30px; background: #f8f5ee; border: 1px solid #e4dccb; padding: 12px 14px; font-size: 12px; line-height: 1.55; }
  .vr-cover .vr-extra { margin-top: 18px; font-size: 12.6px; }`;

function bodyHtml(block, katex) {
  const runs = (r) => runsHtml(r, katex);
  if (block.type === "heading") return `<h${block.level}>${runs(block.runs)}</h${block.level}>`;
  if (block.type === "paragraph") return `<p>${runs(block.runs)}</p>`;
  if (block.type === "quote") return `<div class="vr-${block.kind || "note"}">${runs(block.runs)}</div>`;
  if (block.type === "code") return `<pre>${escapeHtml(block.text)}</pre>`;
  if (block.type === "math") return `<div class="math-block">${katex ? renderMath(katex, block.latex, true) : escapeHtml(block.text)}</div>`;
  if (block.type === "rule") return "<hr>";
  if (block.type === "table") {
    const columns = Math.max(block.header.length, ...block.rows.map((row) => row.length));
    const cells = (row, tag) => Array.from({ length: columns }, (_, c) => `<${tag}>${runs(parseInline(row[c] || ""))}</${tag}>`).join("");
    return `<table><thead><tr>${cells(block.header, "th")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${cells(row, "td")}</tr>`).join("")}</tbody></table>`;
  }
  if (block.type === "list") {
    // One element per item, so a long list breaks between pages.
    const counters = [];
    return block.items.map((item) => {
      counters[item.level] = (counters[item.level] || 0) + 1;
      counters.length = item.level + 1;
      const marker = item.ordered ? `${item.number ?? counters[item.level]}.` : ["•", "◦", "▪", "•"][item.level];
      return `<div class="li" style="padding-left:${22 + item.level * 20}px"><span class="mk" style="left:${4 + item.level * 20}px">${escapeHtml(marker)}</span>${runs(item.runs)}</div>`;
    }).join("");
  }
  if (block.type === "figure") {
    const caption = block.caption ? `<figcaption>${runs(block.caption)}</figcaption>` : "";
    if (!block.drawn) return `<figure class="vr-figure"><div class="vr-figure-missing">This figure could not be drawn.</div>${caption}</figure>`;
    const { width, height } = block.drawn;
    // Small drawings are enlarged, big ones shrunk, to a size that reads on paper.
    const scale = Math.min(FIGURE_MAX.width / width, FIGURE_MAX.height / height, Math.max(1, 300 / width));
    const src = imageSrc(block.drawn);
    return `<figure class="vr-figure"><img src="${src}" width="${Math.round(width * scale)}" height="${Math.round(height * scale)}" alt="">${caption}</figure>`;
  }
  return "";
}

function coverHtml(plan, katex) {
  const runs = (r) => runsHtml(r, katex);
  const details = plan.details.map(([label, value]) => `<tr><td>${runs(parseInline(label))}</td><td>${runs(parseInline(value))}</td></tr>`).join("");
  return `<div class="vr-cover">
    ${plan.kicker ? `<div class="vr-kicker">${escapeHtml(plan.kicker)}</div>` : ""}
    <div class="vr-title">${escapeHtml(plan.title)}</div>
    <div class="vr-bar"></div>
    ${plan.subtitle ? `<div class="vr-subtitle">${runs(plan.subtitle.map((r) => ({ ...r, italic: false })))}</div>` : ""}
    <table class="vr-details">${details}</table>
    ${plan.note ? `<div class="vr-note">${runs(plan.note)}</div>` : ""}
    ${plan.coverExtra.length ? `<div class="vr-extra">${plan.coverExtra.map((b) => bodyHtml(b, katex)).join("")}</div>` : ""}
  </div>`;
}

const pageShell = (header) => {
  const page = document.createElement("div");
  page.className = "vr-page";
  page.innerHTML = `${header ? `<div class="vr-head"><span>${escapeHtml(header)}</span></div>` : ""}<div class="vr-body"></div><div class="vr-foot"><span class="vr-foot-left"></span><span class="vr-foot-right"></span></div>`;
  return page;
};

// A table that runs past the page: as many rows as fit stay, the rest go on
// in a copy of the table, under its own header, on the next page.
function splitTable(table, body, limit) {
  const rows = [...table.tBodies[0]?.rows || []];
  if (rows.length < 2) return null;
  const rest = table.cloneNode(true);
  const restRows = [...rest.tBodies[0].rows];
  let keep = rows.length;
  while (keep > 1 && body.scrollHeight > limit) {
    keep--;
    rows[keep].remove();
  }
  if (body.scrollHeight > limit) return null;
  restRows.slice(0, keep).forEach((row) => row.remove());
  return rest;
}

/**
 * Lays the plan out page by page and returns the finished jsPDF document.
 * `onPage(dataUrl, index)` receives each page's image as it is made (a preview).
 */
export async function buildReportPdf(markdown, { onPage } = {}) {
  const plan = reportPlan(markdown);
  const [{ jsPDF }, htmlToImage, { default: katex }] = await Promise.all([import("jspdf"), import("html-to-image"), import("katex")]);
  for (const block of plan.body) {
    if (block.type === "figure") block.drawn = await figureSvg(block).catch(() => null);
  }

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;";
  host.innerHTML = `<style>${REPORT_CSS}</style>`;
  document.body.appendChild(host);
  try {
    const pages = [];
    if (plan.hasCover) {
      const cover = pageShell("");
      cover.querySelector(".vr-body").remove();
      cover.querySelector(".vr-foot").remove();
      cover.insertAdjacentHTML("beforeend", coverHtml(plan, katex));
      host.appendChild(cover);
      pages.push(cover);
    }

    // Without a cover, the title opens the first page.
    const flow = document.createElement("div");
    const titleHtml = !plan.hasCover && plan.title
      ? `${plan.kicker ? `<div class="vr-kicker" style="font-size:13px;margin-bottom:4px">${escapeHtml(plan.kicker)}</div>` : ""}<h1>${escapeHtml(plan.title)}</h1>`
      : "";
    flow.innerHTML = titleHtml + plan.body.map((block) => bodyHtml(block, katex)).join("");
    await Promise.all([...flow.querySelectorAll("img")].map((img) => img.decode?.().catch(() => {})));
    await document.fonts?.ready;

    const limit = A4.heightPx - PAD_TOP - PAD_BOTTOM - 8;
    let page = null;
    let body = null;
    const newPage = () => {
      page = pageShell(plan.header);
      host.appendChild(page);
      pages.push(page);
      body = page.querySelector(".vr-body");
    };
    newPage();
    const queue = [...flow.childNodes].filter((node) => node.nodeType === 1);
    while (queue.length) {
      const element = queue.shift();
      body.appendChild(element);
      if (body.scrollHeight <= limit || body.children.length === 1) continue;
      if (element.tagName === "TABLE") {
        const rest = splitTable(element, body, limit);
        if (rest) { queue.unshift(rest); newPage(); continue; }
      }
      element.remove();
      // A heading or a question never ends a page: it moves on with what
      // follows it (its answer, its figure).
      const carried = [];
      const leadsIn = (el) => /^H[1-6]$/.test(el.tagName) || el.classList.contains("vr-question");
      while (body.children.length > 1 && leadsIn(body.lastElementChild)) {
        const last = body.lastElementChild;
        last.remove();
        carried.unshift(last);
      }
      newPage();
      carried.forEach((heading) => body.appendChild(heading));
      queue.unshift(element);
      // Too tall for any page (a huge figure): it gets a page of its own and
      // is cut at the bottom rather than looping forever.
    }

    const total = pages.length;
    pages.forEach((p, i) => {
      const left = p.querySelector(".vr-foot-left");
      if (left) left.textContent = plan.footer;
      const right = p.querySelector(".vr-foot-right");
      if (right) right.textContent = `Page ${i + 1} of ${total}`;
    });

    const fontEmbedCSS = await htmlToImage.getFontEmbedCSS(host).catch(() => undefined);
    const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
    pdf.setProperties({ title: [plan.kicker, plan.title].filter(Boolean).join(": ") || "VetroAI document", author: plan.footer.split("  |  ")[0] || "", creator: "VetroAI" });
    for (let i = 0; i < pages.length; i++) {
      const canvas = await htmlToImage.toCanvas(pages[i], { pixelRatio: 2, backgroundColor: "#ffffff", width: A4.widthPx, height: A4.heightPx, fontEmbedCSS });
      const image = canvas.toDataURL("image/jpeg", 0.9);
      onPage?.(image, i);
      if (i) pdf.addPage("a4");
      pdf.addImage(image, "JPEG", 0, 0, A4.widthPt, A4.heightPt, undefined, "FAST");
    }
    return { pdf, plan, pages: total };
  } finally {
    host.remove();
  }
}

export async function exportReportPdf(markdown) {
  const { pdf, plan } = await buildReportPdf(markdown);
  const name = [plan.kicker, plan.title].filter(Boolean).join(" ") || plan.title || "vetroai-document";
  pdf.save(safeFileName(name, "pdf"));
}

