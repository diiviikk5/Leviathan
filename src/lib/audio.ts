// Audio helpers: resampling, voice activity detection, and timeline mixdown
// (with pitch-preserving time-stretch for constant speed changes).

import type { Clip, Doc, Source } from './types';
import { musicGain, speechRegions, type MusicAsset } from './music';
import { layoutClips, outToSrc, speedAtSrc } from './timing';

export async function toMono16k(buf: AudioBuffer): Promise<Float32Array> {
  const SR = 16000;
  const ctx = new OfflineAudioContext(1, Math.ceil(buf.duration * SR), SR);
  const node = ctx.createBufferSource();
  node.buffer = buf;
  node.connect(ctx.destination);
  node.start();
  const out = await ctx.startRendering();
  return out.getChannelData(0);
}

/** Speech regions (seconds) via adaptive energy VAD. */
export function detectSpeech(mono: Float32Array, sr: number, opts: { pad?: number; minGap?: number } = {}): [number, number][] {
  const pad = opts.pad ?? 0.2;
  const minGap = opts.minGap ?? 0.35;
  const hop = Math.round(sr * 0.02);
  const n = Math.floor(mono.length / hop);
  if (n === 0) return [];
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) sum += mono[j] * mono[j];
    db[i] = 10 * Math.log10(sum / hop + 1e-10);
  }
  // Ignore digital silence (padding, muted tails) — it would drag the noise floor to -100 dB.
  const live = Array.from(db).filter((v) => v > -85).sort((a, b) => a - b);
  if (!live.length) return [];
  const floor = live[Math.floor(live.length * 0.12)];
  const peak = live[Math.floor(live.length * 0.98)];
  const thr = Math.max(floor + 8, peak - 30, -55);
  const regions: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && db[i] > thr;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      if (i - start >= 3) regions.push([(start * hop) / sr, (i * hop) / sr]);
      start = -1;
    }
  }
  const dur = mono.length / sr;
  const merged: [number, number][] = [];
  for (const [s0, e0] of regions) {
    const s = Math.max(0, s0 - pad), e = Math.min(dur, e0 + pad);
    const last = merged[merged.length - 1];
    if (last && s - last[1] < minGap) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

/** Pack speech regions into ≤ maxLen windows for Whisper (30s context). */
export function packChunks(regions: [number, number][], maxLen = 28): [number, number][] {
  const out: [number, number][] = [];
  for (const [s, e] of regions) {
    // Split overly long regions into equal parts.
    const parts = Math.ceil((e - s) / maxLen);
    for (let k = 0; k < parts; k++) {
      const ps = s + ((e - s) * k) / parts;
      const pe = s + ((e - s) * (k + 1)) / parts;
      const last = out[out.length - 1];
      if (last && pe - last[0] <= maxLen && ps - last[1] < 1.5) last[1] = pe;
      else out.push([ps, pe]);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Mixdown for export

/** WSOLA time-stretch: changes duration by 1/rate while keeping pitch. */
function wsola(input: Float32Array, rate: number, sr: number): Float32Array {
  if (Math.abs(rate - 1) < 1e-3) return input.slice();
  const win = Math.round(sr * 0.04);
  const hopOut = win >> 1;
  const hopIn = hopOut * rate;
  const tol = Math.round(sr * 0.012);
  const outLen = Math.floor(input.length / rate);
  const out = new Float32Array(outLen + win);
  const norm = new Float32Array(outLen + win);
  const hann = new Float32Array(win);
  for (let i = 0; i < win; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1));
  let prevPos = 0;
  for (let o = 0, k = 0; o < outLen; o += hopOut, k++) {
    const nominal = Math.round(k * hopIn);
    let best = nominal;
    if (k > 0) {
      // Find the offset that best continues the previous grain (cross-correlation).
      const ref = prevPos + hopOut;
      let bestScore = -Infinity;
      for (let d = -tol; d <= tol; d += 2) {
        const p = nominal + d;
        if (p < 0 || p + win >= input.length) continue;
        let score = 0;
        for (let i = 0; i < hopOut; i += 4) score += input[p + i] * (input[ref + i] ?? 0);
        if (score > bestScore) { bestScore = score; best = p; }
      }
    }
    if (best + win >= input.length) break;
    for (let i = 0; i < win; i++) {
      out[o + i] += input[best + i] * hann[i];
      norm[o + i] += hann[i];
    }
    prevPos = best;
  }
  for (let i = 0; i < outLen; i++) if (norm[i] > 1e-3) out[i] /= norm[i];
  return out.subarray(0, outLen);
}

/** Varispeed resample following the clip's speed curve (used for ramps). */
function varispeed(buf: AudioBuffer, ch: number, clip: Clip, outSamples: number, sr: number): Float32Array {
  const data = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1));
  const out = new Float32Array(outSamples);
  const srcSr = buf.sampleRate;
  for (let i = 0; i < outSamples; i++) {
    const s = outToSrc(clip, i / sr) * srcSr;
    const i0 = Math.floor(s);
    const f = s - i0;
    out[i] = (data[i0] ?? 0) * (1 - f) + (data[i0 + 1] ?? 0) * f;
  }
  return out;
}

async function resampleTo(buf: AudioBuffer, sr: number, from: number, to: number): Promise<AudioBuffer> {
  const len = Math.max(1, Math.ceil((to - from) * sr));
  const ctx = new OfflineAudioContext(2, len, sr);
  const node = ctx.createBufferSource();
  node.buffer = buf;
  node.connect(ctx.destination);
  node.start(0, from, to - from);
  return ctx.startRendering();
}

export async function mixdown(doc: Doc, sources: Record<string, Source>, sr = 48000, musicAssets: Record<string, MusicAsset> = {}): Promise<AudioBuffer> {
  const layout = layoutClips(doc.clips);
  const total = Math.max(1, Math.ceil(layout.total * sr));
  const out = new AudioBuffer({ length: total, numberOfChannels: 2, sampleRate: sr });
  const L = out.getChannelData(0), R = out.getChannelData(1);
  for (let ci = 0; ci < doc.clips.length; ci++) {
    const clip = doc.clips[ci];
    const s = sources[clip.sourceId];
    if (!s?.audio || clip.volume <= 0) continue;
    const offset = Math.round(layout.starts[ci] * sr);
    const n = Math.round(layout.durations[ci] * sr);
    const seg = await resampleTo(s.audio, sr, clip.in, clip.out);
    let chans: Float32Array[];
    if (clip.ramp !== 'none') {
      const tmp = { ...clip, id: `${clip.id}:audio`, in: 0, out: clip.out - clip.in };
      chans = [0, 1].map((ch) => varispeed(seg, ch, tmp, n, sr));
    } else {
      const rate = speedAtSrc(clip, clip.in);
      chans = [0, 1].map((ch) => wsola(seg.getChannelData(ch), rate, sr));
    }
    // Short fades at the cut points kill clicks.
    const fade = Math.min(Math.round(sr * 0.006), n >> 1);
    for (let i = 0; i < n && offset + i < total; i++) {
      let g = clip.volume;
      if (i < fade) g *= i / fade;
      else if (n - i < fade) g *= (n - i) / fade;
      L[offset + i] += (chans[0][i] ?? 0) * g;
      R[offset + i] += (chans[1][i] ?? 0) * g;
    }
  }
  // Background music: looped from the chosen offset, ducked under speech, faded.
  const m = doc.music;
  const asset = m ? musicAssets[m.id] : undefined;
  if (m && asset) {
    const song = await resampleTo(asset.buffer, sr, 0, asset.buffer.duration);
    const sl = song.getChannelData(0), srr = song.getChannelData(1);
    const regions = speechRegions(doc, sources);
    const block = Math.round(sr * 0.01);
    let pos = Math.round(m.offset * sr) % Math.max(1, song.length);
    let g0 = musicGain(m, regions, 0, layout.total);
    for (let i = 0; i < total; i += block) {
      const g1 = musicGain(m, regions, (i + block) / sr, layout.total);
      const n = Math.min(block, total - i);
      for (let j = 0; j < n; j++) {
        const g = g0 + ((g1 - g0) * j) / block; // per-sample ramp, no zipper noise
        L[i + j] += sl[pos] * g;
        R[i + j] += srr[pos] * g;
        if (++pos >= song.length) pos = 0;
      }
      g0 = g1;
    }
  }
  // Soft limiter so volume boosts never clip harshly.
  for (const d of [L, R]) for (let i = 0; i < d.length; i++) { const v = d[i]; if (v > 0.95 || v < -0.95) d[i] = Math.tanh(v); }
  return out;
}
