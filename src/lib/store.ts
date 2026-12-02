import { create } from 'zustand';
import type { Clip, Doc, ExportSettings, Overlay, Source, Word } from './types';
import { DEFAULT_CAPTIONS } from './captions';
import { layoutClips, locate, outToSrc } from './timing';
import { uid } from './util';
import type { MusicAsset } from './music';

export type Panel = 'captions' | 'format' | 'look' | 'speed' | 'music' | 'stickers' | 'text' | 'audio';

export interface Job {
  status: 'idle' | 'running' | 'done' | 'error';
  progress: number; // 0..1, <0 = indeterminate
  message: string;
}

const idle: Job = { status: 'idle', progress: 0, message: '' };

export const emptyDoc = (): Doc => ({
  clips: [],
  words: [],
  captions: { ...DEFAULT_CAPTIONS },
  overlays: [],
  format: { aspect: '9:16', fit: 'smart', bgColor: '#101014', smoothness: 0.6 },
  look: { preset: 'none', intensity: 0.8 },
  progress: { enabled: false, color: '#3cf0c8', position: 'top', thickness: 0.006 },
  music: null,
});

/** Fill in fields added after a project was saved. */
export function normalizeDoc(d: Partial<Doc>): Doc {
  const base = emptyDoc();
  return {
    ...base,
    ...d,
    captions: { ...base.captions, ...d.captions },
    format: { ...base.format, ...d.format },
    look: { ...base.look, ...d.look },
    progress: { ...base.progress, ...d.progress },
    music: d.music ?? null,
  } as Doc;
}

interface State {
  sources: Record<string, Source>;
  musicAssets: Record<string, MusicAsset>;
  doc: Doc;
  past: Doc[];
  future: Doc[];
  lastCommitKey: string | null;
  lastCommitAt: number;

  time: number;
  playing: boolean;
  /** bumps whenever something outside the doc changes that the preview must redraw for */
  renderTick: number;
  selectedClipId: string | null;
  selectedOverlayId: string | null;
  panel: Panel;
  pxPerSec: number;
  exportOpen: boolean;
  exportSettings: ExportSettings;
  transcribeJob: Job;
  smartJob: Job;
  toast: { id: number; text: string; tone: 'info' | 'error' | 'success' } | null;

  addSource: (s: Source, withClip?: boolean) => void;
  patchSource: (id: string, patch: Partial<Source>) => void;
  /** Mutate a draft copy of the doc and push the previous doc onto history.
   *  Commits sharing a `key` within 800ms collapse into one undo step (slider drags). */
  commit: (recipe: (d: Doc) => void, key?: string) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;

  setTime: (t: number) => void;
  setPlaying: (p: boolean) => void;
  togglePlay: () => void;
  bump: () => void;
  select: (clipId: string | null) => void;
  selectOverlay: (id: string | null) => void;
  setPanel: (p: Panel) => void;
  setPxPerSec: (v: number) => void;
  setExportOpen: (v: boolean) => void;
  setExportSettings: (p: Partial<ExportSettings>) => void;
  setJob: (which: 'transcribeJob' | 'smartJob', job: Partial<Job>) => void;
  notify: (text: string, tone?: 'info' | 'error' | 'success') => void;

  // editing helpers
  splitAt: (t: number) => void;
  deleteClip: (id: string) => void;
  setWords: (sourceId: string, words: Word[]) => void;
  addOverlay: (o: Omit<Overlay, 'id' | 'start' | 'end'> & Partial<Pick<Overlay, 'start' | 'end'>>) => void;
}

const HISTORY = 120;

