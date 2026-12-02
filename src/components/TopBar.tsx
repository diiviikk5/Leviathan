import { Download, Lock, Plus, Redo2, Undo2, X } from 'lucide-react';
import { useRef } from 'react';
import { useStore } from '../lib/store';
import { importFiles } from '../lib/importer';
import { ACCEPT } from '../lib/media';
import type { Aspect } from '../lib/types';
import { Logo, Segmented } from './ui';
import { Shortcuts } from './Shortcuts';

const ASPECTS: { value: Aspect; label: string; title: string }[] = [
  { value: '9:16', label: '9:16', title: 'Shorts · Reels · TikTok' },
  { value: '1:1', label: '1:1', title: 'Square feed' },
  { value: '4:5', label: '4:5', title: 'Instagram portrait' },
  { value: '16:9', label: '16:9', title: 'YouTube · landscape' },
  { value: 'source', label: 'Original', title: 'Keep source aspect' },
];

function AspectIcon({ a }: { a: Aspect }) {
  const dims: Record<Aspect, [number, number]> = { '9:16': [7, 12], '1:1': [10, 10], '4:5': [9, 11], '16:9': [13, 7.5], source: [12, 9] };
  const [w, h] = dims[a];
  return <span className="inline-block rounded-[2px] border-[1.5px] border-current opacity-70" style={{ width: w, height: h }} />;
}

export function TopBar() {
  const name = useStore((s) => Object.values(s.sources)[0]?.name ?? 'Untitled');
  const aspect = useStore((s) => s.doc.format.aspect);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const { commit, undo, redo, setExportOpen, reset } = useStore.getState();
  const input = useRef<HTMLInputElement>(null);

  return (
    <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-line bg-ink-0 px-3">
      <button
        className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-white/5"
        title="Close project"
        onClick={() => {
          if (confirm('Close this project? It stays autosaved on this device — you can resume it from the start screen.')) reset();
        }}
      >
        <Logo className="h-7 w-7" />
      </button>
      <div className="min-w-0">
        <div className="max-w-[220px] truncate text-[13px] font-medium">{name}</div>
        <div className="flex items-center gap-1 text-[11px] text-mute">
          <Lock className="h-2.5 w-2.5 text-accent" /> Local only · autosaved
        </div>
      </div>
      <button className="btn-ghost ml-1" title="Add another clip" onClick={() => input.current?.click()}>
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

      <div className="flex items-center gap-1">
        <button className="btn-ghost" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)">
          <Undo2 className="h-4 w-4" />
        </button>
        <button className="btn-ghost" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Shift+Z)">
          <Redo2 className="h-4 w-4" />
        </button>
        <Shortcuts />
        <div className="mx-1.5 h-5 w-px bg-line" />
        <button className="btn-accent" onClick={() => setExportOpen(true)} title="Export (Ctrl+E)">
          <Download className="h-4 w-4" /> Export
        </button>
        <button className="btn-ghost" title="Close project" onClick={() => confirm('Close this project? It stays autosaved on this device — you can resume it from the start screen.') && reset()}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
