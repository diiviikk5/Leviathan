import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Captions, Crop, Download, Gauge, History, Lock, MousePointerClick, Scissors, Smile, Star, Upload, X, Zap } from 'lucide-react';
import { importFiles, restoreProject } from '../lib/importer';
import { clearSaved, loadSaved } from '../lib/persist';
import { ACCEPT } from '../lib/media';
import { buildPages, CAPTION_PRESETS, DEFAULT_CAPTIONS, drawCaptions, type TWord } from '../lib/captions';
import type { CaptionPreset } from '../lib/types';
import { cx, IconTile, Wordmark } from './ui';
import { Bulb } from './Bulb';

const REPO = 'https://github.com/diiviikk5/Leviathan';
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
    const style = { ...DEFAULT_CAPTIONS, ...CAPTION_PRESETS[preset].style, y: 0.72 };
    const pages = buildPages(words, style.maxWords);
    let raf = 0;
    const t0 = performance.now();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const now = (performance.now() - t0) / 1000;
      const t = now % loopLen;
      // Chunky pixel landscape so the demo reads like a real clip.
      ctx.fillStyle = '#58c8ff';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(W * 0.6, H * 0.2 + Math.round(Math.sin(now * 0.8) * 2) * 4, 72, 72);
      ctx.fillStyle = '#ffffff';
      const cx0 = ((now * 18) % (W + 120)) - 120;
      ctx.fillRect(cx0, 90, 96, 24);
      ctx.fillRect(cx0 + 24, 66, 48, 24);
      ctx.fillStyle = '#25b89a';
      for (let x = 0; x < W; x += 24) {
        const h = 96 + Math.round((Math.sin(x * 0.025) * 0.5 + 0.5) * 6) * 16;
        ctx.fillRect(x, H * 0.62 - h, 24, h);
      }
      ctx.fillStyle = '#17121f';
      ctx.fillRect(0, H * 0.62, W, H);
      drawCaptions(ctx, pages, t, style, W, H);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [preset]);
  return (
    <div className="relative">
      <div className="relative rotate-[2deg] rounded-[30px] border-2 border-ink bg-[#17121f] p-2.5 shadow-[0_8px_0_0_var(--ink)] transition-transform duration-500 hover:rotate-0">
        <canvas ref={ref} className="block h-[470px] w-[264px] rounded-[20px]" />
      </div>
      <span className="chip absolute -left-16 top-16 -rotate-6 bg-lime text-[#17121f]">
        <Captions className="h-3.5 w-3.5" /> auto-captions
      </span>
      <span className="chip absolute -right-12 top-52 rotate-6 bg-sun text-[#17121f]">
        <Crop className="h-3.5 w-3.5" /> 9:16 smart crop
      </span>
      <span className="chip absolute -left-10 bottom-24 rotate-3 bg-heart text-white">
        <Lock className="h-3.5 w-3.5" /> 0 bytes uploaded
      </span>
      <div className="mt-6 text-center">
        <span className="eyebrow" style={{ ['--dot' as string]: 'var(--lime)' }}>
          style: {CAPTION_PRESETS[preset].label}
        </span>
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
    <div className="card mt-7 flex items-center gap-4 p-3.5 animate-up">
      <IconTile color="var(--violet)">
        <History className="h-4 w-4 text-white" />
      </IconTile>
      <div className="min-w-0">
        <div className="truncate text-[15px] font-bold">Continue “{saved.name}”</div>
        <div className="text-[13px] text-mute">
          {saved.doc.clips.length} clip{saved.doc.clips.length > 1 ? 's' : ''} · {saved.doc.words.length ? 'captioned · ' : ''}saved {ago(saved.savedAt)}
        </div>
      </div>
      <button
        className="btn-ink ml-auto"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await restoreProject(saved);
        }}
      >
        Resume <ArrowRight className="h-4 w-4" />
      </button>
      <button
        className="btn-ghost h-9 w-9 px-0"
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
  { icon: Captions, color: 'var(--lime)', title: 'Auto-captions', body: 'Whisper runs on your GPU. Word-level timing, 7 animated styles, 20+ languages, edit line by line, export SRT.' },
  { icon: Crop, color: 'var(--sun)', title: 'Smart reframe', body: 'Face + motion tracking turns 16:9 into 9:16 with a calm virtual camera that cuts on scene changes.' },
  { icon: Gauge, color: 'var(--sky)', title: 'Speed ramps', body: 'Hero, bullet-time, pulse. Smooth curves with captions locked to every word.' },
  { icon: Scissors, color: 'var(--coral)', title: 'Magic cut', body: 'Remove silences and “um”s in one click, straight from the transcript.' },
  { icon: Smile, color: 'var(--heart)', title: 'Stickers & text', body: 'Reaction packs, your own PNGs, punchy text presets — drag, scale, spin.' },
  { icon: Zap, color: 'var(--mint)', title: 'Instant export', body: 'Hardware H.264 through WebCodecs. 1080p in seconds, up to 4K. No watermark, ever.' },
];

