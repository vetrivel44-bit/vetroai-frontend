const { startTimeout } = require("../utils/withTimeout");
const { config } = require("../config/env");
const logger = require("../utils/logger");
const ApiError = require("../utils/apiError");

// Mistral's chat API speaks the OpenAI shape (same request and SSE chunks as
// the other REST adapters), so AIOrchestrator needs no special-casing here.
// It runs on Mistral's own servers, which is why it is the last resort: it
// still answers when AI Router, Groq or Gemini are down or out of credits.
const MISTRAL_ENDPOINT = "https://api.mistral.ai/v1/chat/completions";
// Mistral Small: cheap, and it reads images, so one model covers both.
const MODEL = "mistral-small-latest";

const imagesOf = (m) => (Array.isArray(m?.images) ? m.images.filter((img) => img?.data && img?.mimeType) : []);

// Mistral reads at most 8 pictures in one request; more and it refuses the
// whole request.
const MAX_IMAGES = 8;

// Pictures (`images: [{mimeType, data}]`, see chatController) become
// Mistral's content parts; its image_url is the data URL itself.
function toContent(message) {
  const images = imagesOf(message).slice(0, MAX_IMAGES);
  if (!images.length) return message.content;
  const parts = [];
  if (message.content) parts.push({ type: "text", text: String(message.content) });
  for (const img of images) parts.push({ type: "image_url", image_url: `data:${img.mimeType};base64,${img.data}` });
  return parts;
}

function model() {
  return config.mistralModel || MODEL;
}

async function generateStream(messages, options = {}) {
  // No key of its own: the same Mistral Small through AI Router's key.
  if (!config.mistralApiKey && config.airouterApiKey) {
    const airouter = require("./airouterAdapter");
    return airouter.generateStream(messages, {
      temperature: options.temperature,
      maxTokens: options.maxTokens ?? 4096,
      signal: options.signal,
      airouterModel: config.airouterMistralModel || "mistral/mistral-small",
      keepModel: true,
    });
  }
  if (!config.mistralApiKey) {
    throw new ApiError(500, "Mistral API key not configured.");
  }

  const { temperature, maxTokens } = options;
  const hasImages = messages.some((m) => imagesOf(m).length);

  const body = {
    model: model(),
    // Rebuilt rather than spread, so the custom `images` key never reaches Mistral.
    messages: messages.map((m) => ({ role: m.role, content: toContent(m) })),
    temperature: temperature ?? 0.7,
    max_tokens: maxTokens ?? 4096,
    stream: true,
  };

  // Only the wait for the reply to start is limited (vision 150s, text 90s);
  // the stream itself may run as long as the answer needs.
  const start = startTimeout(hasImages ? 150000 : 90000, "Mistral did not start replying in time");
  try {
    const res = await fetch(MISTRAL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.mistralApiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(body),
      signal: start.signal,
    });
    start.started();

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Mistral service error: ${res.status} ${detail}`);
    }

    return res.body;
  } catch (err) {
    start.started();
    logger.error("mistralAdapter.generateStream", { error: err.message, hasImages });
    throw err;
  }
}

module.exports = {
  generateStream,
  toContent,
  MODEL,
  MISTRAL_ENDPOINT,
};
