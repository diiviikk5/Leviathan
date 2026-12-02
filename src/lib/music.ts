// Background music: import, auto-ducking under speech, fades. The same gain
// envelope drives the live preview and the exported mix.

import { useStore } from './store';
import { layoutClips, srcToOut } from './timing';
import { timelineWords } from './captions';
import type { Doc, Music, Source } from './types';
import { clamp, uid } from './util';

export interface MusicAsset {
  file: File;
  url: string;
  buffer: AudioBuffer;
}

export const MUSIC_ACCEPT = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac';

export async function decodeMusic(file: File): Promise<AudioBuffer> {
  const ac = new AudioContext();
  try {
    return await ac.decodeAudioData(await file.arrayBuffer());
  } finally {
    void ac.close();
  }
}

/** Load a song into the project (replacing any current one). */
export async function addMusic(file: File, keep?: Partial<Music>) {
  const { notify, commit } = useStore.getState();
  try {
    const buffer = await decodeMusic(file);
    const id = keep?.id ?? uid('m');
    const asset: MusicAsset = { file, url: URL.createObjectURL(file), buffer };
    useStore.setState((st) => ({ musicAssets: { ...st.musicAssets, [id]: asset } }));
    if (!keep) {
      commit((d) => {
        d.music = { id, name: file.name.replace(/\.[^.]+$/, ''), volume: 0.6, offset: 0, duck: 0.7, fadeOut: true };
      });
      notify('Music added — it ducks automatically under speech', 'success');
    }
  } catch (e) {
    console.warn(e);
    notify('Couldn’t read that audio file.', 'error');
  }
}

// ---------------------------------------------------------------------------
// Speech regions in timeline time (captions are most precise; VAD otherwise)

type Range = [number, number];
const regionCache = new WeakMap<Doc, Range[]>();

export function speechRegions(doc: Doc, sources: Record<string, Source>): Range[] {
  const hit = regionCache.get(doc);
  if (hit) return hit;
  const layout = layoutClips(doc.clips);
  const raw: Range[] = [];
  const captioned = new Set(doc.words.map((w) => w.sourceId));
  for (const w of timelineWords(doc, layout)) raw.push([w.start, w.end]);
  doc.clips.forEach((clip, i) => {
    if (captioned.has(clip.sourceId)) return;
    const speech = sources[clip.sourceId]?.speech;
    if (!speech) return;
    for (const [s, e] of speech) {
      const a = Math.max(s, clip.in), b = Math.min(e, clip.out);
      if (b > a) raw.push([layout.starts[i] + srcToOut(clip, a), layout.starts[i] + srcToOut(clip, b)]);
    }
  });
  raw.sort((a, b) => a[0] - b[0]);
  const merged: Range[] = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && r[0] - last[1] < 0.35) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  regionCache.set(doc, merged);
  return merged;
}

const ATTACK = 0.15; // duck starts this long before speech
const RELEASE = 0.45; // and recovers over this long after

/** Music gain at timeline time t (0..~1.5). */
export function musicGain(m: Music, regions: Range[], t: number, total: number): number {
  let duckK = 0;
  if (m.duck > 0 && regions.length) {
    // binary search the first region ending after t - RELEASE
    let lo = 0, hi = regions.length - 1, idx = regions.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (regions[mid][1] >= t - RELEASE) { idx = mid; hi = mid - 1; } else lo = mid + 1;
    }
    for (let i = idx; i < regions.length && regions[i][0] <= t + ATTACK; i++) {
      const [s, e] = regions[i];
      let k: number;
      if (t >= s && t <= e) k = 1;
      else if (t < s) k = 1 - (s - t) / ATTACK;
      else k = 1 - (t - e) / RELEASE;
      duckK = Math.max(duckK, clamp(k, 0, 1));
    }
  }
  let g = m.volume * (1 - m.duck * duckK);
  g *= clamp(t / 0.25, 0, 1); // tiny fade-in avoids a click
  if (m.fadeOut) g *= clamp((total - t) / 1.6, 0, 1);
  return g;
}

/** Sample position in the song for timeline time t (songs loop if shorter than the edit). */
export function songTime(m: Music, buf: { duration: number }, t: number) {
  const x = m.offset + t;
  return buf.duration > 0 ? x % buf.duration : 0;
}
