import { useStore } from '../../lib/store';
import type { Overlay } from '../../lib/types';
import { Section } from '../ui';
import { OverlayInspector } from './OverlayInspector';

type Preset = { name: string; o: Omit<Overlay, 'id' | 'start' | 'end'>; preview: React.CSSProperties };

const PRESETS: Preset[] = [
  {
    name: 'Hook title',
    o: { kind: 'text', content: 'WAIT FOR IT', x: 0.5, y: 0.18, scale: 0.055, rotation: 0, anim: 'pop', color: '#ffffff', font: 'Montserrat' },
    preview: { fontFamily: 'Montserrat', fontWeight: 900, color: '#fff', WebkitTextStroke: '3px #000', paintOrder: 'stroke fill' },
  },
  {
    name: 'Label',
    o: { kind: 'text', content: 'Part 1', x: 0.5, y: 0.12, scale: 0.035, rotation: 0, anim: 'pop', color: '#0b0d12', bg: '#ffffff', font: 'Poppins' },
    preview: { fontFamily: 'Poppins', fontWeight: 800, color: '#0b0d12', background: '#fff', borderRadius: 6, padding: '2px 8px' },
  },
  {
    name: 'Callout',
    o: { kind: 'text', content: 'this is insane', x: 0.5, y: 0.45, scale: 0.045, rotation: -6, anim: 'shake', color: '#04120e', bg: '#3cf0c8', font: 'Montserrat' },
    preview: { fontFamily: 'Montserrat', fontWeight: 900, color: '#04120e', background: '#3cf0c8', borderRadius: 6, padding: '2px 8px', transform: 'rotate(-6deg)' },
  },
  {
    name: 'Big statement',
    o: { kind: 'text', content: 'NO WAY', x: 0.5, y: 0.5, scale: 0.09, rotation: 0, anim: 'pop', color: '#ffe14d', font: 'Anton' },
    preview: { fontFamily: 'Anton', color: '#ffe14d', WebkitTextStroke: '3px #000', paintOrder: 'stroke fill', fontSize: 22 },
  },
  {
    name: 'Handwritten',
    o: { kind: 'text', content: 'wow', x: 0.7, y: 0.3, scale: 0.06, rotation: -10, anim: 'float', color: '#ff4d8d', font: 'Permanent Marker' },
    preview: { fontFamily: 'Permanent Marker', color: '#ff4d8d', WebkitTextStroke: '2px #000', paintOrder: 'stroke fill', transform: 'rotate(-10deg)' },
  },
  {
    name: 'Subtle',
    o: { kind: 'text', content: '@yourhandle', x: 0.5, y: 0.94, scale: 0.026, rotation: 0, anim: 'none', color: '#ffffff', font: 'Inter Variable' },
    preview: { fontFamily: 'Inter Variable', fontWeight: 600, color: '#fff', opacity: 0.85 },
  },
];

export function TextPanel() {
  const addOverlay = useStore((s) => s.addOverlay);
  return (
    <>
      <OverlayInspector />
      <Section title="Add text">
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.name}
              onClick={() => addOverlay(p.o)}
              className="group relative grid h-[72px] place-items-center overflow-hidden rounded-[12px] border-2 border-ink bg-[#2a2534] shadow-[0_2px_0_0_var(--ink)] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <span className="text-[16px] transition group-hover:scale-105" style={p.preview}>
                {p.o.content}
              </span>
              <span className="absolute bottom-1 left-1.5 font-pix text-[8.5px] uppercase text-white/60">{p.name}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-mute">Added at the playhead. Drag on the preview to move, use the handles to resize and rotate.</p>
      </Section>
    </>
  );
}
