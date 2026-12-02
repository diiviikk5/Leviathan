import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, Film, Loader2, Share2, X, Zap } from 'lucide-react';
import { useStore } from '../lib/store';
import { exportVideo, type ExportProgress, type ExportResult } from '../lib/exporter';
import { outputSize } from '../lib/compositor';
import { layoutClips } from '../lib/timing';
import type { ExportSettings } from '../lib/types';
import { fmtBytes, fmtTime } from '../lib/util';
import { cx, Segmented } from './ui';

const BITRATE = { standard: 0.07, high: 0.12, max: 0.2 }; // bits per pixel per frame (rough)

export function ExportDialog() {
  const doc = useStore((s) => s.doc);
  const sources = useStore((s) => s.sources);
  const settings = useStore((s) => s.exportSettings);
  const { setExportSettings, setExportOpen, notify } = useStore.getState();
  const first = sources[doc.clips[0]?.sourceId];
  const total = useMemo(() => layoutClips(doc.clips).total, [doc.clips]);
  const size = outputSize(doc.format.aspect, first, settings.height);
  const estBytes = (size.width * size.height * settings.fps * BITRATE[settings.quality] * total) / 8 + total * 24000;

  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [prog, setProg] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const url = useMemo(() => (result ? URL.createObjectURL(result.blob) : ''), [result]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const fileName = `${(first?.name ?? 'clip').replace(/[^\w-]+/g, '_')}-${doc.format.aspect.replace(':', 'x')}.mp4`;

  const start = async () => {
    abort.current = new AbortController();
    setState('running');
    setError('');
    setProg({ phase: 'prepare', progress: 0 });
    try {
      const r = await exportVideo(doc, sources, settings, setProg, abort.current.signal);
      setResult(r);
      setState('done');
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        setState('idle');
        return;
      }
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
      setState('error');
    }
  };

  const download = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    notify('Saved to your downloads', 'success');
  };

  const share = async () => {
    if (!result) return;
    const file = new File([result.blob], fileName, { type: 'video/mp4' });
    try {
      await navigator.share({ files: [file], title: fileName });
    } catch {
      /* cancelled */
    }
  };
  const canShare = !!result && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'x.mp4', { type: 'video/mp4' })] });

  const close = () => {
    abort.current?.abort();
    setExportOpen(false);
  };

  const phaseLabel: Record<ExportProgress['phase'], string> = {
    prepare: 'Preparing encoder…',
    audio: 'Mixing audio…',
    video: 'Rendering frames',
    finalize: 'Finalising MP4…',
    done: 'Done',
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#17121f]/50 backdrop-blur-[3px] animate-in" onPointerDown={(e) => e.target === e.currentTarget && state !== 'running' && close()}>
      <div className="w-[460px] overflow-hidden rounded-[var(--r-lg)] border-2 border-ink bg-card shadow-[0_8px_0_0_var(--ink)] animate-up">
        <div className="flex items-center justify-between border-b-2 border-ink bg-lime px-5 py-3.5 text-[#17121f]">
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <Film className="h-4 w-4" /> Export video
          </div>
          <button className="btn-ghost h-7 w-7 px-0" onClick={close}>
            <X className="h-4 w-4" />
          </button>
        </div>

        {state === 'done' && result ? (
          <div className="p-5">
            <div className="mx-auto overflow-hidden rounded-xl border-2 border-ink bg-black shadow-[0_4px_0_0_var(--ink)]" style={{ maxWidth: result.width > result.height ? 420 : 220 }}>
              <video src={url} controls autoPlay muted loop playsInline className="block w-full" />
            </div>
            <div className="mt-4 flex items-center gap-2 text-[13px]">
              <CheckCircle2 className="h-4 w-4 text-mint" />
              <span>
                {result.width}×{result.height} · {fmtTime(result.duration, true)} · {fmtBytes(result.blob.size)}
              </span>
              <span className="ml-auto flex items-center gap-1 text-[11px] text-mute">
                <Zap className="h-3 w-3" /> {(result.ms / 1000).toFixed(1)}s · {result.codec.toUpperCase()}
              </span>
            </div>
            <div className="mt-4 flex gap-2">
              <button className="btn-accent flex-1" onClick={download}>
                <Download className="h-4 w-4" /> Download MP4
              </button>
              {canShare && (
                <button className="btn" onClick={share}>
                  <Share2 className="h-4 w-4" /> Share
                </button>
              )}
            </div>
            <button className="btn-ghost mt-2 w-full" onClick={() => setState('idle')}>
              Export again with different settings
            </button>
          </div>
        ) : (
          <div className="space-y-4 p-5">
            <Row label="Resolution">
              <Segmented<ExportSettings['height']>
                value={settings.height}
                onChange={(v) => setExportSettings({ height: v })}
                options={[
                  { value: 720, label: '720p' },
                  { value: 1080, label: '1080p' },
                  { value: 1440, label: '2K' },
                  { value: 2160, label: '4K' },
                ]}
              />
            </Row>
            <Row label="Frame rate">
              <Segmented<ExportSettings['fps']>
                value={settings.fps}
                onChange={(v) => setExportSettings({ fps: v })}
                options={[
                  { value: 24, label: '24' },
                  { value: 30, label: '30' },
                  { value: 60, label: '60' },
                ]}
              />
            </Row>
            <Row label="Quality">
              <Segmented<ExportSettings['quality']>
                value={settings.quality}
                onChange={(v) => setExportSettings({ quality: v })}
                options={[
                  { value: 'standard', label: 'Standard' },
                  { value: 'high', label: 'High' },
                  { value: 'max', label: 'Max' },
                ]}
              />
            </Row>
            <div className="card flex items-center justify-between px-3.5 py-2.5 text-[12px]">
              <span className="text-dim">
                {size.width}×{size.height} · {fmtTime(total, true)}
              </span>
              <span className="tnum font-mono text-fg/80">≈ {fmtBytes(estBytes)}</span>
            </div>

            {state === 'running' && prog && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-1.5 text-dim">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> {phaseLabel[prog.phase]}
                  </span>
                  <span className="tnum font-mono text-mute">
                    {prog.phase === 'video' && prog.fps ? `${prog.fps.toFixed(0)} fps · ${Math.ceil(prog.eta ?? 0)}s left` : ''}
                  </span>
                </div>
                <div className="h-4 overflow-hidden rounded-md border-2 border-ink bg-paper-2">
                  <div
                    className="h-full bg-lime bg-[repeating-linear-gradient(90deg,transparent_0_8px,rgb(0_0_0/.12)_8px_10px)] transition-[width] duration-200"
                    style={{ width: `${Math.round((prog.phase === 'video' ? prog.progress : prog.phase === 'finalize' ? 1 : 0.02) * 100)}%` }}
                  />
                </div>
              </div>
            )}
            {state === 'error' && <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">{error}</div>}

            <div className="flex gap-2 pt-1">
              {state === 'running' ? (
                <button className="btn flex-1" onClick={() => abort.current?.abort()}>
                  Cancel
                </button>
              ) : (
                <button className={cx('btn-accent btn-lg flex-1')} onClick={start}>
                  <Zap className="h-4 w-4" /> Export MP4
                </button>
              )}
            </div>
            <p className="text-center text-[11px] text-mute">Rendered on your GPU with WebCodecs. No watermark. Nothing is uploaded.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-dim">{label}</span>
      {children}
    </div>
  );
}
