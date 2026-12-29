// What was said, as small Ogg Opus instead of WAV: about a tenth of the size.
// On a phone's connection it's sent sooner, and the speech-to-text on AI
// Router answers about 0.4 s sooner too. Encoded by the browser (WebCodecs);
// where it can't (older Safari and Firefox), the WAV is sent as before.

const RATE = 48000;          // Opus counts time in 48 kHz samples whatever goes in
const FRAME_US = 20000;
const PACKETS_PER_PAGE = 50; // one second
const CONFIG = { codec: "opus", sampleRate: 16000, numberOfChannels: 1, bitrate: 24000 };

const CRC = new Uint32Array(256).map((_, i) => {
  let r = i << 24;
  for (let bit = 0; bit < 8; bit++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
const checksum = (bytes) => bytes.reduce((crc, byte) => ((crc << 8) ^ CRC[((crc >>> 24) ^ byte) & 0xff]) >>> 0, 0);

function page(packets, { serial, sequence, granule, flags }) {
  const lacing = packets.flatMap((p) => [...new Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  const size = 27 + lacing.length + packets.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  bytes.set([0x4f, 0x67, 0x67, 0x53, 0, flags]); // "OggS"
  view.setUint32(6, granule, true);              // the high half stays 0: over a day of speech
  view.setUint32(14, serial, true);
  view.setUint32(18, sequence, true);
  bytes[26] = lacing.length;
  bytes.set(lacing, 27);
  let at = 27 + lacing.length;
  for (const p of packets) { bytes.set(p, at); at += p.length; }
  view.setUint32(22, checksum(bytes), true);
  return bytes;
}

/** Opus packets (20 ms each) as an Ogg file. `samples`: how much of it is speech, at 48 kHz. */
export function oggOpus(packets, { preSkip = 312, samples = packets.length * 960 } = {}) {
  const serial = 0x56657472;
  const head = new Uint8Array(19);
  const view = new DataView(head.buffer);
  head.set(new TextEncoder().encode("OpusHead"));
  head[8] = 1;
  head[9] = 1; // one channel
  view.setUint16(10, preSkip, true);
  view.setUint32(12, 16000, true);
  const tags = new Uint8Array(8 + 4 + 7 + 4);
  tags.set(new TextEncoder().encode("OpusTags"));
  new DataView(tags.buffer).setUint32(8, 7, true);
  tags.set(new TextEncoder().encode("VetroAI"), 12);
  const pages = [
    page([head], { serial, sequence: 0, granule: 0, flags: 2 }),
    page([tags], { serial, sequence: 1, granule: 0, flags: 0 }),
  ];
  for (let i = 0; i < packets.length; i += PACKETS_PER_PAGE) {
    const last = i + PACKETS_PER_PAGE >= packets.length;
    const upTo = Math.min(packets.length, i + PACKETS_PER_PAGE) * 960;
    pages.push(page(packets.slice(i, i + PACKETS_PER_PAGE), {
      serial, sequence: pages.length, granule: last ? Math.min(upTo, samples + preSkip) : upTo, flags: last ? 4 : 0,
    }));
  }
  return new Blob(pages, { type: "audio/ogg" });
}

let supported = null;
const canEncode = () => (supported ||= (async () => {
  try { return Boolean((await globalThis.AudioEncoder?.isConfigSupported?.(CONFIG))?.supported && globalThis.AudioData); } catch { return false; }
})());

/** The listener's 16 kHz WAV as Ogg Opus, or the WAV itself when the browser can't. */
export async function compactAudio(wav) {
  if (!wav || !(await canEncode())) return wav;
  let encoder = null;
  try {
    const pcm = new Int16Array((await wav.arrayBuffer()).slice(44));
    if (!pcm.length) return wav;
    const packets = [];
    let preSkip = 312;
    let failed = null;
    encoder = new AudioEncoder({
      output(chunk, meta) {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        packets.push(bytes);
        // The browser's own OpusHead says how much to skip at the start.
        const own = meta?.decoderConfig?.description;
        if (own) { const v = ArrayBuffer.isView(own) ? new DataView(own.buffer, own.byteOffset, own.byteLength) : new DataView(own); if (v.byteLength >= 12) preSkip = v.getUint16(10, true); }
      },
      error(err) { failed = err; },
    });
    encoder.configure({ ...CONFIG, opus: { application: "voip", frameDuration: FRAME_US } });
    const data = new AudioData({ format: "s16", sampleRate: 16000, numberOfFrames: pcm.length, numberOfChannels: 1, timestamp: 0, data: pcm });
    encoder.encode(data);
    data.close();
    await encoder.flush();
    if (failed || !packets.length) return wav;
    return oggOpus(packets, { preSkip, samples: Math.round((pcm.length / 16000) * RATE) });
  } catch {
    return wav;
  } finally {
    try { if (encoder && encoder.state !== "closed") encoder.close(); } catch { /* already closed */ }
  }
}