const STEPS = [
  { n: '01', title: 'Drop a clip', body: 'It opens straight from your disk. Nothing is uploaded — there is no server to upload to.' },
  { n: '02', title: 'Caption & reframe', body: 'Generate captions, pick a style, flip to 9:16. The camera follows the action for you.' },
  { n: '03', title: 'Export', body: 'Your GPU encodes a clean MP4. Post it to Shorts, Reels or TikTok.' },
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
  const open = () => input.current?.click();

  return (
    <div className="h-full overflow-y-auto">
      <Bulb length={110} style={{ top: 0, left: 'min(72vw, calc(50% + 260px))' }} />
      <header className="sticky top-0 z-20 border-b-2 border-ink bg-[color-mix(in_oklab,var(--paper)_86%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[1180px] items-center gap-4 px-6">
          <Wordmark />
          <span className="chip ml-1 h-6 bg-sun px-2 text-[11px] text-[#17121f]">beta</span>
          <nav className="ml-6 hidden items-center gap-1 md:flex">
            {[
              ['Features', '#features'],
              ['How it works', '#how'],
              ['Privacy', '#privacy'],
            ].map(([l, h]) => (
              <a key={h} href={h} className="rounded-[9px] px-2.5 py-2 text-[15px] font-[550] text-dim hover:bg-paper-2 hover:text-fg">
                {l}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <a className="btn-ink" href={REPO} target="_blank" rel="noreferrer">
              <Star className="h-4 w-4" /> Star
            </a>
          </div>
        </div>
      </header>

      <main>
        <section className="dotgrid border-b-2 border-ink">
          <div className="mx-auto grid max-w-[1180px] items-center gap-12 px-6 pb-20 pt-14 lg:grid-cols-[1.3fr_1fr]">
            <div className="animate-up">
              <span className="eyebrow" style={{ ['--dot' as string]: 'var(--lime)' }}>
                free · open source · runs in your tab
              </span>
              <h1 className="mt-5 text-[52px] font-[760] leading-[0.95] tracking-[-0.045em] md:text-[76px]">
                Shorts, edited <span className="hl">inside</span> your&nbsp;tab.
              </h1>
              <p className="mt-6 max-w-[34ch] text-[19px] leading-relaxed text-dim">
                Auto-captions, smart 9:16 reframing and speed ramps — on your own GPU. No upload. No watermark. No account.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button className="btn-accent btn-lg" onClick={open}>
                  <Upload className="h-5 w-5" /> Open a video
                </button>
                <a className="btn btn-lg" href="#how">
                  How it works
                </a>
              </div>

              <ResumeCard />

              <div
                onClick={open}
                onDragEnter={() => setHover(true)}
                onDragLeave={() => setHover(false)}
                onDrop={() => setHover(false)}
                className={cx(
                  'mt-6 flex cursor-pointer items-center gap-4 rounded-[var(--r)] border-2 border-dashed border-ink px-5 py-4 transition-colors',
                  hover ? 'bg-lime' : 'bg-card/70 hover:bg-card',
                )}
              >
                <MousePointerClick className="h-5 w-5 shrink-0" />
                <div className="text-[14px]">
                  <span className="font-bold">…or drop it anywhere on this page.</span> <span className="text-mute">MP4 · MOV · WebM · MKV</span>
                </div>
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

              <div className="mt-5 flex flex-wrap gap-2">
                <span className={cx('chip', caps && !caps.webcodecs && 'bg-coral text-white')}>
                  <span className={cx('h-2 w-2 rounded-[2px]', caps?.webcodecs ? 'bg-mint' : 'bg-coral')} />
                  {caps ? (caps.webcodecs ? 'WebCodecs ready' : 'Needs Chrome or Edge') : 'checking…'}
                </span>
                {caps && (
                  <span className="chip">
                    <span className={cx('h-2 w-2 rounded-[2px]', caps.webgpu ? 'bg-mint' : 'bg-sun')} />
                    {caps.webgpu ? 'WebGPU on' : 'CPU mode'}
                  </span>
                )}
              </div>
            </div>
            <div className="hidden justify-center lg:flex">
              <CaptionDemo />
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-[1180px] px-6 pt-24">
          <div className="grid items-end gap-8 md:grid-cols-[1fr_.8fr]">
            <div>
              <span className="eyebrow" style={{ ['--dot' as string]: 'var(--coral)' }}>
                what's inside
              </span>
              <h2 className="mt-4 text-[44px] font-[760] leading-[0.98] tracking-[-0.045em] md:text-[60px]">
                Everything a short needs. <span className="text-mute">Nothing it doesn't.</span>
              </h2>
            </div>
            <p className="max-w-[46ch] text-[18px] text-dim">
              The stuff you open CapCut for, minus the paywall, the watermark and the upload bar. It all runs locally in a browser tab.
            </p>
          </div>
          <div className="mt-11 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card p-5 transition-transform duration-200 hover:-translate-y-1">
                <IconTile color={f.color} className="h-11 w-11">
                  <f.icon className="h-5 w-5" />
                </IconTile>
                <div className="mt-4 text-[19px] font-bold tracking-[-0.02em]">{f.title}</div>
                <div className="mt-1.5 text-[15px] leading-relaxed text-dim">{f.body}</div>
              </div>
            ))}
          </div>
        </section>

        <section id="how" className="mx-auto max-w-[1180px] px-6 pt-24">
          <span className="eyebrow" style={{ ['--dot' as string]: 'var(--violet)' }}>
            how it works
          </span>
          <h2 className="mt-4 text-[44px] font-[760] leading-[0.98] tracking-[-0.045em] md:text-[60px]">Three steps. One tab.</h2>
          <div className="mt-11 grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="card relative overflow-hidden p-6">
                <div className="font-pix text-[40px] leading-none text-lime [-webkit-text-stroke:2px_var(--ink)] [paint-order:stroke_fill]">{s.n}</div>
                <div className="mt-5 text-[20px] font-bold tracking-[-0.02em]">{s.title}</div>
                <div className="mt-1.5 text-[15px] leading-relaxed text-dim">{s.body}</div>
              </div>
            ))}
          </div>
        </section>

        <section id="privacy" className="mx-auto max-w-[1180px] px-6 py-24">
          <div className="grid items-center gap-8 rounded-[var(--r-lg)] border-2 border-ink bg-[#17121f] p-8 text-[#f2eef8] shadow-[0_6px_0_0_var(--violet)] md:grid-cols-2 md:p-12">
            <div>
              <span className="font-pix text-[12px] uppercase text-lime">privacy, by architecture</span>
              <h2 className="mt-4 text-[40px] font-[760] leading-[1] tracking-[-0.045em]">Your footage never leaves this device.</h2>
              <p className="mt-4 text-[16px] leading-relaxed text-[#a79fb8]">
                There's no backend. Decoding, AI captioning, tracking and encoding all happen in your browser. The only download is the open-source speech model — once,
                then it's cached.
              </p>
            </div>
            <pre className="overflow-x-auto rounded-xl border-2 border-[#2e2739] bg-[#0e0c13] p-5 font-mono text-[13px] leading-[1.8] text-[#e8e3f3]">
              <span className="text-[#8e869c]">// network log while you edit</span>
              {'\n'}upload.bytes      <span className="text-lime">0</span>
              {'\n'}accounts          <span className="text-lime">none</span>
              {'\n'}watermark         <span className="text-lime">false</span>
              {'\n'}analytics         <span className="text-lime">off</span>
              {'\n'}whisper.model     <span className="text-sun">cached after 1st use</span>
              {'\n'}encoder           <span className="text-sky">your GPU</span>
            </pre>
          </div>
          <div className="mt-14 flex flex-col items-center text-center">
            <h3 className="text-[34px] font-[760] tracking-[-0.04em]">Ready when you are.</h3>
            <button className="btn-accent btn-lg mt-5" onClick={open}>
              <Download className="h-5 w-5 rotate-180" /> Open a video
            </button>
          </div>
        </section>
      </main>
      <footer className="border-t-2 border-ink">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 px-6 py-6 text-[14px] text-mute">
          <Wordmark />
          <span>MIT licensed · AI models are cached by your browser · Media is never uploaded</span>
        </div>
      </footer>
    </div>
  );
}
