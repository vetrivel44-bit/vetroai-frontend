import test from "node:test";
import assert from "node:assert/strict";
import { compactAudio, oggOpus } from "../src/lib/opusOgg.js";

test("Opus packets are written as Ogg pages", async () => {
  const packets = Array.from({ length: 60 }, (_, i) => new Uint8Array(i === 3 ? 300 : 40).fill(i));
  const bytes = new Uint8Array(await oggOpus(packets, { samples: 57000 }).arrayBuffer());
  const view = new DataView(bytes.buffer);
  const pages = [];
  for (let at = 0; at < bytes.length;) {
    assert.equal(new TextDecoder().decode(bytes.subarray(at, at + 4)), "OggS");
    const lacing = bytes.subarray(at + 27, at + 27 + bytes[at + 26]);
    const size = lacing.reduce((n, x) => n + x, 0);
    pages.push({ flags: bytes[at + 5], granule: view.getUint32(at + 6, true), sequence: view.getUint32(at + 18, true), size });
    at += 27 + lacing.length + size;
  }
  assert.deepEqual(pages.map((p) => p.sequence), [0, 1, 2, 3]);
  assert.deepEqual(pages.map((p) => p.flags), [2, 0, 0, 4], "first and last are marked");
  assert.equal(pages[2].size + pages[3].size, 59 * 40 + 300, "every byte, a long packet too");
  assert.equal(pages[3].granule, 57312, "ends where the speech does");
});

test("without an encoder the WAV is sent as it was", async () => {
  const wav = new Blob([new Uint8Array(100)], { type: "audio/wav" });
  assert.equal(await compactAudio(wav), wav);
  assert.equal(await compactAudio(null), null);
});
