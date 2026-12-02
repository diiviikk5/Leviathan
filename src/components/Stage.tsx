import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronFirst, ChevronLast, Crosshair, LayoutTemplate, Loader2, Move, Pause, Play, Repeat, ScanFace } from 'lucide-react';
import { useStore } from '../lib/store';
import { Player } from '../lib/player';
import { aspectRatio, hitOverlay, overlaySize } from '../lib/compositor';
import { layoutClips, locate } from '../lib/timing';
import { clamp, fmtTime } from '../lib/util';
import { cx } from './ui';

let activePlayer: Player | null = null;
// Text measuring for hit-testing/handles never needs the live canvas.
const measure = new OffscreenCanvas(1, 1).getContext('2d')!;

function TimeReadout() {
  const time = useStore((s) => s.time);
  const total = useStore((s) => layoutClips(s.doc.clips).total);
  return (
    <div className="tnum inline-flex items-center rounded-[9px] border-2 border-ink bg-card px-2.5 py-1 font-mono text-[12.5px] font-semibold shadow-[0_2px_0_0_var(--ink)]">
      <span className="text-fg">{fmtTime(time, true)}</span>
      <span className="text-mute"> / {fmtTime(total, true)}</span>
    </div>
  );
}

/** Where platform UI (buttons, captions, handle) covers a vertical video. Preview-only. */
function SafeZones() {
  const zone = 'absolute bg-[repeating-linear-gradient(45deg,rgba(255,84,112,0.22)_0_6px,rgba(255,84,112,0.08)_6px_12px)] border border-danger/40';
  const label = 'absolute left-1.5 top-1 font-pix text-[8.5px] uppercase text-white';
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-md">
      <div className={zone} style={{ left: 0, right: 0, top: 0, height: '9%' }}>
        <span className={label}>Top bar</span>
      </div>
      <div className={zone} style={{ right: 0, width: '15%', top: '42%', height: '40%' }}>
        <span className={label}>Buttons</span>
      </div>
      <div className={zone} style={{ left: 0, right: 0, bottom: 0, height: '18%' }}>
        <span className={label}>Caption · username · audio</span>
      </div>
    </div>
  );
}

