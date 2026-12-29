"use strict";

const WebSocket = require("ws");
const { config } = require("../config/env");
const logger = require("../utils/logger");

const SARVAM_WS = "wss://api.sarvam.ai/speech-to-text-realtime/ws";

function attachRealtimeStt(server) {
  const wss = new WebSocket.Server({ noServer: true, maxPayload: 1024 * 1024 });
  server.on("upgrade", (request, socket, head) => {
    if (new URL(request.url, "http://localhost").pathname !== "/api/realtime-stt") return;
    wss.handleUpgrade(request, socket, head, (client) => wss.emit("connection", client, request));
  });

  wss.on("connection", (client) => {
    let upstream = null;
    let closed = false;
    let upstreamReady = false;
    const pending = [];
    const upstreamSend = (payload) => {
      if (upstreamReady && upstream?.readyState === WebSocket.OPEN) {
        upstream.send(JSON.stringify(payload));
      } else {
        pending.push(payload);
      }
    };
    const send = (payload) => {
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(payload));
    };
    const close = () => {
      if (closed) return;
      closed = true;
      try { upstream?.close(); } catch { /* already closed */ }
      try { client.close(); } catch { /* already closed */ }
    };
    if (!config.sarvamApiKey) {
      send({ type: "error", data: { message: "Sarvam realtime transcription isn't configured.", code: 503 } });
      close();
      return;
    }

    const params = new URLSearchParams({
      language_code: "auto",
      model: "saaras:v4",
      stream_type: "fast",
      mode: "codemix",
      endpointing: "vad",
      encoding: "linear16",
      sample_rate: "16000",
      threshold: "0.35",
      silence_duration_ms: "450",
      min_speech_duration_ms: "180",
    });
    upstream = new WebSocket(`${SARVAM_WS}?${params}`, {
      headers: { "Api-Subscription-Key": String(config.sarvamApiKey).trim() },
    });
    upstream.on("open", () => {
      upstreamReady = true;
      while (pending.length) upstream.send(JSON.stringify(pending.shift()));
      send({ type: "ready" });
    });
    upstream.on("message", (raw) => {
      if (closed) return;
      let message;
      try { message = JSON.parse(String(raw)); } catch { return; }
      if (message.event === "transcript.partial") {
        send({ type: "partial", text: message.text || "", language: message.language || "" });
      } else if (message.event === "transcript.final") {
        send({ type: "final", text: message.text || "", language: message.language || "" });
      } else if (message.event === "error") {
        send({ type: "error", data: { message: message.message, code: message.code } });
      }
    });
    upstream.on("error", (err) => {
      logger.warn("stt.sarvamRealtime.upstreamError", { error: err?.message });
      send({ type: "error", data: { message: "Realtime transcription failed.", code: 502 } });
      close();
    });

    client.on("message", (raw) => {
      if (closed) return;
      if (Buffer.isBuffer(raw)) {
        upstreamSend({ event: "audio_input", audio: raw.toString("base64") });
        return;
      }
      let message;
      try { message = JSON.parse(String(raw)); } catch { return; }
      if (message.type === "end") upstreamSend({ event: "end" });
      if (message.type === "flush") upstreamSend({ event: "flush" });
    });
    client.on("close", () => close());
  });

  return wss;
}

module.exports = { attachRealtimeStt };
