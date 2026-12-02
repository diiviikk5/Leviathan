import type { CSSProperties, ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import { setTheme, useTheme } from '../../lib/theme';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

const DOTS = ['var(--coral)', 'var(--lime)', 'var(--violet)', 'var(--sky)', 'var(--sun)', 'var(--mint)'];

export function Section({ title, action, children, className, dot }: { title?: string; action?: ReactNode; children: ReactNode; className?: string; dot?: number }) {
  return (
    <section className={cx('px-4 py-4 border-b-2 border-line last:border-b-0', className)}>
      {(title || action) && (
        <div className="mb-3 flex min-h-[26px] items-center justify-between gap-2">
          {title && (
            <h3 className="panel-title" style={{ ['--dot' as string]: DOTS[(dot ?? title.length) % DOTS.length] } as CSSProperties}>
              {title}
            </h3>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  onReset?: () => void;
}) {
  const { label, value, min, max, step = 0.01, format, onChange, onReset } = props;
  const p = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-1 flex items-center justify-between text-[13px]">
        <span className="font-medium text-dim">{label}</span>
        <button
          type="button"
          onDoubleClick={onReset}
          title={onReset ? 'Double-click to reset' : undefined}
          className="tnum rounded-md border-2 border-line px-1.5 py-px font-mono text-[11px] font-semibold text-fg hover:border-ink"
        >
          {format ? format(value) : value.toFixed(2)}
        </button>
      </div>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--p' as string]: `${p}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

export function Segmented<T extends string | number>(props: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const { value, options, onChange, size = 'md', className } = props;
  return (
    <div className={cx('inline-flex gap-0.5 rounded-[11px] border-2 border-ink bg-card p-[3px]', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          title={o.title}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-[7px] px-2.5 font-semibold whitespace-nowrap transition-colors',
            size === 'sm' ? 'h-6 text-[11.5px]' : 'h-7 text-[12.5px]',
            o.value === value ? 'bg-ink text-paper' : 'text-dim hover:bg-paper-2 hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px]">
      {label && <span className="font-medium text-dim">{label}</span>}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-[22px] w-10 shrink-0 rounded-full border-2 border-ink transition-colors', checked ? 'bg-lime' : 'bg-paper-2')}
      >
        <span
          className={cx(
            'absolute top-[1px] h-4 w-4 rounded-full border-2 border-ink bg-card transition-all duration-200 [transition-timing-function:var(--spring)]',
            checked ? 'left-[19px]' : 'left-[1px]',
          )}
        />
      </button>
    </label>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-[12.5px]">
      <span className="font-medium text-dim">{label}</span>
      <input type="color" className="swatch" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  const indeterminate = value < 0;
  return (
    <div className={cx('relative h-3 overflow-hidden rounded-md border-2 border-ink bg-paper-2', className)}>
      {indeterminate ? (
        <div className="absolute inset-y-0 w-1/3 bg-lime" style={{ animation: 'lv-indeterminate 1.1s ease-in-out infinite' }} />
      ) : (
        <div
          className="h-full bg-lime transition-[width] duration-300"
          style={{
            width: `${Math.max(3, value * 100)}%`,
            backgroundImage: 'repeating-linear-gradient(90deg, transparent 0 6px, rgb(0 0 0 / .12) 6px 8px)',
          }}
        />
      )}
      <style>{`@keyframes lv-indeterminate{0%{left:-35%}100%{left:100%}}`}</style>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[5px] border-2 border-ink bg-card px-1 font-mono text-[10px] font-semibold text-fg shadow-[0_2px_0_0_var(--ink)]">
      {children}
    </kbd>
  );
}

export function Logo({ className }: { className?: string }) {
  // A pixel sea-creature mark: chunky ink outline, lime body.
  return (
    <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden>
      <rect x="0" y="0" width="16" height="16" rx="3" fill="#17121f" />
      <path fill="var(--lime)" d="M3 9h10v1h1v2h-1v1H3v-1H2v-2h1z" />
      <path fill="var(--lime)" d="M5 6h6v3H5z" />
      <path fill="#17121f" d="M6 7h1v1H6zM9 7h1v1H9z" />
      <path fill="var(--coral)" d="M4 3h1v3H4zM11 3h1v3h-1z" />
      <path fill="#17121f" d="M4 11h1v1H4zM7 11h1v1H7zM10 11h1v1h-1z" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <Logo className="h-8 w-8" />
      <span className="text-[19px] font-[760] tracking-[-0.04em]">leviathan</span>
    </span>
  );
}

export function ThemeToggle() {
  const theme = useTheme();
  return (
    <div className="inline-flex gap-0.5 rounded-[11px] border-2 border-ink bg-card p-[3px]">
      {(['paper', 'dark'] as const).map((t) => (
        <button
          key={t}
          aria-pressed={theme === t}
          title={t === 'paper' ? 'Paper theme' : 'Dark theme'}
          onClick={() => setTheme(t)}
          className={cx('grid h-7 w-8 place-items-center rounded-[7px] transition-colors', theme === t ? 'bg-ink text-paper' : 'text-fg hover:bg-paper-2')}
        >
          {t === 'paper' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      ))}
    </div>
  );
}

/** Small square icon badge in an accent colour (used in feature lists & panel headers). */
export function IconTile({ children, color = 'var(--lime)', className }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span
      className={cx('grid shrink-0 place-items-center rounded-[10px] border-2 border-ink text-[#17121f] shadow-[0_2px_0_0_var(--ink)]', className ?? 'h-9 w-9')}
      style={{ background: color }}
    >
      {children}
    </span>
  );
}
