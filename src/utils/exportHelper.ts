import { zipSync } from 'fflate';
import type { AppSettings, ImportedLut, PhotoItem, Preset } from '../types/filter';
import { resolveEffectiveParams } from '../store/useAppStore';
import { webglRenderer } from '../engine/webglRenderer';

function getExtension(format: AppSettings['exportFormat']): string {
  if (format === 'image/png') return 'png';
  if (format === 'image/webp') return 'webp';
  return 'jpg';
}

export function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function renderPhotoToFile(
  photo: PhotoItem,
  customPresets: Preset[],
  importedLuts: ImportedLut[],
  format: AppSettings['exportFormat'],
  quality: number,
): Promise<File> {
  const params = resolveEffectiveParams(photo, customPresets);
  const lut = params.lutId
    ? importedLuts.find((l) => l.id === params.lutId)
    : undefined;
  const blob = await webglRenderer.renderFullResExport(
    photo.file,
    params,
    photo.intensity,
    photo.transform,
    format,
    quality,
    lut,
  );
  const baseName = photo.name.replace(/\.[^.]+$/, '');
  const ext = getExtension(format);
  return new File([blob], `${baseName}_MONO.${ext}`, { type: format });
}

export async function saveSinglePhoto(file: File): Promise<'shared' | 'downloaded'> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return 'shared';
    }
  }
  triggerDownloadBlob(file, file.name);
  return 'downloaded';
}

export async function saveBatchFiles(
  files: File[],
  mode: 'auto' | 'zip',
): Promise<'shared' | 'zipped' | 'downloaded'> {
  if (files.length === 0) return 'downloaded';

  if (
    mode === 'auto' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files })
  ) {
    try {
      await navigator.share({
        files,
        title: `MONO (${files.length} фото)`,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return 'shared';
    }
  }

  // Fallback or explicit ZIP mode: use fflate with level 0 (store) for instant battery-friendly archive
  if (files.length === 1 && mode === 'auto') {
    triggerDownloadBlob(files[0], files[0].name);
    return 'downloaded';
  }

  const zipMap: Record<string, Uint8Array> = {};
  for (const f of files) {
    zipMap[f.name] = new Uint8Array(await f.arrayBuffer());
  }
  const zipped = zipSync(zipMap, { level: 0 });
  const zipBlob = new Blob([zipped], { type: 'application/zip' });
  triggerDownloadBlob(zipBlob, `MONO_Batch_${files.length}.zip`);
  return 'zipped';
}
