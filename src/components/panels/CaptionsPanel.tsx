import { useMemo, useState } from 'react';
import { Captions, Cpu, FileText, Languages, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { useStore } from '../../lib/store';
import { buildPages, CAPTION_FONTS, CAPTION_PRESETS, timelineWords, type Page } from '../../lib/captions';
import { LANGUAGES, MODELS, transcribe, type ModelSize } from '../../lib/transcribe';
import type { CaptionAnim, CaptionPreset, CaptionStyle, Word } from '../../lib/types';
import { fmtTime, uid } from '../../lib/util';
import { ColorField, cx, Progress, Section, Segmented, Slider, Toggle } from '../ui';

function useCaptionSetter() {
  const commit = useStore((s) => s.commit);
  return (patch: Partial<CaptionStyle>, key?: string) => commit((d) => void Object.assign(d.captions, patch), key);
}

function Generate({ compact }: { compact?: boolean }) {
  const job = useStore((s) => s.transcribeJob);
  const sources = useStore((s) => s.sources);
  const clips = useStore((s) => s.doc.clips);
  const [model, setModel] = useState<ModelSize>('base');
  const [lang, setLang] = useState('auto');
  const [translate, setTranslate] = useState(false);
  const running = job.status === 'running';
  const run = async () => {
    const ids = [...new Set(clips.map((c) => c.sourceId))];
    for (const id of ids) await transcribe(sources[id], { model, language: lang, translate });
  };
  return (
    <div className={cx(!compact && 'card p-4')}>
      {!compact && (
        <>
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-[10px] border-2 border-ink bg-lime text-[#17121f] shadow-[0_2px_0_0_var(--ink)]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[14px] font-semibold">Auto-captions</div>
              <div className="text-[12px] text-mute">Whisper, running on this device</div>
            </div>
          </div>
          <div className="mt-4 h-px bg-line" />
        </>
      )}
      <div className={cx('space-y-3', !compact && 'mt-4')}>
        <div>
          <div className="mb-1.5 text-[12px] text-dim">Model</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(MODELS) as ModelSize[]).map((m) => (
              <button
                key={m}
                onClick={() => setModel(m)}
                title={MODELS[m].hint}
                className={cx(
                  'rounded-[10px] px-2 py-2 text-left',
                  model === m ? 'opt opt-on' : 'opt',
                )}
              >
                <div className="text-[12px] font-semibold">{MODELS[m].label}</div>
                <div className="text-[10px] text-mute">{MODELS[m].size}</div>
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <div className="mb-1.5 flex items-center gap-1.5 text-[12px] text-dim">
            <Languages className="h-3.5 w-3.5" /> Spoken language
          </div>
          <select className="field" value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGUAGES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <Toggle label="Translate captions to English" checked={translate} onChange={setTranslate} />
        <button className="btn-accent w-full" disabled={running} onClick={run}>
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Captions className="h-4 w-4" />}
          {running ? 'Working…' : compact ? 'Re-generate captions' : 'Generate captions'}
        </button>
        {job.status !== 'idle' && (
          <div className="space-y-1.5">
            {running && <Progress value={job.progress} />}
            <div className={cx('flex items-center gap-1.5 text-[11px]', job.status === 'error' ? 'text-danger' : 'text-mute')}>
              {job.status === 'done' && <Cpu className="h-3 w-3" />}
              {job.message}
            </div>
          </div>
        )}
        {!compact && (
          <p className="text-[11px] leading-relaxed text-mute">
            The model downloads once (cached afterwards). Your audio is processed in a background thread and never leaves this tab.
          </p>
        )}
      </div>
    </div>
  );
}

function PresetGrid() {
  const cur = useStore((s) => s.doc.captions);
  const set = useCaptionSetter();
  return (
    <div className="grid grid-cols-2 gap-2">
      {(Object.keys(CAPTION_PRESETS) as CaptionPreset[]).map((p) => {
        const st = { ...cur, ...CAPTION_PRESETS[p].style };
        const active = cur.preset === p;
        return (
          <button
            key={p}
            onClick={() => set({ ...CAPTION_PRESETS[p].style, preset: p })}
            className={cx(
              'relative h-[64px] overflow-hidden rounded-[12px] border-2 border-ink bg-[#2a2534] transition-transform duration-200 hover:-translate-y-0.5',
              active ? 'shadow-[0_0_0_3px_var(--lime),0_3px_0_3px_var(--ink)]' : 'shadow-[0_2px_0_0_var(--ink)]',
            )}
          >
            <PresetSample preset={p} style={st} />
            <span className="absolute bottom-1 left-1.5 font-pix text-[8.5px] uppercase text-white/60">{CAPTION_PRESETS[p].label}</span>
          </button>
        );
      })}
    </div>
  );
}

function PresetSample({ preset, style }: { preset: CaptionPreset; style: CaptionStyle }) {
  const words = style.uppercase ? ['LOOK', 'AT', 'THIS'] : ['Look', 'at', 'this'];
  const stroke = style.strokeWidth > 0 ? `${Math.max(1, style.strokeWidth * 10)}px ${style.stroke}` : undefined;
  return (
    <div
      className="absolute inset-0 -mt-2 flex items-center justify-center gap-1"
      style={{ fontFamily: `"${style.font}"`, fontWeight: style.weight, fontSize: 15, color: style.color }}
    >
      {words.map((w, i) => {
        const active = i === 1;
        let color = style.color;
        let bg: string | undefined;
        if ((preset === 'punch' || preset === 'glow') && active) color = style.accent;
        if (preset === 'karaoke' && i <= 1) color = style.accent;
        if ((preset === 'marker' || preset === 'boxed') && active) bg = style.accent;
        return (
          <span
            key={i}
            style={{
              color,
              background: bg,
              padding: bg ? '0 3px' : undefined,
              borderRadius: 3,
              WebkitTextStroke: stroke && !bg ? stroke : undefined,
              paintOrder: 'stroke fill',
              textShadow: preset === 'glow' && active ? `0 0 10px ${style.accent}` : undefined,
              opacity: preset === 'typewriter' && i === 2 ? 0 : 1,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

function PageRow({ page, words }: { page: Page; words: Map<string, Word> }) {
  // Each row subscribes to a boolean, so playback only re-renders the rows that change.
  const active = useStore((s) => s.time >= page.start && s.time < page.end);
  const [editing, setEditing] = useState(false);
  const text = page.words.map((w) => w.text).join(' ');
  const [draft, setDraft] = useState(text);
  const commit = useStore((s) => s.commit);
  const setTime = useStore((s) => s.setTime);

  const save = () => {
    setEditing(false);
    const next = draft.trim();
    if (next === text) return;
    const ids = page.words.map((w) => w.id);
    const orig = ids.map((id) => words.get(id)!).filter(Boolean);
    if (!orig.length) return;
    const tokens = next ? next.split(/\s+/) : [];
    commit((d) => {
      if (tokens.length === orig.length) {
        for (let i = 0; i < orig.length; i++) {
          const w = d.words.find((x) => x.id === orig[i].id);
          if (w) w.text = tokens[i];
        }
        return;
      }
      // Different word count: spread new words across the original time span by length.
      const s = orig[0].start, e = orig[orig.length - 1].end;
      const totalChars = tokens.reduce((n, t) => n + t.length + 1, 0) || 1;
      let acc = 0;
      const fresh: Word[] = tokens.map((t) => {
        const ws = s + ((e - s) * acc) / totalChars;
        acc += t.length + 1;
        return { id: uid('w'), sourceId: orig[0].sourceId, text: t, start: ws, end: s + ((e - s) * acc) / totalChars };
      });
      const drop = new Set(ids);
      d.words = [...d.words.filter((w) => !drop.has(w.id)), ...fresh].sort((a, b) => a.start - b.start);
    });
  };

  return (
    <div
      className={cx(
        'group flex gap-2 rounded-lg px-2 py-1.5 transition',
        active ? 'bg-lime/60 text-[#17121f]' : 'hover:bg-paper-2',
      )}
    >
      <button className="tnum mt-0.5 shrink-0 font-mono text-[10px] text-mute hover:text-fg" onClick={() => setTime(page.start + 0.001)}>
        {fmtTime(page.start)}
      </button>
      {editing ? (
        <textarea
          autoFocus
          className="field h-auto min-h-[52px] flex-1 resize-none py-1.5 leading-snug"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              (e.target as HTMLTextAreaElement).blur();
            }
            if (e.key === 'Escape') {
              setDraft(text);
              setEditing(false);
            }
          }}
        />
      ) : (
        <div
          className={cx('flex-1 cursor-text text-[13px] leading-snug', active ? 'text-fg' : 'text-dim')}
          onClick={() => {
            setDraft(text);
            setEditing(true);
            setTime(page.start + 0.001);
          }}
          title="Click to edit"
        >
          {text}
        </div>
      )}
    </div>
  );
}

function Transcript() {
  const doc = useStore((s) => s.doc);
  const pages = useMemo(() => buildPages(timelineWords(doc), doc.captions.maxWords), [doc]);
  const words = useMemo(() => new Map(doc.words.map((w) => [w.id, w])), [doc.words]);
  const exportSrt = () => {
    const ts = (t: number) => {
      const ms = Math.round(t * 1000);
      const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
    };
    const srt = pages.map((p, i) => `${i + 1}\n${ts(p.start)} --> ${ts(p.end)}\n${p.words.map((w) => w.text).join(' ')}\n`).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([srt], { type: 'text/plain' }));
    a.download = 'captions.srt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <Section
      title={`Transcript · ${pages.length} lines`}
      action={
        <button className="btn-ghost h-6 px-1.5 text-[11px]" onClick={exportSrt} title="Download .srt subtitles">
          <FileText className="h-3.5 w-3.5" /> SRT
        </button>
      }
    >
      <div className="-mx-2 space-y-0.5">
        {pages.map((p) => (
          <PageRow key={p.words[0].id + p.words.length} page={p} words={words} />
        ))}
      </div>
    </Section>
  );
}

export function CaptionsPanel() {
  const hasWords = useStore((s) => s.doc.words.length > 0);
  const cap = useStore((s) => s.doc.captions);
  const set = useCaptionSetter();
  const [regen, setRegen] = useState(false);
  const font = CAPTION_FONTS.find((f) => f.id === cap.font) ?? CAPTION_FONTS[0];

  if (!hasWords)
    return (
      <Section>
        <Generate />
      </Section>
    );

  return (
    <>
      <Section title="Captions" action={<Toggle checked={cap.enabled} onChange={(v) => set({ enabled: v })} />}>
        <PresetGrid />
      </Section>
      <Section title="Style">
        <div className="space-y-3.5">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select className="field" value={cap.font} onChange={(e) => {
              const f = CAPTION_FONTS.find((x) => x.id === e.target.value)!;
              set({ font: f.id, weight: (f.weights as readonly number[]).includes(cap.weight) ? cap.weight : f.weights[f.weights.length - 1] });
            }}>
              {CAPTION_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <select className="field w-[86px]" value={cap.weight} onChange={(e) => set({ weight: Number(e.target.value) })} disabled={font.weights.length < 2}>
              {font.weights.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
          <Slider label="Size" min={0.03} max={0.13} step={0.001} value={cap.size} format={(v) => `${Math.round(v * 1000)}`} onChange={(v) => set({ size: v }, 'cap-size')} />
          <Slider label="Position" min={0.08} max={0.92} step={0.005} value={cap.y} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ y: v }, 'cap-y')} />
          <Slider label="Words per line" min={1} max={8} step={1} value={cap.maxWords} format={(v) => `${v}`} onChange={(v) => set({ maxWords: v }, 'cap-words')} />
          <Slider label="Outline" min={0} max={0.3} step={0.005} value={cap.strokeWidth} format={(v) => `${Math.round(v * 100)}`} onChange={(v) => set({ strokeWidth: v }, 'cap-stroke')} />
          <div className="grid grid-cols-3 gap-3">
            <ColorField label="Text" value={cap.color} onChange={(v) => set({ color: v }, 'cap-color')} />
            <ColorField label="Active" value={cap.accent} onChange={(v) => set({ accent: v }, 'cap-accent')} />
            <ColorField label="Outline" value={cap.stroke} onChange={(v) => set({ stroke: v }, 'cap-strokec')} />
          </div>
          <div>
            <div className="mb-1.5 text-[12px] text-dim">Animation</div>
            <Segmented<CaptionAnim>
              className="w-full"
              value={cap.anim}
              onChange={(v) => set({ anim: v })}
              options={[
                { value: 'pop', label: 'Pop' },
                { value: 'bounce', label: 'Bounce' },
                { value: 'rise', label: 'Rise' },
                { value: 'none', label: 'None' },
              ]}
            />
          </div>
          <Toggle label="UPPERCASE" checked={cap.uppercase} onChange={(v) => set({ uppercase: v })} />
          <Toggle label="Drop shadow" checked={cap.shadow} onChange={(v) => set({ shadow: v })} />
        </div>
      </Section>
      <Transcript />
      <Section>
        {regen ? (
          <Generate compact />
        ) : (
          <button className="btn-ghost w-full" onClick={() => setRegen(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Re-generate with another model or language
          </button>
        )}
      </Section>
    </>
  );
}
