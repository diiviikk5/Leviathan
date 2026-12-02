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
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-bg/70 backdrop-blur-sm animate-in">
          <div className="rounded-2xl border-2 border-dashed border-accent/70 bg-accent/5 px-14 py-10 text-center">
            <div className="text-lg font-semibold">Drop to {hasMedia ? 'add to timeline' : 'start editing'}</div>
            <div className="mt-1 text-sm text-dim">Stays on your device. Always.</div>
          </div>
        </div>
      )}
      <Toaster />
    </>
  );
}
