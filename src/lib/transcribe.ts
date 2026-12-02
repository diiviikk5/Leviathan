import type { RawWord, ModelSize, TranscribeRequest, WorkerMsg } from './whisper.worker';
import { detectSpeech, packChunks, toMono16k } from './audio';
import { useStore } from './store';
import type { Source, Word } from './types';
import { fmtBytes, uid } from './util';

export type { ModelSize };

export const MODELS: Record<ModelSize, { label: string; size: string; hint: string }> = {
  tiny: { label: 'Fast', size: '~45 MB', hint: 'Quickest, good for clear speech' },
  base: { label: 'Balanced', size: '~95 MB', hint: 'Best speed / accuracy trade-off' },
  small: { label: 'Accurate', size: '~300 MB', hint: 'Slower, handles accents & noise' },
};

export const LANGUAGES: [string, string][] = [
  ['auto', 'Auto-detect'], ['english', 'English'], ['spanish', 'Spanish'], ['hindi', 'Hindi'], ['french', 'French'],
  ['german', 'German'], ['portuguese', 'Portuguese'], ['italian', 'Italian'], ['japanese', 'Japanese'], ['korean', 'Korean'],
  ['chinese', 'Chinese'], ['russian', 'Russian'], ['arabic', 'Arabic'], ['turkish', 'Turkish'], ['dutch', 'Dutch'],
  ['indonesian', 'Indonesian'], ['polish', 'Polish'], ['ukrainian', 'Ukrainian'], ['vietnamese', 'Vietnamese'], ['urdu', 'Urdu'],
];

let worker: Worker | null = null;
let busy = false;

function getWorker() {
  if (!worker) worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

const toWords = (sourceId: string, raw: RawWord[]): Word[] =>
  raw.map((w) => ({ id: uid('w'), sourceId, text: w.text, start: w.start, end: w.end }));

/** Audio decodes in the background after import; wait for it if the user is quick. */
function waitForAudio(sourceId: string, timeoutMs = 120000): Promise<AudioBuffer | null> {
  const get = () => useStore.getState().sources[sourceId]?.audio ?? null;
  const now = get();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsub();
      resolve(get());
    }, timeoutMs);
    const unsub = useStore.subscribe((st) => {
      const a = get();
      if (a || st.sources[sourceId]?.hasAudio === false) {
        clearTimeout(timer);
        unsub();
        resolve(a);
      }
    });
  });
}

export async function transcribe(source: Source, opts: { model: ModelSize; language: string; translate: boolean }) {
  const { setJob, notify } = useStore.getState();
  const before = useStore.getState().doc;
  // Live updates skip history; the final result becomes a single undo step.
  const applyWords = (words: Word[], final: boolean) => {
    const st = useStore.getState();
    const doc = { ...st.doc, words: [...st.doc.words.filter((w) => w.sourceId !== source.id), ...words] };
    useStore.setState(final ? { doc, past: [...st.past, before], future: [] } : { doc });
  };
  if (busy) return;
  if (!source.hasAudio) {
    notify('This clip has no audio to caption.', 'error');
    return;
  }
  busy = true;
  setJob('transcribeJob', { status: 'running', progress: -1, message: 'Preparing audio…' });
  try {
    const audio = await waitForAudio(source.id);
    if (!audio) throw new Error('Couldn’t decode this clip’s audio.');
    const mono = await toMono16k(audio);
    const chunks = packChunks(detectSpeech(mono, 16000));
    if (!chunks.length) throw new Error('No speech detected in this clip.');
    const w = getWorker();
    const partial: RawWord[] = [];
    let detected = '';
    const result = await new Promise<{ words: RawWord[]; device: string }>((resolve, reject) => {
      w.onmessage = (ev: MessageEvent<WorkerMsg>) => {
        const m = ev.data;
        if (m.type === 'status') setJob('transcribeJob', { message: m.message });
        else if (m.type === 'language') detected = m.language;
        else if (m.type === 'download')
          setJob('transcribeJob', { progress: m.progress, message: `Downloading model · ${fmtBytes(m.loaded)}${m.total ? ` / ${fmtBytes(m.total)}` : ''}` });
        else if (m.type === 'progress') {
          partial.push(...m.partial);
          setJob('transcribeJob', { progress: m.done / m.total, message: `Transcribing · ${Math.round((m.done / m.total) * 100)}%` });
          // Stream captions in as they're recognised.
          applyWords(toWords(source.id, partial), false);
        } else if (m.type === 'result') resolve(m);
        else if (m.type === 'error') reject(new Error(m.message));
      };
      w.onerror = (e) => reject(new Error(e.message || 'Speech worker crashed'));
      const req: TranscribeRequest = {
        type: 'transcribe',
        audio: mono,
        chunks,
        model: opts.model,
        language: opts.language === 'auto' ? null : opts.language,
        task: opts.translate ? 'translate' : 'transcribe',
      };
      w.postMessage(req);
    });
    applyWords(toWords(source.id, result.words), true);
    setJob('transcribeJob', { status: 'done', progress: 1, message: `${result.words.length} words${detected ? ` · ${detected.toUpperCase()}` : ''} · on ${result.device === 'webgpu' ? 'GPU' : 'CPU'}` });
    notify(`Captions ready — ${result.words.length} words`, 'success');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    setJob('transcribeJob', { status: 'error', progress: 0, message: msg });
    notify(msg, 'error');
    worker?.terminate();
    worker = null;
  } finally {
    busy = false;
  }
}
