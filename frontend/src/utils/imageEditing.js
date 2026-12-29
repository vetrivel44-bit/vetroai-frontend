const EDIT_RE = /\b(add|remove|replace|change|edit|modify|put|place|insert|erase|delete|move|recolor|retouch|extend|expand|background|next to|beside|behind|in front of|wearing|hair|clothes|outfit)\b/i;
const QUESTION_RE = /^(what|why|who|where|when|how|is|are|does|explain|describe|tell me)\b/i;

export const isImageEditRequest = (text = "") => {
  const value = String(text).trim();
  if (!value || value.length > 500 || QUESTION_RE.test(value)) return false;
  return EDIT_RE.test(value);
};

export const isImageFollowUpEdit = (text = "") => {
  const value = String(text).trim();
  if (!value || value.length > 400 || QUESTION_RE.test(value)) return false;
  const followUp = /^(now|make|turn|change|add|remove|replace|put|give|use|try|can you|could you|please|instead)\b|\b(make it|make the|make him|make her|make them|turn it|instead|more|less|brighter|darker|bigger|smaller|colou?r|style|version|background|in (?:the )?style of|as a|like a)\b/i;
  return followUp.test(value) || EDIT_RE.test(value);
};

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error("Could not read the attached image."));
  reader.readAsDataURL(file);
});

const imageUrl = (value) => {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return null;
  if (value.src) return imageUrl(value.src);
  if (value.url) return imageUrl(value.url);
  if (value.image) return imageUrl(value.image);
  if (value.b64_json) return `data:image/png;base64,${value.b64_json}`;
  return null;
};

const responseImage = (response) => {
  if (typeof response === "string") return response;
  if (!response || typeof response !== "object") return null;
  const direct = imageUrl(response) || imageUrl(response.image) || imageUrl(response.url) || imageUrl(response.data?.image) || imageUrl(response.data?.url) || imageUrl(response.result?.image) || imageUrl(response.result?.url);
  if (direct) return direct;
  for (const collection of [response.images, response.data?.images, response.result?.images]) {
    const first = Array.isArray(collection) ? collection[0] : collection;
    const url = imageUrl(first);
    if (url) return url;
  }
  return null;
};

export const buildImageEditPrompt = (prompt = "") => {
  const request = String(prompt || "").trim() || "Edit the supplied image.";
  return `Edit the supplied image instead of recreating it. Preserve the original person's identity, facial geometry, eyes, nose, lips, jawline, skin tone, hair, expression, age, body proportions, pose, clothing, camera angle, lighting, background and every untouched detail. Do not beautify, restyle, regenerate, face-swap, or alter the original person unless the user explicitly requests that exact change. Modify only the requested region, object or background. Requested edit: ${request}`;
};

export const editImageWithReference = async (prompt, inputFiles, { puter, fallback } = {}) => {
  const images = (inputFiles || []).filter((file) => file?.type?.startsWith("image/"));
  if (!images.length) throw new Error("Attach an image to edit.");
  const dataUrls = await Promise.all(images.map(fileToDataUrl));
  const editPrompt = buildImageEditPrompt(prompt);
  if (typeof window !== "undefined") await window.whenPuter?.();
  const browserPuter = puter || (typeof window !== "undefined" ? window.puter : null);
  if (browserPuter?.ai?.txt2img) {
    const response = await browserPuter.ai.txt2img(editPrompt, {
      model: "gpt-image-2",
      input_images: dataUrls,
      input_image_mime_type: images[0].type,
      quality: "auto",
    });
    const image = responseImage(response);
    if (!image) throw new Error("The image editor returned no image.");
    return image;
  }
  const fallbackEdit = fallback || (await import("../lib/imageGen.js")).editImage;
  return fallbackEdit(editPrompt, dataUrls);
};

export const editImageWithGemini = editImageWithReference;
