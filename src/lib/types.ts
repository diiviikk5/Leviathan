// Core data model. Everything the user edits lives in `Doc` so undo/redo is a
// snapshot of one plain object. Heavy, derived media data lives on `Source`.

export type Aspect = '9:16' | '1:1' | '4:5' | '16:9' | 'source';
export type FitMode = 'smart' | 'fill' | 'blur' | 'color';

export interface FocusSample {
  /** source time (s) */
  t: number;
  /** focus centre, normalised 0..1 in source frame */
  x: number;
  y: number;
  /** 2 = face, 1 = motion/saliency, 0 = nothing found */
  kind: 0 | 1 | 2;
}

export interface SmartTrack {
  samples: FocusSample[];
  /** source times where a hard cut (scene change) happens */
  cuts: number[];
  facesFound: number;
}

export interface Source {
  id: string;
  file: File;
  url: string;
  name: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  /** decoded audio, native rate, per-channel */
  audio?: AudioBuffer;
  /** peak envelope, `peaksPerSecond` values per second, 0..1 */
  peaks?: Float32Array;
  peaksPerSecond: number;
  /** filmstrip thumbnails, evenly spaced over the source */
  thumbs: ImageBitmap[];
  thumbInterval: number;
  smart?: SmartTrack;
  /** speech regions in source time (energy VAD), used for music ducking */
  speech?: [number, number][];
}

export type RampPreset = 'none' | 'hero' | 'bullet' | 'rampUp' | 'rampDown' | 'flash' | 'pulse';

export interface Clip {
  id: string;
  sourceId: string;
  /** source in/out (s) */
  in: number;
  out: number;
  /** base playback speed */
  speed: number;
  ramp: RampPreset;
  volume: number; // 0..2
  /** manual reframing offset added to smart/centre focus, normalised */
  offsetX: number;
  offsetY: number;
  zoom: number; // 1 = tight crop for aspect, >1 = punch-in
}

export interface Word {
  id: string;
  sourceId: string;
  text: string;
  /** source time */
  start: number;
  end: number;
  hidden?: boolean;
}

export type CaptionPreset = 'punch' | 'glow' | 'boxed' | 'karaoke' | 'minimal' | 'typewriter' | 'marker';
export type CaptionAnim = 'pop' | 'bounce' | 'none' | 'rise';

export interface CaptionStyle {
  enabled: boolean;
  preset: CaptionPreset;
  font: string;
  weight: number;
  /** font size as fraction of output width */
  size: number;
  color: string;
  accent: string;
  stroke: string;
  strokeWidth: number; // fraction of font size
  /** vertical centre of caption block, 0 top … 1 bottom */
  y: number;
  maxWords: number;
  uppercase: boolean;
  anim: CaptionAnim;
  shadow: boolean;
}

export type OverlayKind = 'emoji' | 'text' | 'image';
export type OverlayAnim = 'pop' | 'float' | 'shake' | 'spin' | 'none';

export interface Overlay {
  id: string;
  kind: OverlayKind;
  /** emoji char / text / object URL for image */
  content: string;
  x: number; // centre, 0..1 of output frame
  y: number;
  /** height as fraction of output height */
  scale: number;
  rotation: number; // deg
  start: number; // timeline time
  end: number;
  anim: OverlayAnim;
  color?: string;
  bg?: string;
  font?: string;
}

export interface FormatSettings {
  aspect: Aspect;
  fit: FitMode;
  bgColor: string;
  /** smoothing of smart camera, 0..1 */
  smoothness: number;
}

export type LookPreset = 'none' | 'vivid' | 'punchy' | 'warm' | 'cool' | 'film' | 'fade' | 'mono' | 'noir';

export interface Look {
  preset: LookPreset;
  intensity: number; // 0..1
}

export interface ProgressBar {
  enabled: boolean;
  color: string;
  position: 'top' | 'bottom';
  thickness: number; // fraction of output height
}

export interface Music {
  id: string;
  name: string;
  volume: number; // 0..1.5
  /** where in the song the edit starts (s) */
  offset: number;
  /** how much to lower music under speech, 0..1 */
  duck: number;
  fadeOut: boolean;
}

export interface Doc {
  clips: Clip[];
  words: Word[];
  captions: CaptionStyle;
  overlays: Overlay[];
  format: FormatSettings;
  look: Look;
  progress: ProgressBar;
  music: Music | null;
}

export interface ExportSettings {
  height: 720 | 1080 | 1440 | 2160;
  fps: 24 | 30 | 60;
  quality: 'standard' | 'high' | 'max';
}
