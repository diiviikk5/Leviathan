// Dev-only: synthesise a test clip (moving subject, a hard scene cut, real speech)
// so the whole pipeline can be exercised without any personal footage.

import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny';

const SPEECH_URL = 'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/jfk.wav';

export async function makeFixture(seconds = 12): Promise<File> {
  const W = 1280, H = 720, fps = 30;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d')!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', quality: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: fps });
  const audio = new AudioBufferSource({ codec: 'aac', quality: QUALITY_HIGH });
  output.addAudioTrack(audio);
  await output.start();

  const wav = await fetch(SPEECH_URL).then((r) => r.arrayBuffer());
  const ac = new AudioContext({ sampleRate: 48000 });
  const speech = await ac.decodeAudioData(wav);
  await ac.close();
  const buf = new AudioBuffer({ length: seconds * 48000, numberOfChannels: 2, sampleRate: 48000 });
  for (let ch = 0; ch < 2; ch++) {
    const d = speech.getChannelData(0).subarray(0, Math.min(speech.length, buf.length));
    buf.copyToChannel(d, ch, 0);
  }
  await audio.add(buf);
  audio.close();

  for (let f = 0; f < seconds * fps; f++) {
    const t = f / fps;
    const shot2 = t >= seconds / 2;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, shot2 ? '#3b1d5e' : '#123a4a');
    g.addColorStop(1, shot2 ? '#0d0d1f' : '#06141a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.03 + (i % 3) * 0.02})`;
      ctx.fillRect(((i * 137) % W), ((i * 89) % H), 60, 60);
    }
    // Subject: wanders on the left in shot 1, sits right in shot 2.
    const x = shot2 ? W * 0.78 + Math.sin(t * 2) * 20 : W * (0.2 + 0.25 * (0.5 - 0.5 * Math.cos((t / (seconds / 2)) * Math.PI)));
    const y = H * 0.45 + Math.sin(t * 3) * 10;
    ctx.fillStyle = shot2 ? '#ff9f6b' : '#f2c6a0';
    ctx.beginPath();
    ctx.arc(x, y, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(x - 30, y - 15, 10, 0, Math.PI * 2);
    ctx.arc(x + 30, y - 15, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '600 28px sans-serif';
    ctx.fillText(`t=${t.toFixed(2)}`, 30, 50);
    await video.add(t, 1 / fps);
  }
  video.close();
  await output.finalize();
  return new File([(output.target as BufferTarget).buffer!], 'leviathan-test.mp4', { type: 'video/mp4' });
}
