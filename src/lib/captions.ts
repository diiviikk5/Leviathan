// Caption layout + rendering. The same code draws the live preview and the
// exported frames, so what you see is exactly what you get.

import type { CaptionPreset, CaptionStyle, Doc, Word } from './types';
import { layoutClips, srcToOut, type Layout } from './timing';
import { clamp, easeOutBack, easeOutCubic } from './util';

export const CAPTION_FONTS = [
  { id: 'Montserrat', label: 'Montserrat', weights: [600, 700, 800, 900] },
  { id: 'Anton', label: 'Anton', weights: [400] },
  { id: 'Bebas Neue', label: 'Bebas Neue', weights: [400] },
  { id: 'Poppins', label: 'Poppins', weights: [600, 700, 800, 900] },
  { id: 'Permanent Marker', label: 'Marker', weights: [400] },
  { id: 'Inter Variable', label: 'Inter', weights: [600, 700, 800, 900] },
] as const;

export const DEFAULT_CAPTIONS: CaptionStyle = {
  enabled: true,
  preset: 'punch',
  font: 'Montserrat',
  weight: 900,
  size: 0.072,
  color: '#ffffff',
  accent: '#ffe14d',
  stroke: '#000000',
  strokeWidth: 0.16,
  y: 0.7,
  maxWords: 3,
  uppercase: true,
  anim: 'pop',
  shadow: true,
};

export const CAPTION_PRESETS: Record<CaptionPreset, { label: string; style: Partial<CaptionStyle> }> = {
  punch: {
    label: 'Punch',
    style: { font: 'Montserrat', weight: 900, uppercase: true, color: '#ffffff', accent: '#ffe14d', stroke: '#000000', strokeWidth: 0.16, maxWords: 3, anim: 'pop', size: 0.072, shadow: true },
  },
  glow: {
    label: 'Neon',
    style: { font: 'Poppins', weight: 800, uppercase: false, color: '#ffffff', accent: '#3cf0c8', stroke: '#000000', strokeWidth: 0.08, maxWords: 4, anim: 'bounce', size: 0.066, shadow: true },
  },
  boxed: {
    label: 'Boxed',
    style: { font: 'Montserrat', weight: 800, uppercase: false, color: '#ffffff', accent: '#7c5cff', stroke: '#000000', strokeWidth: 0, maxWords: 4, anim: 'pop', size: 0.06, shadow: false },
  },
  karaoke: {
    label: 'Karaoke',
    style: { font: 'Poppins', weight: 900, uppercase: true, color: '#ffffff', accent: '#ff4d8d', stroke: '#000000', strokeWidth: 0.14, maxWords: 5, anim: 'rise', size: 0.062, shadow: true },
  },
  minimal: {
    label: 'Minimal',
    style: { font: 'Inter Variable', weight: 600, uppercase: false, color: '#ffffff', accent: '#ffffff', stroke: '#000000', strokeWidth: 0, maxWords: 7, anim: 'rise', size: 0.048, shadow: false },
  },
  typewriter: {
    label: 'Word by word',
    style: { font: 'Anton', weight: 400, uppercase: true, color: '#ffffff', accent: '#ffffff', stroke: '#000000', strokeWidth: 0.12, maxWords: 4, anim: 'pop', size: 0.085, shadow: true },
  },
  marker: {
    label: 'Highlighter',
    style: { font: 'Montserrat', weight: 900, uppercase: true, color: '#ffffff', accent: '#ff3d3d', stroke: '#000000', strokeWidth: 0.12, maxWords: 3, anim: 'pop', size: 0.07, shadow: true },
  },
};

export interface TWord {
  text: string;
  start: number; // timeline time
  end: number;
  id: string;
}

export interface Page {
  words: TWord[];
  start: number;
  end: number;
}

