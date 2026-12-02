// Transcript-driven edits: cut silences and filler words in one click.

import { detectSpeech, toMono16k } from './audio';
import { useStore } from './store';
import type { Clip, Word } from './types';
import { uid } from './util';

type Range = [number, number];

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'ah', 'hmm', 'mm', 'uh-huh', 'mhm']);
export const isFiller = (w: string) => FILLERS.has(w.toLowerCase().replace(/[^a-z-]/g, ''));

function mergeRanges(r: Range[], gap: number): Range[] {
  const s = [...r].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x[0] - last[1] < gap) last[1] = Math.max(last[1], x[1]);
    else out.push([x[0], x[1]]);
  }
  return out;
}

function intersect(keep: Range[], a: number, b: number): Range[] {
  return keep.map(([s, e]) => [Math.max(s, a), Math.min(e, b)] as Range).filter(([s, e]) => e - s > 0.12);
}

function subtract(a: number, b: number, cuts: Range[]): Range[] {
  let parts: Range[] = [[a, b]];
  for (const [cs, ce] of cuts) {
    const next: Range[] = [];
    for (const [s, e] of parts) {
      if (ce <= s || cs >= e) next.push([s, e]);
      else {
        if (cs > s) next.push([s, cs]);
        if (ce < e) next.push([ce, e]);
      }
    }
    parts = next;
  }
  return parts.filter(([s, e]) => e - s > 0.12);
}

function applyKeep(keepFor: (clip: Clip) => Range[] | null): number {
  const { doc, commit } = useStore.getState();
  let removed = 0;
  const clips: Clip[] = [];
  for (const c of doc.clips) {
    const keep = c.ramp === 'none' ? keepFor(c) : null;
    if (!keep) {
      clips.push(c);
      continue;
    }
    const before = c.out - c.in;
    const kept = keep.reduce((n, [s, e]) => n + e - s, 0);
    removed += (before - kept) / c.speed;
    keep.forEach(([s, e], i) => clips.push({ ...c, id: i === 0 ? c.id : uid('c'), in: s, out: e }));
  }
  if (removed > 0.05 && clips.length) commit((d) => void (d.clips = clips));
  return removed;
}

export async function removeSilences(minGap = 0.45): Promise<number> {
  const { doc, sources } = useStore.getState();
  const speech = new Map<string, Range[]>();
  for (const sid of new Set(doc.clips.map((c) => c.sourceId))) {
    const words = doc.words.filter((w) => w.sourceId === sid && !w.hidden);
    if (words.length) {
      speech.set(sid, mergeRanges(words.map((w) => [w.start - 0.08, w.end + 0.14] as Range), minGap));
    } else {
      const audio = sources[sid]?.audio;
      if (!audio) continue;
      const mono = await toMono16k(audio);
      speech.set(sid, detectSpeech(mono, 16000, { pad: 0.12, minGap }));
    }
  }
  return applyKeep((c) => {
    const s = speech.get(c.sourceId);
    if (!s) return null;
    const k = intersect(s, c.in, c.out);
    return k.length ? k : null;
  });
}

export function removeFillers(): { seconds: number; count: number } {
  const { doc } = useStore.getState();
  const fillers: Word[] = doc.words.filter((w) => !w.hidden && isFiller(w.text));
  if (!fillers.length) return { seconds: 0, count: 0 };
  const seconds = applyKeep((c) => {
    const cuts = fillers.filter((w) => w.sourceId === c.sourceId && w.end > c.in && w.start < c.out).map((w) => [w.start - 0.02, w.end + 0.02] as Range);
    if (!cuts.length) return null;
    return subtract(c.in, c.out, cuts);
  });
  return { seconds, count: fillers.length };
}
