// Structural formulas laid out from SMILES (smiles-drawer) as one SVG:
// used by the chat's MoleculeBlock and by documents (lib/reportPdf.js).
import { FONT, INK, esc, r2 } from "./svg.js";

const NS = "http://www.w3.org/2000/svg";

export async function drawMolecules(spec) {
  const { default: SmilesDrawer } = await import("smiles-drawer");
  // compactDrawing off: by default a small molecule (ethanoic acid) was
  // collapsed into one text label, "COOHCH3", with no bonds drawn at all.
  const drawer = new SmilesDrawer.SvgDrawer({ width: 260, height: 220, bondThickness: 1.4, fontSizeLarge: 7, fontSizeSmall: 5, padding: 12, compactDrawing: false });
  const cells = [];
  for (const item of spec.list) {
    if (item.arrow) { cells.push({ arrow: true, w: 70 }); continue; }
    const tree = await new Promise((resolve, reject) => SmilesDrawer.parse(item.smiles.trim(), resolve, reject));
    const host = document.createElementNS(NS, "svg");
    // Drawn off-screen: smiles-drawer measures text as it lays out.
    host.setAttribute("style", "position:absolute;left:-9999px;top:0;width:260px;height:220px");
    document.body.appendChild(host);
    try {
      drawer.draw(tree, host, "light");
      const inner = host.innerHTML;
      const vb = (host.getAttribute("viewBox") || "0 0 260 220").split(/[\s,]+/).map(Number);
      cells.push({ inner, vb, name: item.name, w: 260 });
    } finally {
      host.remove();
    }
  }
  const gap = 16;
  const width = cells.reduce((s, c) => s + c.w, 0) + gap * (cells.length + 1);
  const named = spec.list.some((m) => m.name);
  const top = spec.title ? 34 : 8;
  const height = top + 220 + (named ? 30 : 8);
  let x = gap;
  const parts = [];
  for (const c of cells) {
    if (c.arrow) {
      const y = top + 110;
      parts.push(`<path d="M${x + 8} ${y}H${x + c.w - 10}" stroke="${INK}" stroke-width="2"/><path d="M${x + c.w - 8} ${y}l-10 -5v10z" fill="${INK}"/>`);
    } else {
      parts.push(`<svg x="${r2(x)}" y="${top}" width="${c.w}" height="220" viewBox="${c.vb.join(" ")}" preserveAspectRatio="xMidYMid meet">${c.inner}</svg>`);
      if (c.name) parts.push(`<text x="${r2(x + c.w / 2)}" y="${top + 240}" font-size="14" font-weight="600" text-anchor="middle" fill="${INK}">${esc(c.name)}</text>`);
    }
    x += c.w + gap;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r2(width)} ${height}" font-family="${FONT}" role="img"><title>${esc(spec.title || spec.list.map((m) => m.name).filter(Boolean).join(", ") || "Structure")}</title><rect width="${r2(width)}" height="${height}" fill="#fff"/>${spec.title ? `<text x="${r2(width / 2)}" y="23" font-size="16" font-weight="700" text-anchor="middle" fill="${INK}">${esc(spec.title)}</text>` : ""}${parts.join("")}</svg>`;
  return { svg, width, height, title: spec.title || spec.list.map((m) => m.name).filter(Boolean).join(" → ") || "Structure", note: "Laid out from SMILES" };
}
