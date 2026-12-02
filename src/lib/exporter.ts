// Export: decode → composite → encode → mux, all with WebCodecs (hardware
// accelerated where the GPU supports it). Output is a standard MP4.

import {
  AudioBufferSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_MEDIUM,
  QUALITY_VERY_HIGH,
  type InputVideoTrack,
} from 'mediabunny';
import { openInput } from './media';
import { useStore } from './store';
import { mixdown } from './audio';
import { buildPages, loadCaptionFonts, timelineWords } from './captions';
import { drawFrame, outputSize } from './compositor';
import { layoutClips, outToSrc } from './timing';
import type { Doc, ExportSettings, Source } from './types';

export interface ExportProgress {
  phase: 'prepare' | 'audio' | 'video' | 'finalize' | 'done';
  progress: number;
  fps?: number;
  eta?: number;
}

export interface ExportResult {
  blob: Blob;
  width: number;
  height: number;
  duration: number;
  codec: string;
  ms: number;
}

const QUALITY = { standard: QUALITY_MEDIUM, high: QUALITY_HIGH, max: QUALITY_VERY_HIGH };

async function loadImages(doc: Doc) {
  const images = new Map<string, CanvasImageSource>();
  await Promise.all(
    doc.overlays
      .filter((o) => o.kind === 'image')
      .map(async (o) => {
        const blob = await fetch(o.content).then((r) => r.blob());
        images.set(o.content, await createImageBitmap(blob));
      }),
  );
  return images;
}

export async function exportVideo(
  doc: Doc,
  sources: Record<string, Source>,
  settings: ExportSettings,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal,
): Promise<ExportResult> {
  const t0 = performance.now();
  const first = sources[doc.clips[0]?.sourceId];
  if (!first) throw new Error('Nothing to export.');
  const { width, height } = outputSize(doc.format.aspect, first, settings.height);
  const fps = settings.fps;
  const layout = layoutClips(doc.clips);
  const total = layout.total;
  onProgress({ phase: 'prepare', progress: 0 });

  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height });
  if (!videoCodec) throw new Error('This browser can’t encode video at this size. Try a lower resolution.');
  const musicAssets = useStore.getState().musicAssets;
  const hasAudio = doc.clips.some((c) => sources[c.sourceId]?.audio && c.volume > 0) || !!(doc.music && musicAssets[doc.music.id]);
  const audioCodec = hasAudio ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 }) : null;

  await loadCaptionFonts();
  const images = await loadImages(doc);
  const pages = buildPages(timelineWords(doc, layout), doc.captions.maxWords);

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const videoSource = new CanvasSource(canvas, { codec: videoCodec, quality: QUALITY[settings.quality], keyFrameInterval: 2, latencyMode: 'quality' } as never);
  output.addVideoTrack(videoSource, { frameRate: fps });
  let audioSource: AudioBufferSource | null = null;
  if (audioCodec) {
    audioSource = new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH });
    output.addAudioTrack(audioSource);
  }
  await output.start();

  const abortIfNeeded = async () => {
    if (signal.aborted) {
      await output.cancel();
      throw new DOMException('Export cancelled', 'AbortError');
    }
  };

  try {
    // --- audio first (fast), in 1s chunks for encoder backpressure ---
    if (audioSource) {
      onProgress({ phase: 'audio', progress: 0 });
      const mix = await mixdown(doc, sources, 48000, musicAssets);
      const chunk = 48000;
      for (let i = 0; i < mix.length; i += chunk) {
        await abortIfNeeded();
        const len = Math.min(chunk, mix.length - i);
        const part = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: 48000 });
        for (let ch = 0; ch < 2; ch++) part.copyToChannel(mix.getChannelData(ch).subarray(i, i + len), ch);
        await audioSource.add(part);
      }
      audioSource.close();
    }

    // --- video ---
    const totalFrames = Math.max(1, Math.round(total * fps));
    let frame = 0;
    const tStart = performance.now();
    const inputs = new Map<string, InputVideoTrack>();
    for (let ci = 0; ci < doc.clips.length; ci++) {
      const clip = doc.clips[ci];
      const src = sources[clip.sourceId];
      let track = inputs.get(src.id);
      if (!track) {
        track = (await openInput(src.file).getPrimaryVideoTrack()) as InputVideoTrack;
        inputs.set(src.id, track);
      }
      const clipStart = layout.starts[ci];
      const clipEnd = clipStart + layout.durations[ci];
      // Output frames whose timestamp falls inside this clip.
      const firstFrame = Math.round(clipStart * fps);
      const lastFrame = ci === doc.clips.length - 1 ? totalFrames : Math.round(clipEnd * fps);
      if (lastFrame <= firstFrame) continue;
      const frameTimes: number[] = [];
      const srcTimes: number[] = [];
      for (let f = firstFrame; f < lastFrame; f++) {
        const t = f / fps;
        frameTimes.push(t);
        srcTimes.push(Math.min(clip.out - 1e-4, outToSrc(clip, Math.max(0, t - clipStart))));
      }
      const sink = new CanvasSink(track, { width: src.width, height: src.height, fit: 'fill', poolSize: 3 });
      let k = 0;
      for await (const wc of sink.canvasesAtTimestamps(srcTimes)) {
        await abortIfNeeded();
        const t = frameTimes[k];
        drawFrame(
          ctx,
          { img: wc?.canvas ?? null, src, clip, srcTime: srcTimes[k] },
          { doc, W: width, H: height, t, pages, images, clean: true, total },
        );
        await videoSource.add(t, 1 / fps);
        k++;
        frame++;
        if (frame % 5 === 0) {
          const el = (performance.now() - tStart) / 1000;
          const rate = frame / el;
          onProgress({ phase: 'video', progress: frame / totalFrames, fps: rate, eta: (totalFrames - frame) / rate });
        }
      }
    }
    videoSource.close();
    onProgress({ phase: 'finalize', progress: 1 });
    await output.finalize();
    const buffer = (output.target as BufferTarget).buffer!;
    onProgress({ phase: 'done', progress: 1 });
    return {
      blob: new Blob([buffer], { type: 'video/mp4' }),
      width,
      height,
      duration: total,
      codec: videoCodec,
      ms: performance.now() - t0,
    };
  } catch (e) {
    if (output.state !== 'canceled' && output.state !== 'finalized') await output.cancel().catch(() => {});
    throw e;
  }
}
