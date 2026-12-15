// "Write a research paper on X in IEEE format", or "make a research paper
// from these 3 papers": instead of one chat reply, the backend reads any
// attached papers, finds real published sources, plans the paper and writes
// it section by section (/api/paper). The chat shows its progress
// (PaperCard), and the finished paper downloads as a PDF, a Word file,
// LaTeX, BibTeX or Markdown, all in a proper research-paper format.

import { readCourseEvents } from "./course.js";

const PAPER = /\b(research|review|survey|academic|scientific|journal|conference|ieee|apa|mla|harvard|term|white|position|literature[- ]review)\s+(paper|article)s?\b|\bresearch\s+(manuscript|publication)\b/i;
const MAKE = /\b(write|make|create|prepare|draft|generate|do|compose|produce|give|build|craft|need|want)\b/i;
// A question about papers, or a request to work on one the user already has.
const NOT = /^\s*(how|what|why|when|where|which|who|is|are|does|do you|explain|summari[sz]e|summary|tell me about)\b|\b(summari[sz]e|proofread|paraphrase|plagiarism|grammar|translate|rephrase)\b|\b(review|check|improve|fix|correct|edit|grade|rate|explain|read)\s+(this|my|the|these|attached)\s+(research\s+)?(paper|article|draft)s?\b|\bhow\s+to\s+write\b/i;

/**
 * A request for a whole research paper, written by VetroAI. With papers
 * attached, "make a paper from these" counts too.
 */
export function isPaperRequest(text, { attachedDocs = 0 } = {}) {
  const t = String(text || "");
  if (!t.trim() || t.length > 600 || NOT.test(t)) return false;
  if (PAPER.test(t)) return MAKE.test(t) || /^\s*(a\s+)?(research|review|survey|academic|scientific|ieee|apa)\s+paper\s+(on|about|regarding)\b/i.test(t);
  // "write a paper on X"; with papers attached, "make a paper using these".
  if (/\bpaper\b/i.test(t) && MAKE.test(t)) {
    if (/\b(write|make|create|prepare|draft|generate|compose)\b[^.?!]{0,30}\bpaper\s+(on|about|regarding|titled)\b/i.test(t)) return true;
    if (attachedDocs > 0 && /\b(these|those|the|attached|uploaded|given|above|my)\b[^.?!]{0,20}\b(papers?|pdfs?|files?|documents?|articles?|studies)\b/i.test(t)) return true;
  }
  return false;
}

/** The request for the backend: as written, trimmed. */
export function paperTopic(text) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 1000);
}

export const readPaperEvents = readCourseEvents;

/** The paper's state after one event (pure, so it is easy to test). */
export function applyPaperEvent(paper, event) {
  const { type, data } = event || {};
  switch (type) {
    case "status":
      return { ...paper, status: String(data || "") };
    case "sources":
      return { ...paper, sources: { count: Number(data?.count) || 0, attached: Number(data?.attached) || 0 } };
    case "plan":
      return { ...paper, title: data.title || paper.title, styleName: data.style || paper.styleName, sections: (data.sections || []).map((s) => ({ heading: s.heading, state: "pending" })) };
    case "section":
    case "section_failed": {
      const sections = (paper.sections || []).slice();
      const i = Number(data.n) - 1;
      if (i < 0) return paper;
      sections[i] = { heading: data.heading || sections[i]?.heading || `Section ${data.n}`, state: type === "section" ? "done" : "failed" };
      return { ...paper, sections };
    }
    case "done":
      return {
        ...paper,
        phase: "done",
        status: "",
        title: data.title || paper.title,
        style: data.style,
        styleName: data.styleName || paper.styleName,
        markdown: String(data.markdown || ""),
        abstract: String(data.abstract || ""),
        keywords: Array.isArray(data.keywords) ? data.keywords : [],
        references: Array.isArray(data.references) ? data.references : [],
      };
    case "error":
      return { ...paper, phase: "error", error: String(data || "The paper couldn't be written."), status: "" };
    default:
      return paper;
  }
}

// ── The paper's parts, from its Markdown ─────────────────────────────────

/**
 * The finished Markdown split into its parts: title, author line, abstract,
 * keywords, sections ({ heading, body }) and the reference entries.
 */
