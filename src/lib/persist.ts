// Autosave to IndexedDB — the project (and a local copy of the media) survives
// reloads and crashes. Nothing here ever touches the network.

import { normalizeDoc, useStore } from './store';
import type { Doc } from './types';

const DB = 'leviathan';
const STORE = 'projects';
const KEY = 'current';

interface Saved {
  version: 1;
  savedAt: number;
  name: string;
  doc: Doc;
  sources: { id: string; file: File }[];
  images: Record<string, Blob>;
  music?: { id: string; file: File };
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onerror = () => reject(t.error);
  });
}

export async function loadSaved(): Promise<Saved | null> {
  try {
    const s = (await tx('readonly', (st) => st.get(KEY))) as Saved | undefined;
    return s?.version === 1 && s.doc.clips.length ? s : null;
  } catch {
    return null;
  }
}

export async function clearSaved() {
  try {
    await tx('readwrite', (st) => st.delete(KEY));
  } catch {
    /* ignore */
  }
}

const blobCache = new Map<string, Blob>();

async function snapshot(): Promise<Saved | null> {
  const { doc, sources, musicAssets } = useStore.getState();
  if (!doc.clips.length) return null;
  const used = new Set(doc.clips.map((c) => c.sourceId));
  const images: Record<string, Blob> = {};
  for (const o of doc.overlays) {
    if (o.kind !== 'image') continue;
    const cached = blobCache.get(o.content);
    const b: Blob = cached ? cached : await (await fetch(o.content)).blob();
    blobCache.set(o.content, b);
    images[o.content] = b;
  }
  return {
    version: 1,
    savedAt: Date.now(),
    name: Object.values(sources)[0]?.name ?? 'Untitled',
    doc,
    sources: Object.values(sources)
      .filter((s) => used.has(s.id))
      .map((s) => ({ id: s.id, file: s.file })),
    images,
    music: doc.music && musicAssets[doc.music.id] ? { id: doc.music.id, file: musicAssets[doc.music.id].file } : undefined,
  };
}

let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

/** Debounced autosave whenever the document changes. */
export function startAutosave() {
  if (started) return;
  started = true;
  void navigator.storage?.persist?.().catch(() => {});
  useStore.subscribe((s, prev) => {
    if (s.doc === prev.doc && s.sources === prev.sources) return;
    if (!s.doc.clips.length) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        const snap = await snapshot();
        if (snap) await tx('readwrite', (st) => st.put(snap, KEY));
      } catch (e) {
        console.warn('[autosave] failed', e);
      }
    }, 900);
  });
}

/** Rewrite image overlay URLs to fresh object URLs for this session. */
export function rehydrateImages(saved: Saved): Doc {
  const map = new Map<string, string>();
  for (const [oldUrl, blob] of Object.entries(saved.images)) {
    const url = URL.createObjectURL(blob);
    map.set(oldUrl, url);
    blobCache.set(url, blob);
  }
  const doc = normalizeDoc(structuredClone(saved.doc));
  for (const o of doc.overlays) if (o.kind === 'image') o.content = map.get(o.content) ?? o.content;
  return doc;
}
