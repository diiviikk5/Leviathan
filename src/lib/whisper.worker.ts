/// <reference lib="webworker" />
// Whisper speech recognition, fully on-device (WebGPU when available, WASM otherwise).
// Model weights are fetched once from the Hugging Face CDN and cached by the browser;
// the audio itself never leaves this worker.

import { env, pipeline, Tensor } from '@huggingface/transformers';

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
  | { type: 'language'; language: string }
  | { type: 'download'; progress: number; loaded: number; total: number }
  | { type: 'progress'; done: number; total: number; partial: RawWord[] }
  | { type: 'result'; words: RawWord[]; device: string }
  | { type: 'error'; message: string };

export interface RawWord {
  text: string;
  start: number;
  end: number;
}

type Transcriber = ((audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>) & {
  processor: (audio: Float32Array) => Promise<{ input_features: unknown }>;
  model: ((inputs: Record<string, unknown>) => Promise<{ logits: { data: Float32Array; dims: number[] } }>) & {
    generation_config: { decoder_start_token_id: number; lang_to_id?: Record<string, number> };
  };
};

/** Whisper language ID: one decoder step from <|startoftranscript|>, argmax over language tokens.
 *  (transformers.js silently defaults to English otherwise.) */
async function detectLanguage(run: Transcriber, audio: Float32Array): Promise<string | null> {
  try {
    const langs = run.model.generation_config.lang_to_id;
    if (!langs) return null;
    const { input_features } = await run.processor(audio.subarray(0, 16000 * 30));
    const sot = run.model.generation_config.decoder_start_token_id;
    const out = await run.model({ input_features, decoder_input_ids: new Tensor('int64', BigInt64Array.from([BigInt(sot)]), [1, 1]) });
    const vocab = out.logits.dims[out.logits.dims.length - 1];
    const row = out.logits.data.subarray(out.logits.data.length - vocab);
    let best: string | null = null;
    let bestScore = -Infinity;
    for (const [tok, id] of Object.entries(langs)) {
      if (row[id] > bestScore) {
        bestScore = row[id];
        best = tok;
      }
    }
    return best;
  } catch (e) {
    console.warn('[whisper] language detection failed', e);
    return null;
  }
}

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
    const words: RawWord[] = [];
    const SR = 16000;
    let language = req.language;
    if (!language && req.chunks.length) {
      post({ type: 'status', message: 'Detecting language…' });
      // Use the longest speech window for the most reliable guess.
      const [s, e] = req.chunks.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
      language = await detectLanguage(run, req.audio.subarray(Math.floor(s * SR), Math.ceil(e * SR)));
      if (language) post({ type: 'language', language: language.replace(/[<|>]/g, '') });
    }
    post({ type: 'status', message: 'Listening…' });
    for (let i = 0; i < req.chunks.length; i++) {
      const [s, e] = req.chunks[i];
      const slice = req.audio.subarray(Math.floor(s * SR), Math.ceil(e * SR));
      if (slice.length < SR * 0.3) continue;
      const out = await run(slice, {
        return_timestamps: 'word',
        language: language ?? undefined,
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
