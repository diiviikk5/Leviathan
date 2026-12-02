import { useEffect, useState } from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { useStore } from '../lib/store';
import { cx } from './ui';

export function Toaster() {
  const toast = useStore((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), toast.tone === 'error' ? 5200 : 3200);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  const Icon = toast.tone === 'error' ? XCircle : toast.tone === 'success' ? CheckCircle2 : Info;
  return (
    <div
      className={cx(
        'fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 transition-all duration-300',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0',
      )}
    >
      <div className="flex max-w-[520px] items-center gap-2.5 rounded-[12px] border-2 border-ink bg-card px-4 py-2.5 text-[14px] font-semibold shadow-[0_4px_0_0_var(--ink)]">
        <Icon className={cx('h-4 w-4 shrink-0', toast.tone === 'error' ? 'text-coral' : toast.tone === 'success' ? 'text-mint' : 'text-dim')} />
        <span>{toast.text}</span>
      </div>
    </div>
  );
}
