export type HSLBandKey =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export interface HSLBand {
  hue: number; // -100..100
  sat: number; // -100..100
  lum: number; // -100..100
}

export interface CurvePoint {
  x: number; // 0..1
  y: number; // 0..1
}

export interface ToneCurves {
  rgb: CurvePoint[];
  r: CurvePoint[];
  g: CurvePoint[];
  b: CurvePoint[];
}

export interface DuotoneParams {
  shadow: [number, number, number]; // 0..1 RGB
  highlight: [number, number, number]; // 0..1 RGB
  amount: number; // 0..1
}

export interface PartialColorParams {
  hue: number; // 0..360
  range: number; // degrees half-width e.g. 20..40
  satBoost?: number; // 0..0.6
}

export interface FilterParams {
  // Light
  exposure: number; // -100..100
  contrast: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  whites: number; // -100..100
  blacks: number; // -100..100
  fade: number; // 0..100

  // Color
  temperature: number; // -100..100
  tint: number; // -100..100
  vibrance: number; // -100..100
  saturation: number; // -100..100
  skinTone: number; // -100..100
  bw: number; // 0..100
  bwMix: [number, number, number]; // RGB spectral weights

  // Split Toning
  shadowHue: number; // 0..360
  shadowSat: number; // 0..100
  highlightHue: number; // 0..360
  highlightSat: number; // 0..100
  splitBalance: number; // -100..100

  // 8-band HSL
  hsl: Record<HSLBandKey, HSLBand>;

  // Curves
  curves: ToneCurves;

  // Film & Optics
  grain: number; // 0..100
  grainSize: number; // 0..100
  halation: number; // 0..100
  vignette: number; // -100..100 (negative = darken edges)
  vignetteFeather: number; // 0..100
  sharpen: number; // 0..100
  clarity: number; // -100..100
  chromaticAberration: number; // 0..100
  invert: boolean;

  // Special matrices / duotone / partial color / 3D LUT
  colorMatrix?: number[]; // 9 numbers (3x3 row-major)
  duotone?: DuotoneParams;
  partialColor?: PartialColorParams;
  lutId?: string;
}

export type PresetCategory =
  | 'vsco'
  | 'film'
  | 'cinema'
  | 'bw'
  | 'unusual'
  | 'custom';

export interface Preset {
  id: string;
  code: string;
  name: string;
  category: PresetCategory;
  description: string;
  accentColor: string;
  params: FilterParams;
  isCustom?: boolean;
  forkedFrom?: string;
  createdAt?: number;
}

export type AspectRatioOption =
  | 'free'
  | '1:1'
  | '4:5'
  | '3:4'
  | '3:2'
  | '9:16'
  | '16:9';

export type TextFontFamily =
  | 'system'
  | 'sans'
  | 'serif'
  | 'mono'
  | 'condensed'
  | 'script';

export interface TextLayer {
  id: string;
  text: string;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  fontSize: number; // 10..96 (scaled relative to short edge)
  letterSpacing: number; // -2..20
  fontFamily: TextFontFamily;
  color: string;
  opacity: number; // 0.1..1
  bgPill: boolean;
  align: 'left' | 'center' | 'right';
}

export interface TransformParams {
  aspectRatio: AspectRatioOption;
  crop: { x: number; y: number; w: number; h: number }; // 0..1
  rotate90: 0 | 90 | 180 | 270;
  straighten: number; // -45..45
  flipH: boolean;
  flipV: boolean;
  border: {
    enabled: boolean;
    size: number; // 0..25 (%)
    color: string;
    mode: 'frame' | 'fit-4:5' | 'fit-1:1';
  };
  textLayers: TextLayer[];
}

export interface PhotoItem {
  id: string;
  name: string;
  file: Blob;
  width: number;
  height: number;
  thumbSource: HTMLCanvasElement;
  previewSource: HTMLCanvasElement;
  presetId: string;
  intensity: number; // 0..100
  customParams: FilterParams | null;
  transform: TransformParams;
  createdAt: number;
}

export interface ImportedLut {
  id: string;
  name: string;
  size: number;
  data: Uint8Array; // size*size x size RGBA8
}

export interface AppSettings {
  theme: 'oled' | 'paper' | 'system';
  uiFont: 'system' | 'sans' | 'serif' | 'mono';
  accentPalette: 'amber' | 'coral' | 'sky' | 'emerald' | 'mono';
  studioGridCols: 2 | 3 | 4;
  filterGridCols: 2 | 3 | 4;
  batchGridCols: 2 | 3 | 4;
  previewQuality: 'eco' | 'balanced' | 'max';
  exportFormat: 'image/jpeg' | 'image/webp' | 'image/png' | 'image/avif';
  exportQuality: number; // 0.75..1.0
  exportMaxResolution: 'original' | '4k' | '2k';
  exportSaveMode: 'auto' | 'download' | 'share';
  filterPreviewRatio: number; // 18..68 (%)
  labPreviewRatio: number; // 18..68 (%)
}

