// Importing media: probe, decode audio, build waveform peaks and a filmstrip.
// Everything happens locally with WebCodecs via mediabunny.

import { ALL_FORMATS, AudioBufferSink, BlobSource, CanvasSink, Input, type InputVideoTrack } from 'mediabunny';
import type { Source } from './types';
import { uid, yieldToUI } from './util';

export const ACCEPT = 'video/*,.mp4,.mov,.m4v,.webm,.mkv';

export function openInput(file: Blob) {
  return new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
}

export async function probe(file: File): Promise<Source> {
  const input = openInput(file);
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error('No video track found in this file.');
  if (!(await video.canDecode())) {
    const codec = await video.getCodec();
    throw new Error(`Your browser can’t decode this video codec (${codec ?? 'unknown'}). Try an H.264 / VP9 / AV1 file.`);
  }
  const [duration, width, height, stats, audio] = await Promise.all([
    input.computeDuration(),
    video.getDisplayWidth(),
    video.getDisplayHeight(),
    video.computePacketStats(120),
    input.getPrimaryAudioTrack(),
  ]);
  const fps = isFinite(stats.averagePacketRate) && stats.averagePacketRate > 1 ? stats.averagePacketRate : 30;
  return {
    id: uid('s'),
    file,
    url: URL.createObjectURL(file),
    name: file.name.replace(/\.[^.]+$/, ''),
    duration,
    width,
    height,
    fps: Math.round(fps * 100) / 100,
    hasAudio: !!audio && (await audio.canDecode()),
    peaksPerSecond: 100,
    thumbs: [],
    thumbInterval: 1,
  };
}

/** Decode the full audio track into one AudioBuffer (native rate). */
export async function decodeAudio(file: File, duration: number): Promise<AudioBuffer | null> {
  const input = openInput(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return null;
  const sink = new AudioBufferSink(track);
  let out: AudioBuffer | null = null;
  let n = 0;
  for await (const { buffer, timestamp } of sink.buffers()) {
    if (!out) {
      const length = Math.ceil((duration + 1) * buffer.sampleRate);
      out = new AudioBuffer({ length, numberOfChannels: Math.min(2, buffer.numberOfChannels), sampleRate: buffer.sampleRate });
    }
    const offset = Math.round(Math.max(0, timestamp) * out.sampleRate);
    for (let ch = 0; ch < out.numberOfChannels; ch++) {
      const data = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
      const room = out.length - offset;
      if (room <= 0) break;
      out.copyToChannel(room < data.length ? data.subarray(0, room) : data, ch, offset);
    }
    if (++n % 200 === 0) await yieldToUI();
  }
  return out;
}

export function computePeaks(buf: AudioBuffer, perSecond: number): Float32Array {
  const hop = Math.max(1, Math.floor(buf.sampleRate / perSecond));
  const n = Math.ceil(buf.length / hop);
  const peaks = new Float32Array(n);
  const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  let max = 0;
  for (let i = 0; i < n; i++) {
    let p = 0;
    const end = Math.min(buf.length, (i + 1) * hop);
    for (let j = i * hop; j < end; j += 2) {
      for (const c of chans) {
        const v = c[j] < 0 ? -c[j] : c[j];
        if (v > p) p = v;
      }
    }
    peaks[i] = p;
    if (p > max) max = p;
  }
  // Normalise with a soft curve so quiet speech is still visible.
  if (max > 0) for (let i = 0; i < n; i++) peaks[i] = Math.pow(peaks[i] / max, 0.7);
  return peaks;
}

/** Filmstrip thumbnails, roughly one per `interval` seconds (capped). */
export async function buildThumbs(file: File, duration: number, onThumb?: (bmps: ImageBitmap[], interval: number) => void) {
  const input = openInput(file);
  const video = (await input.getPrimaryVideoTrack()) as InputVideoTrack;
  const count = Math.max(4, Math.min(160, Math.ceil(duration / 0.5)));
  const interval = duration / count;
  const h = 72;
  const w = Math.round((h * (await video.getDisplayWidth())) / (await video.getDisplayHeight()));
  const sink = new CanvasSink(video, { width: w, height: h, fit: 'cover', poolSize: 2 });
  const times = Array.from({ length: count }, (_, i) => Math.min(duration - 0.01, i * interval + interval / 2));
  const bmps: ImageBitmap[] = [];
  let i = 0;
  for await (const wc of sink.canvasesAtTimestamps(times)) {
    if (wc) bmps.push(await createImageBitmap(wc.canvas));
    else if (bmps.length) bmps.push(bmps[bmps.length - 1]);
    if (++i % 8 === 0) onThumb?.(bmps.slice(), interval);
  }
  onThumb?.(bmps, interval);
  return { thumbs: bmps, interval };
}
