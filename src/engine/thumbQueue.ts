import { webglRenderer } from './webglRenderer';
import { thumbPreviewCache } from './imageLoader';
import type { ImportedLut, Preset } from '../types/filter';

interface ThumbJob {
  cacheKey: string;
  photoCacheKey: string;
  thumbSource: HTMLCanvasElement;
  preset: Preset;
  lut?: ImportedLut;
  onDone: (dataUrl: string) => void;
}

const queue: ThumbJob[] = [];
let rafId: number | null = null;
let sharedCanvas: HTMLCanvasElement | null = null;

function processBatch() {
  rafId = null;
  if (queue.length === 0) return;

  if (!sharedCanvas) {
    sharedCanvas = document.createElement('canvas');
  }

  // Render up to 3 thumbnails per animation frame to keep 60-120fps scrolling on iPhone
  const count = Math.min(3, queue.length);
  for (let i = 0; i < count; i++) {
    const job = queue.shift()!;
    const cached = thumbPreviewCache.get(job.cacheKey);
    if (cached) {
      job.onDone(cached);
      continue;
    }

    webglRenderer.renderTo2DCanvas(
      job.photoCacheKey,
      job.thumbSource,
      sharedCanvas,
      job.preset.params,
      100,
      job.lut,
    );
    const url = sharedCanvas.toDataURL('image/jpeg', 0.82);
    thumbPreviewCache.set(job.cacheKey, url);
    job.onDone(url);
  }

  if (queue.length > 0) {
    rafId = requestAnimationFrame(processBatch);
  }
}

export function enqueueThumbRender(job: ThumbJob): () => void {
  const cached = thumbPreviewCache.get(job.cacheKey);
  if (cached) {
    job.onDone(cached);
    return () => {};
  }

  queue.push(job);
  if (rafId === null) {
    rafId = requestAnimationFrame(processBatch);
  }

  return () => {
    const idx = queue.indexOf(job);
    if (idx !== -1) queue.splice(idx, 1);
  };
}
