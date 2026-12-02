// Smart reframing: find where the action is (faces first, then motion), detect
// scene cuts, then turn the noisy detections into a calm "virtual camera" path:
// it holds still inside a dead-zone, glides when the subject moves, and cuts
// instantly when the shot changes — like a human operator would.

import { CanvasSink, type InputVideoTrack } from 'mediabunny';
import type { FaceDetector } from '@mediapipe/tasks-vision';
import type { FocusSample, SmartTrack, Source } from './types';
import { openInput } from './media';
import { clamp } from './util';

let detectorPromise: Promise<FaceDetector | null> | null = null;

async function getDetector(): Promise<FaceDetector | null> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      try {
        const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
        const fileset = await FilesetResolver.forVisionTasks(`${location.origin}/mediapipe`);
        const make = (delegate: 'GPU' | 'CPU') =>
          FaceDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: '/models/blaze_face_short_range.tflite', delegate },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.55,
          });
        try {
          return await make('GPU');
        } catch {
          return await make('CPU');
        }
      } catch (e) {
        console.warn('[smartcrop] face detector unavailable, falling back to motion only', e);
        return null;
      }
    })();
  }
  return detectorPromise;
}

const GRID_W = 48;
const GRID_H = 27;

export async function analyzeSource(source: Source, onProgress: (p: number) => void, signal?: AbortSignal): Promise<SmartTrack> {
  const input = openInput(source.file);
  const track = (await input.getPrimaryVideoTrack()) as InputVideoTrack;
  const detector = await getDetector();

  const aw = source.width >= source.height ? 512 : Math.round((512 * source.width) / source.height);
  const ah = Math.round((aw * source.height) / source.width);
  const sink = new CanvasSink(track, { width: aw, height: ah, fit: 'fill', poolSize: 2 });

  const rate = source.duration > 300 ? 4 : 8;
  const count = Math.max(2, Math.ceil(source.duration * rate));
  const times = Array.from({ length: count }, (_, i) => Math.min(source.duration - 0.02, i / rate));

  const grid = new OffscreenCanvas(GRID_W, GRID_H);
  const gctx = grid.getContext('2d', { willReadFrequently: true })!;
  let prevGray: Float32Array | null = null;
  let prevColor: Float32Array | null = null;
  const diffs: number[] = [];

  const samples: FocusSample[] = [];
  const cuts: number[] = [];
  let faces = 0;
  let lastFace: { x: number; y: number } | null = null;
  let i = 0;

  for await (const wc of sink.canvasesAtTimestamps(times)) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const t = times[i++];
    if (!wc) {
      samples.push({ t, x: 0.5, y: 0.4, kind: 0 });
      continue;
    }
    // --- scene cut + motion via tiny grid ---
    gctx.drawImage(wc.canvas, 0, 0, GRID_W, GRID_H);
    const px = gctx.getImageData(0, 0, GRID_W, GRID_H).data;
    const gray = new Float32Array(GRID_W * GRID_H);
    const color = new Float32Array(GRID_W * GRID_H * 3);
    for (let k = 0; k < gray.length; k++) {
      const r = px[k * 4] / 255, g = px[k * 4 + 1] / 255, b = px[k * 4 + 2] / 255;
      color[k * 3] = r; color[k * 3 + 1] = g; color[k * 3 + 2] = b;
      gray[k] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
    let isCut = false;
    if (prevColor) {
      let diff = 0;
      for (let k = 0; k < color.length; k++) diff += Math.abs(color[k] - prevColor[k]);
      diff /= color.length;
      // A cut is a spike relative to the recent motion level, not an absolute threshold —
      // that way handheld/fast footage doesn't trigger false cuts and calm footage still cuts.
      const recent = diffs.slice(-8).sort((a, b) => a - b);
      const typical = recent.length ? recent[recent.length >> 1] : 0.02;
      diffs.push(diff);
      if (diff > 0.07 && diff > typical * 4 + 0.03) {
        isCut = true;
        cuts.push(t - 0.5 / rate);
        lastFace = null;
      }
    }

    // --- faces ---
    let focus: FocusSample | null = null;
    if (detector) {
      try {
        const res = detector.detect(wc.canvas as unknown as HTMLCanvasElement);
        let best: { x: number; y: number; score: number } | null = null;
        for (const d of res.detections) {
          const bb = d.boundingBox;
          if (!bb) continue;
          const cx = (bb.originX + bb.width / 2) / aw;
          const cy = (bb.originY + bb.height / 2) / ah;
          const area = (bb.width * bb.height) / (aw * ah);
          const conf = d.categories[0]?.score ?? 0.5;
          // Prefer big, confident faces; give continuity bonus to the one we were following.
          let score = Math.sqrt(area) * conf;
          if (lastFace) score *= 1 + Math.max(0, 0.6 - Math.hypot(cx - lastFace.x, cy - lastFace.y) * 2);
          if (!best || score > best.score) best = { x: cx, y: cy, score };
        }
        if (best) {
          faces++;
          lastFace = { x: best.x, y: best.y };
          focus = { t, x: best.x, y: best.y, kind: 2 };
        }
      } catch {
        /* a single bad frame shouldn't kill the analysis */
      }
    }

    // --- motion centroid fallback ---
    if (!focus && prevGray && !isCut) {
      let sx = 0, sy = 0, sw = 0;
      for (let y = 0; y < GRID_H; y++)
        for (let x = 0; x < GRID_W; x++) {
          const k = y * GRID_W + x;
          const m = Math.abs(gray[k] - prevGray[k]);
          if (m > 0.04) {
            const w = m * m;
            sx += (x + 0.5) * w; sy += (y + 0.5) * w; sw += w;
          }
        }
      if (sw > 0.02) focus = { t, x: sx / sw / GRID_W, y: sy / sw / GRID_H, kind: 1 };
    }
    samples.push(focus ?? { t, x: 0.5, y: 0.4, kind: 0 });
    prevGray = gray;
    prevColor = color;
    if (i % 4 === 0) onProgress(i / count);
  }
  onProgress(1);
  return { samples, cuts, facesFound: faces };
}