export const useStore = create<State>((set, get) => ({
  sources: {},
  musicAssets: {},
  doc: emptyDoc(),
  past: [],
  future: [],
  lastCommitKey: null,
  lastCommitAt: 0,
  time: 0,
  playing: false,
  renderTick: 0,
  selectedClipId: null,
  selectedOverlayId: null,
  panel: 'captions',
  pxPerSec: 60,
  exportOpen: false,
  exportSettings: { height: 1080, fps: 30, quality: 'high' },
  transcribeJob: idle,
  smartJob: idle,
  toast: null,

  addSource: (s, withClip = true) => {
    set((st) => ({ sources: { ...st.sources, [s.id]: s } }));
    if (withClip) get().commit((d) => {
      d.clips.push(newClip(s));
    });
  },
  patchSource: (id, patch) =>
    set((st) => ({ sources: { ...st.sources, [id]: { ...st.sources[id], ...patch } }, renderTick: st.renderTick + 1 })),

  commit: (recipe, key) => {
    const st = get();
    const draft = structuredClone(st.doc);
    recipe(draft);
    const now = performance.now();
    const merge = key != null && key === st.lastCommitKey && now - st.lastCommitAt < 800;
    set({
      doc: draft,
      past: merge ? st.past : [...st.past.slice(-HISTORY + 1), st.doc],
      future: [],
      lastCommitKey: key ?? null,
      lastCommitAt: now,
    });
  },
  undo: () => {
    const { past, doc, future } = get();
    if (!past.length) return;
    set({ doc: past[past.length - 1], past: past.slice(0, -1), future: [doc, ...future], lastCommitKey: null });
    clampTime();
  },
  redo: () => {
    const { past, doc, future } = get();
    if (!future.length) return;
    set({ doc: future[0], future: future.slice(1), past: [...past, doc], lastCommitKey: null });
    clampTime();
  },
  reset: () => {
    for (const s of Object.values(get().sources)) {
      URL.revokeObjectURL(s.url);
      s.thumbs.forEach((b) => b.close());
    }
    for (const m of Object.values(get().musicAssets)) URL.revokeObjectURL(m.url);
    set({ sources: {}, musicAssets: {}, doc: emptyDoc(), past: [], future: [], time: 0, playing: false, selectedClipId: null, selectedOverlayId: null, transcribeJob: idle, smartJob: idle });
  },

  setTime: (t) => set({ time: Math.max(0, t) }),
  setPlaying: (p) => set({ playing: p }),
  togglePlay: () => {
    const st = get();
    const total = layoutClips(st.doc.clips).total;
    if (!st.playing && st.time >= total - 0.02) set({ time: 0 });
    set({ playing: !st.playing });
  },
  bump: () => set((st) => ({ renderTick: st.renderTick + 1 })),
  select: (clipId) => set({ selectedClipId: clipId, selectedOverlayId: null }),
  selectOverlay: (id) => set({ selectedOverlayId: id }),
  setPanel: (p) => set({ panel: p }),
  setPxPerSec: (v) => set({ pxPerSec: Math.min(600, Math.max(4, v)) }),
  setExportOpen: (v) => set({ exportOpen: v, playing: false }),
  setExportSettings: (p) => set((st) => ({ exportSettings: { ...st.exportSettings, ...p } })),
  setJob: (which, job) => set((st) => ({ [which]: { ...st[which], ...job } }) as Partial<State>),
  notify: (text, tone = 'info') => set({ toast: { id: Date.now(), text, tone } }),

  splitAt: (t) => {
    const { doc } = get();
    const layout = layoutClips(doc.clips);
    const { index, local } = locate(layout, t);
    if (index < 0) return;
    const clip = doc.clips[index];
    const src = outToSrc(clip, local);
    if (src - clip.in < 0.05 || clip.out - src < 0.05) return;
    get().commit((d) => {
      const c = d.clips[index];
      const right: Clip = { ...c, id: uid('c'), in: src };
      c.out = src;
      // Ramps don't survive splitting sensibly — keep the base speed on both halves.
      if (c.ramp !== 'none') {
        c.ramp = 'none';
        right.ramp = 'none';
      }
      d.clips.splice(index + 1, 0, right);
    });
    set({ selectedClipId: get().doc.clips[index + 1]?.id ?? null });
  },
  deleteClip: (id) => {
    const { doc } = get();
    if (doc.clips.length <= 1) {
      get().notify('Can’t delete the last clip', 'error');
      return;
    }
    get().commit((d) => {
      d.clips = d.clips.filter((c) => c.id !== id);
    });
    set({ selectedClipId: null });
    clampTime();
  },
  setWords: (sourceId, words) =>
    get().commit((d) => {
      d.words = [...d.words.filter((w) => w.sourceId !== sourceId), ...words];
    }),
  addOverlay: (o) => {
    const { time, doc } = get();
    const total = layoutClips(doc.clips).total;
    const start = o.start ?? Math.min(time, Math.max(0, total - 0.5));
    const ov: Overlay = { ...o, id: uid('o'), start, end: o.end ?? Math.min(total, start + 2.5) };
    get().commit((d) => {
      d.overlays.push(ov);
    });
    set({ selectedOverlayId: ov.id });
  },
}));

export function newClip(s: Source): Clip {
  return { id: uid('c'), sourceId: s.id, in: 0, out: s.duration, speed: 1, ramp: 'none', volume: 1, offsetX: 0, offsetY: 0, zoom: 1 };
}

function clampTime() {
  const st = useStore.getState();
  const total = layoutClips(st.doc.clips).total;
  if (st.time > total) useStore.setState({ time: total });
}