export function paperParts(markdown = "") {
  const text = String(markdown).replace(/\r/g, "");
  const title = (/^#\s+(.+)$/m.exec(text) || [])[1]?.trim() || "Research Paper";
  const author = (/^\*([^*\n]+)\*$/m.exec(text) || [])[1]?.trim() || "";
  const abstract = (/^\*\*Abstract\*\*\s*[—-]\s*(.+)$/m.exec(text) || [])[1]?.trim() || "";
  const keywords = ((/^\*\*Keywords:\*\*\s*(.+)$/m.exec(text) || [])[1] || "").split(/,\s*/).filter(Boolean);
  const chunks = text.split(/^##\s+(?!#)/m).slice(1);
  const sections = [];
  let references = [];
  let referencesHeading = "References";
  for (const chunk of chunks) {
    const nl = chunk.indexOf("\n");
    const heading = (nl < 0 ? chunk : chunk.slice(0, nl)).trim();
    const body = nl < 0 ? "" : chunk.slice(nl + 1).trim();
    if (/^(references|works cited|bibliography)$/i.test(heading)) {
      referencesHeading = heading;
      references = body.split(/\n{2,}/).map((r) => r.trim()).filter(Boolean);
    } else {
      const number = (/^(\d+)\.\s*/.exec(heading) || [])[1];
      sections.push({ heading: heading.replace(/^\d+\.\s*/, ""), number: number ? Number(number) : null, body });
    }
  }
  return { title, author, abstract, keywords, sections, references, referencesHeading };
}

/** The author line: "Name · Department, Institution · email", from what is filled in. */
export function authorLine({ name = "", affiliation = "", email = "" } = {}) {
  return [name, affiliation, email].map((v) => String(v || "").replace(/[*\n]/g, " ").trim()).filter(Boolean).join(" · ");
}

/** The paper with the author's own details in place of the placeholder. */
export function withAuthor(markdown, author) {
  const line = authorLine(author);
  if (!line) return String(markdown || "");
  return String(markdown || "").replace(/^(#\s+[^\n]+\n+)\*[^*\n]+\*$/m, (whole, title) => `${title}*${line}*`);
}

/** The labels of a Mermaid flowchart's boxes, in order (for LaTeX). */
export function flowLabels(code = "") {
  const seen = new Set();
  const labels = [];
  for (const m of String(code).matchAll(/\b([A-Za-z]\w*)\s*\[\s*"([^"]+)"\s*\]/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    labels.push(m[2]);
  }
  return labels;
}

// ── LaTeX ────────────────────────────────────────────────────────────────

const LATEX_SPECIAL = { "\\": "\\textbackslash{}", "&": "\\&", "%": "\\%", $: "\\$", "#": "\\#", _: "\\_", "{": "\\{", "}": "\\}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };
export const latexEscape = (s) => String(s).replace(/[\\&%$#_{}~^]/g, (c) => LATEX_SPECIAL[c]);

/** Inline Markdown to LaTeX; formulas kept as they are, [n] as \cite. */
export function latexInline(text, { numeric = false } = {}) {
  const out = [];
  const pattern = /(\$\$[^$]+\$\$|\$(?=\S)[^$\n]*?\S\$)|\*\*(.+?)\*\*|\*(?!\s)(.+?)\*|`([^`]+)`|\[([^\]]+)\]\((https?:[^)\s]+)\)|(https?:\/\/[^\s)]+[^\s).,;])|(\[\d+\](?:,\s*\[\d+\])*)/g;
  let last = 0;
  let m;
  const plain = (s) => latexEscape(s).replace(/"([^"]*)"/g, "``$1''");
  while ((m = pattern.exec(text))) {
    out.push(plain(text.slice(last, m.index)));
    if (m[1]) out.push(m[1]);
    else if (m[2] !== undefined) out.push(`\\textbf{${latexInline(m[2], { numeric })}}`);
    else if (m[3] !== undefined) out.push(`\\emph{${latexInline(m[3], { numeric })}}`);
    else if (m[4] !== undefined) out.push(`\\texttt{${latexEscape(m[4])}}`);
    else if (m[5] !== undefined) out.push(`\\href{${m[6]}}{${latexEscape(m[5])}}`);
    else if (m[7] !== undefined) out.push(`\\url{${m[7]}}`);
    else if (m[8] !== undefined) {
      const ns = [...m[8].matchAll(/\d+/g)].map((x) => x[0]);
      out.push(numeric ? `~\\cite{${ns.map((n) => `ref${n}`).join(",")}}` : plain(m[8]));
    }
    last = pattern.lastIndex;
  }
  out.push(plain(text.slice(last)));
  return out.join("").replace(/\s+~\\cite/g, "~\\cite");
}

/** A section's Markdown body as LaTeX: paragraphs, lists, tables, code, maths. */
export function latexBody(markdown, { numeric = false, unnumbered = false, wide = false } = {}) {
  const lines = String(markdown).split("\n");
  const out = [];
  let para = [];
  let pendingCaption = "";
  const flush = () => { if (para.length) { out.push(latexInline(para.join(" "), { numeric })); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { flush(); continue; }
    const heading = /^(#{3,6})\s+(.+)$/.exec(t);
    if (heading) { flush(); out.push(`${heading[1].length === 3 ? "\\subsection" : "\\subsubsection"}${unnumbered ? "*" : ""}{${latexInline(heading[2].replace(/^(\d+(\.\d+)*\.?|[A-Z]\.|\d+\))\s+/, ""), { numeric })}}`); continue; }
    if (/^(```|~~~)/.test(t)) {
      flush();
      const lang = t.replace(/^(```|~~~)\s*/, "").toLowerCase();
      const code = [];
      for (i++; i < lines.length && !/^(```|~~~)/.test(lines[i].trim()); i++) code.push(lines[i]);
      if (lang === "mermaid") {
        // The selection diagram as a column of boxes; its caption follows it.
        let k = i + 1;
        while (k < lines.length && !lines[k].trim()) k++;
        const caption = /^\*Figure\s*\d*\.?\*\.?\s*(.*)$/.exec((lines[k] || "").trim());
        if (caption) i = k;
        const boxes = flowLabels(code.join("\n")).map((label) => `\\fbox{\\parbox{0.8\\linewidth}{\\centering\\small ${latexInline(label)}}}`);
        out.push(["\\begin{figure}[htbp]", "\\centering", boxes.join("\\\\[2pt]\n$\\downarrow$\\\\[2pt]\n"), caption ? `\\caption{${latexInline(caption[1], { numeric })}}` : "", "\\end{figure}"].filter(Boolean).join("\n"));
        continue;
      }
      out.push(`\\begin{verbatim}\n${code.join("\n")}\n\\end{verbatim}`);
      continue;
    }
    // A table's caption line: it goes inside the table.
    const tableCaption = /^\*\*Table\s*\d*\.?\*\*\.?\s*(.*)$/.exec(t);
    if (tableCaption && /^\|.*\|$/.test((lines.slice(i + 1).find((l) => l.trim()) || "").trim())) {
      flush();
      pendingCaption = tableCaption[1];
      continue;
    }
    if (/^\$\$/.test(t)) {
      flush();
      const math = [t.replace(/^\$\$/, "")];
      if (!/\$\$$/.test(t) || t === "$$") for (i++; i < lines.length && !/\$\$\s*$/.test(lines[i]); i++) math.push(lines[i]);
      if (i < lines.length && math.length > 1) math.push(lines[i].replace(/\$\$\s*$/, ""));
      out.push(`\\begin{equation}\n${math.join("\n").replace(/\$\$\s*$/, "").trim()}\n\\end{equation}`);
      continue;
    }
    if (/^\|.*\|$/.test(t)) {
      flush();
      const rows = [];
      for (; i < lines.length && /^\|.*\|$/.test(lines[i].trim()); i++) {
        const row = lines[i].trim();
        if (/^\|?\s*:?-{2,}/.test(row)) continue;
        rows.push(row.replace(/^\||\|$/g, "").split("|").map((c) => latexInline(c.trim(), { numeric })));
      }
      i--;
      const cols = Math.max(...rows.map((r) => r.length));
      const width = (0.95 / cols).toFixed(3);
      out.push([
        `\\begin{${wide && cols >= 4 ? "table*" : "table"}}[htbp]\\centering\\small`,
        pendingCaption ? `\\caption{${latexInline(pendingCaption, { numeric })}}` : "",
        `\\begin{tabular}{${Array(cols).fill(`p{${width}\\linewidth}`).join("")}}`,
        "\\hline",
        `${rows[0].map((c) => `\\textbf{${c}}`).join(" & ")} \\\\`,
        "\\hline",
        ...rows.slice(1).map((r) => `${r.join(" & ")} \\\\`),
        "\\hline",
        "\\end{tabular}",
        `\\end{${wide && cols >= 4 ? "table*" : "table"}}`,
      ].filter(Boolean).join("\n"));
      pendingCaption = "";
      continue;
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      const ordered = /\d/.test(item[2]);
      const items = [];
      for (; i < lines.length; i++) {
        const it = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
        if (!it) break;
        items.push(`  \\item ${latexInline(it[3], { numeric })}`);
      }
      i--;
      out.push(`\\begin{${ordered ? "enumerate" : "itemize"}}\n${items.join("\n")}\n\\end{${ordered ? "enumerate" : "itemize"}}`);
      continue;
    }
    if (/^>\s?/.test(t)) { flush(); out.push(`\\begin{quote}\n${latexInline(t.replace(/^>\s?/, ""), { numeric })}\n\\end{quote}`); continue; }
    para.push(t);
  }
  flush();
  return out.join("\n\n");
}

/**
 * The paper as a LaTeX source that compiles as it is (pdflatex): IEEEtran
 * for IEEE, a clean 12pt article otherwise. Numbered styles use \cite and a
 * thebibliography; author-date styles keep their citations in the text.
 */
export function paperLatex(paper) {
  const parts = paperParts(paper.markdown);
  const numeric = paper.style === "ieee" || paper.style === "vancouver";
  const ieee = paper.style === "ieee";
  const head = ieee
    ? ["\\documentclass[conference]{IEEEtran}", "\\usepackage[T1]{fontenc}", "\\usepackage[utf8]{inputenc}", "\\usepackage{amsmath,amssymb}", "\\usepackage{cite}", "\\usepackage{url}", "\\usepackage[hidelinks]{hyperref}"]
    : ["\\documentclass[12pt]{article}", "\\usepackage[T1]{fontenc}", "\\usepackage[utf8]{inputenc}", "\\usepackage{mathptmx}", "\\usepackage[margin=1in]{geometry}", "\\usepackage{amsmath,amssymb}", "\\usepackage{setspace}", "\\usepackage{url}", "\\usepackage[hidelinks]{hyperref}", "\\onehalfspacing"];
  const given = (parts.author || "").split(/\s*·\s*/).filter(Boolean);
  const [name, ...rest] = given.length ? given : ["Author Name", "Department, Institution", "email@example.com"];
  const lines = rest.map((r) => (/@/.test(r) ? `\\texttt{${latexEscape(r)}}` : latexEscape(r)));
  const author = ieee
    ? `\\author{\\IEEEauthorblockN{${latexEscape(name)}}${lines.length ? `\\IEEEauthorblockA{${lines.join("\\\\ ")}}` : ""}}`
    : `\\author{${[latexEscape(name), ...lines].join("\\\\ ")}}`;
  const abstract = parts.abstract ? `\\begin{abstract}\n${latexInline(parts.abstract)}\n\\end{abstract}` : "";
  const keywords = parts.keywords.length
    ? (ieee ? `\\begin{IEEEkeywords}\n${parts.keywords.map(latexEscape).join(", ")}\n\\end{IEEEkeywords}` : `\\noindent\\textbf{Keywords:} ${parts.keywords.map(latexEscape).join(", ")}`)
    : "";
  const body = parts.sections.map((s) => `\\section${s.number ? "" : "*"}{${latexInline(s.heading)}}\n${latexBody(s.body, { numeric, unnumbered: !s.number, wide: ieee })}`).join("\n\n");
  const refs = numeric
    ? ["\\begin{thebibliography}{99}", ...parts.references.map((r) => {
        const n = (/^\[(\d+)\]/.exec(r) || [])[1];
        return `\\bibitem{ref${n}} ${latexInline(r.replace(/^\[\d+\]\s*/, ""))}`;
      }), "\\end{thebibliography}"]
    : [`\\section*{${latexEscape(parts.referencesHeading)}}`, "\\begingroup\\setlength{\\parindent}{-0.5in}\\setlength{\\leftskip}{0.5in}", ...parts.references.map((r) => `${latexInline(r)}\n`), "\\endgroup"];
  return [
    `% ${paper.styleName || "APA"} format. Written by VetroAI: replace the author block with yours.`,
    ...head,
    "",
    `\\title{${latexInline(parts.title)}}`,
    author,
    "",
    "\\begin{document}",
    "\\maketitle",
    abstract,
    keywords,
    "",
    body,
    "",
    ...refs,
    "",
    "\\end{document}",
    "",
  ].join("\n");
}

// ── BibTeX ───────────────────────────────────────────────────────────────

const bibEscape = (s) => String(s || "").replace(/[{}]/g, "").replace(/[&%#_]/g, (c) => `\\${c}`);

/** The references as a BibTeX file (for LaTeX, Zotero, Mendeley…). */
export function paperBibtex(references = []) {
  const used = new Set();
  return references.map((r) => {
    const first = r.authors?.[0];
    let key = `${String(first?.family || "ref").toLowerCase().replace(/[^a-z]/g, "") || "ref"}${r.year || "nd"}`;
    while (used.has(key)) key += "a";
    used.add(key);
    const authors = (r.authors || []).map((a) => (a.organisation ? `{${bibEscape(a.family)}}` : `${bibEscape(a.family)}, ${bibEscape(a.given)}`.replace(/,\s*$/, ""))).join(" and ");
    const fields = r.kind === "web"
      ? { author: authors, title: `{${bibEscape(r.title)}}`, howpublished: r.url ? `\\url{${r.url}}` : "", year: r.year || "", note: r.accessed ? `Accessed: ${r.accessed}` : "" }
      : { author: authors, title: `{${bibEscape(r.title)}}`, journal: bibEscape(r.venue), year: r.year || "", volume: r.volume, number: r.issue, pages: String(r.pages || "").replace("–", "--"), doi: r.doi, url: r.doi ? "" : r.url };
    const body = Object.entries(fields).filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}}`).join(",\n");
    return `@${r.kind === "web" ? "misc" : "article"}{${key},\n${body}\n}`;
  }).join("\n\n") + "\n";
}
