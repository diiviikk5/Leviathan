import { Captions, Crop, Gauge, Music2, Palette, Smile, Type, Wand2 } from 'lucide-react';
import { useStore, type Panel } from '../lib/store';
import { cx } from './ui';
import { CaptionsPanel } from './panels/CaptionsPanel';
import { FormatPanel } from './panels/FormatPanel';
import { SpeedPanel } from './panels/SpeedPanel';
import { StickersPanel } from './panels/StickersPanel';
import { TextPanel } from './panels/TextPanel';
import { MagicPanel } from './panels/MagicPanel';
import { LookPanel } from './panels/LookPanel';
import { MusicPanel } from './panels/MusicPanel';

const ITEMS: { id: Panel; label: string; icon: typeof Captions }[] = [
  { id: 'captions', label: 'Captions', icon: Captions },
  { id: 'format', label: 'Reframe', icon: Crop },
  { id: 'look', label: 'Look', icon: Palette },
  { id: 'speed', label: 'Speed', icon: Gauge },
  { id: 'music', label: 'Music', icon: Music2 },
  { id: 'audio', label: 'Magic cut', icon: Wand2 },
  { id: 'stickers', label: 'Stickers', icon: Smile },
  { id: 'text', label: 'Text', icon: Type },
];

const COLORS: Record<Panel, string> = {
  captions: 'var(--lime)',
  format: 'var(--sun)',
  look: 'var(--mint)',
  music: 'var(--violet)',
  speed: 'var(--sky)',
  audio: 'var(--coral)',
  stickers: 'var(--heart)',
  text: 'var(--violet)',
};

export function Sidebar() {
  const panel = useStore((s) => s.panel);
  const setPanel = useStore((s) => s.setPanel);
  const transcribing = useStore((s) => s.transcribeJob.status === 'running');
  return (
    <aside className="flex shrink-0 border-r-2 border-ink bg-paper">
      <nav className="flex w-[76px] flex-col items-center gap-1 overflow-y-auto border-r-2 border-ink bg-paper-2 py-2.5">
        {ITEMS.map((it) => {
          const on = panel === it.id;
          return (
            <button
              key={it.id}
              onClick={() => setPanel(it.id)}
              className={cx(
                'group relative flex w-[62px] flex-col items-center gap-1.5 rounded-[12px] border-2 py-2 text-[11px] font-semibold transition-all duration-200',
                on ? 'border-ink bg-card text-fg shadow-[0_3px_0_0_var(--ink)]' : 'border-transparent text-dim hover:border-ink/30 hover:bg-card/60',
              )}
            >
              <span
                className={cx('grid h-8 w-8 place-items-center rounded-[9px] border-2 transition-colors', on ? 'border-ink text-[#17121f]' : 'border-transparent')}
                style={on ? { background: COLORS[it.id] } : undefined}
              >
                <it.icon className="h-[17px] w-[17px]" />
              </span>
              {it.label}
              {it.id === 'captions' && transcribing && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 animate-pulse rounded-[3px] border-2 border-ink bg-lime" />}
            </button>
          );
        })}
      </nav>
      <div className="w-[330px] overflow-y-auto" key={panel}>
        <div className="animate-in">
          {panel === 'captions' && <CaptionsPanel />}
          {panel === 'format' && <FormatPanel />}
          {panel === 'look' && <LookPanel />}
          {panel === 'speed' && <SpeedPanel />}
          {panel === 'music' && <MusicPanel />}
          {panel === 'audio' && <MagicPanel />}
          {panel === 'stickers' && <StickersPanel />}
          {panel === 'text' && <TextPanel />}
        </div>
      </div>
    </aside>
  );
}
