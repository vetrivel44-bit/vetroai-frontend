// A scanned PDF has no text layer: each page is a picture. This pulls those
// pictures out (PDF.js already decodes them) and turns them into PNG pages a
// vision model can read. Nothing here asks the user to paste the document.

const zlib = require("zlib");

const MAX_PAGES = 20;
const MAX_SIDE = 1400;
const TIMEOUT_MS = 20000;

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").catch((err) => {
      pdfjsPromise = null;
      throw err;
    });
  }
  return pdfjsPromise;
}

// Same test the web app uses: a caption or a run of page numbers is not the
// document. `bytes` is the PDF's size; a multi-megabyte file with a few dozen
// characters is a scan.
function textIsUseful(text, { pages = 1, bytes = 0 } = {}) {
  const body = String(text || "")
    .replace(/\[Page \d+\]/g, "")
    .replace(/^\s*(?:page\s*)?\d+\s*(?:of\s*\d+)?\s*$/gim, "");
  const chars = body.replace(/\s+/g, "").length;
  const count = Math.max(1, Number(pages) || 1);
  if (chars < 40) return false;
  if (bytes >= 500 * 1024 && chars < 180) return false;
  if (count >= 4 && chars < count * 25) return false;
  return true;
}

function withTimeout(promise, ms, onTimeout) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => { onTimeout?.(); reject(new Error("PDF page reading timed out")); }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

// PDF.js image kinds: 1 = 1-bit gray, 2 = 24-bit RGB, 3 = 32-bit RGBA.
// The byte length is trusted first: a decoded JPEG is sometimes tagged RGB
// while its buffer is only gray.
function toRgba(img) {
  const width = img?.width | 0;
  const height = img?.height | 0;
  const src = img?.data;
  if (!width || !height || !src?.length) return null;
  const pixels = width * height;
  const rgba = new Uint8ClampedArray(pixels * 4);
  if (src.length === pixels * 4) {
    rgba.set(src.subarray(0, pixels * 4));
  } else if (src.length === pixels * 3) {
    for (let i = 0, j = 0; i < pixels; i += 1, j += 3) {
      const o = i * 4;
      rgba[o] = src[j]; rgba[o + 1] = src[j + 1]; rgba[o + 2] = src[j + 2]; rgba[o + 3] = 255;
    }
  } else if (src.length === pixels) {
    for (let i = 0; i < pixels; i += 1) {
      const o = i * 4;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = src[i]; rgba[o + 3] = 255;
    }
  } else if (img.kind === 1) {
    const rowBytes = Math.ceil(width / 8);
    if (src.length < rowBytes * height) return null;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const bit = (src[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
        const v = bit ? 255 : 0;
        const o = (y * width + x) * 4;
        rgba[o] = rgba[o + 1] = rgba[o + 2] = v; rgba[o + 3] = 255;
      }
    }
  } else {
    return null;
  }
  return { rgba, width, height };
}

// Box-filter shrink so a phone scan (often ~3000px) stays readable and under
// the vision model's per-image limit.
function downscale(rgba, width, height, maxSide) {
  const long = Math.max(width, height);
  if (long <= maxSide) return { rgba, width, height };
  const w = Math.max(1, Math.round(width * maxSide / long));
  const h = Math.max(1, Math.round(height * maxSide / long));
  const out = new Uint8ClampedArray(w * h * 4);
  const x0 = new Uint32Array(w + 1);
  const y0 = new Uint32Array(h + 1);
  for (let x = 0; x <= w; x += 1) x0[x] = Math.min(width, Math.floor((x * width) / w));
  for (let y = 0; y <= h; y += 1) y0[y] = Math.min(height, Math.floor((y * height) / h));
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0; let g = 0; let b = 0; let a = 0; let n = 0;
      for (let sy = y0[y]; sy < y0[y + 1]; sy += 1) {
        for (let sx = x0[x]; sx < x0[x + 1]; sx += 1) {
          const i = (sy * width + sx) * 4;
          r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; a += rgba[i + 3]; n += 1;
        }
      }
      const d = (y * w + x) * 4;
      const div = n || 1;
      out[d] = r / div; out[d + 1] = g / div; out[d + 2] = b / div; out[d + 3] = a / div;
    }
  }
  return { rgba: out, width: w, height: h };
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(rgba, width, height) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 4);
    raw[row] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, row + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function imageToPng(img, maxSide) {
  const pixels = toRgba(img);
  if (!pixels) return null;
  const sized = downscale(pixels.rgba, pixels.width, pixels.height, maxSide);
  return encodePng(sized.rgba, sized.width, sized.height);
}