export type AppTab =
  | 'studio'
  | 'filters'
  | 'lab'
  | 'transform'
  | 'batch'
  | 'settings';

export const DEFAULT_HSL: Record<HSLBandKey, HSLBand> = {
  red: { hue: 0, sat: 0, lum: 0 },
  orange: { hue: 0, sat: 0, lum: 0 },
  yellow: { hue: 0, sat: 0, lum: 0 },
  green: { hue: 0, sat: 0, lum: 0 },
  aqua: { hue: 0, sat: 0, lum: 0 },
  blue: { hue: 0, sat: 0, lum: 0 },
  purple: { hue: 0, sat: 0, lum: 0 },
  magenta: { hue: 0, sat: 0, lum: 0 },
};

export const DEFAULT_CURVES: ToneCurves = {
  rgb: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  r: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  g: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
  b: [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
};

export const DEFAULT_FILTER_PARAMS: FilterParams = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  fade: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  skinTone: 0,
  bw: 0,
  bwMix: [0.299, 0.587, 0.114],
  shadowHue: 220,
  shadowSat: 0,
  highlightHue: 40,
  highlightSat: 0,
  splitBalance: 0,
  hsl: DEFAULT_HSL,
  curves: DEFAULT_CURVES,
  grain: 0,
  grainSize: 35,
  halation: 0,
  vignette: 0,
  vignetteFeather: 60,
  sharpen: 0,
  clarity: 0,
  chromaticAberration: 0,
  invert: false,
};

export const DEFAULT_TRANSFORM: TransformParams = {
  aspectRatio: 'free',
  crop: { x: 0, y: 0, w: 1, h: 1 },
  rotate90: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  border: {
    enabled: false,
    size: 6,
    color: '#ffffff',
    mode: 'frame',
  },
  textLayers: [],
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'oled',
  uiFont: 'system',
  accentPalette: 'amber',
  studioGridCols: 3,
  filterGridCols: 3,
  batchGridCols: 2,
  previewQuality: 'balanced',
  exportFormat: 'image/jpeg',
  exportQuality: 0.95,
  exportMaxResolution: 'original',
  exportSaveMode: 'auto',
  filterPreviewRatio: 38,
  labPreviewRatio: 36,
};

export type DeepPartialFilter = Partial<Omit<FilterParams, 'hsl' | 'curves'>> & {
  hsl?: Partial<Record<HSLBandKey, Partial<HSLBand>>>;
  curves?: Partial<ToneCurves>;
};

export function createFilterParams(partial: DeepPartialFilter = {}): FilterParams {
  const hsl: Record<HSLBandKey, HSLBand> = {
    red: { ...DEFAULT_HSL.red, ...partial.hsl?.red },
    orange: { ...DEFAULT_HSL.orange, ...partial.hsl?.orange },
    yellow: { ...DEFAULT_HSL.yellow, ...partial.hsl?.yellow },
    green: { ...DEFAULT_HSL.green, ...partial.hsl?.green },
    aqua: { ...DEFAULT_HSL.aqua, ...partial.hsl?.aqua },
    blue: { ...DEFAULT_HSL.blue, ...partial.hsl?.blue },
    purple: { ...DEFAULT_HSL.purple, ...partial.hsl?.purple },
    magenta: { ...DEFAULT_HSL.magenta, ...partial.hsl?.magenta },
  };
  const curves: ToneCurves = {
    rgb: (partial.curves?.rgb ?? DEFAULT_CURVES.rgb).map((p) => ({ ...p })),
    r: (partial.curves?.r ?? DEFAULT_CURVES.r).map((p) => ({ ...p })),
    g: (partial.curves?.g ?? DEFAULT_CURVES.g).map((p) => ({ ...p })),
    b: (partial.curves?.b ?? DEFAULT_CURVES.b).map((p) => ({ ...p })),
  };
  return {
    ...DEFAULT_FILTER_PARAMS,
    ...partial,
    bwMix: partial.bwMix ? ([...partial.bwMix] as [number, number, number]) : [...DEFAULT_FILTER_PARAMS.bwMix],
    hsl,
    curves,
    colorMatrix: partial.colorMatrix ? [...partial.colorMatrix] : undefined,
    duotone: partial.duotone
      ? {
          shadow: [...partial.duotone.shadow] as [number, number, number],
          highlight: [...partial.duotone.highlight] as [number, number, number],
          amount: partial.duotone.amount,
        }
      : undefined,
    partialColor: partial.partialColor ? { ...partial.partialColor } : undefined,
  };
}

export function cloneFilterParams(p: FilterParams): FilterParams {
  return createFilterParams(p);
}
