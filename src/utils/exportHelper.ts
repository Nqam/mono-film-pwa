import { zipSync } from 'fflate';
import type { AppSettings, ImportedLut, PhotoItem, Preset } from '../types/filter';
import { resolveEffectiveParams } from '../store/useAppStore';
import { webglRenderer } from '../engine/webglRenderer';

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

let cachedAvifSupport: boolean | null = null;
export async function supportsAvifExport(): Promise<boolean> {
  if (cachedAvifSupport !== null) return cachedAvifSupport;
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const blob = await new Promise<Blob | null>((res) =>
      c.toBlob((b) => res(b), 'image/avif', 0.8),
    );
    cachedAvifSupport = Boolean(blob && blob.type === 'image/avif');
  } catch {
    cachedAvifSupport = false;
  }
  return cachedAvifSupport;
}

function getExtension(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/avif') return 'avif';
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

async function writeFileToDirectory(
  dirHandle: FileSystemDirectoryHandle,
  file: File,
): Promise<boolean> {
  try {
    const fh = await dirHandle.getFileHandle(file.name, { create: true });
    const writable = await fh.createWritable();
    await writable.write(file);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function renderPhotoToFile(
  photo: PhotoItem,
  customPresets: Preset[],
  importedLuts: ImportedLut[],
  format: AppSettings['exportFormat'],
  quality: number,
  maxResolution: AppSettings['exportMaxResolution'] = 'original',
): Promise<{ file: File; width: number; height: number }> {
  const params = resolveEffectiveParams(photo, customPresets);
  const lut = params.lutId
    ? importedLuts.find((l) => l.id === params.lutId)
    : undefined;
  const { blob, width, height } = await webglRenderer.renderFullResExport(
    photo.file,
    params,
    photo.intensity,
    photo.transform,
    format,
    quality,
    lut,
    maxResolution,
  );
  const baseName = photo.name.replace(/\.[^.]+$/, '');
  const actualMime = blob.type || format;
  const ext = getExtension(actualMime);
  const file = new File([blob], `${baseName}_MONO.${ext}`, { type: actualMime });
  return { file, width, height };
}

export async function saveSinglePhoto(
  file: File,
  saveMode: AppSettings['exportSaveMode'] = 'auto',
  dirHandle?: FileSystemDirectoryHandle | null,
): Promise<{ method: 'folder' | 'shared' | 'downloaded'; label: string }> {
  if (dirHandle) {
    const ok = await writeFileToDirectory(dirHandle, file);
    if (ok) {
      return { method: 'folder', label: `Сохранено в папку «${dirHandle.name}»` };
    }
  }

  const shouldShare =
    saveMode === 'share' || (saveMode === 'auto' && isIOSDevice());

  if (
    shouldShare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return { method: 'shared', label: 'Открыто меню сохранения' };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { method: 'shared', label: 'Сохранение отменено' };
      }
    }
  }

  triggerDownloadBlob(file, file.name);
  return {
    method: 'downloaded',
    label: isIOSDevice()
      ? 'Сохранено в «Файлы» (Загрузки)'
      : 'Сохранено в Галерею (Загрузки)',
  };
}

export async function shareFilesExplicit(files: File[]): Promise<boolean> {
  if (
    files.length === 0 ||
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    !navigator.canShare({ files })
  ) {
    return false;
  }
  try {
    await navigator.share({ files, title: `MONO (${files.length})` });
    return true;
  } catch {
    return false;
  }
}

export async function saveBatchFiles(
  files: File[],
  mode: 'auto' | 'zip',
  saveMode: AppSettings['exportSaveMode'] = 'auto',
  dirHandle?: FileSystemDirectoryHandle | null,
): Promise<{ method: 'folder' | 'shared' | 'zipped' | 'downloaded'; label: string }> {
  if (files.length === 0) return { method: 'downloaded', label: '' };

  if (mode === 'auto' && dirHandle) {
    let savedCount = 0;
    for (const f of files) {
      if (await writeFileToDirectory(dirHandle, f)) savedCount++;
    }
    if (savedCount > 0) {
      return {
        method: 'folder',
        label: `Сохранено ${savedCount} фото в «${dirHandle.name}»`,
      };
    }
  }

  const shouldShare =
    mode === 'auto' && (saveMode === 'share' || (saveMode === 'auto' && isIOSDevice()));

  if (
    shouldShare &&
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
      return { method: 'shared', label: `Отправлено ${files.length} фото` };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { method: 'shared', label: 'Отменено' };
      }
    }
  }

  if (mode === 'auto') {
    for (let i = 0; i < files.length; i++) {
      triggerDownloadBlob(files[i], files[i].name);
      if (i < files.length - 1) {
        await new Promise((r) => setTimeout(r, 180));
      }
    }
    return {
      method: 'downloaded',
      label: isIOSDevice()
        ? `Сохранено ${files.length} фото в «Файлы»`
        : `Сохранено ${files.length} фото в Галерею (Загрузки)`,
    };
  }

  // ZIP mode: zero-compression store for instant battery-friendly archive
  const zipMap: Record<string, Uint8Array> = {};
  for (const f of files) {
    zipMap[f.name] = new Uint8Array(await f.arrayBuffer());
  }
  const zipped = zipSync(zipMap, { level: 0 });
  const zipBlob = new Blob([zipped], { type: 'application/zip' });
  triggerDownloadBlob(zipBlob, `MONO_Batch_${files.length}.zip`);
  return { method: 'zipped', label: `Скачан архив MONO_Batch_${files.length}.zip` };
}
