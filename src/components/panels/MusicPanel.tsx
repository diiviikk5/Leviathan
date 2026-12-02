import { useRef } from 'react';
import { Music2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useStore } from '../../lib/store';
import { addMusic, MUSIC_ACCEPT } from '../../lib/music';
import type { Music } from '../../lib/types';
import { fmtTime } from '../../lib/util';
import { Section, Slider, Toggle } from '../ui';

export function MusicPanel() {
  const music = useStore((s) => s.doc.music);
  const asset = useStore((s) => (s.doc.music ? s.musicAssets[s.doc.music.id] : undefined));
  const hasCaptions = useStore((s) => s.doc.words.length > 0);
  const commit = useStore((s) => s.commit);
  const file = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Music>, key?: string) => commit((d) => void (d.music && Object.assign(d.music, patch)), key);

  const picker = (
    <input
      ref={file}
      hidden
      type="file"
      accept={MUSIC_ACCEPT}
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void addMusic(f);
      }}
    />
  );

  if (!music)
    return (
      <Section title="Background music">
        <div className="card p-4">
          <span className="grid h-10 w-10 place-items-center rounded-[10px] border-2 border-ink bg-violet text-white shadow-[0_2px_0_0_var(--ink)]">
            <Music2 className="h-5 w-5" />
          </span>
          <div className="mt-3 text-[15px] font-bold">Add a track</div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-mute">
            MP3, M4A, WAV, OGG. It lowers itself automatically whenever someone speaks, and fades out at the end. Loaded locally — never uploaded.
          </p>
          <button className="btn-accent mt-4 w-full" onClick={() => file.current?.click()}>
            <Upload className="h-4 w-4" /> Choose audio file
          </button>
        </div>
        {picker}
      </Section>
    );

  const dur = asset?.buffer.duration ?? 0;
  return (
    <>
      <Section
        title="Background music"
        action={
          <div className="flex gap-0.5">
            <button className="btn-ghost h-7 px-1.5" title="Replace track" onClick={() => file.current?.click()}>
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button className="btn-ghost h-7 px-1.5 hover:text-coral" title="Remove music" onClick={() => commit((d) => void (d.music = null))}>
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        }
      >
        <div className="card mb-4 flex items-center gap-3 p-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] border-2 border-ink bg-violet text-white">
            <Music2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-bold">{music.name}</div>
            <div className="font-mono text-[11px] text-mute">{asset ? fmtTime(dur) : 'loading…'}</div>
          </div>
        </div>
        <div className="space-y-3.5">
          <Slider label="Volume" min={0} max={1.5} value={music.volume} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ volume: v }, 'm-vol')} onReset={() => set({ volume: 0.6 })} />
          <Slider
            label="Start song at"
            min={0}
            max={Math.max(0.1, dur - 1)}
            step={0.1}
            value={Math.min(music.offset, Math.max(0.1, dur - 1))}
            format={(v) => fmtTime(v, true)}
            onChange={(v) => set({ offset: v }, 'm-off')}
          />
        </div>
        {picker}
      </Section>
      <Section title="Auto-duck">
        <div className="space-y-3.5">
          <Slider
            label="Lower under speech"
            min={0}
            max={0.95}
            value={music.duck}
            format={(v) => (v === 0 ? 'Off' : `−${Math.round(v * 100)}%`)}
            onChange={(v) => set({ duck: v }, 'm-duck')}
          />
          <Toggle label="Fade out at the end" checked={music.fadeOut} onChange={(v) => set({ fadeOut: v })} />
          <p className="text-[11.5px] leading-relaxed text-mute">
            {hasCaptions ? 'Ducking follows your transcript, word by word.' : 'Ducking follows detected speech. Generate captions for word-accurate ducking.'}
          </p>
        </div>
      </Section>
    </>
  );
}
