// Time mapping between timeline (output) time and source time, including
// variable speed ramps. Each clip's speed is base * ramp(u) where u is the
// normalised position inside the clip's source range. Output duration is the
// integral of 1/speed over source time; we build a small lookup table and
// invert it with binary search so preview and export share exact maths.

import type { Clip, RampPreset } from './types';

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 8;

interface RampDef {
  label: string;
  hint: string;
  /** [u, multiplier] keypoints, u ascending 0..1 */
  keys: [number, number][];
}

export const RAMPS: Record<RampPreset, RampDef> = {
  none: { label: 'Off', hint: 'Constant speed', keys: [[0, 1], [1, 1]] },
  hero: { label: 'Hero', hint: 'Normal → slow-mo → normal', keys: [[0, 1], [0.35, 0.3], [0.65, 0.3], [1, 1]] },
  bullet: { label: 'Bullet', hint: 'Fast → deep slow-mo → fast', keys: [[0, 2.5], [0.4, 0.2], [0.6, 0.2], [1, 2.5]] },
  rampUp: { label: 'Ramp up', hint: 'Slow, accelerating', keys: [[0, 0.5], [1, 3]] },
  rampDown: { label: 'Ramp down', hint: 'Fast, settling to slow', keys: [[0, 3], [1, 0.5]] },
  flash: { label: 'Flash in', hint: 'Whip in, land at normal', keys: [[0, 4], [0.3, 1], [1, 1]] },
  pulse: { label: 'Pulse', hint: 'Beat-like speed bursts', keys: [[0, 1], [0.2, 2.5], [0.4, 0.6], [0.6, 2.5], [0.8, 0.6], [1, 1]] },
};

const smooth = (t: number) => t * t * (3 - 2 * t);

export function rampMultiplier(preset: RampPreset, u: number): number {
  const keys = RAMPS[preset].keys;
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [u1, v1] = keys[i];
    if (u <= u1) {
      const [u0, v0] = keys[i - 1];
      const k = u1 === u0 ? 1 : smooth((u - u0) / (u1 - u0));
      return v0 + (v1 - v0) * k;
    }
  }
  return keys[keys.length - 1][1];
}

const clampSpeed = (s: number) => Math.min(MAX_SPEED, Math.max(MIN_SPEED, s));

export function speedAtSrc(clip: Clip, src: number): number {
  const len = clip.out - clip.in;
  const u = len > 0 ? (src - clip.in) / len : 0;
  return clampSpeed(clip.speed * rampMultiplier(clip.ramp, Math.min(1, Math.max(0, u))));
}

const N = 256;
interface Lut { key: string; cum: Float64Array }
const lutCache = new Map<string, Lut>();

function lutFor(clip: Clip): Lut {
  const key = `${clip.in}|${clip.out}|${clip.speed}|${clip.ramp}`;
  const hit = lutCache.get(clip.id);
  if (hit && hit.key === key) return hit;
  const cum = new Float64Array(N + 1);
  const len = clip.out - clip.in;
  const dt = len / N;
  let prev = 1 / speedAtSrc(clip, clip.in);
  for (let i = 1; i <= N; i++) {
    const cur = 1 / speedAtSrc(clip, clip.in + i * dt);
    cum[i] = cum[i - 1] + ((prev + cur) / 2) * dt;
    prev = cur;
  }
  const lut = { key, cum };
  lutCache.set(clip.id, lut);
  return lut;
}

export function clipDuration(clip: Clip): number {
  if (clip.ramp === 'none') return (clip.out - clip.in) / clampSpeed(clip.speed);
  return lutFor(clip).cum[N];
}

/** local output time (0..clipDuration) → source time */
export function outToSrc(clip: Clip, local: number): number {
  if (clip.ramp === 'none') return clip.in + local * clampSpeed(clip.speed);
  const { cum } = lutFor(clip);
  const t = Math.min(cum[N], Math.max(0, local));
  let lo = 0;
  let hi = N;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= t) lo = mid;
    else hi = mid;
  }
  const span = cum[hi] - cum[lo];
  const f = span > 0 ? (t - cum[lo]) / span : 0;
  return clip.in + ((lo + f) / N) * (clip.out - clip.in);
}

/** source time → local output time */
export function srcToOut(clip: Clip, src: number): number {
  if (clip.ramp === 'none') return (src - clip.in) / clampSpeed(clip.speed);
  const { cum } = lutFor(clip);
  const len = clip.out - clip.in;
  const x = Math.min(N, Math.max(0, ((src - clip.in) / len) * N));
  const i = Math.min(N - 1, Math.floor(x));
  return cum[i] + (cum[i + 1] - cum[i]) * (x - i);
}

export interface Layout {
  starts: number[];
  durations: number[];
  total: number;
}

export function layoutClips(clips: Clip[]): Layout {
  const starts: number[] = [];
  const durations: number[] = [];
  let t = 0;
  for (const c of clips) {
    starts.push(t);
    const d = clipDuration(c);
    durations.push(d);
    t += d;
  }
  return { starts, durations, total: t };
}

/** Which clip is at timeline time t. Clamps to the last clip at the very end. */
export function locate(layout: Layout, t: number): { index: number; local: number } {
  const { starts, durations } = layout;
  if (starts.length === 0) return { index: -1, local: 0 };
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  const local = Math.min(durations[lo], Math.max(0, t - starts[lo]));
  return { index: lo, local };
}
