import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Captions, Gauge, Magnet, Maximize2, Music2, Scissors, Smile, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useStore } from '../lib/store';
import { clipDuration, layoutClips, outToSrc } from '../lib/timing';
import { buildPages, timelineWords } from '../lib/captions';
import type { Clip, Overlay, Source } from '../lib/types';
import { clamp, fmtTime } from '../lib/util';
import { cx, Kbd } from './ui';
import { cssVar, useTheme } from '../lib/theme';

const PAD = 14;
const RULER_H = 24;
const VIDEO_H = 64;
const CAP_H = 26;
const OV_LANE_H = 22;

function niceStep(pps: number) {
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  return steps.find((s) => s * pps >= 70) ?? 600;
}

function drawTrack(
  ctx: CanvasRenderingContext2D,
  W: number,
  scroll: number,
  pps: number,
  clips: Clip[],
  sources: Record<string, Source>,
  total: number,
) {
  const dpr = ctx.canvas.width / W;
  const ink = cssVar('--ink') || '#17121f';
  const muted = cssVar('--muted') || '#6c6477';
  const lime = cssVar('--lime') || '#c6f432';
  const track = cssVar('--track') || '#ddd5c3';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, RULER_H + VIDEO_H);

  // Ruler
  const step = niceStep(pps);
  const minor = step / 5;
  ctx.font = '600 10px "JetBrains Mono Variable", monospace';
  ctx.textBaseline = 'middle';
  const tStart = Math.max(0, (scroll - PAD) / pps);
  const tEnd = (scroll + W) / pps;
  const perMajor = 5;
  for (let k = Math.floor(tStart / minor); k * minor <= tEnd; k++) {
    const t = k * minor;
    const x = PAD + t * pps - scroll;
    const major = k % perMajor === 0;
    ctx.fillStyle = major ? ink : muted;
    ctx.globalAlpha = major ? 0.8 : 0.35;
    ctx.fillRect(Math.round(x), major ? 13 : 18, 1, major ? 11 : 6);
    if (major) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = muted;
      ctx.fillText(step < 1 ? `${fmtTime(t)}.${String(Math.round((t % 1) * 100) % 100).padStart(2, '0')}` : fmtTime(t), x + 4, 8);
    }
  }
  // End marker
  const endX = PAD + total * pps - scroll;
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.fillRect(endX, 0, 2, RULER_H);

  // Clips
  let start = 0;
  const top = RULER_H + 2;
  const h = VIDEO_H - 6;
  const thumbH = h - 18;
  for (const clip of clips) {
    const dur = clipDuration(clip);
    const x0 = PAD + start * pps - scroll;
    const w = dur * pps;
    start += dur;
    if (x0 > W || x0 + w < 0) continue;
    const src = sources[clip.sourceId];
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x0 + 1, top, Math.max(1, w - 2), h, 9);
    ctx.clip();
    ctx.fillStyle = track;
    ctx.fillRect(x0, top, w, h);
    // Filmstrip
    if (src?.thumbs.length) {
      const tb = src.thumbs[0];
      const tw = (thumbH * tb.width) / tb.height;
      const from = Math.max(x0, -tw);
      for (let x = from - ((from - x0) % tw); x < Math.min(x0 + w, W); x += tw) {
        const local = (x - x0 + tw / 2) / pps;
        const s = outToSrc(clip, clamp(local, 0, dur));
        const idx = clamp(Math.floor(s / src.thumbInterval), 0, src.thumbs.length - 1);
        ctx.drawImage(src.thumbs[idx], x, top, tw, thumbH);
      }
    }
    // Waveform
    ctx.fillStyle = '#17121f';
    ctx.fillRect(x0, top + thumbH, w, h - thumbH);
    if (src?.peaks) {
      const peaks = src.peaks;
      const pr = src.peaksPerSecond;
      const base = top + h - 2;
      const amp = h - thumbH - 4;
      ctx.fillStyle = clip.volume > 0 ? lime : 'rgba(255,255,255,0.2)';
      const xa = Math.max(0, Math.floor(x0));
      const xb = Math.min(W, Math.ceil(x0 + w));
      for (let x = xa; x < xb; x += 2) {
        const s0 = outToSrc(clip, clamp((x - x0) / pps, 0, dur));
        const s1 = outToSrc(clip, clamp((x + 2 - x0) / pps, 0, dur));
        let p = 0;
        for (let k = Math.floor(s0 * pr); k <= Math.ceil(s1 * pr) && k < peaks.length; k++) if (peaks[k] > p) p = peaks[k];
        const bh = Math.max(1, p * amp * Math.min(1.4, clip.volume || 1));
        ctx.fillRect(x, base - bh, 1.5, bh);
      }
    }
    // Subtle top sheen
    const g = ctx.createLinearGradient(0, top, 0, top + thumbH);
    g.addColorStop(0, 'rgba(0,0,0,0.0)');
    g.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, top, w, thumbH);
    ctx.restore();
  }
}

