import type { AppSettings, FilterParams, PhotoItem, TransformParams } from '../types/filter';
import { createFilterParams, DEFAULT_TRANSFORM } from '../types/filter';

export interface PersistedPhotoMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  presetId: string;
  intensity: number;
  customParams: FilterParams | null;
  transform: TransformParams;
  createdAt: number;
}

export function getPreviewMaxEdge(quality: AppSettings['previewQuality']): number {
  if (quality === 'eco') return 900;
  if (quality === 'max') return 1800;
  return 1350;
}

function drawBitmapToCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxEdge: number,
): HTMLCanvasElement {
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

export async function decodeBlobToCanvases(
  blob: Blob,
  previewQuality: AppSettings['previewQuality'],
): Promise<{
  width: number;
  height: number;
  thumbSource: HTMLCanvasElement;
  previewSource: HTMLCanvasElement;
}> {
  const previewMax = getPreviewMaxEdge(previewQuality);
  let width = 0;
  let height = 0;
  let thumbSource: HTMLCanvasElement;
  let previewSource: HTMLCanvasElement;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      try {
        width = bitmap.width;
        height = bitmap.height;
        thumbSource = drawBitmapToCanvas(bitmap, width, height, 280);
        previewSource = drawBitmapToCanvas(bitmap, width, height, previewMax);
        return { width, height, thumbSource, previewSource };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to HTMLImageElement if createImageBitmap options are unsupported
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не удалось загрузить изображение'));
      el.src = url;
    });
    width = img.naturalWidth;
    height = img.naturalHeight;
    thumbSource = drawBitmapToCanvas(img, width, height, 280);
    previewSource = drawBitmapToCanvas(img, width, height, previewMax);
  } finally {
    URL.revokeObjectURL(url);
  }

  return { width, height, thumbSource, previewSource };
}

function isHeicLikeFile(file: File): boolean {
  return (
    /\.(heic|heif|hif)$/i.test(file.name) ||
    /image\/(heic|heif|heic-sequence|heif-sequence)/i.test(file.type)
  );
}

export async function loadPhotoFile(
  file: File,
  previewQuality: AppSettings['previewQuality'],
): Promise<PhotoItem> {
  // Detach from iOS/Android file-picker handle so IndexedDB storage remains readable across restarts
  const buf = await file.arrayBuffer();
  let detachedBlob = new Blob([buf], { type: file.type || 'image/jpeg' });
  let decoded: {
    width: number;
    height: number;
    thumbSource: HTMLCanvasElement;
    previewSource: HTMLCanvasElement;
  };

  try {
    decoded = await decodeBlobToCanvases(detachedBlob, previewQuality);
  } catch (err) {
    if (!isHeicLikeFile(file)) {
      throw err;
    }
    // Lazy-load WASM HEIF/HEIC decoder only when needed, converting to high-quality JPEG
    // (lossless PNG for 12–48MP HEIC explodes to 25–100MB and OOMs mobile Safari / IDB quota)
    const { heicTo } = await import('heic-to');
    const converted = await heicTo({
      blob: detachedBlob,
      type: 'image/jpeg',
      quality: 0.96,
    });
    detachedBlob = converted instanceof Blob ? converted : new Blob([converted], { type: 'image/jpeg' });
    decoded = await decodeBlobToCanvases(detachedBlob, previewQuality);
  }

  const { width, height, thumbSource, previewSource } = decoded;

  return {
    id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name || 'photo.jpg',
    file: detachedBlob,
    width,
    height,
    thumbSource,
    previewSource,
    presetId: 'orig',
    intensity: 100,
    customParams: null,
    transform: {
      ...DEFAULT_TRANSFORM,
      crop: { ...DEFAULT_TRANSFORM.crop },
      border: { ...DEFAULT_TRANSFORM.border },
      textLayers: [],
    },
    createdAt: Date.now(),
  };
}

