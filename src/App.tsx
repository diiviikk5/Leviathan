import { useEffect, useState } from 'react';
import { useStore } from './lib/store';
import { importFiles } from './lib/importer';
import { Landing } from './components/Landing';
import { Editor } from './components/Editor';
import { Toaster } from './components/Toaster';
import { loadCaptionFonts } from './lib/captions';
import { startAutosave } from './lib/persist';

export default function App() {
  const hasMedia = useStore((s) => s.doc.clips.length > 0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    void loadCaptionFonts().then(() => useStore.getState().bump());
    startAutosave();
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (e.dataTransfer?.files.length) void importFiles(e.dataTransfer.files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return (
    <>
      {hasMedia ? <Editor /> : <Landing />}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-paper/80 backdrop-blur-[3px] animate-in">
          <div className="rotate-[-1.5deg] rounded-[var(--r-lg)] border-2 border-dashed border-ink bg-lime px-14 py-10 text-center text-[#17121f] shadow-[0_8px_0_0_var(--ink)]">
            <div className="text-[26px] font-[760] tracking-[-0.03em]">Drop to {hasMedia ? 'add to timeline' : 'start editing'}</div>
            <div className="mt-1 font-pix text-[11px] uppercase">stays on your device. always.</div>
          </div>
        </div>
      )}
      <Toaster />
    </>
  );
}
