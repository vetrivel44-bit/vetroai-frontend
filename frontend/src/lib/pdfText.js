// A PDF page's text with its lines kept: a question paper read as one long
// line lost where each question, sub-part and mark ended.
export function pageText(content) {
  let out = "";
  let lastY = null;
  for (const item of content?.items || []) {
    const y = Array.isArray(item.transform) ? item.transform[5] : null;
    const str = item.str || "";
    if (out && !out.endsWith("\n")) {
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) out += "\n";
      else if (str && !out.endsWith(" ") && !str.startsWith(" ")) out += " ";
    }
    out += str;
    // pdf.js ends a line with an empty item that also says "end of line".
    if (item.hasEOL && out && !out.endsWith("\n")) out += "\n";
    if (y !== null && str) lastY = y;
  }
  return out.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
