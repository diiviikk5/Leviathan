export const uid = (p = '') => p + Math.random().toString(36).slice(2, 10);

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 75.3 → "1:15.30" (centiseconds) or "1:15" when short */
export function fmtTime(t: number, precise = false): string {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const base = `${m}:${s.toString().padStart(2, '0')}`;
  if (!precise) return base;
  const cs = Math.floor((t % 1) * 100);
  return `${base}.${cs.toString().padStart(2, '0')}`;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export const yieldToUI = () => new Promise<void>((r) => setTimeout(r, 0));
