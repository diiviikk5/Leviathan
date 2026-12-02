import { useState } from 'react';
import { AudioLines, Loader2, MessageSquareX, Scissors } from 'lucide-react';
import { useStore } from '../../lib/store';
import { isFiller, removeFillers, removeSilences } from '../../lib/edits';
import { layoutClips } from '../../lib/timing';
import { fmtTime } from '../../lib/util';
import { Kbd, Section, Slider } from '../ui';

export function MagicPanel() {
  const [gap, setGap] = useState(0.45);
  const [busy, setBusy] = useState(false);
  const words = useStore((s) => s.doc.words);
  const total = useStore((s) => layoutClips(s.doc.clips).total);
  const clipCount = useStore((s) => s.doc.clips.length);
  const notify = useStore((s) => s.notify);
  const fillerCount = words.filter((w) => !w.hidden && isFiller(w.text)).length;

  return (
    <>
      <Section title="Magic cut">
        <div className="mb-4 grid grid-cols-2 gap-2">
          <div className="card px-3 py-2.5">
            <div className="text-[11px] text-mute">Length</div>
            <div className="tnum font-mono text-[15px]">{fmtTime(total, true)}</div>
          </div>
          <div className="card px-3 py-2.5">
            <div className="text-[11px] text-mute">Clips</div>
            <div className="tnum font-mono text-[15px]">{clipCount}</div>
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center gap-2 text-[14px] font-semibold">
            <span className="grid h-7 w-7 place-items-center rounded-[8px] border-2 border-ink bg-coral text-white"><AudioLines className="h-4 w-4" /></span> Remove silences
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-mute">
            Cuts dead air between sentences for a tighter, punchier edit. {words.length ? 'Uses your transcript for precise cuts.' : 'Uses audio levels (generate captions for word-accurate cuts).'}
          </p>
          <div className="mt-3">
            <Slider label="Cut pauses longer than" min={0.2} max={1.5} step={0.05} value={gap} format={(v) => `${v.toFixed(2)}s`} onChange={setGap} />
          </div>
          <button
            className="btn-accent mt-3 w-full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const saved = await removeSilences(gap);
                notify(saved > 0.05 ? `Removed ${saved.toFixed(1)}s of silence` : 'No silences long enough to cut', saved > 0.05 ? 'success' : 'info');
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />} Cut silences
          </button>
        </div>

        <div className="card mt-3 p-4">
          <div className="flex items-center gap-2 text-[14px] font-semibold">
            <span className="grid h-7 w-7 place-items-center rounded-[8px] border-2 border-ink bg-sun text-[#17121f]"><MessageSquareX className="h-4 w-4" /></span> Remove filler words
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-mute">
            {words.length ? `Found ${fillerCount} “um”, “uh” and friends in your transcript.` : 'Generate captions first — fillers are found in the transcript.'}
          </p>
          <button
            className="btn mt-3 w-full"
            disabled={!fillerCount}
            onClick={() => {
              const r = removeFillers();
              notify(r.count ? `Cut ${r.count} filler words (${r.seconds.toFixed(1)}s)` : 'No filler words found', r.count ? 'success' : 'info');
            }}
          >
            <Scissors className="h-4 w-4" /> Cut {fillerCount || ''} fillers
          </button>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-mute">
          Everything is undoable with <Kbd>Ctrl</Kbd> <Kbd>Z</Kbd>.
        </p>
      </Section>
    </>
  );
}