// ---------------------------------------------------------------------------
// Path smoothing

export interface CamPath {
  t: Float64Array;
  x: Float64Array;
  y: Float64Array;
  seg: Int32Array;
  cuts: number[];
}

const pathCache = new WeakMap<SmartTrack, Map<number, CamPath>>();

export function cameraPath(track: SmartTrack, smoothness: number): CamPath {
  const key = Math.round(smoothness * 100);
  let byKey = pathCache.get(track);
  if (!byKey) pathCache.set(track, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;

  const S = track.samples;
  const n = S.length;
  const t = new Float64Array(n), x = new Float64Array(n), y = new Float64Array(n);
  const seg = new Int32Array(n);
  const cuts = [...track.cuts].sort((a, b) => a - b);
  let c = 0;
  for (let i = 0; i < n; i++) {
    while (c < cuts.length && S[i].t >= cuts[c]) c++;
    seg[i] = c;
    t[i] = S[i].t;
  }

  // Process each shot independently.
  let start = 0;
  while (start < n) {
    let end = start;
    while (end + 1 < n && seg[end + 1] === seg[start]) end++;
    smoothSegment(S, start, end, smoothness, x, y);
    start = end + 1;
  }
  const path = { t, x, y, seg, cuts };
  byKey.set(key, path);
  return path;
}

function smoothSegment(S: FocusSample[], a: number, b: number, smoothness: number, ox: Float64Array, oy: Float64Array) {
  const len = b - a + 1;
  // 1) Fill gaps: faces > motion > hold. Motion is noisier, so pull it slightly towards centre.
  const rx = new Float64Array(len), ry = new Float64Array(len);
  const known: number[] = [];
  for (let i = 0; i < len; i++) {
    const s = S[a + i];
    if (s.kind === 2) { rx[i] = s.x; ry[i] = s.y; known.push(i); }
    else if (s.kind === 1) { rx[i] = 0.5 + (s.x - 0.5) * 0.95; ry[i] = 0.45 + (s.y - 0.45) * 0.7; known.push(i); }
  }
  const hasFaces = S.slice(a, b + 1).some((s) => s.kind === 2);
  if (hasFaces) {
    // Within a shot that has faces, ignore motion samples entirely — faces are the story.
    known.length = 0;
    for (let i = 0; i < len; i++) if (S[a + i].kind === 2) known.push(i);
  }
  if (!known.length) {
    for (let i = 0; i < len; i++) { ox[a + i] = 0.5; oy[a + i] = 0.42; }
    return;
  }
  for (let i = 0, k = 0; i < len; i++) {
    while (k + 1 < known.length && known[k + 1] <= i) k++;
    const k0 = known[k];
    const k1 = known[Math.min(k + 1, known.length - 1)];
    if (i <= known[0]) { rx[i] = rx[known[0]]; ry[i] = ry[known[0]]; }
    else if (i >= known[known.length - 1]) { rx[i] = rx[known[known.length - 1]]; ry[i] = ry[known[known.length - 1]]; }
    else if (k1 !== k0 && i !== k0) {
      const f = (i - k0) / (k1 - k0);
      rx[i] = rx[k0] + (rx[k1] - rx[k0]) * f;
      ry[i] = ry[k0] + (ry[k1] - ry[k0]) * f;
    }
  }
  // 2) Median-5 to kill single-frame jumps.
  const med = (arr: Float64Array, i: number) => {
    const w: number[] = [];
    for (let j = Math.max(0, i - 2); j <= Math.min(len - 1, i + 2); j++) w.push(arr[j]);
    w.sort((p, q) => p - q);
    return w[w.length >> 1];
  };
  const mx = new Float64Array(len), my = new Float64Array(len);
  for (let i = 0; i < len; i++) { mx[i] = med(rx, i); my[i] = med(ry, i); }
  // 3) Dead-zone hysteresis: camera only re-targets when the subject leaves the zone.
  const dz = 0.025 + 0.09 * smoothness;
  let hx = mx[0], hy = my[0];
  for (let i = 0; i < len; i++) {
    if (Math.abs(mx[i] - hx) > dz) hx = mx[i] - Math.sign(mx[i] - hx) * dz * 0.5;
    if (Math.abs(my[i] - hy) > dz) hy = my[i] - Math.sign(my[i] - hy) * dz * 0.5;
    mx[i] = hx; my[i] = hy;
  }
  // 4) Zero-phase exponential smoothing (forward + backward) → no lag, no overshoot.
  const dt = len > 1 ? S[a + 1].t - S[a].t : 0.125;
  const tau = 0.12 + 1.1 * smoothness;
  const alpha = 1 - Math.exp(-dt / tau);
  for (const arr of [mx, my]) {
    for (let i = 1; i < len; i++) arr[i] = arr[i - 1] + (arr[i] - arr[i - 1]) * alpha;
    for (let i = len - 2; i >= 0; i--) arr[i] = arr[i + 1] + (arr[i] - arr[i + 1]) * alpha;
  }
  for (let i = 0; i < len; i++) { ox[a + i] = clamp(mx[i], 0, 1); oy[a + i] = clamp(my[i], 0, 1); }
}

export function focusAt(path: CamPath, time: number): { x: number; y: number } {
  const { t, x, y, seg, cuts } = path;
  const n = t.length;
  if (!n) return { x: 0.5, y: 0.42 };
  if (time <= t[0]) return { x: x[0], y: y[0] };
  if (time >= t[n - 1]) return { x: x[n - 1], y: y[n - 1] };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid] <= time) lo = mid;
    else hi = mid;
  }
  if (seg[lo] !== seg[hi]) {
    const cut = cuts[seg[lo]] ?? t[hi];
    return time < cut ? { x: x[lo], y: y[lo] } : { x: x[hi], y: y[hi] };
  }
  const f = (time - t[lo]) / (t[hi] - t[lo]);
  return { x: x[lo] + (x[hi] - x[lo]) * f, y: y[lo] + (y[hi] - y[lo]) * f };
}
