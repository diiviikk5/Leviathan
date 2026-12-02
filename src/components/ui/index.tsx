import type { ReactNode } from 'react';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function Section({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('px-4 py-4 border-b border-line last:border-b-0', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between">
          {title && <h3 className="panel-title">{title}</h3>}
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
    <label className="block group">
      <div className="mb-1 flex items-center justify-between text-[12px]">
        <span className="text-dim">{label}</span>
        <button
          type="button"
          onDoubleClick={onReset}
          title={onReset ? 'Double-click to reset' : undefined}
          className="tnum font-mono text-[11px] text-fg/80 rounded px-1 hover:bg-white/5"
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
    <div className={cx('inline-flex rounded-lg border border-line bg-ink-0 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-md px-2.5 font-medium transition whitespace-nowrap',
            size === 'sm' ? 'h-6 text-[11px]' : 'h-7 text-[12px]',
            o.value === value ? 'bg-ink-4 text-fg shadow-[0_1px_0_rgb(255_255_255/0.06)_inset]' : 'text-dim hover:text-fg',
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
      {label && <span className="text-dim">{label}</span>}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 shrink-0 rounded-full transition', checked ? 'bg-accent' : 'bg-ink-4')}
      >
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-[12px]">
      <span className="text-dim">{label}</span>
      <input type="color" className="swatch" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  const indeterminate = value < 0;
  return (
    <div className={cx('relative h-1 overflow-hidden rounded-full bg-white/10', className)}>
      {indeterminate ? (
        <div className="absolute inset-y-0 w-1/3 rounded-full bg-accent" style={{ animation: 'lv-indeterminate 1.1s ease-in-out infinite' }} />
      ) : (
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(2, value * 100)}%` }} />
      )}
      <style>{`@keyframes lv-indeterminate{0%{left:-35%}100%{left:100%}}`}</style>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line-2 bg-ink-3 px-1.5 py-px font-mono text-[10px] text-dim">{children}</kbd>;
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="lv-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5ef2d0" />
          <stop offset="1" stopColor="#3b82f6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0b0d12" />
      <path d="M14 40c6-10 12-14 18-14s12 4 18 14c-6-4-12-6-18-6s-12 2-18 6z" fill="url(#lv-g)" />
      <path d="M20 22l6 6M44 22l-6 6" stroke="url(#lv-g)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