type Drag =
  | { kind: 'scrub' }
  | { kind: 'trim'; id: string; side: 'l' | 'r'; x0: number; in0: number; out0: number; speed: number; max: number }
  | { kind: 'move'; id: string; x0: number; moved: boolean; insert: number }
  | { kind: 'ov'; id: string; mode: 'move' | 'l' | 'r'; x0: number; s0: number; e0: number };

function Playhead() {
  const time = useStore((s) => s.time);
  const pps = useStore((s) => s.pxPerSec);
  return (
    <div className="pointer-events-none absolute bottom-0 top-0 z-20" style={{ left: PAD + time * pps }}>
      <div className="absolute -left-[8px] top-0 h-[16px] w-[16px] rounded-[4px] border-2 border-ink bg-coral" />
      <div className="absolute -left-[1.5px] top-3 bottom-0 w-[3px] bg-coral shadow-[0_0_0_1px_var(--ink)]" />
    </div>
  );
}

function lanes(overlays: Overlay[]) {
  const ends: number[] = [];
  const lane = new Map<string, number>();
  for (const o of [...overlays].sort((a, b) => a.start - b.start)) {
    let l = ends.findIndex((e) => e <= o.start + 1e-3);
    if (l < 0) { l = ends.length; ends.push(0); }
    ends[l] = o.end;
    lane.set(o.id, l);
  }
  return { lane, count: Math.max(1, ends.length) };
}

