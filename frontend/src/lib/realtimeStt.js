const toLinear16 = (samples, fromRate, toRate = 16000) => {
  const ratio = fromRate / toRate;
  const length = Math.floor(samples.length / ratio);
  const output = new ArrayBuffer(length * 2);
  const view = new DataView(output);
  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    const value = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    view.setInt16(i * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true);
  }
  return new Uint8Array(output);
};

export function createRealtimeStt({ apiBase, onPartial, onFinal, onError }) {
  const endpoint = `${String(apiBase).replace(/^http/, "ws").replace(/\/+$/, "")}/realtime-stt`;
  const socket = new WebSocket(endpoint);
  let stopped = false;
  socket.addEventListener("message", (event) => {
    let message;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    if (message.type === "partial") onPartial?.(message.text || "", message.language || "");
    if (message.type === "final") onFinal?.(message.text || "", message.language || "");
    if (message.type === "error") onError?.(new Error(message.data?.message || "Realtime transcription failed."));
  });
  socket.addEventListener("error", () => onError?.(new Error("Realtime transcription couldn't connect.")));
  return {
    push(samples, sampleRate) {
      if (stopped || socket.readyState !== WebSocket.OPEN) return;
      socket.send(toLinear16(samples, sampleRate));
    },
    flush() {
      if (!stopped && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "flush" }));
    },
    stop() {
      stopped = true;
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "end" }));
      socket.close();
    },
  };
}
