// Photos are made smaller before they are sent: a phone photo is 3–6 MB, and
// ten of them came to 30–60 MB, more than the image-reading model takes (it
// refuses one image over ~5 MB), so the reply failed with nothing shown.
// The model reads pictures at about 1,600 px on the longest side anyway, so
// this keeps every word on a textbook page readable.

export const MAX_SIDE = 2000;
const QUALITY = 0.86;
// Small enough already: sent as it is.
const SMALL_BYTES = 900 * 1024;

// The size to draw at: the longest side at most `max`, never larger.
export function fitWithin(width, height, max = MAX_SIDE) {
  const longest = Math.max(width, height);
  if (!(longest > max)) return { width, height };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function shrinkImage(file) {
  if (!(file instanceof Blob) || !/^image\//.test(file.type || "") || /gif|svg/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    if (file.size <= SMALL_BYTES && width === bitmap.width) { bitmap.close?.(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height); // a transparent PNG gets a white page, not black
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;
    const name = (file.name || "photo").replace(/\.[^.]+$/, "") + ".jpg";
    const out = new File([blob], name, { type: "image/jpeg" });
    if (file.source) out.source = file.source; // a scanned PDF's page keeps its PDF
    if (file.sourcePages) out.sourcePages = file.sourcePages;
    return out;
  } catch {
    return file; // a format this browser can't open (HEIC on some phones): sent as it is
  }
}
