/** 16 kHz mono 16-bit WAV: written in the browser, measured on the server. */
export const RATE = 16_000;

export function encodeWav(samples: Float32Array, fromRate: number): Uint8Array<ArrayBuffer> {
  const ratio = fromRate / RATE;
  const n = Math.floor(samples.length / ratio);
  const out = new Uint8Array(44 + n * 2);
  const v = new DataView(out.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    // average the source samples that fall in this output sample (a simple low-pass before downsampling)
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.min(samples.length, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = a; j < b; j++) sum += samples[j];
    const x = Math.max(-1, Math.min(1, sum / (b - a)));
    v.setInt16(44 + i * 2, x * 32767, true);
  }
  return out;
}

export function isWav(b: Uint8Array): boolean {
  if (b.length < 44) return false;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 16)) === "WAVEfmt "
    && v.getUint16(22, true) === 1 && v.getUint32(24, true) === RATE && v.getUint16(34, true) === 16;
}

/** Speaking time and pauses longer than a second between the first and last sound, from 50 ms frames. */
export function measure(b: Uint8Array): { seconds: number; voiced: number; longPauses: number } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const frame = RATE / 20, n = Math.floor((b.length - 44) / 2), frames = Math.floor(n / frame);
  const rms: number[] = [];
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = 0; i < frame; i++) { const x = v.getInt16(44 + (f * frame + i) * 2, true) / 32768; sum += x * x; }
    rms.push(Math.sqrt(sum / frame));
  }
  const sorted = [...rms].sort((a, z) => a - z);
  const floor = sorted[Math.floor(frames * 0.1)] ?? 0, peak = sorted[Math.floor(frames * 0.95)] ?? 0;
  const limit = Math.max(0.004, Math.min(floor * 3, peak * 0.4));
  let voiced = 0, longPauses = 0, quiet = 0, started = false;
  for (const r of rms) {
    if (r > limit) { if (started && quiet >= 20) longPauses++; quiet = 0; started = true; voiced++; } else quiet++;
  }
  return { seconds: Math.round(n / RATE), voiced: voiced / 20, longPauses };
}
