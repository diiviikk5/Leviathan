import { Copy, Trash2 } from 'lucide-react';
import { useStore } from '../../lib/store';
import { CAPTION_FONTS } from '../../lib/captions';
import type { Overlay, OverlayAnim } from '../../lib/types';
import { layoutClips } from '../../lib/timing';
import { fmtTime, uid } from '../../lib/util';
import { ColorField, Section, Segmented, Slider } from '../ui';

export function OverlayInspector() {
  const ov = useStore((s) => s.doc.overlays.find((o) => o.id === s.selectedOverlayId) ?? null);
  const total = useStore((s) => layoutClips(s.doc.clips).total);
  const commit = useStore((s) => s.commit);
  const selectOverlay = useStore((s) => s.selectOverlay);
  if (!ov) return null;
  const set = (patch: Partial<Overlay>, key?: string) =>
    commit((d) => {
      const o = d.overlays.find((x) => x.id === ov.id);
      if (o) Object.assign(o, patch);
    }, key);

  return (
    <Section
      title={ov.kind === 'text' ? 'Selected text' : 'Selected sticker'}
      action={
        <div className="flex gap-0.5">
          <button
            className="btn-ghost h-6 px-1.5"
            title="Duplicate"
            onClick={() => {
              const copy = { ...ov, id: uid('o'), x: Math.min(0.95, ov.x + 0.05), y: Math.min(0.95, ov.y + 0.05) };
              commit((d) => void d.overlays.push(copy));
              selectOverlay(copy.id);
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            className="btn-ghost h-6 px-1.5 hover:text-danger"
            title="Delete (Del)"
            onClick={() => {
              commit((d) => void (d.overlays = d.overlays.filter((o) => o.id !== ov.id)));
              selectOverlay(null);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {ov.kind === 'text' && (
          <>
            <textarea
              className="field h-auto min-h-[64px] resize-none py-2 leading-snug"
              value={ov.content}
              onChange={(e) => set({ content: e.target.value }, `txt-${ov.id}`)}
            />
            <select className="field" value={ov.font ?? 'Montserrat'} onChange={(e) => set({ font: e.target.value })}>
              {CAPTION_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <ColorField label="Text" value={ov.color ?? '#ffffff'} onChange={(v) => set({ color: v }, `c-${ov.id}`)} />
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="text-dim">Box</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={!!ov.bg}
                    onChange={(e) => set({ bg: e.target.checked ? '#000000' : undefined })}
                    className="accent-[var(--color-accent)]"
                  />
                  {ov.bg && <input type="color" className="swatch" value={ov.bg} onChange={(e) => set({ bg: e.target.value }, `bg-${ov.id}`)} />}
                </div>
              </div>
            </div>
          </>
        )}
        <Slider label="Size" min={0.02} max={0.6} step={0.005} value={ov.scale} format={(v) => `${Math.round(v * 100)}`} onChange={(v) => set({ scale: v }, `s-${ov.id}`)} />
        <Slider label="Rotation" min={-180} max={180} step={1} value={ov.rotation} format={(v) => `${Math.round(v)}°`} onChange={(v) => set({ rotation: v }, `r-${ov.id}`)} onReset={() => set({ rotation: 0 })} />
        <div>
          <div className="mb-1.5 text-[12px] text-dim">Animation</div>
          <Segmented<OverlayAnim>
            size="sm"
            className="w-full"
            value={ov.anim}
            onChange={(v) => set({ anim: v })}
            options={[
              { value: 'pop', label: 'Pop' },
              { value: 'float', label: 'Float' },
              { value: 'shake', label: 'Shake' },
              { value: 'spin', label: 'Spin' },
              { value: 'none', label: 'None' },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Slider label="Starts" min={0} max={Math.max(0.1, total)} step={0.01} value={ov.start} format={(v) => fmtTime(v, true)} onChange={(v) => set({ start: Math.min(v, ov.end - 0.1) }, `st-${ov.id}`)} />
          <Slider label="Ends" min={0} max={Math.max(0.1, total)} step={0.01} value={ov.end} format={(v) => fmtTime(v, true)} onChange={(v) => set({ end: Math.max(v, ov.start + 0.1) }, `en-${ov.id}`)} />
        </div>
      </div>
    </Section>
  );
}
