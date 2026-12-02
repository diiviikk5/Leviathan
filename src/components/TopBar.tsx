import { Download, Lock, Plus, Redo2, Undo2, X } from 'lucide-react';
import { useRef } from 'react';
import { useStore } from '../lib/store';
import { importFiles } from '../lib/importer';
import { ACCEPT } from '../lib/media';
import type { Aspect } from '../lib/types';
import { Logo, Segmented } from './ui';
import { Bulb } from './Bulb';
import { Shortcuts } from './Shortcuts';

const ASPECTS: { value: Aspect; label: string; title: string }[] = [
  { value: '9:16', label: '9:16', title: 'Shorts · Reels · TikTok' },
  { value: '1:1', label: '1:1', title: 'Square feed' },
  { value: '4:5', label: '4:5', title: 'Instagram portrait' },
  { value: '16:9', label: '16:9', title: 'YouTube · landscape' },
  { value: 'source', label: 'Original', title: 'Keep source aspect' },
];

function AspectIcon({ a }: { a: Aspect }) {
  const dims: Record<Aspect, [number, number]> = { '9:16': [8, 13], '1:1': [11, 11], '4:5': [10, 12], '16:9': [14, 8], source: [13, 10] };
  const [w, h] = dims[a];
  return <span className="inline-block rounded-[2px] border-2 border-current" style={{ width: w, height: h }} />;
}

const CLOSE_MSG = 'Close this project? It stays autosaved on this device — you can resume it from the start screen.';

export function TopBar() {
  const name = useStore((s) => Object.values(s.sources)[0]?.name ?? 'Untitled');
  const aspect = useStore((s) => s.doc.format.aspect);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const { commit, undo, redo, setExportOpen, reset } = useStore.getState();
  const input = useRef<HTMLInputElement>(null);

  return (
    <header className="flex h-[60px] shrink-0 items-center gap-3 border-b-2 border-ink bg-paper px-3">
      {/* hangs from under the top bar, over the empty top-right corner of the stage */}
      <Bulb length={34} style={{ top: 60, right: 64 }} />
      <button className="rounded-[10px] p-0.5 transition-transform hover:-rotate-6" title="Close project" onClick={() => confirm(CLOSE_MSG) && reset()}>
        <Logo className="h-9 w-9" />
      </button>
      <div className="min-w-0">
        <div className="max-w-[220px] truncate text-[15px] font-bold tracking-[-0.02em]">{name}</div>
        <div className="flex items-center gap-1.5 font-pix text-[9.5px] uppercase text-mute">
          <Lock className="h-2.5 w-2.5" /> local · autosaved
        </div>
      </div>
      <button className="btn ml-2 h-9" title="Add another clip" onClick={() => input.current?.click()}>
        <Plus className="h-4 w-4" /> Add clip
      </button>
      <input
        ref={input}
        hidden
        type="file"
        multiple
        accept={ACCEPT}
        onChange={(e) => {
          if (e.target.files?.length) void importFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="mx-auto">
        <Segmented
          value={aspect}
          onChange={(v) => commit((d) => void (d.format.aspect = v))}
          options={ASPECTS.map((a) => ({
            value: a.value,
            title: a.title,
            label: (
              <span className="flex items-center gap-1.5">
                <AspectIcon a={a.value} />
                {a.label}
              </span>
            ),
          }))}
        />
      </div>

      <div className="flex items-center gap-1.5">
        <button className="btn-ghost h-9 w-9 px-0" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)">
          <Undo2 className="h-4 w-4" />
        </button>
        <button className="btn-ghost h-9 w-9 px-0" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Shift+Z)">
          <Redo2 className="h-4 w-4" />
        </button>
        <Shortcuts />
        <button className="btn-accent ml-1.5 h-10 px-5 text-[14px]" onClick={() => setExportOpen(true)} title="Export (Ctrl+E)">
          <Download className="h-4 w-4" /> Export
        </button>
        <button className="btn-ghost h-9 w-9 px-0" title="Close project" onClick={() => confirm(CLOSE_MSG) && reset()}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
