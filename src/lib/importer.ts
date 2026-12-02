import { buildThumbs, computePeaks, decodeAudio, probe } from './media';
import { detectSpeech, toMono16k } from './audio';
import { addMusic } from './music';
import { analyzeSource } from './smartcrop';
import { useStore } from './store';
import type { Source } from './types';
import { clearSaved, rehydrateImages, type loadSaved } from './persist';

const queue: Source[] = [];
let analyzing = false;

export async function importFiles(files: File[] | FileList) {
  const list = Array.from(files).filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name));
  const { notify } = useStore.getState();
  if (!list.length) {
    notify('Drop a video file (MP4, MOV, WebM, MKV)', 'error');
    return;
  }
  for (const file of list) {
    try {
      const src = await probe(file);
      useStore.getState().addSource(src);
      void enrich(src);
    } catch (e) {
      notify(e instanceof Error ? e.message : `Couldn’t open ${file.name}`, 'error');
    }
  }
}

async function enrich(src: Source) {
  const { patchSource } = useStore.getState();
  // Audio + waveform and filmstrip run concurrently.
  const audioJob = (async () => {
    if (!src.hasAudio) return;
    try {
      const audio = await decodeAudio(src.file, src.duration);
      if (audio) {
        patchSource(src.id, { audio, peaks: computePeaks(audio, src.peaksPerSecond) });
        // Speech regions power music auto-ducking before captions exist.
        void toMono16k(audio).then((m) => patchSource(src.id, { speech: detectSpeech(m, 16000, { pad: 0.08, minGap: 0.3 }) }));
      }
      else patchSource(src.id, { hasAudio: false });
    } catch (e) {
      console.warn('audio decode failed', e);
      patchSource(src.id, { hasAudio: false });
    }
  })();
  const thumbJob = buildThumbs(src.file, src.duration, (thumbs, thumbInterval) => patchSource(src.id, { thumbs, thumbInterval })).catch((e) =>
    console.warn('thumbs failed', e),
  );
  await Promise.all([audioJob, thumbJob]);
  queue.push(src);
  void runAnalysis();
}

async function runAnalysis() {
  if (analyzing) return;
  analyzing = true;
  const { setJob, patchSource } = useStore.getState();
  while (queue.length) {
    const src = queue.shift()!;
    if (!useStore.getState().sources[src.id]) continue;
    setJob('smartJob', { status: 'running', progress: 0, message: 'Finding the action…' });
    try {
      const smart = await analyzeSource(src, (p) => setJob('smartJob', { progress: p, message: `Tracking subjects · ${Math.round(p * 100)}%` }));
      patchSource(src.id, { smart });
      setJob('smartJob', {
        status: 'done',
        progress: 1,
        message: smart.facesFound > 0 ? `Tracking faces · ${smart.cuts.length + 1} shot${smart.cuts.length ? 's' : ''}` : `Tracking motion · ${smart.cuts.length + 1} shot${smart.cuts.length ? 's' : ''}`,
      });
    } catch (e) {
      console.warn('analysis failed', e);
      setJob('smartJob', { status: 'error', progress: 0, message: 'Smart tracking unavailable — using centre crop' });
    }
  }
  analyzing = false;
}

/** Re-open an autosaved project: re-probe each file under its original id, then restore the doc. */
export async function restoreProject(saved: NonNullable<Awaited<ReturnType<typeof loadSaved>>>) {
  const { notify } = useStore.getState();
  try {
    const probed: Source[] = [];
    for (const { id, file } of saved.sources) probed.push({ ...(await probe(file)), id });
    for (const s of probed) useStore.getState().addSource(s, false);
    const doc = rehydrateImages(saved);
    useStore.setState({ doc, past: [], future: [], time: 0 });
    if (saved.music && doc.music) await addMusic(saved.music.file, { id: saved.music.id });
    for (const s of probed) void enrich(s);
    notify(`Restored “${saved.name}”`, 'success');
  } catch (e) {
    console.error(e);
    notify('Couldn’t restore the last project — starting fresh.', 'error');
    useStore.getState().reset();
    await clearSaved();
  }
}
