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
  // LIFO pop prioritizes the most recently visible tiles after fast scrolling.
  const count = Math.min(3, queue.length);
  try {
    for (let i = 0; i < count; i++) {
      const job = queue.pop();
      if (!job) break;
      const cached = thumbPreviewCache.get(job.cacheKey);
      if (cached) {
        job.onDone(cached);
        continue;
      }

      try {
        if (job.thumbSource.width <= 1 || job.thumbSource.height <= 1) continue;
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
      } catch {
        // Skip failing tile without stalling the remaining queue
      }
    }
  } finally {
    if (queue.length > 0 && rafId === null) {
      rafId = requestAnimationFrame(processBatch);
    }
  }
}

export function cancelThumbJobs(photoIds?: string[]): void {
  if (!photoIds || photoIds.length === 0) {
    queue.length = 0;
    return;
  }
  for (let i = queue.length - 1; i >= 0; i--) {
    const job = queue[i];
    if (
      photoIds.some(
        (id) => job.cacheKey.startsWith(`${id}:`) || job.photoCacheKey.startsWith(`${id}_`),
      )
    ) {
      queue.splice(i, 1);
    }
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
