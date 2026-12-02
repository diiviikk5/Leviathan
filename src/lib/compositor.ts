// The compositor draws one output frame: reframed video, background, captions
// and overlays. Preview and export both call `drawFrame`, so they never drift.

import type { Aspect, Clip, Doc, Overlay, Source } from './types';
import { cameraPath, focusAt } from './smartcrop';
import { drawCaptions, type Page } from './captions';
import { clamp, easeOutBack } from './util';
import { lookFilter } from './look';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function aspectRatio(aspect: Aspect, src?: { width: number; height: number }): number {
  switch (aspect) {
    case '9:16': return 9 / 16;
    case '1:1': return 1;
    case '4:5': return 4 / 5;
    case '16:9': return 16 / 9;
    default: return src ? src.width / src.height : 16 / 9;
  }
}

/** Output size for a given "quality height" — the short side for portrait/square, the height for landscape. */
export function outputSize(aspect: Aspect, src: { width: number; height: number } | undefined, base: number) {
  const r = aspectRatio(aspect, src);
  let w: number, h: number;
  if (r < 1) { w = base; h = base / r; }
  else { h = base; w = base * r; }
  // Encoders want even dimensions.
  return { width: Math.round(w / 2) * 2, height: Math.round(h / 2) * 2 };
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Where in the source frame we crop from, for cover-style fits. */
export function coverCrop(src: Source, clip: Clip, doc: Doc, srcTime: number, outR: number): Rect {
  const sr = src.width / src.height;
  let w: number, h: number;
  if (sr > outR) { h = src.height; w = h * outR; }
  else { w = src.width; h = w / outR; }
  const z = Math.max(1, clip.zoom);
  w /= z; h /= z;
  let fx = 0.5, fy = 0.5;
  if (doc.format.fit === 'smart' && src.smart) {
    const f = focusAt(cameraPath(src.smart, doc.format.smoothness), srcTime);
    fx = f.x;
    // Put faces slightly above centre (headroom) when we crop vertically.
    fy = f.y + 0.08;
  }
  fx += clip.offsetX;
  fy += clip.offsetY;
  const x = clamp(fx * src.width - w / 2, 0, src.width - w);
  const y = clamp(fy * src.height - h / 2, 0, src.height - h);
  return { x, y, w, h };
}

let blurCanvas: OffscreenCanvas | null = null;

function drawBlurBackground(ctx: Ctx, img: CanvasImageSource, src: Source, W: number, H: number) {
  const bw = 54;
  const bh = Math.max(2, Math.round((bw * H) / W));
  if (!blurCanvas || blurCanvas.width !== bw || blurCanvas.height !== bh) blurCanvas = new OffscreenCanvas(bw, bh);
  const b = blurCanvas.getContext('2d')!;
  const sr = src.width / src.height;
  const outR = W / H;
  let sw: number, sh: number;
  if (sr > outR) { sh = src.height; sw = sh * outR; }
  else { sw = src.width; sh = sw / outR; }
  b.filter = 'blur(1.6px) saturate(1.25)';
  b.drawImage(img, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, -2, -2, bw + 4, bh + 4);
  b.filter = 'none';
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(blurCanvas, 0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

export interface FrameInput {
  img: CanvasImageSource | null;
  src: Source | null;
  clip: Clip | null;
  srcTime: number;
}

export interface DrawOpts {
  doc: Doc;
  W: number;
  H: number;
  t: number; // timeline time
  pages: Page[];
  images: Map<string, CanvasImageSource>;
  /** timeline length, for the progress bar */
  total?: number;
  /** skip selected overlay outline etc. (export) */
  clean?: boolean;
  selectedOverlayId?: string | null;
}

export function drawVideoLayer(ctx: Ctx, f: FrameInput, doc: Doc, W: number, H: number) {
  ctx.fillStyle = doc.format.bgColor;
  ctx.fillRect(0, 0, W, H);
  const { img, src, clip } = f;
  if (!img || !src || !clip) return;
  const filter = lookFilter(doc.look);
  ctx.save();
  ctx.filter = filter;
  drawVideoInner(ctx, img, src, clip, f.srcTime, doc, W, H);
  ctx.restore();
}

function drawVideoInner(ctx: Ctx, img: CanvasImageSource, src: Source, clip: Clip, srcTime: number, doc: Doc, W: number, H: number) {
  const fit = doc.format.fit;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (fit === 'smart' || fit === 'fill') {
    const r = coverCrop(src, clip, doc, srcTime, W / H);
    ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, W, H);
    return;
  }
  if (fit === 'blur') drawBlurBackground(ctx, img, src, W, H);
  // contain, with optional punch-in
  const sr = src.width / src.height;
  let dw: number, dh: number;
  if (sr > W / H) { dw = W; dh = W / sr; }
  else { dh = H; dw = H * sr; }
  dw *= clip.zoom; dh *= clip.zoom;
  const dx = (W - dw) / 2 + clip.offsetX * W;
  const dy = (H - dh) / 2 + clip.offsetY * H;
  ctx.drawImage(img, 0, 0, src.width, src.height, dx, dy, dw, dh);
}

export function drawFrame(ctx: Ctx, f: FrameInput, o: DrawOpts) {
  drawVideoLayer(ctx, f, o.doc, o.W, o.H);
  drawCaptions(ctx, o.pages, o.t, o.doc.captions, o.W, o.H);
  for (const ov of o.doc.overlays) {
    if (o.t < ov.start || o.t >= ov.end) continue;
    drawOverlay(ctx, ov, o.t, o.W, o.H, o.images);
  }
  if (o.doc.progress?.enabled && o.total) drawProgress(ctx, o.doc, o.t / o.total, o.W, o.H);
}

/** Retention bar: fills left→right over the length of the video. */
export function drawProgress(ctx: Ctx, doc: Doc, k: number, W: number, H: number) {
  const p = doc.progress;
  const h = Math.max(2, Math.round(p.thickness * H));
  const y = p.position === 'top' ? 0 : H - h;
  ctx.save();
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, y, W, h);
  ctx.fillStyle = p.color;
  ctx.fillRect(0, y, Math.round(clamp(k, 0, 1) * W), h);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Overlays

export function overlayFont(ov: Overlay, H: number) {
  const px = Math.max(4, ov.scale * H);
  if (ov.kind === 'emoji') return { px, font: `${px}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif` };
  return { px, font: `900 ${px}px "${ov.font ?? 'Montserrat'}"` };
}

/** Untransformed size of an overlay in output pixels. */
export function overlaySize(ctx: Ctx, ov: Overlay, H: number, images: Map<string, CanvasImageSource>) {
  if (ov.kind === 'image') {
    const img = images.get(ov.content) as (CanvasImageSource & { width: number; height: number }) | undefined;
    const h = ov.scale * H;
    const r = img ? img.width / img.height : 1;
    return { w: h * r, h };
  }
  const { px, font } = overlayFont(ov, H);
  ctx.save();
  ctx.font = font;
  const lines = ov.content.split('\n');
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
  ctx.restore();
  const pad = ov.kind === 'text' && ov.bg ? px * 0.5 : 0;
  return { w: w + pad * 2, h: px * 1.2 * lines.length + pad * 1.2 };
}

function overlayAnim(ov: Overlay, t: number) {
  const age = t - ov.start;
  const left = ov.end - t;
  let s = 1, rot = 0, dx = 0, dy = 0, a = 1;
  if (ov.anim !== 'none') {
    const inK = clamp(age / 0.28, 0, 1);
    const outK = clamp(left / 0.16, 0, 1);
    s = easeOutBack(inK) * (0.6 + 0.4 * outK);
    a = outK;
  }
  if (ov.anim === 'float') dy = Math.sin(age * 2.4) * 0.012;
  if (ov.anim === 'shake') { rot = Math.sin(age * 28) * 6 * Math.max(0.25, 1 - age); dx = Math.sin(age * 37) * 0.004; }
  if (ov.anim === 'spin') rot = age * 120;
  return { s, rot, dx, dy, a };
}

export function drawOverlay(ctx: Ctx, ov: Overlay, t: number, W: number, H: number, images: Map<string, CanvasImageSource>) {
  const an = overlayAnim(ov, t);
  const { w, h } = overlaySize(ctx, ov, H, images);
  ctx.save();
  ctx.globalAlpha = an.a;
  ctx.translate((ov.x + an.dx) * W, (ov.y + an.dy) * H);
  ctx.rotate(((ov.rotation + an.rot) * Math.PI) / 180);
  ctx.scale(an.s, an.s);
  if (ov.kind === 'image') {
    const img = images.get(ov.content);
    if (img) ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    const { px, font } = overlayFont(ov, H);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (ov.kind === 'text' && ov.bg) {
      ctx.fillStyle = ov.bg;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, px * 0.3);
      ctx.fill();
    }
    const lines = ov.content.split('\n');
    lines.forEach((line, i) => {
      const ly = (i - (lines.length - 1) / 2) * px * 1.2;
      if (ov.kind === 'text') {
        if (!ov.bg) {
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(0,0,0,0.9)';
          ctx.lineWidth = px * 0.22;
          ctx.strokeText(line, 0, ly);
        }
        ctx.fillStyle = ov.color ?? '#fff';
      } else {
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = px * 0.12;
        ctx.shadowOffsetY = px * 0.04;
      }
      ctx.fillText(line, 0, ly + (ov.kind === 'emoji' ? px * 0.06 : 0));
    });
  }
  ctx.restore();
}

/** Hit-test overlays (top-most first) in output-pixel space. */
export function hitOverlay(ctx: Ctx, doc: Doc, t: number, px: number, py: number, W: number, H: number, images: Map<string, CanvasImageSource>): Overlay | null {
  for (let i = doc.overlays.length - 1; i >= 0; i--) {
    const ov = doc.overlays[i];
    if (t < ov.start || t >= ov.end) continue;
    const { w, h } = overlaySize(ctx, ov, H, images);
    const cx = ov.x * W, cy = ov.y * H;
    const a = (-ov.rotation * Math.PI) / 180;
    const lx = (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a);
    const ly = (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a);
    if (Math.abs(lx) <= w / 2 + 8 && Math.abs(ly) <= h / 2 + 8) return ov;
  }
  return null;
}
