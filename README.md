# Leviathan

**Shorts, edited inside your tab.** A privacy-first video editor for short-form clips that runs entirely in the browser — auto-captions, smart 9:16 reframing, speed ramps and hardware-accelerated export. No upload, no watermark, no account.

Your footage never leaves your device. The only network requests are for the app itself and, the first time you caption, the open-source Whisper model weights (cached by the browser afterwards).

## Features

| | |
|---|---|
| **Auto-captions** | OpenAI Whisper (tiny / base / small) running on-device through WebGPU, with a WASM fallback. Word-level timestamps, automatic language detection, 20+ languages, optional translation to English. Speech is found with an energy VAD first, so silence is skipped and progress is real. |
| **7 caption styles** | Punch, Neon, Boxed, Karaoke, Minimal, Word-by-word, Highlighter — animated per word, fully editable (font, size, position, colours, outline, words per line). Drag captions directly on the preview. Edit the transcript line by line; export `.srt`. |
| **Smart reframe** | 16:9 → 9:16 / 1:1 / 4:5 with a virtual camera operator: MediaPipe face detection with a motion-saliency fallback, adaptive scene-cut detection, a dead-zone so the frame holds still, and zero-lag forward–backward smoothing. Also Fill, Blur-fit and Colour-fit. Drag the preview to nudge framing per clip. |
| **Speed & ramps** | 0.25×–4× per clip plus ramp curves (Hero, Bullet, Ramp up/down, Flash in, Pulse). One time-mapping function drives preview, captions, timeline and export, so everything stays in sync. Constant-speed audio is time-stretched with WSOLA (pitch preserved). |
| **Looks** | 8 colour grades (Vivid, Punchy, Golden, Cool, Film, Faded, Mono, Noir) with intensity — previewed on your own footage. |
| **Background music** | Drop in any MP3/M4A/WAV. Auto-ducks under speech (word-accurate with captions, VAD otherwise), loops, fades out, mixed into the export. |
| **Progress bar** | Optional retention bar, top or bottom, any colour. |
| **Magic cut** | Remove silences (transcript-accurate when captions exist, audio-level otherwise) and filler words (“um”, “uh”…) in one click. |
| **Stickers & text** | Emoji reaction packs, your own PNG/SVG stickers, text presets; move, scale, rotate on the canvas; pop / float / shake / spin animations. |
| **Timeline** | Filmstrip + waveform, trim handles, split, drag-to-reorder, snapping, zoom around cursor, caption and overlay lanes. |
| **Export** | MP4 (H.264 + AAC, with HEVC/VP9/AV1 and Opus fallbacks) via WebCodecs. 720p → 4K, 24/30/60 fps. Preview, download or share. |
| **Never lose work** | Autosave to IndexedDB (including a local copy of your media), resume from the start screen. Full undo/redo. |
| **Creator details** | Light / dark themes switched with a pull-chain bulb, platform safe-zone overlay, keyboard-first editing (`?` for the sheet), gapless double-buffered preview playback. |

## How it works

```
File ─► mediabunny (demux + WebCodecs decode) ─► filmstrip · waveform · face/motion analysis
                                                     │
 Doc (clips, words, captions, overlays, format) ◄────┘   ← every edit is a snapshot (undo/redo)
   │
   ├─► Player: two <video> decks per source, Web Audio gain, canvas compositor  (preview)
   └─► Exporter: CanvasSink decode → same compositor → CanvasSource encode → MP4 mux  (export)

Whisper runs in a Web Worker (transformers.js, WebGPU/WASM). Audio is resampled to 16 kHz mono,
split at silences into ≤ 28 s windows, and transcribed with word-level timestamps.
```

Key modules in `src/lib`:

- `timing.ts` — speed/ramp time mapping (lookup table + binary search inverse)
- `compositor.ts` — reframing, backgrounds, overlays; shared by preview and export
- `captions.ts` — page building, word animation, canvas rendering
- `smartcrop.ts` — detection pass, scene cuts, virtual-camera smoothing
- `player.ts` — real-time preview engine
- `exporter.ts`, `audio.ts` — render pipeline, mixdown, WSOLA
- `whisper.worker.ts`, `transcribe.ts` — on-device speech recognition

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
```

Requires a Chromium-based browser (Chrome, Edge, Arc, Brave) for WebCodecs; WebGPU makes captions much faster but isn't required.

### Deploying

It's a static site. The server must send cross-origin isolation headers (for multithreaded WASM):

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

`vercel.json` and `public/_headers` (Netlify / Cloudflare Pages) are included. Note the ONNX Runtime WASM binary is ~27 MB, above Cloudflare Pages' 25 MiB per-file limit — Vercel or Netlify work out of the box.

## Privacy

- Media is read with `File`/`Blob` APIs and processed in this tab only.
- No analytics, no accounts, no server.
- Model weights come from the Hugging Face CDN (Whisper) and are bundled for MediaPipe; neither receives your media.
- Autosave lives in your browser's IndexedDB; discard it from the start screen.

## License

MIT
