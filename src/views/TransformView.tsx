import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FlipHorizontal,
  FlipVertical,
  Maximize2,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { useAppStore, resolveEffectiveParams } from '../store/useAppStore';
import { LiveCanvas } from '../components/LiveCanvas';
import { FullscreenPreviewModal } from '../components/FullscreenPreviewModal';
import { MonoSlider } from '../components/MonoSlider';
import { renderPhotoToFile, saveSinglePhoto } from '../utils/exportHelper';
import { computeBorderPhotoRect } from '../engine/transformCompositor';
import type {
  AspectRatioOption,
  TextFontFamily,
  TextLayer,
} from '../types/filter';

type SubTab = 'crop' | 'border' | 'text';

const RATIOS: Array<{ id: AspectRatioOption; label: string; ratio: number | null }> = [
  { id: 'free', label: 'Своб.', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
];

const FONTS: Array<{ id: TextFontFamily; label: string }> = [
  { id: 'system', label: 'SF Pro' },
  { id: 'sans', label: 'Helvetica' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
  { id: 'condensed', label: 'Condensed' },
  { id: 'script', label: 'Script' },
];

const TEXT_COLORS = ['#ffffff', '#000000', '#f59e0b', '#fb7185', '#38bdf8', '#d4d4d8'];

const BORDER_COLORS = [
  '#ffffff',
  '#f5f0e6',
  '#e5dfd5',
  '#d4d4d8',
  '#52525b',
  '#18181b',
  '#000000',
  '#1e293b',
  '#0f2922',
  '#3b1d26',
  '#7c2d12',
  '#b45309',
  '#d4a373',
  '#fecdd3',
  '#bae6fd',
  '#bbf7d0',
];

function getBaseCropDims(
  aspectRatio: AspectRatioOption,
  rotate90: 0 | 90 | 180 | 270,
  photoW: number,
  photoH: number,
): { baseW: number; baseH: number } {
  const ratioObj = RATIOS.find((r) => r.id === aspectRatio);
  const ratio = ratioObj?.ratio ?? null;
  if (!ratio) return { baseW: 1, baseH: 1 };
  const swap = rotate90 === 90 || rotate90 === 270;
  const imgW = swap ? photoH : photoW;
  const imgH = swap ? photoW : photoH;
  const imgRatio = imgW / Math.max(1, imgH);
  if (imgRatio > ratio) {
    return { baseW: ratio / imgRatio, baseH: 1 };
  }
  return { baseW: 1, baseH: imgRatio / ratio };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getTouchDistance(t1: Touch, t2: Touch): number {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CanvasBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function TransformView() {
  const photos = useAppStore((s) => s.photos);
  const activePhotoId = useAppStore((s) => s.activePhotoId);
  const customPresets = useAppStore((s) => s.customPresets);
  const importedLuts = useAppStore((s) => s.importedLuts);
  const settings = useAppStore((s) => s.settings);
  const saveDirectoryHandle = useAppStore((s) => s.saveDirectoryHandle);

  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const updateActiveTransform = useAppStore((s) => s.updateActiveTransform);
  const updateActiveLabParams = useAppStore((s) => s.updateActiveLabParams);

  const [subTab, setSubTab] = useState<SubTab>('crop');
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [isStraightening, setIsStraightening] = useState(false);
  const [isCropping, setIsCropping] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [canvasBox, setCanvasBox] = useState<CanvasBox | null>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const draggingLayerRef = useRef<string | null>(null);
  const pendingCropRef = useRef<CropRect | null>(null);
  const liveCropRef = useRef<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const rafIdRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const mouseCleanupRef = useRef<(() => void) | null>(null);
  const lastTapRef = useRef<{ at: number; x: number; y: number }>({ at: 0, x: 0, y: 0 });

  const activePhoto = photos.find((p) => p.id === activePhotoId) ?? photos[0] ?? null;

  // Keep synchronous crop ref in sync with store when not mid-RAF
  if (activePhoto && !pendingCropRef.current) {
    liveCropRef.current = activePhoto.transform.crop;
  }

  const cropStateRef = useRef({ activePhoto, updateActiveTransform });
  cropStateRef.current = { activePhoto, updateActiveTransform };

  // Cleanup timers and mouse listeners on unmount
  useEffect(() => {
    return () => {
      mouseCleanupRef.current?.();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const getInnerPhotoRect = (wrap: HTMLElement): DOMRect | null => {
    const photo = cropStateRef.current.activePhoto;
    const cv = wrap.querySelector('canvas');
    const r = cv ? cv.getBoundingClientRect() : wrap.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    if (!photo || !photo.transform.border.enabled || photo.transform.border.size <= 0) {
      return r;
    }
    const swap = photo.transform.rotate90 === 90 || photo.transform.rotate90 === 270;
    const rw = swap ? photo.height : photo.width;
    const rh = swap ? photo.width : photo.height;
    const c = liveCropRef.current;
    const inner = computeBorderPhotoRect(rw * c.w, rh * c.h, photo.transform.border);
    return new DOMRect(
      r.left + inner.left * r.width,
      r.top + inner.top * r.height,
      inner.width * r.width,
      inner.height * r.height,
    );
  };

  const flushPendingCrop = () => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    const next = pendingCropRef.current;
    if (next) {
      pendingCropRef.current = null;
      liveCropRef.current = next;
      cropStateRef.current.updateActiveTransform((prev) => ({
        ...prev,
        crop: next,
      }));
    }
  };

  const scheduleCropUpdate = (next: CropRect) => {
    pendingCropRef.current = next;
    liveCropRef.current = next;
    if (rafIdRef.current === null) {
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const c = pendingCropRef.current;
        if (c) {
          pendingCropRef.current = null;
          liveCropRef.current = c;
          cropStateRef.current.updateActiveTransform((prev) => ({
            ...prev,
            crop: c,
          }));
        }
      });
    }
  };

  const toggleCropZoomAt = (clientX: number, clientY: number) => {
    flushPendingCrop();
    const { activePhoto: photo, updateActiveTransform: updateTr } = cropStateRef.current;
    const wrap = previewWrapRef.current;
    if (!photo || !wrap) return;
    const rect = getInnerPhotoRect(wrap);
    if (!rect) return;
    const { baseW, baseH } = getBaseCropDims(
      photo.transform.aspectRatio,
      photo.transform.rotate90,
      photo.width,
      photo.height,
    );
    const curCrop = liveCropRef.current;
    const curZoom = baseW / Math.max(0.05, curCrop.w);
    if (curZoom > 1.2) {
      const next: CropRect = {
        x: (1 - baseW) / 2,
        y: (1 - baseH) / 2,
        w: baseW,
        h: baseH,
      };
      liveCropRef.current = next;
      updateTr((prev) => ({ ...prev, crop: next }));
      return;
    }
    const u = clamp((clientX - rect.left) / rect.width, 0, 1);
    const v = clamp((clientY - rect.top) / rect.height, 0, 1);
    const focusX = curCrop.x + u * curCrop.w;
    const focusY = curCrop.y + v * curCrop.h;
    const targetZoom = 2;
    const nw = baseW / targetZoom;
    const nh = baseH / targetZoom;
    const next: CropRect = {
      x: clamp(focusX - u * nw, 0, 1 - nw),
      y: clamp(focusY - v * nh, 0, 1 - nh),
      w: nw,
      h: nh,
    };
    liveCropRef.current = next;
    updateTr((prev) => ({ ...prev, crop: next }));
  };

  // Track rendered canvas bounds for crisp crop frame / grid overlays
  useEffect(() => {
    const wrap = previewWrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const wrapRect = wrap.getBoundingClientRect();
      const cv = wrap.querySelector('canvas');
      if (!cv) {
        setCanvasBox((prev) => (prev === null ? prev : null));
        return;
      }
      const cvRect = cv.getBoundingClientRect();
      if (cvRect.width <= 0 || cvRect.height <= 0) return;
      const next: CanvasBox = {
        left: cvRect.left - wrapRect.left,
        top: cvRect.top - wrapRect.top,
        width: cvRect.width,
        height: cvRect.height,
      };
      setCanvasBox((prev) =>
        prev &&
        Math.abs(prev.left - next.left) < 0.5 &&
        Math.abs(prev.top - next.top) < 0.5 &&
        Math.abs(prev.width - next.width) < 0.5 &&
        Math.abs(prev.height - next.height) < 0.5
          ? prev
          : next,
      );
    };
    measure();
    const raf = window.requestAnimationFrame(measure);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      ro.observe(wrap);
      const cv = wrap.querySelector('canvas');
      if (cv) ro.observe(cv);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [
    subTab,
    activePhoto?.id,
    activePhoto?.previewSource,
    activePhoto?.transform.aspectRatio,
    activePhoto?.transform.rotate90,
    activePhoto?.transform.border.enabled,
    activePhoto?.transform.border.size,
    activePhoto?.transform.border.mode,
  ]);

  // Direct touch pinch-to-zoom, 1-finger pan, double-tap, and mouse wheel zoom in Crop mode
  useEffect(() => {
    const wrap = previewWrapRef.current;
    if (!wrap || subTab !== 'crop') return;

    type Gesture =
      | {
          mode: 'pan';
          startX: number;
          startY: number;
          startCrop: CropRect;
          rect: DOMRect;
        }
      | {
          mode: 'pinch';
          startDist: number;
          startCrop: CropRect;
          rect: DOMRect;
          imgFocusX: number;
          imgFocusY: number;
        };

    let gesture: Gesture | null = null;
    let moved = false;

    const startPan = (t: Touch) => {
      const photo = cropStateRef.current.activePhoto;
      const rect = getInnerPhotoRect(wrap);
      if (!photo || !rect) return;
      gesture = {
        mode: 'pan',
        startX: t.clientX,
        startY: t.clientY,
        startCrop: { ...liveCropRef.current },
        rect,
      };
    };

    const startPinch = (t1: Touch, t2: Touch) => {
      flushPendingCrop();
      const photo = cropStateRef.current.activePhoto;
      const rect = getInnerPhotoRect(wrap);
      if (!photo || !rect) return;
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      const u = clamp((midX - rect.left) / rect.width, 0, 1);
      const v = clamp((midY - rect.top) / rect.height, 0, 1);
      const sc = liveCropRef.current;
      gesture = {
        mode: 'pinch',
        startDist: Math.max(10, getTouchDistance(t1, t2)),
        startCrop: { ...sc },
        rect,
        imgFocusX: sc.x + u * sc.w,
        imgFocusY: sc.y + v * sc.h,
      };
    };

    const onTouchStart = (e: TouchEvent) => {
      if ((e.target as HTMLElement | null)?.closest('button')) return;
      if (e.touches.length === 2) {
        e.preventDefault();
        lastTapRef.current = { at: 0, x: 0, y: 0 };
        moved = true;
        setIsCropping(true);
        startPinch(e.touches[0], e.touches[1]);
        return;
      }
      if (e.touches.length === 1) {
        moved = false;
        const t = e.touches[0];
        const now = Date.now();
        const last = lastTapRef.current;
        if (now - last.at < 280 && Math.hypot(t.clientX - last.x, t.clientY - last.y) < 24) {
          e.preventDefault();
          lastTapRef.current = { at: 0, x: 0, y: 0 };
          toggleCropZoomAt(t.clientX, t.clientY);
          gesture = null;
          return;
        }
        lastTapRef.current = { at: now, x: t.clientX, y: t.clientY };
        startPan(t);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!gesture) return;
      const photo = cropStateRef.current.activePhoto;
      if (!photo) return;
      if (gesture.mode === 'pinch' && e.touches.length >= 2) {
        e.preventDefault();
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const curDist = Math.max(10, getTouchDistance(t1, t2));
        const scaleFactor = curDist / gesture.startDist;
        const { baseW, baseH } = getBaseCropDims(
          photo.transform.aspectRatio,
          photo.transform.rotate90,
          photo.width,
          photo.height,
        );
        const startZoom = baseW / Math.max(0.05, gesture.startCrop.w);
        const nextZoom = clamp(startZoom * scaleFactor, 1, 4);
        const nw = baseW / nextZoom;
        const nh = baseH / nextZoom;
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const curU = clamp((midX - gesture.rect.left) / gesture.rect.width, 0, 1);
        const curV = clamp((midY - gesture.rect.top) / gesture.rect.height, 0, 1);
        scheduleCropUpdate({
          x: clamp(gesture.imgFocusX - curU * nw, 0, 1 - nw),
          y: clamp(gesture.imgFocusY - curV * nh, 0, 1 - nh),
          w: nw,
          h: nh,
        });
        return;
      }
      if (gesture.mode === 'pan' && e.touches.length === 1) {
        const t = e.touches[0];
        const dx = t.clientX - gesture.startX;
        const dy = t.clientY - gesture.startY;
        if (!moved && Math.hypot(dx, dy) > 4) {
          moved = true;
          lastTapRef.current = { at: 0, x: 0, y: 0 };
          setIsCropping(true);
        }
        if (moved) {
          e.preventDefault();
          const sc = gesture.startCrop;
          scheduleCropUpdate({
            x: clamp(sc.x - (dx / gesture.rect.width) * sc.w, 0, 1 - sc.w),
            y: clamp(sc.y - (dy / gesture.rect.height) * sc.h, 0, 1 - sc.h),
            w: sc.w,
            h: sc.h,
          });
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        if (!gesture) return;
        flushPendingCrop();
        startPan(e.touches[0]);
        return;
      }
      if (e.touches.length === 0) {
        flushPendingCrop();
        gesture = null;
        moved = false;
        setIsCropping(false);
      }
    };

    const onWheel = (e: WheelEvent) => {
      const photo = cropStateRef.current.activePhoto;
      const rect = getInnerPhotoRect(wrap);
      if (!photo || !rect) return;
      e.preventDefault();
      const { baseW, baseH } = getBaseCropDims(
        photo.transform.aspectRatio,
        photo.transform.rotate90,
        photo.width,
        photo.height,
      );
      const sc = liveCropRef.current;
      const normDelta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const curZoom = baseW / Math.max(0.05, sc.w);
      const nextZoom = clamp(curZoom * Math.exp(-normDelta * 0.002), 1, 4);
      const nw = baseW / nextZoom;
      const nh = baseH / nextZoom;
      const u = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      const v = clamp((e.clientY - rect.top) / rect.height, 0, 1);
      const focusX = sc.x + u * sc.w;
      const focusY = sc.y + v * sc.h;
      scheduleCropUpdate({
        x: clamp(focusX - u * nw, 0, 1 - nw),
        y: clamp(focusY - v * nh, 0, 1 - nh),
        w: nw,
        h: nh,
      });
    };

    wrap.addEventListener('touchstart', onTouchStart, { passive: false });
    wrap.addEventListener('touchmove', onTouchMove, { passive: false });
    wrap.addEventListener('touchend', onTouchEnd);
    wrap.addEventListener('touchcancel', onTouchEnd);
    wrap.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      wrap.removeEventListener('touchstart', onTouchStart);
      wrap.removeEventListener('touchmove', onTouchMove);
      wrap.removeEventListener('touchend', onTouchEnd);
      wrap.removeEventListener('touchcancel', onTouchEnd);
      wrap.removeEventListener('wheel', onWheel);
      flushPendingCrop();
      setIsCropping(false);
    };
  }, [subTab]);

  if (!activePhoto) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <p className="text-xs mono-muted">Выберите фото в Студии для кадрирования и добавления текста.</p>
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className="px-4 py-2 rounded-xl mono-inv text-xs font-semibold"
        >
          В Студию
        </button>
      </div>
    );
  }

  const params = resolveEffectiveParams(activePhoto, customPresets);
  const activeLut = params.lutId
    ? importedLuts.find((l) => l.id === params.lutId)
    : undefined;
  const tr = activePhoto.transform;

  const activeLayer =
    tr.textLayers.find((l) => l.id === activeLayerId) ?? tr.textLayers[0] ?? null;

  const { baseW, baseH } = getBaseCropDims(
    tr.aspectRatio,
    tr.rotate90,
    activePhoto.width,
    activePhoto.height,
  );
  const cropZoom = clamp(baseW / Math.max(0.05, tr.crop.w), 1, 4);
  const isFrameModified =
    tr.rotate90 !== 0 ||
    tr.straighten !== 0 ||
    tr.flipH ||
    tr.flipV ||
    tr.aspectRatio !== 'free' ||
    tr.crop.w < 0.999 ||
    tr.crop.h < 0.999 ||
    tr.crop.x > 0.001 ||
    tr.crop.y > 0.001;

  const applyAspectRatio = (opt: AspectRatioOption, _ratio: number | null) => {
    const { baseW: cw, baseH: ch } = getBaseCropDims(
      opt,
      tr.rotate90,
      activePhoto.width,
      activePhoto.height,
    );
    updateActiveTransform((prev) => ({
      ...prev,
      aspectRatio: opt,
      crop: { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch },
    }));
  };

  const resetCropOnly = () => {
    updateActiveTransform((prev) => ({
      ...prev,
      crop: { x: (1 - baseW) / 2, y: (1 - baseH) / 2, w: baseW, h: baseH },
    }));
  };

  const handleCropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (subTab !== 'crop' || e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    const wrap = previewWrapRef.current;
    if (!wrap) return;
    const rect = getInnerPhotoRect(wrap);
    if (!rect) return;
    e.preventDefault();
    mouseCleanupRef.current?.();
    const startX = e.clientX;
    const startY = e.clientY;
    const startCrop: CropRect = { ...liveCropRef.current };
    let dragging = false;

    const onMove = (mv: MouseEvent) => {
      const dx = mv.clientX - startX;
      const dy = mv.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 3) {
        dragging = true;
        setIsCropping(true);
      }
      if (!dragging) return;
      scheduleCropUpdate({
        x: clamp(startCrop.x - (dx / rect.width) * startCrop.w, 0, 1 - startCrop.w),
        y: clamp(startCrop.y - (dy / rect.height) * startCrop.h, 0, 1 - startCrop.h),
        w: startCrop.w,
        h: startCrop.h,
      });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      mouseCleanupRef.current = null;
      flushPendingCrop();
      setIsCropping(false);
    };

    mouseCleanupRef.current = onUp;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const addTextLayer = () => {
    const newLayer: TextLayer = {
      id: `txt_${Date.now()}`,
      text: 'MONO // 2026',
      x: 0.5,
      y: 0.84,
      fontSize: 22,
      letterSpacing: 4,
      fontFamily: 'mono',
      color: '#ffffff',
      opacity: 0.92,
      bgPill: true,
      align: 'center',
    };
    updateActiveTransform((prev) => ({
      ...prev,
      textLayers: [...prev.textLayers, newLayer],
    }));
    setActiveLayerId(newLayer.id);
    setSubTab('text');
  };

  const updateLayer = (id: string, patch: Partial<TextLayer>) => {
    updateActiveTransform((prev) => ({
      ...prev,
      textLayers: prev.textLayers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const getCanvasRect = (): DOMRect | null => {
    const cv = previewWrapRef.current?.querySelector('canvas');
    return cv ? cv.getBoundingClientRect() : previewWrapRef.current?.getBoundingClientRect() ?? null;
  };

  const handleDragText = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingLayerRef.current) return;
    const rect = getCanvasRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
    updateLayer(draggingLayerRef.current, { x, y });
  };

  const showToast = (msg: string, ms = 2600) => {
    setSaveToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setSaveToast(null);
    }, ms);
  };

  const handleExport = async () => {
    setSaving(true);
    try {
      const { file, width, height } = await renderPhotoToFile(
        activePhoto,
        customPresets,
        importedLuts,
        settings.exportFormat,
        settings.exportQuality,
        settings.exportMaxResolution,
      );
      const res = await saveSinglePhoto(file, settings.exportSaveMode, saveDirectoryHandle);
      const mp = ((width * height) / 1_000_000).toFixed(1);
      showToast(`${res.label} · ${mp} Мп`);
    } catch {
      showToast('Не удалось сохранить. Попробуйте 4K/2K в настройках', 3400);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="mono-appbar">
        <button
          type="button"
          onClick={() => setActiveTab('filters')}
          className="text-xs mono-muted"
        >
          ← Фильтры
        </button>
        <span className="text-xs font-semibold uppercase tracking-wider">Формат и Текст</span>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleExport()}
          className="px-2.5 py-1.5 rounded-lg mono-inv text-[11px] font-semibold flex items-center gap-1"
        >
          <Download className="w-3 h-3" />
          {saving ? '…' : 'Экспорт'}
        </button>
      </header>

      {/* Preview Area with Direct Touch Crop / Drag Support for Text */}
      <div
        ref={previewWrapRef}
        className={`relative flex items-center justify-center touch-none ${
          subTab === 'crop'
            ? 'flex-1 min-h-[160px] px-3 py-2 cursor-grab active:cursor-grabbing'
            : 'shrink-0 h-[36%] min-h-[150px] max-h-[300px] px-4 py-2'
        }`}
        onMouseDown={handleCropMouseDown}
        onDoubleClick={(e) => {
          if (subTab !== 'crop') return;
          if ((e.target as HTMLElement | null)?.closest('button')) return;
          toggleCropZoomAt(e.clientX, e.clientY);
        }}
        onPointerMove={handleDragText}
        onPointerUp={() => {
          draggingLayerRef.current = null;
        }}
        onPointerCancel={() => {
          draggingLayerRef.current = null;
        }}
      >
        <LiveCanvas
          photoId={activePhoto.id}
          source={activePhoto.previewSource}
          params={params}
          intensity={activePhoto.intensity}
          transform={tr}
          lut={activeLut}
          enableBeforeAfter={subTab === 'border'}
        />

        {/* Fullscreen Button (top-right) */}
        <button
          type="button"
          onClick={() => setFullscreenOpen(true)}
          title="На весь экран"
          aria-label="Открыть фото на весь экран"
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/70 backdrop-blur border border-white/20 flex items-center justify-center text-white"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        {/* Crisp Crop Frame & Corner Brackets in Crop Mode */}
        {subTab === 'crop' && canvasBox && (() => {
          const showHorizonGrid = isStraightening || tr.straighten !== 0 || showGrid;
          const swap = tr.rotate90 === 90 || tr.rotate90 === 270;
          const inner = computeBorderPhotoRect(
            (swap ? activePhoto.height : activePhoto.width) * tr.crop.w,
            (swap ? activePhoto.width : activePhoto.height) * tr.crop.h,
            tr.border,
          );
          const photoLeft = canvasBox.left + inner.left * canvasBox.width;
          const photoTop = canvasBox.top + inner.top * canvasBox.height;
          const photoWidth = inner.width * canvasBox.width;
          const photoHeight = inner.height * canvasBox.height;
          return (
            <div
              style={{
                left: `${photoLeft}px`,
                top: `${photoTop}px`,
                width: `${photoWidth}px`,
                height: `${photoHeight}px`,
              }}
              className="absolute pointer-events-none border border-white/40"
            >
              {/* Corner brackets */}
              <div className="absolute -top-[1px] -left-[1px] w-4 h-4 border-t-2 border-l-2 border-white" />
              <div className="absolute -top-[1px] -right-[1px] w-4 h-4 border-t-2 border-r-2 border-white" />
              <div className="absolute -bottom-[1px] -left-[1px] w-4 h-4 border-b-2 border-l-2 border-white" />
              <div className="absolute -bottom-[1px] -right-[1px] w-4 h-4 border-b-2 border-r-2 border-white" />

              {/* Rule-of-Thirds grid while actively panning/pinching */}
              {isCropping && !showHorizonGrid && (
                <>
                  <div className="absolute inset-x-0 top-1/3 h-[1px] bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.75)]" />
                  <div className="absolute inset-x-0 top-2/3 h-[1px] bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.75)]" />
                  <div className="absolute inset-y-0 left-1/3 w-[1px] bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.75)]" />
                  <div className="absolute inset-y-0 left-2/3 w-[1px] bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.75)]" />
                </>
              )}
            </div>
          );
        })()}

        {/* Floating Crop Zoom Pill / Gesture Hint */}
        {subTab === 'crop' && (
          <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
            {cropZoom > 1.01 ? (
              <div className="px-2.5 py-1 rounded-full bg-black/75 backdrop-blur border border-white/20 text-white text-[10px] font-mono flex items-center gap-2">
                <span>{cropZoom.toFixed(1)}×</span>
                <button
                  type="button"
                  onClick={resetCropOnly}
                  className="text-amber-300 underline font-sans font-medium"
                >
                  Сброс
                </button>
              </div>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur border border-white/15 text-white/85 text-[10px] pointer-events-none">
                Щипок — масштаб · Палец — сдвиг
              </span>
            )}
          </div>
        )}

        {/* Horizontal & Vertical Horizon Alignment Grid */}
        {subTab === 'crop' && (isStraightening || tr.straighten !== 0 || showGrid) && (() => {
          const swap = tr.rotate90 === 90 || tr.rotate90 === 270;
          const inner = computeBorderPhotoRect(
            (swap ? activePhoto.height : activePhoto.width) * tr.crop.w,
            (swap ? activePhoto.width : activePhoto.height) * tr.crop.h,
            tr.border,
          );
          const styleObj: React.CSSProperties = canvasBox
            ? {
                left: `${canvasBox.left + inner.left * canvasBox.width}px`,
                top: `${canvasBox.top + inner.top * canvasBox.height}px`,
                width: `${inner.width * canvasBox.width}px`,
                height: `${inner.height * canvasBox.height}px`,
              }
            : { inset: '8px 16px' };
          const level = tr.straighten === 0;
          return (
            <div style={styleObj} className="absolute pointer-events-none overflow-hidden">
              {/* 6x6 architectural grid */}
              {[16.66, 33.33, 66.66, 83.33].map((pct) => (
                <div key={`h-${pct}`}>
                  <div
                    style={{ top: `${pct}%` }}
                    className="absolute inset-x-0 h-[1px] bg-white/30 shadow-[0_0_1px_rgba(0,0,0,0.7)]"
                  />
                  <div
                    style={{ left: `${pct}%` }}
                    className="absolute inset-y-0 w-[1px] bg-white/30 shadow-[0_0_1px_rgba(0,0,0,0.7)]"
                  />
                </div>
              ))}
              {/* Center Horizon & Vertical Plumb */}
              <div
                className={`absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1.5px] shadow-[0_0_2px_rgba(0,0,0,0.85)] ${
                  level ? 'bg-emerald-400' : 'bg-amber-300'
                }`}
              />
              <div
                className={`absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1.5px] shadow-[0_0_2px_rgba(0,0,0,0.85)] ${
                  level ? 'bg-emerald-400' : 'bg-amber-300'
                }`}
              />
              {isStraightening && (
                <span className="absolute top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-mono border border-white/20">
                  {tr.straighten > 0 ? `+${tr.straighten}°` : `${tr.straighten}°`}
                </span>
              )}
            </div>
          );
        })()}

        {subTab === 'text' && activeLayer && canvasBox && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              draggingLayerRef.current = activeLayer.id;
              previewWrapRef.current?.setPointerCapture(e.pointerId);
            }}
            style={{
              left: `${canvasBox.left + activeLayer.x * canvasBox.width}px`,
              top: `${canvasBox.top + activeLayer.y * canvasBox.height}px`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 border-amber-400 bg-black/60 text-xs text-amber-300 flex items-center justify-center cursor-move"
            title="Перетащите текст"
            aria-label="Перетащить текст"
          >
            ✥
          </button>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="px-3 py-1.5 border-y mono-border flex items-center justify-around shrink-0">
        {(
          [
            { id: 'crop', label: 'Кадр и Инверсия' },
            { id: 'border', label: 'Рамка' },
            { id: 'text', label: `Текст (${tr.textLayers.length})` },
          ] as Array<{ id: SubTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1 rounded-full text-[11px] transition ${
              subTab === t.id ? 'mono-inv font-semibold' : 'mono-muted'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Controls */}
      <div
        className={
          subTab === 'crop'
            ? 'shrink-0 max-h-[42%] overflow-y-auto no-scrollbar px-4 py-2.5 pb-4 space-y-2.5'
            : 'flex-1 overflow-y-auto no-scrollbar px-5 py-3 pb-6 space-y-3'
        }
      >
        {subTab === 'crop' && (
          <>
            <div className="flex items-center justify-between gap-1 overflow-x-auto no-scrollbar">
              {RATIOS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => applyAspectRatio(r.id, r.ratio)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border shrink-0 ${
                    tr.aspectRatio === r.id
                      ? 'mono-inv font-semibold border-transparent'
                      : 'mono-border mono-muted'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-2 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  updateActiveTransform((prev) => {
                    const nextRot = ((prev.rotate90 + 90) % 360) as 0 | 90 | 180 | 270;
                    if (prev.aspectRatio !== 'free') {
                      const { baseW: cw, baseH: ch } = getBaseCropDims(
                        prev.aspectRatio,
                        nextRot,
                        activePhoto.width,
                        activePhoto.height,
                      );
                      return {
                        ...prev,
                        rotate90: nextRot,
                        crop: { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch },
                      };
                    }
                    return { ...prev, rotate90: nextRot };
                  })
                }
                className="py-1.5 rounded-lg border mono-border mono-surface flex flex-col items-center gap-0.5"
              >
                <RotateCw className="w-4 h-4" />
                <span>90°</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateActiveTransform((prev) => ({ ...prev, flipH: !prev.flipH }))
                }
                className={`py-1.5 rounded-lg border mono-surface flex flex-col items-center gap-0.5 ${
                  tr.flipH ? 'border-amber-400 text-amber-400' : 'mono-border'
                }`}
              >
                <FlipHorizontal className="w-4 h-4" />
                <span>Зеркало H</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateActiveTransform((prev) => ({ ...prev, flipV: !prev.flipV }))
                }
                className={`py-1.5 rounded-lg border mono-surface flex flex-col items-center gap-0.5 ${
                  tr.flipV ? 'border-amber-400 text-amber-400' : 'mono-border'
                }`}
              >
                <FlipVertical className="w-4 h-4" />
                <span>Зеркало V</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateActiveLabParams((prev) => ({ ...prev, invert: !prev.invert }))
                }
                className={`py-1.5 rounded-lg border mono-surface flex flex-col items-center gap-0.5 ${
                  params.invert ? 'border-rose-400 text-rose-400' : 'mono-border'
                }`}
              >
                <span className="text-sm leading-none">◐</span>
                <span>Инверсия</span>
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] items-center">
                <div className="flex items-center gap-2">
                  <span>Выравнивание горизонта</span>
                  <button
                    type="button"
                    onClick={() => setShowGrid(!showGrid)}
                    className={`px-1.5 py-0.5 rounded text-[10px] border ${
                      showGrid ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
                    }`}
                  >
                    Сетка
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono mono-muted">{tr.straighten}°</span>
                  {isFrameModified && (
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveTransform((prev) => ({
                          ...prev,
                          rotate90: 0,
                          straighten: 0,
                          flipH: false,
                          flipV: false,
                          aspectRatio: 'free',
                          crop: { x: 0, y: 0, w: 1, h: 1 },
                        }))
                      }
                      className="text-[10px] mono-muted underline"
                    >
                      Сброс кадра
                    </button>
                  )}
                </div>
              </div>
              <MonoSlider
                min={-45}
                max={45}
                value={tr.straighten}
                defaultValue={0}
                onChange={(v) =>
                  updateActiveTransform((prev) => ({ ...prev, straighten: v }))
                }
                onReset={() =>
                  updateActiveTransform((prev) => ({ ...prev, straighten: 0 }))
                }
                onDragStateChange={setIsStraightening}
                ariaLabel="Выравнивание горизонта"
              />
            </div>
          </>
        )}

        {subTab === 'border' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs">Плёночная рамка / Паспарту</span>
              <button
                type="button"
                onClick={() =>
                  updateActiveTransform((prev) => ({
                    ...prev,
                    border: { ...prev.border, enabled: !prev.border.enabled },
                  }))
                }
                className={`px-3 py-1 rounded-full text-[11px] border ${
                  tr.border.enabled ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
                }`}
              >
                {tr.border.enabled ? 'Вкл' : 'Выкл'}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span>Толщина поля</span>
                <span className="font-mono mono-muted">{tr.border.size}%</span>
              </div>
              <MonoSlider
                min={1}
                max={24}
                value={tr.border.size}
                defaultValue={6}
                onChange={(v) =>
                  updateActiveTransform((prev) => ({
                    ...prev,
                    border: { ...prev.border, enabled: true, size: v },
                  }))
                }
                onReset={() =>
                  updateActiveTransform((prev) => ({
                    ...prev,
                    border: { ...prev.border, size: 6 },
                  }))
                }
                ariaLabel="Толщина рамки"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[11px] mono-muted">Режим</span>
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'frame', label: 'Рамка' },
                    { id: 'fit-4:5', label: 'Вписать 4:5' },
                    { id: 'fit-1:1', label: 'Вписать 1:1' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      updateActiveTransform((prev) => ({
                        ...prev,
                        border: { ...prev.border, enabled: true, mode: m.id },
                      }))
                    }
                    className={`px-2 py-1 rounded text-[10px] border ${
                      tr.border.mode === m.id ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="mono-muted">Цвет рамки</span>
                <span className="font-mono text-[10px] mono-muted uppercase">{tr.border.color}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {BORDER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Цвет рамки ${c}`}
                    onClick={() =>
                      updateActiveTransform((prev) => ({
                        ...prev,
                        border: { ...prev.border, enabled: true, color: c },
                      }))
                    }
                    className={`w-6 h-6 rounded-full border ${
                      tr.border.color.toLowerCase() === c
                        ? 'ring-2 ring-amber-400 border-transparent'
                        : 'mono-border'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <label
                  title="Выбрать любой цвет"
                  className="relative w-6 h-6 rounded-full border mono-border cursor-pointer flex items-center justify-center overflow-hidden"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)',
                  }}
                >
                  <span className="w-3 h-3 rounded-full bg-black/70 text-white text-[9px] leading-none flex items-center justify-center font-bold">
                    +
                  </span>
                  <input
                    type="color"
                    aria-label="Свой цвет рамки"
                    value={tr.border.color}
                    onChange={(e) =>
                      updateActiveTransform((prev) => ({
                        ...prev,
                        border: { ...prev.border, enabled: true, color: e.target.value },
                      }))
                    }
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {subTab === 'text' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {tr.textLayers.map((l, idx) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setActiveLayerId(l.id)}
                    className={`px-2.5 py-1 rounded-full text-[10px] border ${
                      activeLayer?.id === l.id ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
                    }`}
                  >
                    Слой {idx + 1}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={addTextLayer}
                className="px-2.5 py-1 rounded-lg mono-inv text-[11px] font-semibold flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3 h-3" />
                Текст
              </button>
            </div>

            {activeLayer ? (
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={activeLayer.text}
                    onChange={(e) => updateLayer(activeLayer.id, { text: e.target.value })}
                    placeholder="Введите текст..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border mono-border mono-surface text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      updateActiveTransform((prev) => ({
                        ...prev,
                        textLayers: prev.textLayers.filter((x) => x.id !== activeLayer.id),
                      }));
                      setActiveLayerId(null);
                    }}
                    className="p-2 rounded-lg border border-rose-500/40 text-rose-400"
                    title="Удалить слой"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {FONTS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => updateLayer(activeLayer.id, { fontFamily: f.id })}
                      className={`px-2 py-1 rounded border text-[10px] whitespace-nowrap ${
                        activeLayer.fontFamily === f.id
                          ? 'mono-inv font-semibold border-transparent'
                          : 'mono-border mono-muted'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px] mono-muted">
                      <span>Размер</span>
                      <span>{activeLayer.fontSize}</span>
                    </div>
                    <MonoSlider
                      min={10}
                      max={72}
                      value={activeLayer.fontSize}
                      defaultValue={22}
                      onChange={(v) => updateLayer(activeLayer.id, { fontSize: v })}
                      onReset={() => updateLayer(activeLayer.id, { fontSize: 22 })}
                      ariaLabel="Размер текста"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px] mono-muted">
                      <span>Прозрачность</span>
                      <span>{Math.round(activeLayer.opacity * 100)}%</span>
                    </div>
                    <MonoSlider
                      min={15}
                      max={100}
                      value={Math.round(activeLayer.opacity * 100)}
                      defaultValue={92}
                      onChange={(v) => updateLayer(activeLayer.id, { opacity: v / 100 })}
                      onReset={() => updateLayer(activeLayer.id, { opacity: 0.92 })}
                      ariaLabel="Прозрачность текста"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px] mono-muted">
                      <span>Интервал букв</span>
                      <span>{activeLayer.letterSpacing}</span>
                    </div>
                    <MonoSlider
                      min={-2}
                      max={16}
                      value={activeLayer.letterSpacing}
                      defaultValue={4}
                      onChange={(v) => updateLayer(activeLayer.id, { letterSpacing: v })}
                      onReset={() => updateLayer(activeLayer.id, { letterSpacing: 4 })}
                      ariaLabel="Интервал букв"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] mono-muted">Выравнивание</span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'left', label: 'L' },
                          { id: 'center', label: 'C' },
                          { id: 'right', label: 'R' },
                        ] as const
                      ).map((al) => (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => updateLayer(activeLayer.id, { align: al.id })}
                          className={`px-2 py-1 rounded text-[10px] font-mono border ${
                            activeLayer.align === al.id
                              ? 'mono-inv font-semibold border-transparent'
                              : 'mono-border mono-muted'
                          }`}
                        >
                          {al.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateLayer(activeLayer.id, { color: c })}
                        className={`w-5 h-5 rounded-full border ${
                          activeLayer.color === c ? 'ring-2 ring-amber-400 border-transparent' : 'mono-border'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => updateLayer(activeLayer.id, { bgPill: !activeLayer.bgPill })}
                    className={`px-2.5 py-1 rounded text-[10px] border ${
                      activeLayer.bgPill ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
                    }`}
                  >
                    Подложка
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs mono-muted text-center py-3">
                Нажмите «+ Текст», чтобы добавить подпись, дату или заголовок на фото.
              </p>
            )}
          </div>
        )}
      </div>
      <FullscreenPreviewModal
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        photoId={activePhoto.id}
        source={activePhoto.previewSource}
        params={params}
        intensity={activePhoto.intensity}
        transform={tr}
        lut={activeLut}
        label="Формат и Текст"
      />
      {saveToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-black/85 text-white text-[11px] border border-white/15 shadow-lg whitespace-nowrap pointer-events-none">
          {saveToast}
        </div>
      )}
    </div>
  );
}
