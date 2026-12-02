import { useEffect } from 'react';
import { useStore } from '../lib/store';
import { layoutClips } from '../lib/timing';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { Stage } from './Stage';
import { Timeline } from './Timeline';
import { ExportDialog } from './ExportDialog';

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable="true"]')) return;
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const total = layoutClips(st.doc.clips).total;
      const fps = Object.values(st.sources)[0]?.fps ?? 30;
      const step = (d: number) => {
        st.setPlaying(false);
        st.setTime(Math.min(total, Math.max(0, st.time + d)));
      };
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        st.setExportOpen(true);
        return;
      }
      if (mod) return;
      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault();
          st.togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          step(e.shiftKey ? -1 : -1 / fps);
          break;
        case 'ArrowRight':
          e.preventDefault();
          step(e.shiftKey ? 1 : 1 / fps);
          break;
        case 'j':
        case 'J':
          step(-2);
          break;
        case 'l':
        case 'L':
          step(2);
          break;
        case 'Home':
          st.setTime(0);
          break;
        case 'End':
          st.setTime(total);
          break;
        case 's':
        case 'S':
          st.splitAt(st.time);
          break;
        case 'Delete':
        case 'Backspace':
          if (st.selectedOverlayId) {
            const id = st.selectedOverlayId;
            st.commit((d) => void (d.overlays = d.overlays.filter((o) => o.id !== id)));
            st.selectOverlay(null);
          } else if (st.selectedClipId) st.deleteClip(st.selectedClipId);
          break;
        case 'Escape':
          st.select(null);
          st.selectOverlay(null);
          break;
        case '=':
        case '+':
          st.setPxPerSec(st.pxPerSec * 1.25);
          break;
        case '-':
          st.setPxPerSec(st.pxPerSec / 1.25);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function Editor() {
  useShortcuts();
  const exportOpen = useStore((s) => s.exportOpen);
  return (
    <div className="flex h-full flex-col animate-in">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <Stage />
      </div>
      <Timeline />
      {exportOpen && <ExportDialog />}
      <div className="fixed inset-0 z-[70] hidden flex-col items-center justify-center gap-3 bg-bg p-8 text-center max-[860px]:flex">
        <div className="text-lg font-semibold">Leviathan needs a bigger screen</div>
        <p className="max-w-sm text-sm text-dim">The editor is built for desktop and laptop browsers. Your project is autosaved — open this page on a computer to keep editing.</p>
      </div>
    </div>
  );
}
