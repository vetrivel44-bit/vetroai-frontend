const IMAGE_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

const timestamp = () => new Date().toISOString().replace(/[:.]/g, "-");

export const safeImageName = (prompt, format = "png") => {
  const slug = String(prompt || "image").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "image";
  return `vetroai-${slug}-${timestamp()}.${format === "jpeg" ? "jpg" : format}`;
};

export const downloadBlob = (blob, filename) => {
  if (!(blob instanceof Blob)) throw new Error("Nothing to download.");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
};

export const dataUrlToBlob = async (src) => {
  const response = await fetch(src);
  if (!response.ok) throw new Error("Could not prepare this file for download.");
  return response.blob();
};

const convertedImage = async (blob, format) => {
  const type = IMAGE_TYPES[format] || IMAGE_TYPES.png;
  if (blob.type === type) return blob;
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    throw new Error(`This browser cannot convert the image to ${format.toUpperCase()}.`);
  }
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare this image for download.");
  if (type === "image/jpeg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const output = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not convert this image.")), type, 0.92));
  return output;
};

export const downloadImage = async (src, filename = "vetroai-image.png", format = "png") => {
  const kind = IMAGE_TYPES[format] ? format : "png";
  const blob = await convertedImage(await dataUrlToBlob(src), kind);
  const base = String(filename).replace(/\.[a-z0-9]+$/i, "");
  downloadBlob(blob, `${base}.${kind === "jpeg" ? "jpg" : kind}`);
};

export const shareImage = async (src, filename = "vetroai-image.png") => {
  const blob = await dataUrlToBlob(src);
  const file = new File([blob], filename, { type: blob.type || "image/png" });
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    await navigator.share({ files: [file], title: "VetroAI image" });
    return true;
  }
  return false;
};
