// Colour looks. Each look is a CSS/canvas filter string scaled by intensity, so the
// exact same string styles the panel thumbnails (CSS) and the frames (canvas 2D).

import type { Look, LookPreset } from './types';

const r = (n: number) => Math.round(n * 1000) / 1000;

const BUILD: Record<LookPreset, (k: number) => string> = {
  none: () => 'none',
  vivid: (k) => `saturate(${r(1 + 0.45 * k)}) contrast(${r(1 + 0.08 * k)})`,
  punchy: (k) => `contrast(${r(1 + 0.25 * k)}) saturate(${r(1 + 0.25 * k)}) brightness(${r(1 - 0.03 * k)})`,
  warm: (k) => `sepia(${r(0.3 * k)}) saturate(${r(1 + 0.2 * k)}) hue-rotate(${r(-10 * k)}deg) brightness(${r(1 + 0.02 * k)})`,
  cool: (k) => `hue-rotate(${r(14 * k)}deg) saturate(${r(1 + 0.1 * k)}) brightness(${r(1 + 0.03 * k)})`,
  film: (k) => `contrast(${r(1 + 0.12 * k)}) saturate(${r(1 - 0.2 * k)}) sepia(${r(0.18 * k)})`,
  fade: (k) => `contrast(${r(1 - 0.15 * k)}) brightness(${r(1 + 0.08 * k)}) saturate(${r(1 - 0.2 * k)})`,
  mono: (k) => `grayscale(${r(k)}) contrast(${r(1 + 0.1 * k)})`,
  noir: (k) => `grayscale(${r(k)}) contrast(${r(1 + 0.45 * k)}) brightness(${r(1 - 0.06 * k)})`,
};

export const LOOKS: { id: LookPreset; label: string }[] = [
  { id: 'none', label: 'Original' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'punchy', label: 'Punchy' },
  { id: 'warm', label: 'Golden' },
  { id: 'cool', label: 'Cool' },
  { id: 'film', label: 'Film' },
  { id: 'fade', label: 'Faded' },
  { id: 'mono', label: 'Mono' },
  { id: 'noir', label: 'Noir' },
];

export function lookFilter(look: Look | undefined, preset: LookPreset = look?.preset ?? 'none'): string {
  if (!look || preset === 'none' || look.intensity <= 0) return 'none';
  return BUILD[preset](Math.min(1, Math.max(0, look.intensity)));
}