/** Map source-time words through the edit (cuts + speed) into timeline time. */
export function timelineWords(doc: Doc, layout: Layout = layoutClips(doc.clips)): TWord[] {
  const out: TWord[] = [];
  const bySource = new Map<string, Word[]>();
  for (const w of doc.words) {
    if (w.hidden || !w.text.trim()) continue;
    let arr = bySource.get(w.sourceId);
    if (!arr) bySource.set(w.sourceId, (arr = []));
    arr.push(w);
  }
  doc.clips.forEach((clip, i) => {
    const words = bySource.get(clip.sourceId);
    if (!words) return;
    for (const w of words) {
      const mid = (w.start + w.end) / 2;
      // A word belongs to the clip if its midpoint survives the cut.
      if (mid < clip.in || mid >= clip.out) continue;
      const s = Math.max(w.start, clip.in);
      const e = Math.min(w.end, clip.out);
      out.push({
        id: w.id,
        text: w.text.trim(),
        start: layout.starts[i] + srcToOut(clip, s),
        end: layout.starts[i] + srcToOut(clip, e),
      });
    }
  });
  out.sort((a, b) => a.start - b.start);
  return out;
}

const SENTENCE_END = /[.!?…]["')\]]?$/;
const CLAUSE_END = /[,;:]$/;

export function buildPages(words: TWord[], maxWords: number): Page[] {
  const pages: Page[] = [];
  let cur: TWord[] = [];
  const maxChars = Math.max(10, maxWords * 7);
  const flush = () => {
    if (cur.length) pages.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = cur[cur.length - 1];
    if (prev) {
      const gap = w.start - prev.end;
      const chars = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
      if (cur.length >= maxWords || gap > 0.6 || SENTENCE_END.test(prev.text) || chars > maxChars || (CLAUSE_END.test(prev.text) && cur.length >= 2)) flush();
    }
    cur.push(w);
  }
  flush();
  // Hold each page on screen until the next one starts (max +0.5s) to avoid flicker.
  for (let i = 0; i < pages.length; i++) {
    const next = pages[i + 1];
    const hold = pages[i].end + 0.5;
    pages[i].end = next ? Math.min(next.start, Math.max(pages[i].end, Math.min(hold, next.start))) : hold;
  }
  return pages;
}

export function pageAt(pages: Page[], t: number): Page | null {
  let lo = 0;
  let hi = pages.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = pages[mid];
    if (t < p.start) hi = mid - 1;
    else if (t >= p.end) lo = mid + 1;
    else return p;
  }
  return null;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Pop curve: 0 → overshoot → settle, over ~0.18s */
const popScale = (dt: number) => (dt < 0 ? 0 : dt > 0.18 ? 1 : easeOutBack(dt / 0.18));

export function drawCaptions(ctx: Ctx, pages: Page[], t: number, s: CaptionStyle, W: number, H: number) {
  if (!s.enabled) return;
  const page = pageAt(pages, t);
  if (!page) return;
  const px = Math.round(s.size * W);
  const font = `${s.weight} ${px}px "${s.font}"`;
  ctx.save();
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const isTypewriter = s.preset === 'typewriter';
  const words = page.words.map((w) => ({ ...w, label: s.uppercase ? w.text.toUpperCase() : w.text }));
  // Outlines eat into the gap between words, so widen it by the stroke.
  const space = ctx.measureText(' ').width * (s.preset === 'boxed' ? 1.25 : 1) + px * s.strokeWidth * 1.1;
  const widths = words.map((w) => ctx.measureText(w.label).width);

  // Greedy wrap into lines no wider than 86% of the frame.
  const maxW = W * 0.86;
  const lines: number[][] = [];
  let line: number[] = [];
  let lw = 0;
  words.forEach((_, i) => {
    const add = (line.length ? space : 0) + widths[i];
    if (line.length && lw + add > maxW) {
      lines.push(line);
      line = [];
      lw = 0;
    }
    lw += (line.length ? space : 0) + widths[i];
    line.push(i);
  });
  if (line.length) lines.push(line);

  const lineH = px * (s.preset === 'boxed' ? 1.45 : 1.18);
  const blockH = lineH * lines.length;
  const cy = clamp(s.y, 0.08, 0.92) * H;
  let top = cy - blockH / 2;

  // Page entrance animation.
  const age = t - page.start;
  let pageScale = 1;
  let alpha = 1;
  let dy = 0;
  if (s.anim === 'pop') pageScale = 0.82 + 0.18 * popScale(age);
  if (s.anim === 'rise') {
    const k = easeOutCubic(clamp(age / 0.22, 0, 1));
    alpha = k;
    dy = (1 - k) * px * 0.5;
  }
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2, cy + dy);
  ctx.scale(pageScale, pageScale);
  ctx.translate(-W / 2, -cy);

  // Active word = last word that has started.
  let active = -1;
  for (let i = 0; i < words.length; i++) if (t >= words[i].start) active = i;

  if (s.preset === 'minimal') {
    const widest = Math.max(...lines.map((l) => l.reduce((n, i, k) => n + widths[i] + (k ? space : 0), 0)));
    const padX = px * 0.6;
    const padY = px * 0.35;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, W / 2 - widest / 2 - padX, top - padY, widest + padX * 2, blockH + padY * 2, px * 0.4);
    ctx.fill();
  }

  if (s.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = px * 0.18;
    ctx.shadowOffsetY = px * 0.06;
  }

  for (const ln of lines) {
    const lineWidth = ln.reduce((n, i, k) => n + widths[i] + (k ? space : 0), 0);
    let x = W / 2 - lineWidth / 2;
    const y = top + lineH / 2;

    if (s.preset === 'boxed') {
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(10,10,14,0.78)';
      roundRect(ctx, x - px * 0.4, y - lineH / 2 + px * 0.05, lineWidth + px * 0.8, lineH - px * 0.1, px * 0.28);
      ctx.fill();
      ctx.restore();
    }

    for (const i of ln) {
      const w = words[i];
      const width = widths[i];
      const isActive = i === active;
      const spoken = i <= active;
      if (isTypewriter && !spoken) {
        x += width + space;
        continue;
      }
      let scale = 1;
      let wy = y;
      const wAge = t - w.start;
      if (isActive && (s.preset === 'punch' || s.preset === 'marker')) scale = 1 + 0.12 * Math.max(0, 1 - Math.abs(popScale(wAge) - 1) * 4) + 0.06;
      if (isTypewriter) scale = 0.6 + 0.4 * popScale(wAge);
      if (s.anim === 'bounce' && isActive) wy -= Math.sin(clamp(wAge / 0.25, 0, 1) * Math.PI) * px * 0.18;

      ctx.save();
      const cx = x + width / 2;
      ctx.translate(cx, wy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -wy);

      let fill = s.color;
      if (s.preset === 'punch' || s.preset === 'glow') fill = isActive ? s.accent : s.color;
      if (s.preset === 'karaoke') fill = spoken ? s.accent : s.color;

      if (s.preset === 'marker' && isActive) {
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = s.accent;
        const padX = px * 0.16;
        roundRect(ctx, x - padX, wy - px * 0.58, width + padX * 2, px * 1.1, px * 0.14);
        ctx.fill();
        ctx.restore();
      }
      if (s.preset === 'boxed' && isActive) {
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = s.accent;
        const padX = px * 0.2;
        roundRect(ctx, x - padX, wy - px * 0.6, width + padX * 2, px * 1.18, px * 0.22);
        ctx.fill();
        ctx.restore();
      }

      if (s.strokeWidth > 0) {
        ctx.strokeStyle = s.stroke;
        ctx.lineWidth = px * s.strokeWidth * 2;
        ctx.strokeText(w.label, x, wy);
        ctx.shadowColor = 'transparent';
      }
      if (s.preset === 'glow' && isActive) {
        ctx.shadowColor = s.accent;
        ctx.shadowBlur = px * 0.6;
        ctx.shadowOffsetY = 0;
      }
      if (s.preset === 'karaoke' && !spoken) ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = fill;
      ctx.fillText(w.label, x, wy);
      ctx.restore();
      x += width + space;
    }
    top += lineH;
  }
  ctx.restore();
}

/** Ensure every caption font is loaded before the first canvas draw. */
export async function loadCaptionFonts() {
  const loads: Promise<unknown>[] = [];
  for (const f of CAPTION_FONTS) for (const w of f.weights) loads.push(document.fonts.load(`${w} 48px "${f.id}"`));
  await Promise.allSettled(loads);
}