export async function restorePhotoFromBlob(
  blob: Blob,
  meta: PersistedPhotoMeta,
  previewQuality: AppSettings['previewQuality'],
): Promise<PhotoItem> {
  const { width, height, thumbSource, previewSource } = await decodeBlobToCanvases(
    blob,
    previewQuality,
  );
  const rawTr = meta.transform;
  const normalizedTransform: TransformParams = {
    ...DEFAULT_TRANSFORM,
    ...(rawTr ?? {}),
    crop: {
      ...DEFAULT_TRANSFORM.crop,
      ...(rawTr?.crop ?? {}),
    },
    border: {
      ...DEFAULT_TRANSFORM.border,
      ...(rawTr?.border ?? {}),
    },
    textLayers: Array.isArray(rawTr?.textLayers) ? rawTr.textLayers : [],
  };

  return {
    id: meta.id,
    name: meta.name,
    file: blob,
    width: meta.width || width,
    height: meta.height || height,
    thumbSource,
    previewSource,
    presetId: meta.presetId || 'orig',
    intensity: typeof meta.intensity === 'number' && Number.isFinite(meta.intensity) ? meta.intensity : 100,
    customParams: meta.customParams ? createFilterParams(meta.customParams) : null,
    transform: normalizedTransform,
    createdAt: meta.createdAt || Date.now(),
  };
}

/**
 * Lightweight LRU cache for rendered filter thumbnail dataURLs or canvases.
 */
export class LruCache<K, V> {
  private map = new Map<K, V>();
  private maxEntries: number;
  constructor(maxEntries = 180) {
    this.maxEntries = maxEntries;
  }

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val !== undefined) {
      this.map.delete(key);
      this.map.set(key, val);
    }
    return val;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    else if (this.map.size >= this.maxEntries) {
      const first = this.map.keys().next().value;
      if (first !== undefined) this.map.delete(first);
    }
    this.map.set(key, value);
  }

  deleteByPrefix(prefix: string): void {
    for (const key of this.map.keys()) {
      if (String(key).startsWith(prefix)) {
        this.map.delete(key);
      }
    }
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}

export const thumbPreviewCache = new LruCache<string, string>(240);

/**
 * Generates 3 rich sample photos so users can test all 84 filters immediately.
 */
