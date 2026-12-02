import { useEffect, useRef } from 'react';
import { useStore } from '../../lib/store';
import { LOOKS, lookFilter } from '../../lib/look';
import type { LookPreset } from '../../lib/types';
import { cx, ColorField, Section, Segmented, Slider, Toggle } from '../ui';

/** Tiny frame from the clip, styled with the look's CSS filter (same string the canvas uses). */
function Thumb({ filter }: { filter: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const thumb = useStore((s) => {
    const src = s.sources[s.doc.clips[0]?.sourceId];
    return src?.thumbs[Math.floor(src.thumbs.length / 3)] ?? null;
  });
  useEffect(() => {
    const c = ref.current;
    if (!c || !thumb) return;
    const ctx = c.getContext('2d')!;
    const r = thumb.width / thumb.height;
    const sw = r > 1 ? thumb.height : thumb.width;
    ctx.drawImage(thumb, (thumb.width - sw) / 2, 0, sw, sw * (c.height / c.width), 0, 0, c.width, c.height);
  }, [thumb]);
  return <canvas ref={ref} width={96} height={72} className="block h-full w-full bg-paper-3" style={{ filter }} />;
}

export function LookPanel() {
  const look = useStore((s) => s.doc.look);
  const progress = useStore((s) => s.doc.progress);
  const commit = useStore((s) => s.commit);
  const setLook = (preset: LookPreset) => commit((d) => void (d.look.preset = preset));

  return (
    <>
      <Section title="Colour look">
        <div className="grid grid-cols-3 gap-2">
          {LOOKS.map((l) => {
            const on = look.preset === l.id;
            return (
              <button
                key={l.id}
                onClick={() => setLook(l.id)}
                className={cx('overflow-hidden rounded-[10px] text-left', on ? 'opt opt-on' : 'opt')}
              >
                <div className="h-[54px] overflow-hidden border-b-2 border-ink">
                  <Thumb filter={lookFilter({ preset: l.id, intensity: look.intensity })} />
                </div>
                <div className="px-2 py-1 text-[11.5px] font-bold">{l.label}</div>
              </button>
            );
          })}
        </div>
        {look.preset !== 'none' && (
          <div className="mt-4">
            <Slider
              label="Intensity"
              min={0}
              max={1}
              value={look.intensity}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => commit((d) => void (d.look.intensity = v), 'look-k')}
              onReset={() => commit((d) => void (d.look.intensity = 0.8))}
            />
          </div>
        )}
      </Section>

      <Section title="Progress bar" action={<Toggle checked={progress.enabled} onChange={(v) => commit((d) => void (d.progress.enabled = v))} />}>
        <p className="mb-3 text-[12px] leading-relaxed text-mute">A bar that fills as the video plays — shows viewers it's short and keeps them watching to the end.</p>
        {progress.enabled && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-dim">Position</span>
              <Segmented
                size="sm"
                value={progress.position}
                onChange={(v) => commit((d) => void (d.progress.position = v))}
                options={[
                  { value: 'top', label: 'Top' },
                  { value: 'bottom', label: 'Bottom' },
                ]}
              />
            </div>
            <Slider
              label="Thickness"
              min={0.003}
              max={0.02}
              step={0.0005}
              value={progress.thickness}
              format={(v) => `${(v * 100).toFixed(1)}%`}
              onChange={(v) => commit((d) => void (d.progress.thickness = v), 'pb-th')}
            />
            <ColorField label="Colour" value={progress.color} onChange={(v) => commit((d) => void (d.progress.color = v), 'pb-c')} />
          </div>
        )}
      </Section>
    </>
  );
}