function Transport({ loop, setLoop, safe, setSafe, vertical }: { loop: boolean; setLoop: (v: boolean) => void; safe: boolean; setSafe: (v: boolean) => void; vertical: boolean }) {
  const playing = useStore((s) => s.playing);
  const { togglePlay, setTime } = useStore.getState();
  return (
    <div className="flex h-[68px] shrink-0 items-center justify-center gap-5 border-t-2 border-ink bg-paper">
      <div className="flex w-[180px] justify-end">
        <TimeReadout />
      </div>
      <div className="flex items-center gap-1">
        <button className="btn-ghost h-10 w-10 px-0" title="Go to start (Home)" onClick={() => setTime(0)}>
          <ChevronFirst className="h-4 w-4" />
        </button>
        <button
          className="btn-accent h-12 w-12 rounded-full px-0"
          onClick={togglePlay}
          title="Play / pause (Space)"
        >
          {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
        </button>
        <button
          className="btn-ghost h-10 w-10 px-0"
          title="Go to end (End)"
          onClick={() => setTime(layoutClips(useStore.getState().doc.clips).total)}
        >
          <ChevronLast className="h-4 w-4" />
        </button>
      </div>
      <div className="flex w-[180px] gap-1.5">
        <button className={cx('btn h-9 w-9 px-0', loop && 'bg-lime text-[#17121f]')} onClick={() => setLoop(!loop)} title="Loop playback">
          <Repeat className="h-4 w-4" />
        </button>
        {vertical && (
          <button className={cx('btn h-9 w-9 px-0', safe && 'bg-heart text-white')} onClick={() => setSafe(!safe)} title="Show TikTok / Reels / Shorts safe zones">
            <LayoutTemplate className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function SmartBadge() {
  const job = useStore((s) => s.smartJob);
  const fit = useStore((s) => s.doc.format.fit);
  if (fit !== 'smart' || job.status === 'idle') return null;
  return (
    <div className="chip absolute left-4 top-4 z-10">
      {job.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanFace className="h-3.5 w-3.5" />}
      {job.message}
    </div>
  );
}

type Drag =
  | { kind: 'overlay'; id: string; dx: number; dy: number }
  | { kind: 'overlay-scale'; id: string; cx: number; cy: number; d0: number; s0: number }
  | { kind: 'overlay-rotate'; id: string; cx: number; cy: number }
  | { kind: 'captions'; dy: number }
  | { kind: 'reframe'; clipId: string; x0: number; y0: number; ox: number; oy: number };

export function Stage() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [loop, setLoop] = useState(false);
  const [safe, setSafe] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);

  const aspect = useStore((s) => s.doc.format.aspect);
  const firstSrc = useStore((s) => s.sources[s.doc.clips[0]?.sourceId]);
  const ratio = aspectRatio(aspect, firstSrc);
  const selectedOverlay = useStore((s) => s.doc.overlays.find((o) => o.id === s.selectedOverlayId) ?? null);
  const time = useStore((s) => (s.selectedOverlayId ? s.time : 0));

  useEffect(() => {
    const p = new Player(canvas.current!);
    activePlayer = p;
    if (import.meta.env.DEV) (window as unknown as { __lvPlayer: Player }).__lvPlayer = p;
    return () => {
      p.destroy();
      activePlayer = null;
    };
  }, []);

  // Loop playback.
  useEffect(() => {
    if (!loop) return;
    return useStore.subscribe((s, prev) => {
      if (prev.playing && !s.playing && s.time >= layoutClips(s.doc.clips).total - 0.05) {
        useStore.setState({ time: 0, playing: true });
      }
    });
  }, [loop]);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => {
      const pad = 36;
      const aw = el.clientWidth - pad * 2;
      const ah = el.clientHeight - pad * 2;
      let w = aw, h = aw / ratio;
      if (h > ah) { h = ah; w = ah * ratio; }
      setBox({ w: Math.max(10, Math.floor(w)), h: Math.max(10, Math.floor(h)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratio]);

  useEffect(() => {
    if (!activePlayer || !box.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // Render at display resolution (crisp) but cap at 1080p-equivalent for speed.
    const scale = Math.min(dpr, 1080 / Math.min(box.w, box.h));
    activePlayer.resize(Math.round(box.w * scale), Math.round(box.h * scale));
  }, [box]);

  const toCanvas = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const p = activePlayer!;
    return { x: ((e.clientX - r.left) / r.width) * p.W, y: ((e.clientY - r.top) / r.height) * p.H, r };
  };

  const onDown = (e: React.PointerEvent) => {
    if (!activePlayer) return;
    const st = useStore.getState();
    const { x, y } = toCanvas(e);
    const p = activePlayer;
    const ov = hitOverlay(measure, st.doc, st.time, x, y, p.W, p.H, p.images);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (ov) {
      st.selectOverlay(ov.id);
      drag.current = { kind: 'overlay', id: ov.id, dx: x / p.W - ov.x, dy: y / p.H - ov.y };
      return;
    }
    st.selectOverlay(null);
    const cap = st.doc.captions;
    const capY = cap.y * p.H;
    if (cap.enabled && st.doc.words.length && Math.abs(y - capY) < cap.size * p.W * 1.3) {
      drag.current = { kind: 'captions', dy: y / p.H - cap.y };
      return;
    }
    const { index } = locate(layoutClips(st.doc.clips), st.time);
    const clip = st.doc.clips[index];
    if (clip) drag.current = { kind: 'reframe', clipId: clip.id, x0: x, y0: y, ox: clip.offsetX, oy: clip.offsetY };
  };

  const onMove = (e: React.PointerEvent) => {
    if (!activePlayer) return;
    const p = activePlayer;
    const { x, y } = toCanvas(e);
    const d = drag.current;
    const st = useStore.getState();
    if (!d) {
      // Hover hints.
      const ov = hitOverlay(measure, st.doc, st.time, x, y, p.W, p.H, p.images);
      const cap = st.doc.captions;
      if (ov) setHint('Drag to move');
      else if (cap.enabled && st.doc.words.length && Math.abs(y - cap.y * p.H) < cap.size * p.W * 1.3) setHint('Drag captions up or down');
      else setHint(st.doc.format.fit === 'smart' ? 'Drag to nudge the framing' : 'Drag to reframe');
      return;
    }
    if (d.kind === 'overlay') {
      st.commit((doc) => {
        const o = doc.overlays.find((q) => q.id === d.id);
        if (o) { o.x = clamp(x / p.W - d.dx, 0, 1); o.y = clamp(y / p.H - d.dy, 0, 1); }
      }, `move-${d.id}`);
    } else if (d.kind === 'overlay-scale') {
      const dist = Math.hypot(x - d.cx, y - d.cy);
      st.commit((doc) => {
        const o = doc.overlays.find((q) => q.id === d.id);
        if (o) o.scale = clamp((d.s0 * dist) / d.d0, 0.02, 0.8);
      }, `scale-${d.id}`);
    } else if (d.kind === 'overlay-rotate') {
      const ang = (Math.atan2(y - d.cy, x - d.cx) * 180) / Math.PI + 90;
      st.commit((doc) => {
        const o = doc.overlays.find((q) => q.id === d.id);
        if (o) o.rotation = Math.round(e.shiftKey ? Math.round(ang / 15) * 15 : ang);
      }, `rot-${d.id}`);
    } else if (d.kind === 'captions') {
      st.commit((doc) => void (doc.captions.y = clamp(y / p.H - d.dy, 0.08, 0.92)), 'cap-y');
    } else if (d.kind === 'reframe') {
      const clip = st.doc.clips.find((c) => c.id === d.clipId);
      const src = clip && st.sources[clip.sourceId];
      if (!clip || !src) return;
      // Dragging the picture right should move the crop window left.
      const cover = st.doc.format.fit === 'smart' || st.doc.format.fit === 'fill';
      const sx = cover ? -(x - d.x0) / p.W * (p.W / p.H) / (src.width / src.height) : (x - d.x0) / p.W;
      const sy = cover ? -(y - d.y0) / p.H : (y - d.y0) / p.H;
      st.commit((doc) => {
        const c = doc.clips.find((q) => q.id === d.clipId);
        if (c) { c.offsetX = clamp(d.ox + sx, -1, 1); c.offsetY = clamp(d.oy + sy, -1, 1); }
      }, `reframe-${d.clipId}`);
    }
  };

  const onUp = () => {
    drag.current = null;
  };

  // Handles for the selected overlay (DOM, positioned over the canvas).
  let handles: React.ReactNode = null;
  if (selectedOverlay && activePlayer && box.w && time >= selectedOverlay.start && time < selectedOverlay.end) {
    const p = activePlayer;
    const sz = overlaySize(measure, selectedOverlay, p.H, p.images);
    const k = box.w / p.W;
    const w = sz.w * k + 16, h = sz.h * k + 16;
    const startHandle = (kind: 'overlay-scale' | 'overlay-rotate') => (e: React.PointerEvent) => {
      e.stopPropagation();
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      const cx = selectedOverlay.x * p.W, cy = selectedOverlay.y * p.H;
      const { x, y } = toCanvas(e);
      drag.current = kind === 'overlay-scale'
        ? { kind, id: selectedOverlay.id, cx, cy, d0: Math.max(4, Math.hypot(x - cx, y - cy)), s0: selectedOverlay.scale }
        : { kind, id: selectedOverlay.id, cx, cy };
    };
    handles = (
      <div
        className="pointer-events-none absolute"
        style={{ left: selectedOverlay.x * box.w, top: selectedOverlay.y * box.h, width: w, height: h, transform: `translate(-50%,-50%) rotate(${selectedOverlay.rotation}deg)` }}
      >
        <div className="absolute inset-0 rounded-md border-2 border-dashed border-lime shadow-[0_0_0_2px_#17121f]" />
        <div
          onPointerDown={startHandle('overlay-scale')}
          onPointerMove={onMove}
          onPointerUp={onUp}
          className="pointer-events-auto absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-[4px] border-2 border-[#17121f] bg-lime"
        />
        <div
          onPointerDown={startHandle('overlay-rotate')}
          onPointerMove={onMove}
          onPointerUp={onUp}
          className="pointer-events-auto absolute -top-6 left-1/2 h-3 w-3 -translate-x-1/2 cursor-grab rounded-full border-2 border-[#17121f] bg-lime"
        />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col dotgrid">
      <div ref={wrap} className="relative min-h-0 flex-1">
        <SmartBadge />
        <div className="absolute inset-0 grid place-items-center">
          <div className="relative" style={{ width: box.w, height: box.h }}>
            <canvas
              ref={canvas}
              className="block h-full w-full rounded-[10px] frame-shadow"
              style={{ cursor: hint === 'Drag to move' ? 'move' : hint?.startsWith('Drag captions') ? 'ns-resize' : 'grab' }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerLeave={() => !drag.current && setHint(null)}
            />
            {safe && aspect === '9:16' && <SafeZones />}
            {handles}
            {hint && (
              <div className="pointer-events-none absolute -bottom-9 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap font-pix text-[9.5px] uppercase text-dim">
                {hint.startsWith('Drag to nudge') ? <Crosshair className="h-3 w-3" /> : <Move className="h-3 w-3" />} {hint}
              </div>
            )}
          </div>
        </div>
      </div>
      <Transport loop={loop} setLoop={setLoop} safe={safe} setSafe={setSafe} vertical={aspect === '9:16'} />
    </div>
  );
}
