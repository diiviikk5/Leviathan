import { Droplets, Loader2, Maximize, PaintBucket, RotateCcw, ScanFace } from 'lucide-react';
import { useStore } from '../../lib/store';
import { useCurrentClip } from '../../lib/hooks';
import type { FitMode } from '../../lib/types';
import { ColorField, cx, Progress, Section, Slider } from '../ui';

const FITS: { id: FitMode; label: string; hint: string; icon: typeof ScanFace }[] = [
  { id: 'smart', label: 'Smart', hint: 'Follows faces & action', icon: ScanFace },
  { id: 'fill', label: 'Fill', hint: 'Centre crop, drag to frame', icon: Maximize },
  { id: 'blur', label: 'Blur fit', hint: 'Whole frame, blurred backdrop', icon: Droplets },
  { id: 'color', label: 'Color fit', hint: 'Whole frame on a colour', icon: PaintBucket },
];

const SWATCHES = ['#000000', '#101014', '#ffffff', '#ffe14d', '#ff4d8d', '#3cf0c8', '#7c5cff', '#1d4ed8'];

export function FormatPanel() {
  const format = useStore((s) => s.doc.format);
  const job = useStore((s) => s.smartJob);
  const commit = useStore((s) => s.commit);
  const { clip, index } = useCurrentClip();

  const setClip = (patch: { zoom?: number; offsetX?: number; offsetY?: number }, key?: string) =>
    clip && commit((d) => void Object.assign(d.clips[index], patch), key);

  return (
    <>
      <Section title="Fit">
        <div className="grid grid-cols-2 gap-2">
          {FITS.map((f) => (
            <button
              key={f.id}
              onClick={() => commit((d) => void (d.format.fit = f.id))}
              className={cx(
                'rounded-lg border p-3 text-left transition',
                format.fit === f.id ? 'border-accent/60 bg-accent/[0.07]' : 'border-line hover:border-line-2',
              )}
            >
              <f.icon className={cx('h-4 w-4', format.fit === f.id ? 'text-accent' : 'text-dim')} />
              <div className="mt-2 text-[13px] font-semibold">{f.label}</div>
              <div className="text-[11px] leading-snug text-mute">{f.hint}</div>
            </button>
          ))}
        </div>
      </Section>

      {format.fit === 'smart' && (
        <Section title="Smart camera">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[12px] text-dim">
              {job.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" /> : <ScanFace className="h-3.5 w-3.5 text-accent" />}
              {job.message || 'Waiting for analysis…'}
            </div>
            {job.status === 'running' && <Progress value={job.progress} />}
            <Slider
              label="Camera smoothness"
              min={0}
              max={1}
              value={format.smoothness}
              format={(v) => (v < 0.3 ? 'Snappy' : v < 0.7 ? 'Natural' : 'Cinematic')}
              onChange={(v) => commit((d) => void (d.format.smoothness = v), 'smooth')}
            />
            <p className="text-[11px] leading-relaxed text-mute">
              The camera holds steady while your subject stays in frame, glides when they move, and cuts instantly on scene changes. Drag the preview to nudge it.
            </p>
          </div>
        </Section>
      )}

      {format.fit === 'color' && (
        <Section title="Background">
          <div className="flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                onClick={() => commit((d) => void (d.format.bgColor = c))}
                className={cx('h-7 w-7 rounded-lg border transition', format.bgColor === c ? 'border-accent ring-2 ring-accent/30' : 'border-line-2')}
                style={{ background: c }}
              />
            ))}
            <ColorField label="" value={format.bgColor} onChange={(v) => commit((d) => void (d.format.bgColor = v), 'bg')} />
          </div>
        </Section>
      )}

      {clip && (
        <Section
          title={`Clip ${index + 1} framing`}
          action={
            <button className="btn-ghost h-6 px-1.5 text-[11px]" onClick={() => setClip({ zoom: 1, offsetX: 0, offsetY: 0 })}>
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          }
        >
          <div className="space-y-3">
            <Slider
              label="Zoom"
              min={format.fit === 'smart' || format.fit === 'fill' ? 1 : 0.5}
              max={3}
              value={clip.zoom}
              format={(v) => `${v.toFixed(2)}×`}
              onChange={(v) => setClip({ zoom: v }, `zoom-${clip.id}`)}
              onReset={() => setClip({ zoom: 1 })}
            />
            <Slider label="Horizontal" min={-0.5} max={0.5} value={clip.offsetX} format={(v) => `${Math.round(v * 100)}`} onChange={(v) => setClip({ offsetX: v }, `ox-${clip.id}`)} onReset={() => setClip({ offsetX: 0 })} />
            <Slider label="Vertical" min={-0.5} max={0.5} value={clip.offsetY} format={(v) => `${Math.round(v * 100)}`} onChange={(v) => setClip({ offsetY: v }, `oy-${clip.id}`)} onReset={() => setClip({ offsetY: 0 })} />
          </div>
        </Section>
      )}
    </>
  );
}
