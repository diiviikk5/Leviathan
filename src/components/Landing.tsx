import { useEffect, useRef, useState } from 'react';
import { Captions, Cpu, Crop, Gauge, GitBranch, History, Lock, ShieldCheck, Sparkles, Upload, X, Zap } from 'lucide-react';
import { importFiles, restoreProject } from '../lib/importer';
import { clearSaved, loadSaved } from '../lib/persist';
import { ACCEPT } from '../lib/media';
import { buildPages, CAPTION_PRESETS, DEFAULT_CAPTIONS, drawCaptions, type TWord } from '../lib/captions';
import type { CaptionPreset } from '../lib/types';
import { cx, Logo } from './ui';

const DEMO_TEXT = 'Edit your clip right here in the browser and nothing ever gets uploaded anywhere';

function CaptionDemo() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [preset, setPreset] = useState<CaptionPreset>('punch');
  useEffect(() => {
    const presets = Object.keys(CAPTION_PRESETS) as CaptionPreset[];
    let i = 0;
    const id = setInterval(() => setPreset(presets[++i % presets.length]), 3600);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const W = (c.width = 360);
    const H = (c.height = 640);
    const words: TWord[] = DEMO_TEXT.split(' ').map((w, i) => ({ id: String(i), text: w, start: i * 0.32, end: i * 0.32 + 0.3 }));
    const loopLen = words.length * 0.32 + 0.6;
    const style = { ...DEFAULT_CAPTIONS, ...CAPTION_PRESETS[preset].style, y: 0.68 };
    const pages = buildPages(words, style.maxWords);
    let raf = 0;
    const t0 = performance.now();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const now = (performance.now() - t0) / 1000;
      const t = now % loopLen;
      const g = ctx.createLinearGradient(0, 0, W, H);
      const hue = (now * 12) % 360;
      g.addColorStop(0, `hsl(${hue} 55% 22%)`);
      g.addColorStop(1, `hsl(${(hue + 70) % 360} 60% 10%)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // A soft "subject" silhouette so it reads like a talking-head clip.
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.36, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(W / 2, H * 0.62, 120, 90, 0, Math.PI, 0);
      ctx.fill();
      drawCaptions(ctx, pages, t, style, W, H);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [preset]);
  return (
    <div className="relative">
      <div className="absolute -inset-10 rounded-[60px] bg-accent/10 blur-3xl" />
      <div className="relative overflow-hidden rounded-[28px] border border-white/10 bg-black p-2 glow-ring">
        <canvas ref={ref} className="block h-[440px] w-[247px] rounded-[20px]" />
      </div>
      <div className="mt-4 text-center text-[11px] uppercase tracking-[0.18em] text-mute">
        Style · <span className="text-dim">{CAPTION_PRESETS[preset].label}</span>
      </div>
    </div>
  );
}

function ago(ts: number) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function ResumeCard() {
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof loadSaved>>>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadSaved().then(setSaved);
  }, []);
  if (!saved) return null;
  return (
    <div className="mt-8 flex items-center gap-4 rounded-2xl border border-line-2 bg-ink-2/70 p-4 animate-up">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-2/15 text-accent-2">
        <History className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-[14px] font-semibold">Continue “{saved.name}”</div>
        <div className="text-[12px] text-mute">
          {saved.doc.clips.length} clip{saved.doc.clips.length > 1 ? 's' : ''} · {saved.doc.words.length ? 'captioned · ' : ''}saved {ago(saved.savedAt)}
        </div>
      </div>
      <button
        className="btn ml-auto"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await restoreProject(saved);
        }}
      >
        Resume
      </button>
      <button
        className="btn-ghost h-8 w-8 px-0"
        title="Discard saved project"
        onClick={async () => {
          await clearSaved();
          setSaved(null);
        }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

const FEATURES = [
  { icon: Captions, title: 'Auto-captions', body: 'Whisper runs on your GPU. Word-level timing, 7 animated styles, 20+ languages.' },
  { icon: Crop, title: 'Smart reframe', body: 'Face & motion tracking turns 16:9 into 9:16 with a calm virtual camera.' },
  { icon: Gauge, title: 'Speed ramps', body: 'Hero, bullet-time, pulse — smooth curves, perfectly synced captions.' },
  { icon: Zap, title: 'Instant export', body: 'Hardware H.264 via WebCodecs. 1080p in seconds. No watermark, ever.' },
];

export function Landing() {
  const input = useRef<HTMLInputElement>(null);
  const [hover, setHover] = useState(false);
  const [caps, setCaps] = useState<{ webcodecs: boolean; webgpu: boolean } | null>(null);
  useEffect(() => {
    const webcodecs = typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (!gpu) setCaps({ webcodecs, webgpu: false });
    else gpu.requestAdapter().then((a) => setCaps({ webcodecs, webgpu: !!a })).catch(() => setCaps({ webcodecs, webgpu: false }));
  }, []);

  return (
    <div className="h-full overflow-y-auto">
      <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-accent/10 blur-[120px]" />
        <div className="absolute -right-40 top-40 h-[520px] w-[520px] rounded-full bg-accent-2/10 blur-[120px]" />
      </div>
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <Logo className="h-8 w-8" />
          <span className="text-[17px] font-semibold tracking-tight">Leviathan</span>
          <span className="chip ml-1">beta</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="chip">
            <Lock className="h-3 w-3 text-accent" /> 100% on-device
          </span>
          <a className="btn-ghost" href="https://github.com/diiviikk5/Leviathan" target="_blank" rel="noreferrer">
            <GitBranch className="h-4 w-4" /> Source
          </a>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid max-w-6xl items-center gap-14 px-6 pb-16 pt-8 lg:grid-cols-[1.25fr_1fr]">
        <div className="animate-up">
          <div className="chip mb-5">
            <Sparkles className="h-3 w-3 text-accent" /> Captions · Reframe · Ramps · Export
          </div>
          <h1 className="font-display text-[44px] font-black leading-[1.02] tracking-tight md:text-[60px]">
            Shorts, edited
            <br />
            <span className="bg-gradient-to-r from-accent via-[#6ee7ff] to-accent-2 bg-clip-text text-transparent">inside your tab.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-dim">
            Auto-captions, smart 9:16 reframing and speed ramps — running on your own GPU. No upload, no watermark, no account. Your footage never leaves
            this device.
          </p>

          <ResumeCard />
          <div
            onClick={() => input.current?.click()}
            onDragEnter={() => setHover(true)}
            onDragLeave={() => setHover(false)}
            onDrop={() => setHover(false)}
            className={cx(
              'group mt-8 cursor-pointer rounded-2xl border border-dashed p-7 transition',
              hover ? 'border-accent bg-accent/5' : 'border-line-2 bg-ink-1/60 hover:border-accent/50 hover:bg-ink-1',
            )}
          >
            <div className="flex items-center gap-5">
              <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent transition group-hover:scale-105">
                <Upload className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-semibold">Drop a video or click to open</div>
                <div className="mt-0.5 text-[13px] text-mute">MP4, MOV, WebM, MKV · opened locally, never uploaded</div>
              </div>
              <button className="btn-accent ml-auto hidden whitespace-nowrap sm:inline-flex" type="button">
                Open video
              </button>
            </div>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) void importFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]">
            <span className={cx('chip', caps && !caps.webcodecs && 'border-danger/40 text-danger')}>
              <ShieldCheck className="h-3 w-3" /> {caps ? (caps.webcodecs ? 'WebCodecs ready' : 'WebCodecs missing — use Chrome or Edge') : 'Checking…'}
            </span>
            {caps && (
              <span className="chip">
                <Cpu className="h-3 w-3" /> {caps.webgpu ? 'WebGPU acceleration' : 'CPU mode (no WebGPU)'}
              </span>
            )}
          </div>

          <div className="mt-10 grid gap-3 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.title} className="card p-4 transition hover:border-line-2">
                <f.icon className="h-4 w-4 text-accent" />
                <div className="mt-2.5 text-[14px] font-semibold">{f.title}</div>
                <div className="mt-1 text-[13px] leading-relaxed text-dim">{f.body}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden justify-center lg:flex">
          <CaptionDemo />
        </div>
      </main>
      <footer className="relative z-10 mx-auto max-w-6xl px-6 pb-10 text-[12px] text-mute">
        Open source · AI models download once from Hugging Face and are cached by your browser · Your media is never uploaded
      </footer>
    </div>
  );
}
