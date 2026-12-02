// Pull-chain light switch (after Piixpal's "bulb"): a beaded chain hangs from the
// top of the screen with a pixel bulb on the end. Pull it down and let go — or just
// click it — and the lights go out. The bulb glows while the lights are on.

import { useEffect, useMemo, useRef } from 'react';
import { setTheme, useTheme } from '../lib/theme';

// ── pixel sprite (11×15) ─────────────────────────────────────────────────────
const W = 11, H = 15;
type Cell = string | null;

function buildSprite(face: 'open' | 'squeeze'): Cell[][] {
  const g: Cell[][] = Array.from({ length: H }, () => Array<Cell>(W).fill(null));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (x >= 4 && x <= 6 && y >= 1 && y <= 3) g[y][x] = y === 2 ? 'M' : 'm';
      else {
        const dx = (x + 0.5 - 5.5) / 4.6, dy = (y + 0.5 - 9.1) / 4.5;
        if (dx * dx + dy * dy <= 1) g[y][x] = 'g';
      }
    }
  // outline
  const out = g.map((r) => r.slice());
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (g[y][x]) continue;
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => g[y + b]?.[x + a]);
      if (n) out[y][x] = 'k';
    }
  const put = (x: number, y: number, c: string) => { if (out[y]?.[x] !== undefined) out[y][x] = c; };
  put(3, 6, 'G'); put(2, 7, 'G'); put(3, 7, 'G'); put(2, 8, 'G');
  if (face === 'open') { put(4, 8, 'e'); put(4, 9, 'e'); put(7, 8, 'e'); put(7, 9, 'e'); }
  else { put(3, 8, 'e'); put(4, 9, 'e'); put(7, 8, 'e'); put(6, 9, 'e'); }
  put(5, 11, 'e'); put(6, 11, 'e');
  put(3, 10, 'p'); put(8, 10, 'p');
  return out;
}

const PAL_ON: Record<string, string> = { k: '#17121f', e: '#17121f', m: '#b9b3c4', M: '#7d768a', g: '#ffe066', G: '#fffbe0', p: '#ff9fb5' };
const PAL_OFF: Record<string, string> = { ...PAL_ON, g: '#d9d4e3', G: '#f3f0fa' };

function Sprite({ cells, pal, px }: { cells: Cell[][]; pal: Record<string, string>; px: number }) {
  return (
    <svg width={W * px} height={H * px} viewBox={`0 0 ${W} ${H}`} shapeRendering="crispEdges" style={{ display: 'block' }}>
      {cells.flatMap((row, y) => row.map((c, x) => (c ? <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={pal[c]} /> : null)))}
    </svg>
  );
}

// ── chain physics ────────────────────────────────────────────────────────────
interface P { x: number; y: number; px: number; py: number }

