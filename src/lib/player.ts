// Real-time preview engine. Each source gets two <video> elements so the next
// clip is already decoded and parked on its first frame when a cut arrives —
// that's what makes playback across cuts gapless. Audio goes through Web Audio
// so per-clip gain can exceed 100%.

import { useStore } from './store';
import { layoutClips, locate, outToSrc, speedAtSrc, srcToOut, type Layout } from './timing';
import { buildPages, timelineWords, type Page } from './captions';
import { drawFrame } from './compositor';
import type { Clip, Doc, Source } from './types';
import { musicGain, songTime, speechRegions } from './music';

interface Deck {
  el: HTMLVideoElement;
  gain: GainNode | null;
  /** clip id this element is prepared for */
  clipId: string | null;
}

export class Player {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private decks = new Map<string, Deck[]>();
  private active: Deck | null = null;
  private activeIndex = -1;
  private raf = 0;
  private lastStoreTime = -1;
  private lastDoc: Doc | null = null;
  private lastTick = -1;
  private layout: Layout = { starts: [], durations: [], total: 0 };
  private pages: Page[] = [];
  private audioCtx: AudioContext | null = null;
  private wasPlaying = false;
  private dirty = true;
  private seeking = false;
  private pendingSeek: number | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private musicGainNode: GainNode | null = null;
  images = new Map<string, CanvasImageSource>();
  W = 1080;
  H = 1920;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true })!;
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    for (const decks of this.decks.values())
      for (const d of decks) {
        d.el.pause();
        d.el.removeAttribute('src');
        d.el.load();
      }
    this.decks.clear();
    this.musicEl?.pause();
    this.audioCtx?.close();
  }

  resize(W: number, H: number) {
    if (W === this.W && H === this.H) return;
    this.W = this.canvas.width = W;
    this.H = this.canvas.height = H;
    this.dirty = true;
  }

  invalidate() {
    this.dirty = true;
  }

  getPages() {
    this.syncDoc(useStore.getState().doc);
    return this.pages;
  }

  private decksFor(src: Source): Deck[] {
    let d = this.decks.get(src.id);
    if (!d) {
      d = [0, 1].map(() => {
        const el = document.createElement('video');
        el.src = src.url;
        el.preload = 'auto';
        el.playsInline = true;
        el.crossOrigin = 'anonymous';
        el.addEventListener('seeked', () => {
          this.dirty = true;
          if (el === this.active?.el) this.onSeeked();
        });
        el.addEventListener('loadeddata', () => (this.dirty = true));
        return { el, gain: null, clipId: null };
      });
      this.decks.set(src.id, d);
    }
    return d;
  }

  private ensureAudio() {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
      return;
    }
    try {
      this.audioCtx = new AudioContext({ latencyHint: 'interactive' });
      for (const decks of this.decks.values()) for (const d of decks) this.wire(d);
    } catch {
      /* no web audio — element volume fallback */
    }
  }

  private wire(d: Deck) {
    if (!this.audioCtx || d.gain) return;
    const node = this.audioCtx.createMediaElementSource(d.el);
    d.gain = this.audioCtx.createGain();
    node.connect(d.gain).connect(this.audioCtx.destination);
  }

  private setVolume(d: Deck, clip: Clip) {
    if (d.gain) {
      d.gain.gain.value = clip.volume;
      d.el.volume = 1;
    } else d.el.volume = Math.min(1, clip.volume);
  }

  private syncDoc(doc: Doc) {
    if (doc === this.lastDoc) return;
    this.lastDoc = doc;
    this.layout = layoutClips(doc.clips);
    this.pages = buildPages(timelineWords(doc, this.layout), doc.captions.maxWords);
    this.dirty = true;
    // Image overlays: lazy-load bitmaps.
    for (const ov of doc.overlays)
      if (ov.kind === 'image' && !this.images.has(ov.content)) {
        const img = new Image();
        img.onload = () => {
          this.images.set(ov.content, img);
          this.dirty = true;
        };
        img.src = ov.content;
      }
  }

  /** Pick (and if needed seek) the deck that should show `clip` at `src`. */
  private deckForClip(clip: Clip, srcTime: number, sources: Record<string, Source>): Deck | null {
    const s = sources[clip.sourceId];
    if (!s) return null;
    const decks = this.decksFor(s);
    if (this.audioCtx) decks.forEach((d) => this.wire(d));
    let d = decks.find((x) => x.clipId === clip.id);
    if (!d) {
      d = decks.find((x) => x !== this.active) ?? decks[0];
      d.clipId = clip.id;
      d.el.currentTime = srcTime;
    }
    return d;
  }

  private onSeeked() {
    this.seeking = false;
    if (this.pendingSeek != null && this.active) {
      const t = this.pendingSeek;
      this.pendingSeek = null;
      if (Math.abs(this.active.el.currentTime - t) > 0.001) {
        this.seeking = true;
        this.active.el.currentTime = t;
      }
    }
  }

  private seekActive(t: number) {
    if (!this.active) return;
    if (this.seeking) {
      this.pendingSeek = t;
      return;
    }
    if (Math.abs(this.active.el.currentTime - t) < 0.0005) return;
    this.seeking = true;
    this.active.el.currentTime = t;
  }

  private activate(index: number, srcTime: number, st: ReturnType<typeof useStore.getState>, play: boolean) {
    const clip = st.doc.clips[index];
    const deck = this.deckForClip(clip, srcTime, st.sources);
    if (!deck) return;
    if (this.active && this.active !== deck) this.active.el.pause();
    this.active = deck;
    this.activeIndex = index;
    this.setVolume(deck, clip);
    if (Math.abs(deck.el.currentTime - srcTime) > (play ? 0.08 : 0.0005)) {
      if (play) deck.el.currentTime = srcTime;
      else this.seekActive(srcTime);
    }
    if (play) {
      deck.el.playbackRate = speedAtSrc(clip, srcTime);
      void deck.el.play().catch(() => {});
    } else deck.el.pause();
  }

  /** Park the following clip's deck on its first frame so the cut is instant. */
  private preloadNext(st: ReturnType<typeof useStore.getState>) {
    const next = st.doc.clips[this.activeIndex + 1];
    if (!next) return;
    const s = st.sources[next.sourceId];
    if (!s) return;
    const decks = this.decksFor(s);
    if (decks.some((d) => d.clipId === next.id)) return;
    const d = decks.find((x) => x !== this.active);
    if (!d) return;
    d.clipId = next.id;
    d.el.pause();
    d.el.currentTime = next.in;
  }

  private loop() {
    this.raf = requestAnimationFrame(this.loop);
    const st = useStore.getState();
    this.syncDoc(st.doc);
    if (st.renderTick !== this.lastTick) {
      this.lastTick = st.renderTick;
      this.dirty = true;
    }
    const clips = st.doc.clips;
    if (!clips.length) return;

    if (st.playing) this.ensureAudio();
    const userSeek = st.time !== this.lastStoreTime;
    const startedPlaying = st.playing && !this.wasPlaying;
    const stoppedPlaying = !st.playing && this.wasPlaying;
    this.wasPlaying = st.playing;

    let t = st.time;
    if (stoppedPlaying) this.active?.el.pause();

    if (st.playing) {
      if (userSeek || startedPlaying || !this.active || this.activeIndex < 0 || this.activeIndex >= clips.length || clips[this.activeIndex].id !== this.active.clipId) {
        const { index, local } = locate(this.layout, Math.min(t, this.layout.total - 0.001));
        this.activate(index, outToSrc(clips[index], local), st, true);
      }
      const clip = clips[this.activeIndex];
      const el = this.active!.el;
      const cur = el.currentTime;
      const endReached = cur >= clip.out - 0.012 || el.ended;
      if (endReached) {
        if (this.activeIndex + 1 < clips.length) {
          const ni = this.activeIndex + 1;
          this.activate(ni, clips[ni].in, st, true);
          t = this.layout.starts[ni];
        } else {
          t = this.layout.total;
          el.pause();
          useStore.setState({ playing: false, time: t });
          this.wasPlaying = false;
        }
      } else {
        t = this.layout.starts[this.activeIndex] + srcToOut(clip, Math.max(clip.in, cur));
        const rate = speedAtSrc(clip, cur);
        if (Math.abs(el.playbackRate - rate) > 0.01) el.playbackRate = rate;
        this.setVolume(this.active!, clip);
        if (this.layout.starts[this.activeIndex] + this.layout.durations[this.activeIndex] - t < 2) this.preloadNext(st);
      }
      this.syncMusic(st, t, useStore.getState().playing);
      if (st.playing) useStore.setState({ time: t });
      this.lastStoreTime = useStore.getState().time;
      this.render(t, st);
      return;
    }

    // Paused: follow the store's time exactly (scrubbing, stepping, clicks).
    if (userSeek || stoppedPlaying || !this.active || this.dirty) {
      const { index, local } = locate(this.layout, Math.min(t, this.layout.total - 0.0005));
      if (index >= 0) {
        const src = outToSrc(clips[index], local);
        if (index !== this.activeIndex || this.active?.clipId !== clips[index].id) this.activate(index, src, st, false);
        else this.seekActive(src);
      }
    }
    this.syncMusic(st, t, false);
    this.lastStoreTime = t;
    if (this.dirty) this.render(t, st);
  }

  /** Keep the music element locked to the timeline clock, with ducking applied every frame. */
  private syncMusic(st: ReturnType<typeof useStore.getState>, t: number, playing: boolean) {
    const m = st.doc.music;
    const asset = m ? st.musicAssets[m.id] : undefined;
    if (!m || !asset) {
      if (this.musicEl && !this.musicEl.paused) this.musicEl.pause();
      return;
    }
    if (!this.musicEl) {
      this.musicEl = new Audio();
      this.musicEl.loop = true;
      this.musicEl.preload = 'auto';
    }
    const el = this.musicEl;
    if (el.src !== asset.url) el.src = asset.url;
    if (this.audioCtx && !this.musicGainNode) {
      const node = this.audioCtx.createMediaElementSource(el);
      this.musicGainNode = this.audioCtx.createGain();
      node.connect(this.musicGainNode).connect(this.audioCtx.destination);
    }
    if (!playing) {
      if (!el.paused) el.pause();
      return;
    }
    const want = songTime(m, asset.buffer, t);
    if (el.paused) {
      el.currentTime = want;
      void el.play().catch(() => {});
    } else if (Math.abs(el.currentTime - want) > 0.2 && Math.abs(el.currentTime - want) < asset.buffer.duration - 0.5) {
      el.currentTime = want;
    }
    const g = musicGain(m, speechRegions(st.doc, st.sources), t, this.layout.total);
    if (this.musicGainNode) {
      this.musicGainNode.gain.setTargetAtTime(g, this.audioCtx!.currentTime, 0.03);
      el.volume = 1;
    } else el.volume = Math.min(1, g);
  }

  private render(t: number, st: ReturnType<typeof useStore.getState>) {
    const el = this.active?.el;
    const clip = st.doc.clips[this.activeIndex] ?? null;
    const src = clip ? st.sources[clip.sourceId] : null;
    const ready = !!el && el.readyState >= 2;
    // Keep the last good frame on screen while a seek is in flight — no flashes.
    if (!ready) {
      this.dirty = true;
      return;
    }
    drawFrame(
      this.ctx,
      { img: el!, src, clip, srcTime: el!.currentTime },
      { doc: st.doc, W: this.W, H: this.H, t, pages: this.pages, images: this.images, selectedOverlayId: st.selectedOverlayId, total: this.layout.total },
    );
    this.dirty = false;
  }
}
