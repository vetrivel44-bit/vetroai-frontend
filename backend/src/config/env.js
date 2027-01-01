function getEnv(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === "") {
    if (fallback !== undefined) return fallback;
    return ""; // return empty instead of crashing
  }
  return value;
}

// No-op validateEnv — validation is now handled gracefully in server.js
function validateEnv() {}

module.exports = {
  validateEnv,
  config: {
    nodeEnv:             getEnv("NODE_ENV",              "development"),
    port:                Number(getEnv("PORT",           "3000")),
    mongoUri:            getEnv("MONGO_URI",             ""),
    frontendUrl:         getEnv("FRONTEND_URL",          "http://localhost:5174"),
    jwtSecret:           getEnv("JWT_SECRET",            "vetroai_dev_secret_fallback_2024"),
    jwtRefreshSecret:    getEnv("JWT_REFRESH_SECRET",    "vetroai_dev_refresh_fallback_2024"),
    jwtAccessExpiresIn:  getEnv("JWT_ACCESS_EXPIRES_IN", "15m"),
    jwtRefreshExpiresIn: getEnv("JWT_REFRESH_EXPIRES_IN","7d"),
    bcryptSaltRounds:    Number(getEnv("BCRYPT_SALT_ROUNDS", "12")),
    corsOrigin:          getEnv("CORS_ORIGIN",           "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174"),
    groqApiKey:          getEnv("GROQ_API_KEY",          ""),
    // Groq retired llama-3.3-70b (Aug 2026); gpt-oss-120b is its replacement.
    groqModel:           getEnv("GROQ_MODEL",            "openai/gpt-oss-120b"),
    groqTemperature:     Number(getEnv("GROQ_TEMPERATURE", "0.7")),
    groqMaxTokens:       Number(getEnv("GROQ_MAX_TOKENS",  "16384")),
    // Chat titles and related questions run on a different Groq model from
    // chat, so they don't spend the chat model's per-minute token allowance
    // (each Groq model has its own). Qwen 3.8 with reasoning off: fast, and
    // strong enough that suggestions read the answer instead of a template.
    groqFollowUpModel:   getEnv("GROQ_FOLLOWUP_MODEL",  "qwen/qwen3.8-27b"),
    groqTitleModel:      getEnv("GROQ_TITLE_MODEL",     "qwen/qwen3.8-27b"),
    // Groq's image-reading model: the last vision provider, after Mistral.
    groqVisionModel:     getEnv("GROQ_VISION_MODEL",    "qwen/qwen3.8-27b"),
    // A course on Groq alternates its chapters between these, two at once:
    // each model has its own per-minute limit, so two write twice as fast.
    groqCourseModels:    getEnv("GROQ_COURSE_MODELS",   "openai/gpt-oss-120b,qwen/qwen3.8-27b").split(",").map((m) => m.trim()).filter(Boolean),
    chatgptApiKey:       getEnv("CHATGPT_API_KEY",       ""),
    fableRapidApiKey:    getEnv("FABLE_RAPIDAPI_KEY",    getEnv("CHATGPT_API_KEY", "")),
    fableApiHost:        getEnv("FABLE_API_HOST",        "claude-fable-5-api.p.rapidapi.com"),
    fableApiUrl:         getEnv("FABLE_API_URL",         "https://claude-fable-5-api.p.rapidapi.com/n9zkopuh8fn4eqyi5xy5bqr3tt66mkt3"),
    geminiApiKey:        getEnv("GEMINI_API_KEY",        ""),
    geminiModel:         getEnv("GEMINI_MODEL",          "gemini-3.6-flash"),
    // Sarvam AI — Indian-language model (sarvam-105b).
    sarvamApiKey:        getEnv("SARVAM_API_KEY",        ""),
    sarvamModel:         getEnv("SARVAM_MODEL",          "sarvam-105b"),
    // The same key reads aloud (Bulbul, the Premium voices) and types out
    // Indian-language dictation (Saaras).
    sarvamSttModel:      getEnv("SARVAM_STT_MODEL",      "saaras:v3"),
    // Voice Mode and Read aloud use Sarvam's HTTP-streaming Bulbul endpoint.
    // v4-flash is the expressive, low-latency model; the persona is selected
    // per language unless SARVAM_TTS_VOICE overrides it.
    sarvamTtsModel:      getEnv("SARVAM_TTS_MODEL",      "bulbul:v4-flash"),
    sarvamTtsVoice:      getEnv("SARVAM_TTS_VOICE",      ""),
    sarvamTtsFormat:     getEnv("SARVAM_TTS_FORMAT",     "mp3"),
    sarvamTtsStartTimeoutMs: Number(getEnv("SARVAM_TTS_START_TIMEOUT_MS", "15000")),
    // Mistral — universal last-resort fallback (see ProviderManager fallbacks),
    // on its own servers. Mistral Small reads text and images, so one model
    // covers both; about $0.10–0.15 in / $0.30–0.60 out per million tokens.
    mistralApiKey:       getEnv("MISTRAL_API_KEY",       ""),
    // Amazon Bedrock (providers/bedrockAdapter.js), picked as "AWS Bedrock".
    bedrockApiKey:       getEnv("BEDROCK_API_KEY",       ""),
    bedrockBaseUrl:      getEnv("BEDROCK_BASE_URL",      ""),
    bedrockModel:        getEnv("BEDROCK_MODEL",         ""),
    mistralModel:        getEnv("MISTRAL_MODEL",         "mistral-small-latest"),
    // Without MISTRAL_API_KEY, Mistral Small is reached through AI Router on
    // its key (if AI Router names it differently, the closest id in its model
    // list is used).
    airouterMistralModel: getEnv("AIROUTER_MISTRAL_MODEL", "mistral/mistral-small"),
    // Agnes AI — video generation only (videoController); no longer a chat model.
    agnesApiKey:         getEnv("AGNES_API_KEY",         ""),
    // AI Router (airouter.in) — OpenAI-compatible. VetroAI uses DeepSeek V4.1 Flash, Ling 3.0 Flash, Grok 4.20 Non-Reasoning and Qwen 3.7 Flash (shown as "VetroAI") there.
    airouterApiKey:      getEnv("AIROUTER_API_KEY",      ""),
    airouterBaseUrl:     getEnv("AIROUTER_BASE_URL",     "https://api.airouter.in/v1"),
    airouterModel:       getEnv("AIROUTER_MODEL",        "deepseek/deepseek-v4.1-flash"),
    airouterLingModel:   getEnv("AIROUTER_LING_MODEL",   "inclusionai/ling-3.0-flash"),
    airouterGrokModel:   getEnv("AIROUTER_GROK_MODEL",   "spacexai/grok-4.20-non-reasoning"),
    airouterHaikuModel:  getEnv("AIROUTER_HAIKU_MODEL",  "anthropic/claude-haiku-5.5"),
    airouterSonnetModel: getEnv("AIROUTER_SONNET_MODEL", "anthropic/claude-sonnet-5.6"),
    // Reads an attached document on Auto (a scan, a PDF, a follow-up about it).
    // Gemini 2.5 Flash Lite sees the pages and states the decision, at about
    // $0.10 in / $0.40 out per million tokens. Sonnet 5.6 was the same job at $2 / $10.
    airouterDocModel:    getEnv("AIROUTER_DOC_MODEL",    "google/gemini-2.5-flash-lite"),
    airouterQwenModel:   getEnv("AIROUTER_QWEN_MODEL",   "alibaba/qwen3.7-flash"),
    // Auto answers only from AI Router, fastest model that still finishes the
    // job first (Gemini 2.5 Flash Lite), then Haiku, then Nano. GPT-OSS 20B
    // and GLM-4.7 thought for a long time and often stopped without the answer.
    // A server that still lists those first is moved onto the fast model in
    // AIOrchestrator. Pictures stay on a model that can see them.
    airouterAutoModels:  getEnv("AIROUTER_AUTO_MODELS",  "google/gemini-2.5-flash-lite,anthropic/claude-haiku-5.5,openai/gpt-4.1-nano")
      .split(",").map((m) => m.trim()).filter(Boolean),
    // Reads pictures when a turn carrying images comes to AI Router (second
    // after Gemini): Claude Haiku 5.5, about $0.10 in / $0.50 out per million.
    airouterVisionModel: getEnv("AIROUTER_VISION_MODEL", "anthropic/claude-haiku-5.5"),
    // Reads the picture when the one above is rate limited or down. Without it
    // every step of a computer task failed for minutes at a time.
    airouterVisionFallback: getEnv("AIROUTER_VISION_FALLBACK", "google/gemini-3.5-flash-lite,anthropic/claude-sonnet-5.6"),
    // The plain steps of a Computer task in VetroAI's own browser. With the short
    // rules Haiku is as quick as Gemini 3.5 Flash Lite (1.8 s) at a third of its
    // price; Gemini 2.5 Flash Lite left the insurance ticked.
    airouterStepModel: getEnv("AIROUTER_STEP_MODEL", "anthropic/claude-haiku-5.5"),
    // The only image generator: Gemini 3.1 Flash Lite Image (Nano Banana 2 Lite).
    airouterImageModel:  getEnv("AIROUTER_IMAGE_MODEL",  "google/gemini-3.1-flash-lite-image"),
    // Audio overview (services/audioOverview.js): the model that writes the
    // two hosts' talk. Its voices are chosen per language in that file.
    audioOverviewModel:  getEnv("AUDIO_OVERVIEW_MODEL",  "google/gemini-2.5-flash-lite"),
    // Watches a YouTube video (services/videoReader.js) when its words can't be
    // had for free: about $0.025 for a 13 minute video.
    videoModel:          getEnv("AIROUTER_VIDEO_MODEL",  "google/gemini-3.1-flash-lite"),
    // VetroAI's voice (voice mode, Read aloud): Grok's, on the same key. The
    // owner chose it by ear (Dec 2026): about a second faster than tts-1, at
    // the same price, and natural in Tamil, Hindi and the other Indian
    // languages, where tts-1 can't be understood. A name of its own: servers
    // set up earlier still have AIROUTER_TTS_MODEL on tts-1.
    airouterTtsModel:    getEnv("AIROUTER_SPEECH_MODEL", "spacexai/grok-tts"),
    // What a model can make: Grok only mp3 and wav (airouterTtsService.js).
    airouterTtsFormat:   getEnv("AIROUTER_TTS_FORMAT",   "opus"),
    // Voice mode's first choice for writing down what was said, then
    // DICTATION_GPT_MODEL, also on AI Router. Better than it on Malayalam and
    // on Tamil and Hindi with English words mixed in.
    voiceSttModel:       getEnv("VOICE_STT_MODEL",       "spacexai/grok-stt"),
    // Hears which quick reaction fits (services/voiceReaction.js). "" turns it off.
    airouterReactionModel: getEnv("AIROUTER_REACTION_MODEL", "google/gemini-3.5-flash-lite"),
    // Voice Mode's replies: a fast model that doesn't think first. Gemini 3.5
    // Flash Lite starts in ~1.0s, like 2.5, and keeps to everyday speech in
    // each language's own script, which 2.5 often didn't.
    airouterVoiceModel:  getEnv("AIROUTER_VOICE_MODEL",  "google/gemini-3.5-flash-lite"),
    airouterTtsVoice:    getEnv("AIROUTER_SPEECH_VOICE", "eve"),
    airouterTtsStartTimeoutMs: Number(getEnv("AIROUTER_TTS_START_TIMEOUT_MS", "45000")),
    airouterStartTimeoutMs: Number(getEnv("AIROUTER_START_TIMEOUT_MS", "90000")),
    airouterIdleTimeoutMs:  Number(getEnv("AIROUTER_IDLE_TIMEOUT_MS",  "90000")),
    airouterTemperature: Number(getEnv("AIROUTER_TEMPERATURE", "0.7")),
    airouterMaxTokens:   Number(getEnv("AIROUTER_MAX_TOKENS",  "8192")),
    // Streamed chain-of-thought panel. Set to "false" to turn the feature off globally.
    thinkingEnabled:     getEnv("THINKING_ENABLED", "true") !== "false",
    // The council (services/councilService.js): hard questions are answered
    // by a few other models first. "off" turns it off; LLM_COUNCIL_MEMBERS
    // ("groq,gemini,mistral") picks who sits on it.
    councilEnabled:      getEnv("LLM_COUNCIL", "on") !== "off",
    // The agent team (services/agentTeam.js): a request with several parts is
    // split between agents that work at the same time. AGENT_TEAM=off turns
    // it off.
    agentTeamEnabled:    getEnv("AGENT_TEAM", "on") !== "off",
    // Auto mode sends easy messages (small talk, short simple questions) to
    // the cheapest healthy model and skips the routing decider for them
    // (queryComplexity.js). CHEAP_ROUTING=off routes every message as before.
    cheapRouting:        getEnv("CHEAP_ROUTING", "on") !== "off",
    councilMembers:      getEnv("LLM_COUNCIL_MEMBERS", ""),
    // Reuse the answer to a timeless first question asked before with the
    // same meaning (responseCache.js). RESPONSE_CACHE=off turns it off.
    responseCache:          getEnv("RESPONSE_CACHE", "on") !== "off",
    responseCacheTtlHours:  Number(getEnv("RESPONSE_CACHE_TTL_HOURS", "72")),
    // Chess Arena — dedicated keys/models, isolated from the chat providers above.
    chessGroqApiKey:       getEnv("CHESS_GROQ_API_KEY",       ""),
    chessGroqModel:        getEnv("CHESS_GROQ_MODEL",         "llama-3.3-70b-versatile"),
    chessGeminiApiKey:     getEnv("CHESS_GEMINI_API_KEY",     ""),
    chessGeminiModel:      getEnv("CHESS_GEMINI_MODEL",       "gemini-3.6-flash"),
    chessOpenRouterApiKey: getEnv("CHESS_OPENROUTER_API_KEY", ""),
    chessOpenRouterModel:  getEnv("CHESS_OPENROUTER_MODEL",   "openai/gpt-4o-mini"),
    googleMapsApiKey:    getEnv("GOOGLE_MAPS_API_KEY", ""),
    // Call Assistant (docs/vetroai-call-assistant.md). Speech-to-text and
    // translation share the Groq key; the spoken voice is Google Cloud TTS.
    // The full Whisper model, not the turbo one: turbo mis-hears Tamil, Hindi
    // and code-switched calls, and a wrong transcript makes the scam verdict wrong.
    googleTtsApiKey:       getEnv("GOOGLE_TTS_API_KEY",       ""),
    callAsrModel:          getEnv("CALL_ASR_MODEL",           "whisper-large-v3"),
    callTranslationModel:  getEnv("CALL_TRANSLATION_MODEL",   getEnv("GROQ_MODEL", "llama-3.3-70b-versatile")),
    // The composer's microphone (POST /api/transcribe): what was said, typed
    // into the message box. The full Whisper model, for its accuracy across
    // languages (dictationService.js).
    dictationAsrModel:     getEnv("DICTATION_ASR_MODEL",      "whisper-large-v3"),
    // Voice typing's first choice: OpenAI's GPT Transcribe through AI Router
    // (its key): one quick request, any language, mixed languages in one
    // sentence, ~$0.0045 a minute. "off" goes back to Whisper and Sarvam.
    dictationGptModel:     getEnv("DICTATION_GPT_MODEL",      "openai/gpt-transcribe"),
    googleClientId:      getEnv("VITE_GOOGLE_CLIENT_ID", "592184427551-7hs7t358m2k3vn60amdv8vnm8b26oprt.apps.googleusercontent.com"),
    // Firebase Authentication is what the frontend signs in against, so the
    // bearer tokens this API receives are Firebase ID tokens. Verifying one
    // needs only the project id — it is public, and is the token's `aud`.
    firebaseProjectId:   getEnv("FIREBASE_PROJECT_ID", "vetroai"),
    // Plans and critiques the agentic search loop. Small and fast on purpose —
    // it writes queries and judges coverage, it does not answer the question,
    // and it runs several times per request.
    searchPlannerModel:  getEnv("SEARCH_PLANNER_MODEL", "llama-3.1-8b-instant"),
    // DeepSearch plans its research, spots gaps and picks claims to cross-check
    // with this model (on Groq). A stronger one than the query planner above,
    // which it falls back to when Groq rate-limits it.
    researchModel:       getEnv("RESEARCH_MODEL",       "llama-3.3-70b-versatile"),
    enableCloudSessions: getEnv("ENABLE_CLOUD_SESSIONS", "false") === "true",
    twilioAccountSid:    getEnv("TWILIO_ACCOUNT_SID",    ""),
    twilioAuthToken:     getEnv("TWILIO_AUTH_TOKEN",     ""),
    twilioFromNumber:    getEnv("TWILIO_FROM_NUMBER",    ""),
    bookingNotificationPhones: getEnv("BOOKING_NOTIFICATION_PHONES", "8778508652,9994777865"),
    tavilyApiKey:        getEnv("TAVILY_API_KEY",         ""),
    // Job Search listings (JSearch on RapidAPI). Kept here, not in the browser.
    jsearchApiKey:       getEnv("JSEARCH_API_KEY",        ""),
    // Scheduled tasks (VetroAI Computer): a scheduler outside the server
    // (.github/workflows/scheduled-tasks.yml) calls POST /api/schedules/run-due
    // with this secret, which also wakes a sleeping free instance.
    cronSecret:          getEnv("CRON_SECRET",            ""),
    // Optional: email a scheduled task's result (resend.com). MAIL_FROM is
    // a sender on a domain verified there, e.g. "VetroAI <tasks@yourdomain>".
    resendApiKey:        getEnv("RESEND_API_KEY",         ""),
    mailFrom:            getEnv("MAIL_FROM",              ""),
    // Pexels (pexels.com/api, free) — photos for the websites VetroAI builds.
    // Optional: without it, site images come from Openverse and LoremFlickr.
    pexelsApiKey:        getEnv("PEXELS_API_KEY",         ""),
    // NEWSDATA_API_KEY is the original name and still works; NEWS_API_KEY is
    // the provider-neutral one, since the feed now speaks to whichever
    // service the key belongs to.
    newsDataApiKey:      getEnv("NEWS_API_KEY", "") || getEnv("NEWSDATA_API_KEY", ""),
    // Optional override: currents | newsdata | thenewsapi | newsapi. Left
    // empty, the provider is detected from the key's shape.
    newsProvider:        getEnv("NEWS_PROVIDER",         ""),
    // Firecrawl (firecrawl.dev) news search. When set, it serves the news feed
    // instead of the NEWS_API_KEY service.
    firecrawlApiKey:     getEnv("FIRECRAWL_API_KEY",     ""),
    // The old /api/auth/signup route creates unverified accounts; it is off
    // unless this is set to "true" (e.g. for a local test setup).
    allowLegacySignup:   getEnv("ALLOW_LEGACY_SIGNUP",   "false") === "true",
    // Optional per-request article cap. thenewsapi and currents both cap this
    // per plan and reject anything over, so it is only sent when set.
    newsLimit:           getEnv("NEWS_API_LIMIT",        ""),
    apiSportsKey:        getEnv("API_SPORTS_KEY",         ""),
    // Plugins' live data (services/pluginLiveService.js): CricAPI as a
    // cricket fallback (cricapi.com) and Alpha Vantage for stock quotes. Weather,
    // currency and crypto use free services that need no key.
    // Highlightly (highlightly.net): one key for cricket and football scores.
    highlightlyApiKey:   getEnv("HIGHLIGHTLY_API_KEY",    ""),
    cricapiKey:          getEnv("CRICAPI_KEY",            ""),
    alphaVantageKey:     getEnv("ALPHAVANTAGE_API_KEY",   ""),
    // ProKerala — Vedic astrology data (kundli, planet positions, dasha periods).
    // OAuth2 client-credentials: exchanged for a short-lived bearer token, cached
    // in prokeralaService until it expires.
    prokeralaClientId:     getEnv("PROKERALA_CLIENT_ID",     ""),
    prokeralaClientSecret: getEnv("PROKERALA_CLIENT_SECRET", ""),
    stripeSecretKey:        getEnv("STRIPE_SECRET_KEY",        ""),
    stripePublishableKey:   getEnv("STRIPE_PUBLISHABLE_KEY",   ""),
    stripeWebhookSecret:    getEnv("STRIPE_WEBHOOK_SECRET",    ""),
    stripePriceProMonthly:  getEnv("STRIPE_PRICE_PRO_MONTHLY", ""),
    stripePriceTeamMonthly: getEnv("STRIPE_PRICE_TEAM_MONTHLY",""),
  },
};
