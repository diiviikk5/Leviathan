import { Volume2, VolumeX } from 'lucide-react';
import { useStore } from '../../lib/store';
import { useCurrentClip } from '../../lib/hooks';
import { clipDuration, MAX_SPEED, RAMPS, rampMultiplier } from '../../lib/timing';
import type { RampPreset } from '../../lib/types';
import { fmtTime } from '../../lib/util';
import { cx, Section, Slider } from '../ui';

const QUICK = [0.25, 0.5, 1, 1.5, 2, 3];

// Logarithmic slider mapping so 0.25x and 4x are equally reachable.
const toPos = (s: number) => Math.log2(s);
const fromPos = (p: number) => Math.round(Math.pow(2, p) * 100) / 100;

function RampCurve({ preset, active }: { preset: RampPreset; active: boolean }) {
  const W = 120, H = 36;
  const pts: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const m = rampMultiplier(preset, u);
    const y = H - 4 - ((Math.log2(m) + 2.5) / 5) * (H - 8);
    pts.push(`${(u * W).toFixed(1)},${y.toFixed(1)}`);
  }
  const mid = H - 4 - (2.5 / 5) * (H - 8);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-9 w-full">
      <line x1="0" x2={W} y1={mid} y2={mid} stroke="currentColor" strokeOpacity="0.12" strokeDasharray="2 3" />
      <polyline points={pts.join(' ')} fill="none" stroke={active ? 'var(--color-accent)' : 'currentColor'} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" opacity={active ? 1 : 0.6} />
    </svg>
  );
}

export function SpeedPanel() {
  const { clip, index } = useCurrentClip();
  const commit = useStore((s) => s.commit);
  if (!clip) return <Section>No clip selected.</Section>;
  const set = (patch: Partial<typeof clip>, key?: string) => commit((d) => void Object.assign(d.clips[index], patch), key);
  const dur = clipDuration(clip);

  return (
    <>
      <Section title={`Clip ${index + 1} speed`} action={<span className="tnum font-mono text-[11px] text-mute">{fmtTime(dur, true)}</span>}>
        <div className="space-y-3">
          <Slider
            label="Speed"
            min={-2}
            max={Math.log2(MAX_SPEED / 2)}
            step={0.01}
            value={toPos(clip.speed)}
            format={() => `${clip.speed.toFixed(2)}×`}
            onChange={(p) => set({ speed: fromPos(p) }, `speed-${clip.id}`)}
            onReset={() => set({ speed: 1 })}
          />
          <div className="grid grid-cols-6 gap-1">
            {QUICK.map((q) => (
              <button
                key={q}
                onClick={() => set({ speed: q })}
                className={cx(
                  'h-7 rounded-md border text-[11px] font-medium transition',
                  Math.abs(clip.speed - q) < 0.001 ? 'border-accent/60 bg-accent/10 text-accent' : 'border-line text-dim hover:border-line-2 hover:text-fg',
                )}
              >
                {q}×
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Speed ramp">
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(RAMPS) as RampPreset[]).map((r) => (
            <button
              key={r}
              onClick={() => set({ ramp: r })}
              title={RAMPS[r].hint}
              className={cx(
                'rounded-lg border px-2.5 pb-2 pt-1.5 text-left text-dim transition',
                clip.ramp === r ? 'border-accent/60 bg-accent/[0.07]' : 'border-line hover:border-line-2',
              )}
            >
              <RampCurve preset={r} active={clip.ramp === r} />
              <div className={cx('text-[12px] font-semibold', clip.ramp === r ? 'text-fg' : 'text-dim')}>{RAMPS[r].label}</div>
              <div className="text-[10px] leading-snug text-mute">{RAMPS[r].hint}</div>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-mute">Ramps scale with the base speed. Captions stay locked to the words. Tip: split (S) around a moment, then ramp just that clip.</p>
      </Section>

      <Section title="Audio">
        <div className="flex items-end gap-2">
          <button className="btn-ghost h-8 w-8 px-0" onClick={() => set({ volume: clip.volume > 0 ? 0 : 1 })} title="Mute clip">
            {clip.volume > 0 ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-danger" />}
          </button>
          <div className="flex-1">
            <Slider label="Volume" min={0} max={2} value={clip.volume} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ volume: v }, `vol-${clip.id}`)} onReset={() => set({ volume: 1 })} />
          </div>
        </div>
      </Section>
    </>
  );
}
