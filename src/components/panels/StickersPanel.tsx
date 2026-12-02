import { useRef } from 'react';
import { ImagePlus } from 'lucide-react';
import { useStore } from '../../lib/store';
import { Section } from '../ui';
import { OverlayInspector } from './OverlayInspector';

const PACKS: { name: string; items: string[] }[] = [
  { name: 'Reactions', items: ['😂', '🤣', '😭', '😱', '🤯', '😍', '🥹', '😤', '🙄', '😏', '🫠', '💀', '👀', '🤔', '🫡', '🥶'] },
  { name: 'Hype', items: ['🔥', '💯', '⚡', '✨', '🚀', '🎉', '👑', '💎', '🏆', '💥', '⭐', '🎯'] },
  { name: 'Hands', items: ['👏', '🙌', '👍', '👎', '🤝', '✌️', '🤞', '👉', '👈', '👆', '👇', '🫶'] },
  { name: 'Signals', items: ['❤️', '💔', '❗', '❓', '‼️', '✅', '❌', '⚠️', '➡️', '⬇️', '🔴', '🟢'] },
];

export function StickersPanel() {
  const addOverlay = useStore((s) => s.addOverlay);
  const file = useRef<HTMLInputElement>(null);
  const add = (e: string) => addOverlay({ kind: 'emoji', content: e, x: 0.5, y: 0.32, scale: 0.11, rotation: 0, anim: 'pop' });

  return (
    <>
      <OverlayInspector />
      {PACKS.map((p) => (
        <Section key={p.name} title={p.name}>
          <div className="grid grid-cols-6 gap-1">
            {p.items.map((e) => (
              <button
                key={e}
                onClick={() => add(e)}
                className="grid aspect-square place-items-center rounded-[10px] border-2 border-transparent text-[24px] transition-all duration-200 hover:-translate-y-0.5 hover:border-ink hover:bg-card hover:shadow-[0_2px_0_0_var(--ink)] active:translate-y-0.5"
                title="Add at playhead"
              >
                {e}
              </button>
            ))}
          </div>
        </Section>
      ))}
      <Section title="Your stickers">
        <button className="btn w-full" onClick={() => file.current?.click()}>
          <ImagePlus className="h-4 w-4" /> Add image (PNG, WebP, SVG)
        </button>
        <input
          ref={file}
          hidden
          type="file"
          accept="image/png,image/webp,image/svg+xml,image/gif,image/jpeg"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            addOverlay({ kind: 'image', content: URL.createObjectURL(f), x: 0.5, y: 0.35, scale: 0.22, rotation: 0, anim: 'pop' });
          }}
        />
        <p className="mt-2 text-[11px] leading-relaxed text-mute">Transparent PNGs make great reaction stickers, mascots and logos. Images stay on your device.</p>
      </Section>
    </>
  );
}
