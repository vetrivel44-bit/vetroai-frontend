// A research paper (lib/paper.js) as files laid out the way journals and
// universities expect: Times, a centred title and author block, an indented
// abstract with keywords, numbered sections, justified paragraphs with a
// first-line indent, captioned tables, and a reference list with hanging
// indents; page numbers and a running title in the PDF.

import { paperParts, paperLatex, paperBibtex } from "./paper.js";
import { parseMarkdownBlocks, parseInline, isPdfSafe, toPdfText, saveBlob, safeFileName, exportPdf } from "./documentExport.js";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/**
 * The heading as the style numbers it: "III. METHODOLOGY" (IEEE) or
 * "3. Methodology"; an unnumbered one (Declarations) stays as it is.
 */
export function sectionHeading(heading, number, style) {
  if (!number) return style === "ieee" ? heading.toUpperCase() : heading;
  return style === "ieee" ? `${ROMAN[number - 1] || number}. ${heading.toUpperCase()}` : `${number}. ${heading}`;
}

/** Text the PDF's built-in Times can print: symbols spelled out, the rest dropped. */
const pdfSafe = (text) => [...toPdfText(text)].filter((ch) => isPdfSafe(ch)).join("");

/** A reference's runs: only *asterisks* mean italics (DOIs and URLs keep their underscores). */
/** The running head: the title before its colon, or cut at a word, never mid-word. */
export function runningTitle(title, max = 70) {
  const t = String(title || "").replace(/[*_`]/g, "").trim();
  const main = t.split(/:\s/)[0].trim();
  if (main.length >= 12 && main.length <= max) return main;
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : cut.length).replace(/[\s,;:–—-]+$/, "")}…`;
}

export function refRuns(text) {
  return String(text).split(/(\*[^*]+\*)/).filter(Boolean).map((part) => (/^\*[^*]+\*$/.test(part) ? { text: part.slice(1, -1), italic: true } : { text: part }));
}

const runsText = (runs = []) => runs.map((r) => r.text).join("");

/** "Table 2. Characteristics…" / "Figure 1. Selection…" caption paragraphs. */
export function captionOf(block) {
  if (block?.type !== "paragraph") return null;
  const m = /^(Table|Figure)\s+(\d+)\.\s*(.*)$/.exec(runsText(block.runs).trim());
  return m ? { kind: m[1], number: Number(m[2]), text: m[3] } : null;
}

/** Column widths by how much each column holds (a long "finding" gets room). */
export function columnWidths(header, rows, total) {
  const weight = header.map((h, c) => {
    const lengths = [h, ...rows.map((r) => r[c] || "")].map((x) => String(x).length);
    return Math.sqrt(Math.max(6, Math.min(160, lengths.reduce((a, b) => a + b, 0) / lengths.length)));
  });
  const sum = weight.reduce((a, b) => a + b, 0);
  return weight.map((w) => (w / sum) * total);
}

/** The flow diagram as a PNG, or null where it can't be drawn. */
async function flowImage(code) {
  try {
    const { figurePng } = await import("./reportPdf.js");
    return await figurePng("mermaid", code);
  } catch {
    return null;
  }
}

// ── PDF ──────────────────────────────────────────────────────────────────

export async function paperPdfBlob(paper) {
  const parts = paperParts(paper.markdown);
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 72;
  const width = W - M * 2;
  let y = M;
  const style = paper.style || "apa";

  const newPage = () => { pdf.addPage(); y = M; };
  const ensure = (h) => { if (y + h > H - M) newPage(); };
  const font = (run, base = "normal") => {
    if (run.code) return ["courier", "normal"];
    const bold = run.bold || base === "bold" || base === "bolditalic";
    const ital = run.italic || base === "italic" || base === "bolditalic";
    return ["times", bold && ital ? "bolditalic" : bold ? "bold" : ital ? "italic" : "normal"];
  };

  /**
   * Styled runs laid out word by word: justified (except a paragraph's last
   * line), with an optional first-line indent or hanging indent.
   */
  const write = (runs, { size = 11, x = M, w = width, gap = 1.5, base = "normal", justify = true, indent = 0, hanging = 0, align = "left" } = {}) => {
    const lh = size * gap;
    const words = [];
    for (const run of runs) {
      const text = pdfSafe(run.text);
      for (const piece of text.split(/(\s+)/)) if (piece) words.push({ text: piece, run, space: /^\s+$/.test(piece) });
    }
    pdf.setFontSize(size);
    const measure = (word) => { pdf.setFont(...font(word.run, base)); return pdf.getTextWidth(word.space ? " " : word.text); };
    const lines = [];
    let line = [];
    let lineW = 0;
    let first = true;
    const avail = () => w - (first ? indent : hanging);
    for (const word of words) {
      const ww = measure(word);
      if (word.space) { if (line.length) { line.push({ ...word, w: ww }); lineW += ww; } continue; }
      if (lineW + ww > avail() && line.length) {
        while (line.length && line[line.length - 1].space) lineW -= line.pop().w;
        lines.push({ words: line, width: lineW, first });
        first = false;
        line = [];
        lineW = 0;
      }
      line.push({ ...word, w: ww });
      lineW += ww;
    }
    while (line.length && line[line.length - 1].space) lineW -= line.pop().w;
    if (line.length) lines.push({ words: line, width: lineW, first, last: true });
    lines.forEach((ln) => {
      ensure(lh);
      const room = (ln.first ? w - indent : w - hanging);
      let cursor = x + (ln.first ? indent : hanging);
      if (align === "center") cursor = x + (w - ln.width) / 2;
      const gaps = ln.words.filter((wd) => wd.space).length;
      const extra = justify && align !== "center" && !ln.last && gaps ? (room - ln.width) / gaps : 0;
      ln.words.forEach((wd, wi) => {
        if (wd.space) { cursor += wd.w + extra; return; }
        pdf.setFont(...font(wd.run, base));
        pdf.setTextColor(...(wd.run.link ? [26, 86, 160] : [20, 20, 20]));
        // A word is drawn with the space after it (invisible, as the next word
        // is placed by position), so text copied or read from the PDF keeps
        // its spaces ("10 million", not "10million").
        pdf.text(ln.words[wi + 1]?.space ? `${wd.text} ` : wd.text, cursor, y + size * 0.85);
        cursor += wd.w;
      });
      y += lh;
    });
  };

  // Title, author, abstract, keywords.
  write(parseInline(parts.title), { size: 18, base: "bold", align: "center", justify: false, gap: 1.3 });
  y += 6;
  write(parseInline(parts.author || "Author Name · Department, Institution"), { size: 11, base: "italic", align: "center", justify: false });
  y += 18;
  if (parts.abstract) {
    write([{ text: "Abstract", bold: true }], { size: 11, align: "center", justify: false });
    y += 2;
    write(parseInline(parts.abstract), { size: 10, x: M + 30, w: width - 60, gap: 1.4 });
    y += 4;
  }
  if (parts.keywords.length) {
    write([{ text: style === "ieee" ? "Index Terms— " : "Keywords: ", bold: true, italic: true }, { text: parts.keywords.join(", "), italic: style === "ieee" }], { size: 10, x: M + 30, w: width - 60, justify: false });
  }
  y += 14;

  let tableNo = 0;
  for (const section of parts.sections) {
    ensure(60);
    y += 8;
    write([{ text: sectionHeading(section.heading, section.number, style) }], { size: 12, base: "bold", justify: false, align: style === "ieee" ? "center" : "left" });
    y += 4;
    const blocks = parseMarkdownBlocks(section.body);
    for (let bi = 0; bi < blocks.length; bi++) {
      const block = blocks[bi];
      const caption = captionOf(block);
      // A table's caption is printed with its table; a figure's under it.
      if (caption?.kind === "Table" && blocks[bi + 1]?.type === "table") continue;
      if (caption?.kind === "Figure") {
        write([{ text: `${caption.kind} ${caption.number}. `, italic: true }, ...parseInline(caption.text)], { size: 10, align: "center", justify: false });
        y += 8;
        continue;
      }
      if (block.type === "code" && /^mermaid$/i.test(block.language)) {
        const image = await flowImage(block.text);
        if (image) {
          const w = Math.min(width * 0.85, image.width * 0.75);
          const h = (image.height / image.width) * w;
          ensure(h + 30);
          pdf.addImage(image.data, "PNG", (W - w) / 2, y, w, h);
          y += h + 6;
        }
        continue;
      }
      if (block.type === "heading") {
        ensure(40);
        y += 4;
        write(block.runs, { size: 11, base: block.level <= 3 ? "bold" : "bolditalic", justify: false });
        y += 2;
      } else if (block.type === "paragraph") {
        write(block.runs, { indent: 18 });
        y += 4;
      } else if (block.type === "quote") {
        write(block.runs, { x: M + 24, w: width - 48, base: "italic" });
        y += 4;
      } else if (block.type === "list") {
        let n = 0;
        for (const item of block.items) {
          const marker = item.ordered ? `${item.number ?? ++n}.` : "•";
          const x = M + 14 + item.level * 16;
          ensure(16);
          pdf.setFont("times", "normal");
          pdf.setFontSize(11);
          pdf.text(marker, x, y + 11 * 0.85);
          write(item.runs, { x: x + 16, w: width - (x + 16 - M) });
        }
        y += 4;
      } else if (block.type === "code" || block.type === "math") {
        const lines = String(block.type === "math" ? block.text : block.text).split("\n");
        pdf.setFont(block.type === "math" ? "times" : "courier", block.type === "math" ? "italic" : "normal");
        pdf.setFontSize(block.type === "math" ? 11 : 9);
        for (const ln of lines) {
          for (const piece of pdf.splitTextToSize(toPdfText(ln) || " ", width - 24)) {
            ensure(13);
            pdf.text(piece, block.type === "math" ? W / 2 : M + 12, y + 9, block.type === "math" ? { align: "center" } : undefined);
            y += 13;
          }
        }
        y += 6;
      } else if (block.type === "table") {
        tableNo++;
        const size = block.header.length > 4 ? 8.5 : 9.5;
        const widths = columnWidths(block.header, block.rows, width);
        const xs = widths.map((_, i) => M + widths.slice(0, i).reduce((a, b) => a + b, 0));
        const wrap = (cells, bold) => {
          pdf.setFontSize(size);
          pdf.setFont("times", bold ? "bold" : "normal");
          return block.header.map((_, ci) => pdf.splitTextToSize(pdfSafe(runsText(parseInline(cells[ci] || ""))), widths[ci] - 6));
        };
        const heightOf = (wrapped) => Math.max(...wrapped.map((w) => w.length)) * size * 1.25 + 6;
        // The caption, the header row and the first row stay on one page.
        ensure(44 + heightOf(wrap(block.header, true)) + (block.rows[0] ? heightOf(wrap(block.rows[0], false)) : 0));
        const named = captionOf(blocks[bi - 1]);
        const label = style === "ieee" ? `TABLE ${ROMAN[tableNo - 1] || tableNo}` : `Table ${tableNo}`;
        const captionText = named?.kind === "Table" ? named.text : "";
        if (style === "ieee") {
          write([{ text: label }], { size: 10, align: "center", justify: false });
          if (captionText) write([{ text: captionText.toUpperCase() }], { size: 9, align: "center", justify: false });
        } else {
          write([{ text: label, bold: true }], { size: 10, justify: false });
          if (captionText) write([{ text: captionText, italic: true }], { size: 10, justify: false });
        }
        y += 2;
        const rowOf = (cells, bold) => {
          const wrapped = wrap(cells, bold);
          const h = heightOf(wrapped);
          if (y + h > H - M) { newPage(); }
          wrapped.forEach((ws, ci) => ws.forEach((t, li) => pdf.text(t, xs[ci] + 3, y + size + 2 + li * size * 1.25)));
          y += h;
        };
        pdf.setDrawColor(40);
        pdf.setLineWidth(0.8);
        pdf.line(M, y, M + width, y);
        rowOf(block.header, true);
        pdf.setLineWidth(0.4);
        pdf.line(M, y, M + width, y);
        block.rows.forEach((r) => rowOf(r, false));
        pdf.setLineWidth(0.8);
        pdf.line(M, y, M + width, y);
        y += 12;
      }
    }
  }

  // References, with hanging indents (IEEE: the number hangs).
  ensure(60);
  y += 8;
  write([{ text: style === "ieee" ? parts.referencesHeading.toUpperCase() : parts.referencesHeading }], { size: 12, base: "bold", justify: false, align: style === "ieee" ? "center" : "left" });
  y += 4;
  for (const ref of parts.references) {
    const numbered = /^\[(\d+)\]\s*/.exec(ref);
    if (numbered) {
      ensure(14);
      pdf.setFont("times", "normal");
      pdf.setFontSize(10);
      pdf.text(`[${numbered[1]}]`, M, y + 10 * 0.85);
      write(refRuns(ref.slice(numbered[0].length)), { size: 10, x: M + 26, w: width - 26, gap: 1.35, justify: false });
    } else {
      write(refRuns(ref), { size: 10, hanging: 26, gap: 1.35, justify: false });
    }
    y += 4;
  }

  // Page numbers, and a running title from page 2.
  const pages = pdf.getNumberOfPages();
  const running = toPdfText(runningTitle(parts.title));
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    pdf.setFont("times", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(110, 110, 110);
    pdf.text(String(p), W / 2, H - 36, { align: "center" });
    if (p > 1) pdf.text(running, W / 2, 40, { align: "center" });
  }
  return pdf.output("blob");
}

/** Whether most of the paper is in a script Times can't print (Tamil, Hindi, Chinese…). */
export function needsOtherScript(markdown) {
  const letters = [...toPdfText(String(markdown || "")).replace(/[\s\d\p{P}]/gu, "")];
  if (!letters.length) return false;
  return letters.filter((ch) => !isPdfSafe(ch)).length / letters.length > 0.1;
}

/**
 * The PDF, always in the paper's own layout (formulas are printed as text).
 * Only a paper written in another script is laid out by the browser, as a
 * plain document: never as a report cover, which split "Title: Subtitle".
 */
export async function exportPaperPdf(paper) {
  if (needsOtherScript(paper.markdown)) return exportPdf(paper.markdown, { book: true });
  saveBlob(await paperPdfBlob(paper), safeFileName(paperParts(paper.markdown).title, "pdf"));
}

// ── Word ─────────────────────────────────────────────────────────────────

export async function paperDocxBlob(paper) {
  const docx = await import("docx");
  const { Document, Packer, Paragraph, TextRun, ImageRun, AlignmentType, Table, TableRow, TableCell, TableLayoutType, WidthType, BorderStyle, Footer, PageNumber, ExternalHyperlink } = docx;
  const parts = paperParts(paper.markdown);
  const style = paper.style || "apa";
  const FONT = "Times New Roman";
  const runsOf = (runs, extra = {}) => runs.map((r) => {
    const run = new TextRun({ text: r.text, bold: r.bold || extra.bold, italics: r.italic || extra.italics, font: r.code ? "Consolas" : FONT, size: extra.size || 24, color: r.link ? "1A56A0" : undefined });
    return r.link ? new ExternalHyperlink({ link: r.link, children: [run] }) : run;
  });
  const para = (children, opts = {}) => new Paragraph({ children, ...opts, spacing: { line: 360, after: 120, ...(opts.spacing || {}) } });

  const children = [];
  children.push(para(runsOf(parseInline(parts.title), { bold: true, size: 32 }), { alignment: AlignmentType.CENTER, spacing: { after: 160, line: 300 } }));
  children.push(para(runsOf(parseInline(parts.author || "Author Name · Department, Institution"), { italics: true, size: 22 }), { alignment: AlignmentType.CENTER, spacing: { after: 360 } }));
  if (parts.abstract) {
    children.push(para([new TextRun({ text: "Abstract", bold: true, font: FONT, size: 24 })], { alignment: AlignmentType.CENTER, spacing: { after: 80 } }));
    children.push(para(runsOf(parseInline(parts.abstract), { size: 22 }), { alignment: AlignmentType.JUSTIFIED, indent: { left: 567, right: 567 }, spacing: { line: 300, after: 120 } }));
  }
  if (parts.keywords.length) {
    children.push(para([new TextRun({ text: style === "ieee" ? "Index Terms— " : "Keywords: ", bold: true, italics: true, font: FONT, size: 22 }), new TextRun({ text: parts.keywords.join(", "), font: FONT, size: 22, italics: style === "ieee" })], { indent: { left: 567, right: 567 }, spacing: { after: 360 } }));
  }

  const border = { style: BorderStyle.SINGLE, size: 6, color: "333333" };
  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  let tableNo = 0;
  for (const section of parts.sections) {
    children.push(para([new TextRun({ text: sectionHeading(section.heading, section.number, style), bold: true, font: FONT, size: 26 })], { alignment: style === "ieee" ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: 240, after: 120 }, keepNext: true }));
    const blocks = parseMarkdownBlocks(section.body);
    for (let bi = 0; bi < blocks.length; bi++) {
      const block = blocks[bi];
      const caption = captionOf(block);
      if (caption?.kind === "Table" && blocks[bi + 1]?.type === "table") continue;
      if (caption?.kind === "Figure") {
        children.push(para([new TextRun({ text: `Figure ${caption.number}. `, italics: true, font: FONT, size: 20 }), ...runsOf(parseInline(caption.text), { size: 20 })], { alignment: AlignmentType.CENTER, spacing: { after: 200 } }));
        continue;
      }
      if (block.type === "code" && /^mermaid$/i.test(block.language)) {
        const image = await flowImage(block.text);
        if (image) {
          const w = Math.min(560, image.width);
          // Its own paragraph with single spacing: a fixed line height clips a picture.
          children.push(new Paragraph({ children: [new ImageRun({ type: "png", data: image.data, transformation: { width: w, height: Math.round((image.height / image.width) * w) } })], alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 } }));
        }
        continue;
      }
      if (block.type === "heading") {
        children.push(para(runsOf(block.runs, { bold: true, italics: block.level > 3 }), { spacing: { before: 160, after: 80 }, keepNext: true }));
      } else if (block.type === "paragraph") {
        children.push(para(runsOf(block.runs), { alignment: AlignmentType.JUSTIFIED, indent: { firstLine: 567 } }));
      } else if (block.type === "quote") {
        children.push(para(runsOf(block.runs, { italics: true }), { indent: { left: 720, right: 720 } }));
      } else if (block.type === "list") {
        let n = 0;
        for (const item of block.items) {
          const marker = item.ordered ? `${item.number ?? ++n}.` : "•";
          children.push(para([new TextRun({ text: `${marker}\t`, font: FONT, size: 24 }), ...runsOf(item.runs)], { indent: { left: 720 * (item.level + 1), hanging: 360 }, spacing: { after: 60, line: 340 } }));
        }
      } else if (block.type === "code" || block.type === "math") {
        for (const ln of String(block.text).split("\n")) {
          children.push(para([new TextRun({ text: ln || " ", font: block.type === "math" ? FONT : "Consolas", italics: block.type === "math", size: block.type === "math" ? 24 : 19 })], { alignment: block.type === "math" ? AlignmentType.CENTER : AlignmentType.LEFT, indent: { left: block.type === "math" ? 0 : 360 }, spacing: { after: 0, line: 260 } }));
        }
      } else if (block.type === "table") {
        tableNo++;
        const named = captionOf(blocks[bi - 1]);
        const captionText = named?.kind === "Table" ? named.text : "";
        const ieee = style === "ieee";
        children.push(para([new TextRun({ text: ieee ? `TABLE ${ROMAN[tableNo - 1] || tableNo}` : `Table ${tableNo}`, bold: !ieee, font: FONT, size: 20 })], { alignment: ieee ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: 120, after: 20 }, keepNext: true }));
        if (captionText) children.push(para([new TextRun({ text: ieee ? captionText.toUpperCase() : captionText, italics: !ieee, font: FONT, size: 20 })], { alignment: ieee ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: 60 }, keepNext: true }));
        const small = block.header.length > 4 ? 17 : 20;
        // Columns sized by what they hold (A4 text width: 9026 twips).
        const twips = columnWidths(block.header, block.rows, 9026).map((w) => Math.round(w));
        const cell = (text, bold, top, bottom, ci) => new TableCell({
          width: { size: twips[ci], type: WidthType.DXA },
          children: [new Paragraph({ children: runsOf(parseInline(text), { bold, size: small }), spacing: { after: 40, before: 40, line: 240 } })],
          borders: { top: top ? border : none, bottom: bottom ? border : none, left: none, right: none },
        });
        const rows = [new TableRow({ tableHeader: true, children: block.header.map((h, ci) => cell(h, true, true, true, ci)) })];
        block.rows.forEach((r, ri) => rows.push(new TableRow({ cantSplit: true, children: block.header.map((_, ci) => cell(r[ci] || "", false, false, ri === block.rows.length - 1, ci)) })));
        children.push(new Table({ rows, columnWidths: twips, layout: TableLayoutType.FIXED, width: { size: 9026, type: WidthType.DXA } }));
        children.push(para([], { spacing: { after: 120 } }));
      }
    }
  }

  children.push(para([new TextRun({ text: style === "ieee" ? parts.referencesHeading.toUpperCase() : parts.referencesHeading, bold: true, font: FONT, size: 26 })], { alignment: style === "ieee" ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: 240, after: 120 }, keepNext: true }));
  for (const ref of parts.references) {
    const numbered = /^\[(\d+)\]\s*/.exec(ref);
    children.push(para(
      numbered ? [new TextRun({ text: `[${numbered[1]}]\t`, font: FONT, size: 22 }), ...runsOf(refRuns(ref.slice(numbered[0].length)), { size: 22 })] : runsOf(refRuns(ref), { size: 22 }),
      { indent: { left: 567, hanging: 567 }, spacing: { after: 100, line: 280 } },
    ));
  }

  const doc = new Document({
    creator: "VetroAI",
    title: parts.title,
    styles: { default: { document: { run: { font: FONT, size: 24 } } } },
    sections: [{
      properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }) },
      children,
    }],
  });
  return Packer.toBlob(doc);
}

/** The Word file, always in the paper's own layout (formulas as text). */
export async function exportPaperDocx(paper) {
  saveBlob(await paperDocxBlob(paper), safeFileName(paperParts(paper.markdown).title, "docx"));
}

export function exportPaperLatex(paper) {
  saveBlob(new Blob([paperLatex(paper)], { type: "application/x-tex;charset=utf-8" }), safeFileName(paperParts(paper.markdown).title, "tex"));
}

export function exportPaperBibtex(paper) {
  saveBlob(new Blob([paperBibtex(paper.references)], { type: "application/x-bibtex;charset=utf-8" }), safeFileName(paperParts(paper.markdown).title, "bib"));
}

export function exportPaperMarkdown(paper) {
  saveBlob(new Blob([paper.markdown], { type: "text/markdown;charset=utf-8" }), safeFileName(paperParts(paper.markdown).title, "md"));
}
