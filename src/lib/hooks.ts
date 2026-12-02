import { useStore } from './store';
import { layoutClips, locate } from './timing';
import type { Clip } from './types';

/** The clip the user is "working on": the selected one, else the one under the playhead. */
export function useCurrentClip(): { clip: Clip | null; index: number } {
  return useStore((s) => {
    const clips = s.doc.clips;
    if (s.selectedClipId) {
      const i = clips.findIndex((c) => c.id === s.selectedClipId);
      if (i >= 0) return currentCache(clips[i], i);
    }
    const { index } = locate(layoutClips(clips), s.time);
    return currentCache(clips[index] ?? null, index);
  });
}

// Stable object identity for the selector so zustand doesn't loop.
let last: { clip: Clip | null; index: number } = { clip: null, index: -1 };
function currentCache(clip: Clip | null, index: number) {
  if (last.clip !== clip || last.index !== index) last = { clip, index };
  return last;
}