async function imageByName(page, name) {
  if (!name) return null;
  if (typeof name === "object") return name.data ? name : null;
  try { return await page.objs.get(name); } catch { /* stored with the document */ }
  try { return await page.commonObjs.get(name); } catch { return null; }
}

// The pictures actually painted on one page, largest first. A logo beside a
// full-page scan is left out; a page that is only a logo keeps that logo.
async function imagesOnPage(page, pdfjs) {
  const ops = await page.getOperatorList();
  const paint = new Set([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject]);
  const seen = new Set();
  const found = [];
  for (let i = 0; i < ops.fnArray.length; i += 1) {
    if (!paint.has(ops.fnArray[i])) continue;
    const arg = ops.argsArray[i]?.[0];
    const key = typeof arg === "string" ? arg : `inline-${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const img = await imageByName(page, arg);
    if (img?.width > 1 && img?.height > 1 && img.data?.length) found.push(img);
  }
  found.sort((a, b) => (b.width * b.height) - (a.width * a.height));
  if (!found.length) return [];
  const biggest = found[0].width * found[0].height;
  const kept = found.filter((img) => img.width * img.height >= biggest * 0.25).slice(0, 2);
  return kept.length ? kept : [found[0]];
}

/**
 * PNG pages of a scanned PDF, in reading order.
 * @returns {Promise<Array<{ buffer: Buffer, mimetype: string, originalname: string, page: number }>>}
 */
async function extractPdfImages(buffer, { maxPages = MAX_PAGES, maxSide = MAX_SIDE, timeoutMs = TIMEOUT_MS, name = "scan" } = {}) {
  if (!buffer?.length) return [];
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const base = String(name || "scan").replace(/\.pdf$/i, "").replace(/[^\w.-]+/g, " ").trim().slice(0, 40) || "scan";
  const read = async () => {
    const doc = await task.promise;
    try {
      const shots = [];
      const total = Math.min(doc.numPages || 0, maxPages);
      const cap = 10;
      const wanted = [];
      if (total <= cap) {
        for (let i = 1; i <= total; i += 1) wanted.push(i);
      } else {
        // More pages than can be attached. Keep the start and the end:
        // the decision of an order is usually the last page.
        const tail = 4;
        const head = cap - tail;
        for (let i = 1; i <= head; i += 1) wanted.push(i);
        for (let i = total - tail + 1; i <= total; i += 1) if (!wanted.includes(i)) wanted.push(i);
      }
      for (const i of wanted) {
        if (shots.length >= cap) break;
        const page = await doc.getPage(i);
        const images = await imagesOnPage(page, pdfjs);
        page.cleanup?.();
        images.forEach((img, nth) => {
          if (shots.length >= 10) return;
          const png = imageToPng(img, maxSide);
          if (!png) return;
          const suffix = images.length > 1 ? `-${nth + 1}` : "";
          shots.push({
            buffer: png,
            mimetype: "image/png",
            originalname: `${base}-page-${i}${suffix}.png`,
            page: i,
          });
        });
      }
      return shots;
    } finally {
      await doc.destroy().catch(() => {});
    }
  };
  return withTimeout(read(), timeoutMs, () => { task.destroy().catch(() => {}); });
}

module.exports = { extractPdfImages, textIsUseful, toRgba, encodePng, imageToPng };
