const { startTimeout } = require("../utils/withTimeout");
const { config } = require("../config/env");
const logger = require("../utils/logger");
const ApiError = require("../utils/apiError");

// Amazon Bedrock through its OpenAI-compatible Chat Completions endpoint
// (bedrock-mantle), with a Bedrock API key sent as a Bearer token, so the
// request and the streamed chunks have the same shape as AI Router's and
// AIOrchestrator needs nothing special. Picked by name in the model picker
// ("AWS Bedrock"); never used on Auto, which answers only from AI Router.
//
// Backend environment variables (Render):
//   BEDROCK_API_KEY   the Bedrock API key (AWS console → Amazon Bedrock → API keys)
//   BEDROCK_BASE_URL  default https://bedrock-mantle.us-east-1.api.aws/v1
//                     (a model whose card says /openai/v1 needs that path)
//   BEDROCK_MODEL     default openai.gpt-oss-120b (any Bedrock model id the
//                     endpoint serves, enabled for the key's account and region)
const DEFAULT_BASE_URL = "https://bedrock-mantle.us-east-1.api.aws/v1";
const DEFAULT_MODEL = "openai.gpt-oss-120b";
// Only the wait for the reply to start is timed (CLAUDE.md): 90 s.
const START_TIMEOUT_MS = 90000;

const baseUrl = () => String(config.bedrockBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
const model = () => config.bedrockModel || DEFAULT_MODEL;
const endpoint = () => `${baseUrl()}/chat/completions`;

async function generateStream(messages, options = {}) {
  if (!config.bedrockApiKey) throw new ApiError(500, "AWS Bedrock isn't connected yet — add BEDROCK_API_KEY.");
  const { temperature, maxTokens, signal } = options;
  const start = startTimeout(START_TIMEOUT_MS, "AWS Bedrock did not start replying in time");
  try {
    const res = await fetch(endpoint(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.bedrockApiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        model: model(),
        // Text only: rebuilt so the app's own `images` key never goes upstream.
        messages: messages.map((m) => ({ role: m.role, content: String(m.content ?? "") })),
        temperature: temperature ?? 0.7,
        max_tokens: maxTokens ?? 8192,
        stream: true,
      }),
      signal: signal ? AbortSignal.any([start.signal, signal]) : start.signal,
    });
    start.started();
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 400);
      if (res.status === 401 || res.status === 403) logger.warn("bedrockAdapter.keyRejected", { status: res.status, url: endpoint() });
      throw new ApiError(res.status, `AWS Bedrock service error: ${res.status} ${detail}`);
    }
    return res.body;
  } catch (err) {
    start.started();
    logger.error("bedrockAdapter.generateStream", { error: err.message, model: model() });
    throw err;
  }
}

// Short, non-streamed requests (a health check from the settings).
async function complete(messages, { temperature = 0.4, maxTokens = 200 } = {}) {
  if (!config.bedrockApiKey) throw new ApiError(500, "AWS Bedrock isn't connected yet — add BEDROCK_API_KEY.");
  const res = await fetch(endpoint(), {
    method: "POST",
    headers: { Authorization: `Bearer ${config.bedrockApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: model(), messages, temperature, max_tokens: maxTokens }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new ApiError(res.status, `AWS Bedrock service error: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

module.exports = { generateStream, complete, endpoint, model, DEFAULT_BASE_URL, DEFAULT_MODEL };
