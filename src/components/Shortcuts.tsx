import { useEffect, useState } from 'react';
import { Keyboard, X } from 'lucide-react';
import { Kbd } from './ui';

const GROUPS: { title: string; items: [string[], string][] }[] = [
  {
    title: 'Playback',
    items: [
      [['Space'], 'Play / pause'],
      [['←', '→'], 'Previous / next frame'],
      [['Shift', '←/→'], 'Jump 1 second'],
      [['J', 'L'], 'Jump 2 seconds'],
      [['Home', 'End'], 'Start / end'],
    ],
  },
  {
    title: 'Editing',
    items: [
      [['S'], 'Split at playhead'],
      [['Del'], 'Delete selected clip / sticker'],
      [['Ctrl', 'Z'], 'Undo'],
      [['Ctrl', 'Shift', 'Z'], 'Redo'],
      [['Esc'], 'Clear selection'],
    ],
  },
  {
    title: 'Timeline & export',
    items: [
      [['+', '−'], 'Zoom timeline'],
      [['Ctrl', 'Wheel'], 'Zoom around cursor'],
      [['Ctrl', 'E'], 'Export'],
      [['?'], 'This sheet'],
    ],
  },
];

export function Shortcuts() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === '?') setOpen((v) => !v);
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <button className="btn-ghost h-9 w-9 px-0" title="Keyboard shortcuts (?)" onClick={() => setOpen(true)}>
        <Keyboard className="h-4 w-4" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#17121f]/50 backdrop-blur-[3px] animate-in" onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="w-[560px] rounded-[var(--r-lg)] border-2 border-ink bg-card p-6 shadow-[0_8px_0_0_var(--ink)] animate-up">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-[15px] font-semibold">
                <Keyboard className="h-4 w-4" /> Keyboard shortcuts
              </div>
              <button className="btn-ghost h-7 w-7 px-0" onClick={() => setOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-5">
              {GROUPS.map((g) => (
                <div key={g.title}>
                  <div className="panel-title mb-2">{g.title}</div>
                  <div className="space-y-1.5">
                    {g.items.map(([keys, label]) => (
                      <div key={label} className="flex items-center justify-between gap-3 text-[13px]">
                        <span className="text-dim">{label}</span>
                        <span className="flex gap-1">
                          {keys.map((k) => (
                            <Kbd key={k}>{k}</Kbd>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