export function Timeline() {
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scroll, setScroll] = useState(0);
  const [viewW, setViewW] = useState(800);
  const [snap, setSnap] = useState(true);
  const drag = useRef<Drag | null>(null);
  const [dragView, setDragView] = useState<{ id: string; insert: number } | null>(null);

  const doc = useStore((s) => s.doc);
  const sources = useStore((s) => s.sources);
  const pps = useStore((s) => s.pxPerSec);
  const selectedClipId = useStore((s) => s.selectedClipId);
  const selectedOverlayId = useStore((s) => s.selectedOverlayId);
  const playing = useStore((s) => s.playing);
  const theme = useTheme();
  const { commit, setTime, select, selectOverlay, setPxPerSec, splitAt, deleteClip, setPanel } = useStore.getState();

  const layout = useMemo(() => layoutClips(doc.clips), [doc.clips]);
  const pages = useMemo(() => buildPages(timelineWords(doc, layout), doc.captions.maxWords), [doc, layout]);
  const ovLanes = useMemo(() => lanes(doc.overlays), [doc.overlays]);
  const contentW = PAD * 2 + layout.total * pps + viewW * 0.5;

  // Fit on first load / when the first clip arrives.
  const fitted = useRef(false);
  const fit = useCallback(() => {
    const el = scroller.current;
    if (!el || layout.total <= 0) return;
    setPxPerSec((el.clientWidth - PAD * 2 - 40) / layout.total);
    el.scrollLeft = 0;
  }, [layout.total, setPxPerSec]);
  useEffect(() => {
    if (!fitted.current && layout.total > 0) {
      fitted.current = true;
      fit();
    }
  }, [layout.total, fit]);

  useLayoutEffect(() => {
    const el = scroller.current!;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Redraw the filmstrip/waveform canvas.
  useEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    const H = RULER_H + VIDEO_H;
    if (c.width !== Math.round(viewW * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(viewW * dpr);
      c.height = Math.round(H * dpr);
    }
    drawTrack(c.getContext('2d')!, viewW, scroll, pps, doc.clips, sources, layout.total);
  }, [viewW, scroll, pps, doc.clips, sources, layout.total, theme]);

  // Follow the playhead while playing.
  useEffect(() => {
    if (!playing) return;
    return useStore.subscribe((s) => {
      const el = scroller.current;
      if (!el) return;
      const x = PAD + s.time * s.pxPerSec;
      if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft) el.scrollLeft = x - el.clientWidth * 0.2;
    });
  }, [playing]);

  // Ctrl+wheel zoom around the cursor; plain wheel scrolls horizontally.
  useEffect(() => {
    const el = scroller.current!;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const st = useStore.getState();
        const tAt = (el.scrollLeft + mx - PAD) / st.pxPerSec;
        const next = clamp(st.pxPerSec * Math.exp(-e.deltaY * 0.0025), 4, 600);
        st.setPxPerSec(next);
        requestAnimationFrame(() => (el.scrollLeft = PAD + tAt * next - mx));
      } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const timeAt = (clientX: number) => {
    const el = scroller.current!;
    const r = el.getBoundingClientRect();
    return clamp((clientX - r.left + el.scrollLeft - PAD) / pps, 0, layout.total);
  };

  const snapTime = (t: number) => {
    if (!snap) return t;
    const pts = [0, layout.total, useStore.getState().time, ...layout.starts, ...pages.map((p) => p.start)];
    const tol = 8 / pps;
    let best = t, bd = tol;
    for (const p of pts) if (Math.abs(p - t) < bd) { bd = Math.abs(p - t); best = p; }
    return best;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const target = e.target as HTMLElement;
    const clipEl = target.closest<HTMLElement>('[data-clip]');
    const ovEl = target.closest<HTMLElement>('[data-ov]');
    const handle = target.dataset.handle as 'l' | 'r' | undefined;
    if (ovEl) {
      const o = doc.overlays.find((x) => x.id === ovEl.dataset.ov)!;
      selectOverlay(o.id);
      if (o.kind === 'text') setPanel('text');
      else setPanel('stickers');
      drag.current = { kind: 'ov', id: o.id, mode: handle ?? 'move', x0: e.clientX, s0: o.start, e0: o.end };
      return;
    }
    if (clipEl && handle) {
      const c = doc.clips.find((x) => x.id === clipEl.dataset.clip)!;
      select(c.id);
      drag.current = { kind: 'trim', id: c.id, side: handle, x0: e.clientX, in0: c.in, out0: c.out, speed: c.speed, max: sources[c.sourceId].duration };
      return;
    }
    if (clipEl) {
      const id = clipEl.dataset.clip!;
      select(id);
      selectOverlay(null);
      setTime(timeAt(e.clientX));
      drag.current = { kind: 'move', id, x0: e.clientX, moved: false, insert: -1 };
      return;
    }
    useStore.setState({ playing: false });
    select(null);
    selectOverlay(null);
    setTime(snapTime(timeAt(e.clientX)));
    drag.current = { kind: 'scrub' };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'scrub') {
      setTime(snapTime(timeAt(e.clientX)));
    } else if (d.kind === 'trim') {
      const dsrc = ((e.clientX - d.x0) / pps) * d.speed;
      commit((doc) => {
        const c = doc.clips.find((x) => x.id === d.id);
        if (!c) return;
        if (d.side === 'l') c.in = clamp(d.in0 + dsrc, 0, d.out0 - 0.1);
        else c.out = clamp(d.out0 + dsrc, d.in0 + 0.1, d.max);
      }, `trim-${d.id}-${d.side}`);
      if (d.side === 'l') {
        const i = useStore.getState().doc.clips.findIndex((x) => x.id === d.id);
        setTime(layoutClips(useStore.getState().doc.clips).starts[i] ?? 0);
      } else {
        const st = useStore.getState();
        const i = st.doc.clips.findIndex((x) => x.id === d.id);
        const l = layoutClips(st.doc.clips);
        setTime(l.starts[i] + l.durations[i] - 0.001);
      }
    } else if (d.kind === 'move') {
      if (!d.moved && Math.abs(e.clientX - d.x0) < 6) {
        setTime(timeAt(e.clientX));
        return;
      }
      d.moved = true;
      const t = timeAt(e.clientX);
      let insert = layout.starts.length;
      for (let i = 0; i < layout.starts.length; i++) if (t < layout.starts[i] + layout.durations[i] / 2) { insert = i; break; }
      d.insert = insert;
      setDragView({ id: d.id, insert });
    } else if (d.kind === 'ov') {
      const dt = (e.clientX - d.x0) / pps;
      commit((doc) => {
        const o = doc.overlays.find((x) => x.id === d.id);
        if (!o) return;
        const len = d.e0 - d.s0;
        if (d.mode === 'move') {
          o.start = clamp(snapTime(d.s0 + dt), 0, Math.max(0, layout.total - len));
          o.end = o.start + len;
        } else if (d.mode === 'l') o.start = clamp(snapTime(d.s0 + dt), 0, d.e0 - 0.1);
        else o.end = clamp(snapTime(d.e0 + dt), d.s0 + 0.1, layout.total);
      }, `ovt-${d.id}`);
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'move' && d.moved && d.insert >= 0) {
      const from = doc.clips.findIndex((c) => c.id === d.id);
      let to = d.insert;
      if (to > from) to--;
      if (to !== from)
        commit((doc) => {
          const [c] = doc.clips.splice(from, 1);
          doc.clips.splice(to, 0, c);
        });
    }
    setDragView(null);
  };

  const zoomBy = (k: number) => {
    const el = scroller.current!;
    const st = useStore.getState();
    const center = (el.scrollLeft + el.clientWidth / 2 - PAD) / st.pxPerSec;
    const next = clamp(st.pxPerSec * k, 4, 600);
    setPxPerSec(next);
    requestAnimationFrame(() => (el.scrollLeft = PAD + center * next - el.clientWidth / 2));
  };

  const ovTop = RULER_H + VIDEO_H + CAP_H + 6;
  const musicTop = ovTop + ovLanes.count * OV_LANE_H + 2;
  const height = musicTop + (doc.music ? OV_LANE_H + 2 : 0) + 8;

  return (
    <div className="shrink-0 border-t-2 border-ink bg-paper">
      <div className="flex h-12 items-center gap-1.5 border-b-2 border-ink bg-paper-2 px-2.5">
        <button className="btn h-8 px-3" onClick={() => splitAt(useStore.getState().time)} title="Split at playhead (S)">
          <Scissors className="h-4 w-4" /> Split <Kbd>S</Kbd>
        </button>
        <button className="btn h-8 px-3" disabled={!selectedClipId} onClick={() => selectedClipId && deleteClip(selectedClipId)} title="Delete clip (Del)">
          <Trash2 className="h-4 w-4" /> Delete
        </button>
        <button className="btn h-8 px-3" disabled={!selectedClipId} onClick={() => setPanel('speed')} title="Speed & ramps">
          <Gauge className="h-4 w-4" /> Speed
        </button>
        <div className="mx-1 h-6 w-[2px] bg-line-2" />
        <button className={cx('btn h-8 w-8 px-0', snap && 'bg-lime text-[#17121f]')} onClick={() => setSnap(!snap)} title="Snapping">
          <Magnet className="h-4 w-4" />
        </button>
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2 hidden items-center gap-1 whitespace-nowrap text-[12px] text-mute xl:inline-flex">
            <Kbd>Space</Kbd> play · <Kbd>←</Kbd><Kbd>→</Kbd> frame · <Kbd>Ctrl</Kbd>+wheel zoom
          </span>
          <button className="btn-ghost h-8 w-8 px-0" onClick={() => zoomBy(1 / 1.4)} title="Zoom out (-)">
            <ZoomOut className="h-4 w-4" />
          </button>
          <input
            type="range"
            className="range w-28"
            min={Math.log(4)}
            max={Math.log(600)}
            step={0.01}
            value={Math.log(pps)}
            style={{ ['--p' as string]: `${((Math.log(pps) - Math.log(4)) / (Math.log(600) - Math.log(4))) * 100}%` }}
            onChange={(e) => setPxPerSec(Math.exp(parseFloat(e.target.value)))}
          />
          <button className="btn-ghost h-8 w-8 px-0" onClick={() => zoomBy(1.4)} title="Zoom in (+)">
            <ZoomIn className="h-4 w-4" />
          </button>
          <button className="btn-ghost h-8 w-8 px-0" onClick={fit} title="Fit timeline">
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scroller}
        className="relative overflow-x-auto overflow-y-hidden"
        style={{ height }}
        onScroll={(e) => setScroll((e.target as HTMLElement).scrollLeft)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <div className="relative h-full" style={{ width: contentW }}>
          <canvas ref={canvas} className="pointer-events-none absolute top-0" style={{ left: scroll, width: viewW, height: RULER_H + VIDEO_H }} />

          {/* Clip hit areas */}
          {doc.clips.map((c, i) => {
            const x = PAD + layout.starts[i] * pps;
            const w = layout.durations[i] * pps;
            const sel = c.id === selectedClipId;
            const dragging = dragView?.id === c.id;
            return (
              <div
                key={c.id}
                data-clip={c.id}
                className={cx(
                  'group absolute cursor-pointer rounded-[9px] border-2 transition-[box-shadow,opacity,border-color]',
                  sel ? 'border-ink shadow-[0_0_0_3px_var(--lime)]' : 'border-ink/70 hover:border-ink',
                  dragging && 'opacity-50',
                )}
                style={{ left: x + 1, width: Math.max(2, w - 2), top: RULER_H + 2, height: VIDEO_H - 6 }}
              >
                {(c.speed !== 1 || c.ramp !== 'none') && w > 40 && (
                  <span className="absolute left-1.5 top-1 flex items-center gap-0.5 rounded-[4px] border-2 border-[#17121f] bg-sky px-1 font-mono text-[9px] font-bold text-[#17121f]">
                    <Gauge className="h-2.5 w-2.5" />
                    {c.ramp !== 'none' ? 'ramp' : `${c.speed}×`}
                  </span>
                )}
                {w > 28 && (
                  <>
                    <div data-handle="l" className={cx('absolute -left-px top-0 bottom-0 w-2 cursor-ew-resize rounded-l-[6px] border-r-2 transition', sel ? 'border-[#17121f] bg-lime' : 'border-transparent group-hover:border-[#17121f] group-hover:bg-lime/70')} />
                    <div data-handle="r" className={cx('absolute -right-px top-0 bottom-0 w-2 cursor-ew-resize rounded-r-[6px] border-l-2 transition', sel ? 'border-[#17121f] bg-lime' : 'border-transparent group-hover:border-[#17121f] group-hover:bg-lime/70')} />
                  </>
                )}
              </div>
            );
          })}
          {dragView && (
            <div
              className="pointer-events-none absolute z-10 w-[4px] rounded bg-violet shadow-[0_0_0_2px_var(--ink)]"
              style={{ left: PAD + (layout.starts[dragView.insert] ?? layout.total) * pps - 1.5, top: RULER_H, height: VIDEO_H - 2 }}
            />
          )}

          {/* Captions lane */}
          <div className="absolute left-0 right-0" style={{ top: RULER_H + VIDEO_H, height: CAP_H }}>
            {pages.length === 0 && (
              <div className="absolute flex h-full items-center gap-1.5 text-[12px] font-medium text-mute" style={{ left: PAD + 4 }}>
                <Captions className="h-3.5 w-3.5" /> No captions yet — generate them in the Captions panel
              </div>
            )}
            {pages.map((p) => {
              const x = PAD + p.start * pps;
              const w = (p.end - p.start) * pps;
              if (x + w < scroll - 50 || x > scroll + viewW + 50) return null;
              return (
                <div
                  key={p.words[0].id}
                  className="absolute top-[3px] flex h-[20px] items-center overflow-hidden rounded-[6px] border-2 border-ink bg-sun px-1.5 text-[10.5px] font-semibold text-[#17121f]"
                  style={{ left: x, width: Math.max(4, w - 2) }}
                  title={p.words.map((x) => x.text).join(' ')}
                >
                  <span className="truncate">{p.words.map((x) => x.text).join(' ')}</span>
                </div>
              );
            })}
          </div>

          {/* Overlays lanes */}
          {doc.overlays.map((o) => {
            const x = PAD + o.start * pps;
            const w = (o.end - o.start) * pps;
            const sel = o.id === selectedOverlayId;
            return (
              <div
                key={o.id}
                data-ov={o.id}
                className={cx(
                  'group absolute flex cursor-grab items-center gap-1 overflow-hidden rounded-[6px] border-2 border-ink px-1.5 text-[10.5px] font-semibold',
                  o.kind === 'text' ? 'bg-violet text-white' : 'bg-heart text-white',
                  sel && 'shadow-[0_0_0_3px_var(--lime)]',
                )}
                style={{ left: x, width: Math.max(8, w - 1), top: ovTop + (ovLanes.lane.get(o.id) ?? 0) * OV_LANE_H, height: OV_LANE_H - 3 }}
              >
                {o.kind === 'emoji' ? <span className="text-[12px]">{o.content}</span> : o.kind === 'image' ? <Smile className="h-3 w-3" /> : null}
                <span className="truncate">{o.kind === 'text' ? o.content : o.kind === 'image' ? 'Image' : ''}</span>
                <div data-handle="l" className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-black/30" />
                <div data-handle="r" className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-black/30" />
              </div>
            );
          })}

          {doc.music && (
            <div
              className="absolute flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-[6px] border-2 border-ink bg-violet px-2 text-[10.5px] font-semibold text-white"
              style={{ left: PAD, width: Math.max(8, layout.total * pps - 1), top: musicTop, height: OV_LANE_H - 3 }}
              onPointerDown={(e) => {
                e.stopPropagation();
                setPanel('music');
              }}
            >
              <Music2 className="h-3 w-3 shrink-0" />
              <span className="truncate">{doc.music.name}</span>
            </div>
          )}
          <Playhead />
        </div>
      </div>
    </div>
  );
}
