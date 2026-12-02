/// <reference lib="webworker" />
// Whisper speech recognition, fully on-device (WebGPU when available, WASM otherwise).
// Model weights are fetched once from the Hugging Face CDN and cached by the browser;
// the audio itself never leaves this worker.

import { env, pipeline } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;

export type ModelSize = 'tiny' | 'base' | 'small';

export interface TranscribeRequest {
  type: 'transcribe';
  audio: Float32Array; // 16 kHz mono
  chunks: [number, number][]; // seconds, speech regions ≤ 30s
  model: ModelSize;
  language: string | null;
  task: 'transcribe' | 'translate';
}

export type WorkerMsg =
  | { type: 'status'; message: string }
  | { type: 'download'; progress: number; loaded: number; total: number }
  | { type: 'progress'; done: number; total: number; partial: RawWord[] }
  | { type: 'result'; words: RawWord[]; device: string }
  | { type: 'error'; message: string };

export interface RawWord {
  text: string;
  start: number;
  end: number;
}

type Transcriber = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;

const cache = new Map<string, Promise<{ run: Transcriber; device: string }>>();
const post = (m: WorkerMsg) => (self as unknown as Worker).postMessage(m);

async function hasWebGPU() {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    return !!(gpu && (await gpu.requestAdapter()));
  } catch {
    return false;
  }
}

function load(size: ModelSize) {
  const key = size;
  let p = cache.get(key);
  if (p) return p;
  p = (async () => {
    const id = `onnx-community/whisper-${size}_timestamped`;
    const files = new Map<string, { loaded: number; total: number }>();
    const progress_callback = (e: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (e.status === 'progress' && e.file) {
        files.set(e.file, { loaded: e.loaded ?? 0, total: e.total ?? 0 });
        let loaded = 0, total = 0;
        for (const f of files.values()) { loaded += f.loaded; total += f.total; }
        post({ type: 'download', progress: total ? loaded / total : 0, loaded, total });
      }
    };
    const gpu = await hasWebGPU();
    const attempts: { device: 'webgpu' | 'wasm'; dtype: Record<string, string> }[] = gpu
      ? [
          { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' } },
          { device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } },
        ]
      : [{ device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } }];
    let lastErr: unknown;
    for (const a of attempts) {
      try {
        post({ type: 'status', message: `Loading ${size} model (${a.device === 'webgpu' ? 'GPU' : 'CPU'})…` });
        const run = (await pipeline('automatic-speech-recognition', id, {
          device: a.device,
          dtype: a.dtype as never,
          progress_callback: progress_callback as never,
        })) as unknown as Transcriber;
        // Warm-up so the first real chunk doesn't pay shader compilation.
        await run(new Float32Array(16000), { return_timestamps: 'word' });
        return { run, device: a.device };
      } catch (e) {
        lastErr = e;
        console.warn('[whisper] backend failed, trying next', a.device, e);
      }
    }
    throw lastErr;
  })();
  p.catch(() => cache.delete(key));
  cache.set(key, p);
  return p;
}

self.onmessage = async (ev: MessageEvent<TranscribeRequest>) => {
  const req = ev.data;
  if (req.type !== 'transcribe') return;
  try {
    const { run, device } = await load(req.model);
    post({ type: 'status', message: 'Listening…' });
    const words: RawWord[] = [];
    const SR = 16000;
    for (let i = 0; i < req.chunks.length; i++) {
      const [s, e] = req.chunks[i];
      const slice = req.audio.subarray(Math.floor(s * SR), Math.ceil(e * SR));
      if (slice.length < SR * 0.3) continue;
      const out = await run(slice, {
        return_timestamps: 'word',
        language: req.language ?? undefined,
        task: req.task,
      });
      const chunkWords: RawWord[] = [];
      for (const c of out.chunks ?? []) {
        const text = c.text.trim();
        if (!text) continue;
        const ws = s + (c.timestamp[0] ?? 0);
        const we = s + (c.timestamp[1] ?? (c.timestamp[0] ?? 0) + 0.3);
        chunkWords.push({ text, start: ws, end: Math.max(ws + 0.05, Math.min(we, e + 0.2)) });
      }
      words.push(...chunkWords);
      post({ type: 'progress', done: i + 1, total: req.chunks.length, partial: chunkWords });
    }
    post({ type: 'result', words, device });
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