export function Bulb({ length = 90, className, style }: { length?: number; className?: string; style?: React.CSSProperties }) {
  const theme = useTheme();
  const dark = theme === 'dark';
  const px = 3;
  const BW = W * px, BH = H * px;
  const N = 10;
  const L = length / N;

  const open = useMemo(() => buildSprite('open'), []);
  const squeeze = useMemo(() => buildSprite('squeeze'), []);

  const chainRef = useRef<SVGPolylineElement>(null);
  const bulbRef = useRef<HTMLButtonElement>(null);
  const faceRef = useRef<{ squeeze: boolean }>({ squeeze: false });
  const spriteOpen = useRef<HTMLDivElement>(null);
  const spriteSqueeze = useRef<HTMLDivElement>(null);
  const pts = useRef<P[]>(Array.from({ length: N + 1 }, (_, i) => ({ x: 0, y: i * L, px: 0, py: i * L })));
  const held = useRef<{ id: number; sx: number; sy: number; x: number; y: number; moved: boolean; ox: number; oy: number } | null>(null);
  const tug = useRef(0);
  const kick = useRef<() => void>(() => {});
  const darkRef = useRef(dark);
  darkRef.current = dark;

  useEffect(() => {
    let raf = 0;
    let running = false;
    let last = performance.now();
    let still = 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      const P = pts.current;
      const g = 1500;
      let energy = 0;
      for (let i = 1; i <= N; i++) {
        const p = P[i];
        const vx = (p.x - p.px) * 0.985, vy = (p.y - p.py) * 0.985;
        energy += Math.abs(vx) + Math.abs(vy);
        p.px = p.x; p.py = p.y;
        p.x += vx; p.y += vy + g * dt * dt;
      }
      if (tug.current > 0) {
        tug.current -= dt;
        if (tug.current > 0.2) P[N].y += 260 * dt;
      }
      const end = P[N];
      const h = held.current;
      if (h) {
        const d = Math.hypot(h.x, h.y) || 1;
        const k = Math.min(1, (length * 1.45) / d);
        end.x = end.px = h.x * k;
        end.y = end.py = h.y * k;
      }
      for (let it = 0; it < 10; it++) {
        for (let i = 0; i < N; i++) {
          const p = P[i], q = P[i + 1];
          const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.001;
          const rest = h ? Math.max(L, Math.min(d, L * 1.45)) : L;
          const diff = (d - rest) / d;
          const last2 = i + 1 === N && !!h;
          const wp = i === 0 ? 0 : last2 ? 1 : 0.5;
          const wq = last2 ? 0 : i === 0 ? 1 : 0.5;
          p.x += dx * diff * wp; p.y += dy * diff * wp;
          q.x -= dx * diff * wq; q.y -= dy * diff * wq;
        }
        P[0].x = 0; P[0].y = 0;
      }
      if (reduced && !h) P.forEach((p, i) => { p.x = p.px = 0; p.y = p.py = i * L; });

      chainRef.current?.setAttribute('points', P.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
      const pe = P[N - 1];
      const ang = Math.max(-50, Math.min(50, (-Math.atan2(end.x - pe.x, end.y - pe.y) * 180) / Math.PI));
      if (bulbRef.current) bulbRef.current.style.transform = `translate(${end.x - BW / 2}px, ${end.y - 3}px) rotate(${ang}deg)`;
      const sq = !!h?.moved;
      if (sq !== faceRef.current.squeeze) {
        faceRef.current.squeeze = sq;
        if (spriteOpen.current) spriteOpen.current.style.display = sq ? 'none' : 'block';
        if (spriteSqueeze.current) spriteSqueeze.current.style.display = sq ? 'block' : 'none';
      }

      still = energy < 0.05 && !h && tug.current <= 0 ? still + 1 : 0;
      if (still > 20) {
        running = false;
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    kick.current = () => {
      still = 0;
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    // gentle sway on mount
    pts.current[N].x += 10;
    kick.current();
    return () => cancelAnimationFrame(raf);
  }, [L, length, BW]);

  const toggle = () => setTheme(darkRef.current ? 'light' : 'dark');

  const onDown = (e: React.PointerEvent) => {
    if (e.button > 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const end = pts.current[N];
    held.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: end.x, y: end.y, moved: false, ox: end.x - e.clientX, oy: end.y - e.clientY };
    kick.current();
  };
  const onMove = (e: React.PointerEvent) => {
    const h = held.current;
    if (!h || h.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - h.sx, e.clientY - h.sy) > 4) h.moved = true;
    h.x = e.clientX + h.ox;
    h.y = e.clientY + h.oy;
  };
  const onUp = (e: React.PointerEvent) => {
    const h = held.current;
    if (!h || h.id !== e.pointerId) return;
    held.current = null;
    if (!h.moved) {
      tug.current = 0.35;
      toggle();
    } else {
      const P = pts.current;
      let total = 0;
      for (let i = 1; i <= N; i++) total += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
      if (total - length > 22) toggle();
    }
    kick.current();
  };

  return (
    <div className={className} style={{ position: 'fixed', width: 0, height: 0, zIndex: 45, ...style }}>
      <svg aria-hidden style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'visible', pointerEvents: 'none' }}>
        <polyline ref={chainRef} fill="none" stroke="#8b8597" strokeWidth={3} strokeDasharray="3 2" strokeLinecap="butt" />
      </svg>
      <button
        ref={bulbRef}
        type="button"
        aria-label={dark ? 'Turn the lights on' : 'Turn the lights off'}
        title={dark ? 'Pull for light mode' : 'Pull for dark mode'}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            tug.current = 0.35;
            toggle();
            kick.current();
          }
        }}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: BW,
          height: BH,
          padding: 0,
          border: 0,
          background: 'none',
          cursor: 'grab',
          transformOrigin: '50% 0',
          touchAction: 'none',
          filter: dark ? 'none' : 'drop-shadow(0 0 6px rgba(255,214,90,.95))',
          transition: 'filter .3s',
        }}
      >
        <div ref={spriteOpen}>
          <Sprite cells={open} pal={dark ? PAL_OFF : PAL_ON} px={px} />
        </div>
        <div ref={spriteSqueeze} style={{ display: 'none' }}>
          <Sprite cells={squeeze} pal={dark ? PAL_OFF : PAL_ON} px={px} />
        </div>
      </button>
    </div>
  );
}