export async function createDemoPhotos(): Promise<PhotoItem[]> {
  const scenes: Array<{ name: string; presetId: string; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void }> = [
    {
      name: 'Golden-Coast.jpg',
      presetId: 'a6',
      draw: (ctx, w, h) => {
        const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
        sky.addColorStop(0, '#173152');
        sky.addColorStop(0.45, '#5b7290');
        sky.addColorStop(0.78, '#db9b64');
        sky.addColorStop(1, '#f7ce94');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);

        const sun = ctx.createRadialGradient(w * 0.68, h * 0.42, 8, w * 0.68, h * 0.42, w * 0.34);
        sun.addColorStop(0, 'rgba(255,248,220,0.96)');
        sun.addColorStop(0.35, 'rgba(255,198,122,0.45)');
        sun.addColorStop(1, 'rgba(255,180,100,0)');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, w, h);

        const sea = ctx.createLinearGradient(0, h * 0.56, 0, h);
        sea.addColorStop(0, '#2b4a5e');
        sea.addColorStop(0.55, '#192d3b');
        sea.addColorStop(1, '#0d171f');
        ctx.fillStyle = sea;
        ctx.fillRect(0, h * 0.56, w, h * 0.44);

        ctx.fillStyle = 'rgba(255, 214, 150, 0.38)';
        for (let i = 0; i < 24; i++) {
          const y = h * 0.57 + i * (h * 0.018);
          const rw = w * 0.28 * (1 - i / 28);
          ctx.fillRect(w * 0.68 - rw / 2 + Math.sin(i * 1.9) * 14, y, rw, 3);
        }

        ctx.fillStyle = '#242120';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.22);
        ctx.lineTo(w * 0.44, h * 0.34);
        ctx.lineTo(w * 0.44, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#cd8e5c';
        ctx.beginPath();
        ctx.moveTo(w * 0.41, h * 0.33);
        ctx.lineTo(w * 0.45, h * 0.34);
        ctx.lineTo(w * 0.45, h);
        ctx.lineTo(w * 0.41, h);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#173628';
        ctx.beginPath();
        ctx.arc(w * 0.14, h * 0.86, w * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2f6146';
        ctx.beginPath();
        ctx.arc(w * 0.2, h * 0.9, w * 0.13, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#b94837';
        ctx.fillRect(w * 0.53, h * 0.72, w * 0.16, h * 0.28);
      },
    },
    {
      name: 'Tokyo-Night-800T.jpg',
      presetId: '800t',
      draw: (ctx, w, h) => {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#070b18');
        bg.addColorStop(0.55, '#19132e');
        bg.addColorStop(1, '#08080c');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const g1 = ctx.createRadialGradient(w * 0.28, h * 0.36, 8, w * 0.28, h * 0.36, w * 0.48);
        g1.addColorStop(0, 'rgba(255,56,108,0.92)');
        g1.addColorStop(1, 'rgba(255,56,108,0)');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, w, h);

        const g2 = ctx.createRadialGradient(w * 0.74, h * 0.44, 8, w * 0.74, h * 0.44, w * 0.42);
        g2.addColorStop(0, 'rgba(0,224,214,0.82)');
        g2.addColorStop(1, 'rgba(0,224,214,0)');
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#0c0c13';
        ctx.fillRect(0, h * 0.18, w * 0.22, h * 0.82);
        ctx.fillRect(w * 0.78, h * 0.14, w * 0.22, h * 0.86);

        ctx.fillStyle = '#ff3d6e';
        ctx.fillRect(w * 0.16, h * 0.28, w * 0.11, h * 0.24);
        ctx.fillStyle = '#00ebd9';
        ctx.fillRect(w * 0.71, h * 0.38, w * 0.11, h * 0.18);
        ctx.fillStyle = '#fff5d6';
        ctx.fillRect(w * 0.46, h * 0.56, w * 0.08, h * 0.14);
      },
    },
    {
      name: 'Studio-Botanical.jpg',
      presetId: 'm5',
      draw: (ctx, w, h) => {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#ebe2d4');
        bg.addColorStop(1, '#c5b093');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#385c42';
        ctx.beginPath();
        ctx.ellipse(w * 0.3, h * 0.3, w * 0.25, h * 0.11, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#25422c';
        ctx.beginPath();
        ctx.ellipse(w * 0.64, h * 0.25, w * 0.23, h * 0.09, 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4e7556';
        ctx.beginPath();
        ctx.ellipse(w * 0.48, h * 0.38, w * 0.18, h * 0.08, 0.12, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.beginPath();
        ctx.ellipse(w * 0.53, h * 0.69, w * 0.24, h * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f9f6f0';
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.66, w * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5a3820';
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.66, w * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,235,205,0.45)';
        ctx.beginPath();
        ctx.arc(w * 0.46, h * 0.62, w * 0.05, 0, Math.PI * 2);
        ctx.fill();
      },
    },
  ];

  const items: PhotoItem[] = [];
  for (const sc of scenes) {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 1200;
    sc.draw(c.getContext('2d')!, 960, 1200);
    const blob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Не удалось создать демо-фото'))),
        'image/jpeg',
        0.94,
      ),
    );
    const thumbSource = drawBitmapToCanvas(c, 960, 1200, 280);
    const previewSource = drawBitmapToCanvas(c, 960, 1200, 960);
    c.width = 0;
    c.height = 0;
    items.push({
      id: `demo_${sc.name}_${Date.now()}`,
      name: sc.name,
      file: blob,
      width: 960,
      height: 1200,
      thumbSource,
      previewSource,
      presetId: sc.presetId,
      intensity: 100,
      customParams: null,
      transform: {
        ...DEFAULT_TRANSFORM,
        crop: { ...DEFAULT_TRANSFORM.crop },
        border: { ...DEFAULT_TRANSFORM.border },
        textLayers: [],
      },
      createdAt: Date.now(),
    });
  }
  return items;
}
