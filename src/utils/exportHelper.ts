import { Zip, ZipPassThrough } from 'fflate';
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

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

function getDownloadLabel(count?: number): string {
  if (isIOSDevice()) {
    return count ? `Сохранено ${count} фото в «Файлы»` : 'Сохранено в «Файлы» (Загрузки)';
  }
  if (isAndroidDevice()) {
    return count
      ? `Сохранено ${count} фото в Галерею (Загрузки)`
      : 'Сохранено в Галерею (Загрузки)';
  }
  return count ? `Скачано ${count} фото` : 'Скачано в Загрузки';
}

function safeCanShare(files: File[]): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files })
    );
  } catch {
    return false;
  }
}

export function uniqueFileName(baseName: string, ext: string, used: Set<string>): string {
  const sanitized = (baseName.replace(/[\\/:*?"<>|]/g, '_').trim() || 'photo');
  let candidate = `${sanitized}_MONO.${ext}`;
  let idx = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${sanitized}_MONO_${idx}.${ext}`;
    idx++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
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
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function writeFileToDirectory(
  dirHandle: FileSystemDirectoryHandle,
  file: File,
): Promise<boolean> {
  let writable: FileSystemWritableFileStream | null = null;
  try {
    const anyHandle = dirHandle as FileSystemDirectoryHandle & {
      queryPermission?: (desc: { mode: 'readwrite' }) => Promise<PermissionState>;
      requestPermission?: (desc: { mode: 'readwrite' }) => Promise<PermissionState>;
    };
    if (typeof anyHandle.queryPermission === 'function') {
      let state = await anyHandle.queryPermission({ mode: 'readwrite' });
      if (state !== 'granted' && typeof anyHandle.requestPermission === 'function') {
        state = await anyHandle.requestPermission({ mode: 'readwrite' });
      }
      if (state !== 'granted') return false;
    }
    const fh = await dirHandle.getFileHandle(file.name, { create: true });
    writable = await fh.createWritable();
    await writable.write(file);
    await writable.close();
    writable = null;
    return true;
  } catch {
    if (writable) {
      await writable.abort().catch(() => {});
    }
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
  const baseName = photo.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'photo';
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

  if (shouldShare && safeCanShare([file])) {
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
    label: getDownloadLabel(),
  };
}

export async function shareFilesExplicit(
  files: File[],
): Promise<{ shared: boolean; cancelled: boolean }> {
  if (files.length === 0 || !safeCanShare(files)) {
    return { shared: false, cancelled: false };
  }
  try {
    await navigator.share({ files, title: `MONO (${files.length})` });
    return { shared: true, cancelled: false };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return { shared: false, cancelled: true };
    }
    return { shared: false, cancelled: false };
  }
}

export async function saveBatchFiles(
  files: File[],
  mode: 'auto' | 'zip',
  saveMode: AppSettings['exportSaveMode'] = 'auto',
  dirHandle?: FileSystemDirectoryHandle | null,
): Promise<{ method: 'folder' | 'shared' | 'zipped' | 'downloaded'; label: string }> {
  if (files.length === 0) return { method: 'downloaded', label: '' };

  // Deduplicate filenames so identical names (e.g. image.jpg, IMG_0001.HEIC + .JPG) never overwrite
  const used = new Set<string>();
  const dedupedFiles = files.map((f) => {
    const ext = getExtension(f.type) || f.name.split('.').pop() || 'jpg';
    const rawBase = f.name.replace(/\.[^.]+$/, '').replace(/_MONO$/i, '');
    const safeName = uniqueFileName(rawBase, ext, used);
    return safeName === f.name ? f : new File([f], safeName, { type: f.type });
  });

  if (mode === 'auto' && dirHandle) {
    let savedCount = 0;
    for (const f of dedupedFiles) {
      if (await writeFileToDirectory(dirHandle, f)) savedCount++;
    }
    if (savedCount === dedupedFiles.length) {
      return {
        method: 'folder',
        label: `Сохранено ${savedCount} фото в «${dirHandle.name}»`,
      };
    }
    if (savedCount > 0) {
      return {
        method: 'folder',
        label: `Сохранено ${savedCount} из ${dedupedFiles.length} фото в «${dirHandle.name}»`,
      };
    }
  }

  const shouldShare =
    mode === 'auto' && (saveMode === 'share' || (saveMode === 'auto' && isIOSDevice()));

  if (shouldShare && safeCanShare(dedupedFiles)) {
    try {
      await navigator.share({
        files: dedupedFiles,
        title: `MONO (${dedupedFiles.length} фото)`,
      });
      return { method: 'shared', label: `Отправлено ${dedupedFiles.length} фото` };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { method: 'shared', label: 'Отменено' };
      }
    }
  }

  if (mode === 'auto') {
    for (let i = 0; i < dedupedFiles.length; i++) {
      triggerDownloadBlob(dedupedFiles[i], dedupedFiles[i].name);
      if (i < dedupedFiles.length - 1) {
        await new Promise((r) => setTimeout(r, 180));
      }
    }
    return {
      method: 'downloaded',
      label: getDownloadLabel(dedupedFiles.length),
    };
  }

  // Streaming ZIP mode (store, level 0): appends one file at a time to avoid 3x peak RAM spikes
  const chunks: Uint8Array[] = [];
  let zipErr: unknown = null;
  const zip = new Zip((err, data) => {
    if (err) {
      zipErr = err;
      return;
    }
    if (data && data.length > 0) {
      chunks.push(data);
    }
  });
  for (const f of dedupedFiles) {
    const entry = new ZipPassThrough(f.name);
    zip.add(entry);
    const bytes = new Uint8Array(await f.arrayBuffer());
    entry.push(bytes, true);
    if (zipErr) throw zipErr;
  }
  zip.end();
  if (zipErr) throw zipErr;

  const zipBlob = new Blob(chunks as BlobPart[], { type: 'application/zip' });
  triggerDownloadBlob(zipBlob, `MONO_Batch_${dedupedFiles.length}.zip`);
  return { method: 'zipped', label: `Скачан архив MONO_Batch_${dedupedFiles.length}.zip` };
}
