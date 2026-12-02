import { Captions, Crop, Gauge, Smile, Type, Wand2 } from 'lucide-react';
import { useStore, type Panel } from '../lib/store';
import { cx } from './ui';
import { CaptionsPanel } from './panels/CaptionsPanel';
import { FormatPanel } from './panels/FormatPanel';
import { SpeedPanel } from './panels/SpeedPanel';
import { StickersPanel } from './panels/StickersPanel';
import { TextPanel } from './panels/TextPanel';
import { MagicPanel } from './panels/MagicPanel';

const ITEMS: { id: Panel; label: string; icon: typeof Captions }[] = [
  { id: 'captions', label: 'Captions', icon: Captions },
  { id: 'format', label: 'Reframe', icon: Crop },
  { id: 'speed', label: 'Speed', icon: Gauge },
  { id: 'audio', label: 'Magic cut', icon: Wand2 },
  { id: 'stickers', label: 'Stickers', icon: Smile },
  { id: 'text', label: 'Text', icon: Type },
];

export function Sidebar() {
  const panel = useStore((s) => s.panel);
  const setPanel = useStore((s) => s.setPanel);
  const transcribing = useStore((s) => s.transcribeJob.status === 'running');
  return (
    <aside className="flex shrink-0 border-r border-line bg-ink-0">
      <nav className="flex w-[68px] flex-col items-center gap-1 border-r border-line py-2">
        {ITEMS.map((it) => (
          <button
            key={it.id}
            onClick={() => setPanel(it.id)}
            className={cx(
              'relative flex w-[58px] flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium transition',
              panel === it.id ? 'bg-white/[0.06] text-fg' : 'text-mute hover:bg-white/[0.03] hover:text-dim',
            )}
          >
            {panel === it.id && <span className="absolute -left-[5px] top-2 bottom-2 w-[3px] rounded-r bg-accent" />}
            <it.icon className={cx('h-[18px] w-[18px]', panel === it.id && 'text-accent')} />
            {it.label}
            {it.id === 'captions' && transcribing && <span className="absolute right-2 top-1.5 h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />}
          </button>
        ))}
      </nav>
      <div className="w-[320px] overflow-y-auto" key={panel}>
        <div className="animate-in">
          {panel === 'captions' && <CaptionsPanel />}
          {panel === 'format' && <FormatPanel />}
          {panel === 'speed' && <SpeedPanel />}
          {panel === 'audio' && <MagicPanel />}
          {panel === 'stickers' && <StickersPanel />}
          {panel === 'text' && <TextPanel />}
        </div>
      </div>
    </aside>
  );
}
