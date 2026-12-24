"use client";
import { encodeWav } from "@/lib/english/wav";

const WORKLET = `registerProcessor("tap", class extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
});`;

/** Microphone → 16 kHz WAV. One instance is opened for the whole speaking test. */
export class Recorder {
  private chunks: Float32Array[] = [];
  private on = false;
  level = 0;
  private constructor(private ctx: AudioContext, private stream: MediaStream) {}

  static async open(): Promise<Recorder> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const ctx = new AudioContext();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try {
      await ctx.audioWorklet.addModule(url);
    } catch (e) { stream.getTracks().forEach((t) => t.stop()); void ctx.close(); throw e; } finally { URL.revokeObjectURL(url); }
    const r = new Recorder(ctx, stream);
    const node = new AudioWorkletNode(ctx, "tap");
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      let peak = 0;
      for (const x of e.data) peak = Math.max(peak, Math.abs(x));
      r.level = Math.max(peak, r.level * 0.92);
      if (r.on) r.chunks.push(e.data);
    };
    const mute = ctx.createGain();
    mute.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node).connect(mute).connect(ctx.destination); // must reach an output to be processed
    await ctx.resume();
    return r;
  }

  get live() { return this.stream.getAudioTracks().some((t) => t.readyState === "live") && this.ctx.state === "running"; }
  start() { this.chunks = []; this.on = true; }
  /** Returns what has been recorded so far and carries on recording. */
  cut(): Uint8Array<ArrayBuffer> {
    const parts = this.chunks;
    this.chunks = [];
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    return encodeWav(all, this.ctx.sampleRate);
  }
  stop() { this.on = false; return this.cut(); }
  beep(): Promise<void> {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.15;
    o.connect(g).connect(this.ctx.destination);
    o.start(); o.stop(this.ctx.currentTime + 0.35);
    return new Promise((r) => setTimeout(r, 450));
  }
  close() { this.on = false; this.stream.getTracks().forEach((t) => t.stop()); void this.ctx.close(); }
}

export function micError(e: unknown): string {
  const n = (e as { name?: string })?.name;
  if (n === "NotAllowedError") return "The browser is blocking the microphone. Click the icon next to the web address, allow the microphone, then try again.";
  if (n === "NotFoundError") return "No microphone was found. Connect one, then try again.";
  if (n === "NotReadableError") return "Another program is using the microphone. Close it, then try again.";
  return "The microphone couldn’t be started. Try the latest version of Chrome, Edge or Safari.";
}
