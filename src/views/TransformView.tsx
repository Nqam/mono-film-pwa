import { useRef, useState } from 'react';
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
  const [showGrid, setShowGrid] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const draggingLayerRef = useRef<string | null>(null);

  const activePhoto = photos.find((p) => p.id === activePhotoId) ?? photos[0] ?? null;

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

  const applyAspectRatio = (opt: AspectRatioOption, ratio: number | null) => {
    if (!ratio) {
      updateActiveTransform((prev) => ({
        ...prev,
        aspectRatio: opt,
        crop: { x: 0, y: 0, w: 1, h: 1 },
      }));
      return;
    }

    const swap = tr.rotate90 === 90 || tr.rotate90 === 270;
    const imgW = swap ? activePhoto.height : activePhoto.width;
    const imgH = swap ? activePhoto.width : activePhoto.height;
    const imgRatio = imgW / Math.max(1, imgH);

    let cw = 1;
    let ch = 1;
    if (imgRatio > ratio) {
      cw = ratio / imgRatio;
      ch = 1;
    } else {
      cw = 1;
      ch = imgRatio / ratio;
    }
    updateActiveTransform((prev) => ({
      ...prev,
      aspectRatio: opt,
      crop: { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch },
    }));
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
      setSaveToast(`${res.label} · ${mp} Мп`);
      setTimeout(() => setSaveToast(null), 2600);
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

      {/* Preview Area with Drag Support for Text */}
      <div
        ref={previewWrapRef}
        className="relative px-4 py-2 flex items-center justify-center shrink-0 h-[34%] min-h-[140px] max-h-[300px] touch-none"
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
          enableBeforeAfter={subTab !== 'text'}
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

        {/* Horizontal & Vertical Horizon Alignment Grid */}
        {subTab === 'crop' && (isStraightening || tr.straighten !== 0 || showGrid) && (() => {
          const wrapRect = previewWrapRef.current?.getBoundingClientRect();
          const canvasRect = previewWrapRef.current?.querySelector('canvas')?.getBoundingClientRect();
          const styleObj: React.CSSProperties =
            wrapRect && canvasRect && canvasRect.width > 0
              ? {
                  left: `${canvasRect.left - wrapRect.left}px`,
                  top: `${canvasRect.top - wrapRect.top}px`,
                  width: `${canvasRect.width}px`,
                  height: `${canvasRect.height}px`,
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

        {subTab === 'text' && activeLayer && (() => {
          const wrapRect = previewWrapRef.current?.getBoundingClientRect();
          const canvasRect = previewWrapRef.current?.querySelector('canvas')?.getBoundingClientRect();
          const leftPct =
            wrapRect && canvasRect && wrapRect.width > 0
              ? ((canvasRect.left - wrapRect.left + activeLayer.x * canvasRect.width) / wrapRect.width) * 100
              : activeLayer.x * 100;
          const topPct =
            wrapRect && canvasRect && wrapRect.height > 0
              ? ((canvasRect.top - wrapRect.top + activeLayer.y * canvasRect.height) / wrapRect.height) * 100
              : activeLayer.y * 100;
          return (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingLayerRef.current = activeLayer.id;
                previewWrapRef.current?.setPointerCapture(e.pointerId);
              }}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 border-amber-400 bg-black/60 text-xs text-amber-300 flex items-center justify-center cursor-move"
              title="Перетащите текст"
            >
              ✥
            </button>
          );
        })()}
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
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-3 pb-6 space-y-3">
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
                  updateActiveTransform((prev) => ({
                    ...prev,
                    rotate90: (((prev.rotate90 + 90) % 360) as 0 | 90 | 180 | 270),
                  }))
                }
                className="py-2 rounded-lg border mono-border mono-surface flex flex-col items-center gap-1"
              >
                <RotateCw className="w-4 h-4" />
                <span>90°</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateActiveTransform((prev) => ({ ...prev, flipH: !prev.flipH }))
                }
                className={`py-2 rounded-lg border mono-surface flex flex-col items-center gap-1 ${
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
                className={`py-2 rounded-lg border mono-surface flex flex-col items-center gap-1 ${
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
                className={`py-2 rounded-lg border mono-surface flex flex-col items-center gap-1 ${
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
                <span className="font-mono mono-muted">{tr.straighten}°</span>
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

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span>Масштаб обрезки</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono mono-muted">
                    {Math.round((1 / Math.max(0.4, Math.max(tr.crop.w, tr.crop.h))) * 100)}%
                  </span>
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
                </div>
              </div>
              <MonoSlider
                min={100}
                max={250}
                value={Math.round((1 / Math.max(0.4, Math.max(tr.crop.w, tr.crop.h))) * 100)}
                defaultValue={100}
                onChange={(zoomPct) => {
                  const factor = 100 / zoomPct;
                  const ratioObj = RATIOS.find((r) => r.id === tr.aspectRatio);
                  let baseW = 1;
                  let baseH = 1;
                  if (ratioObj?.ratio) {
                    const swap = tr.rotate90 === 90 || tr.rotate90 === 270;
                    const imgW = swap ? activePhoto.height : activePhoto.width;
                    const imgH = swap ? activePhoto.width : activePhoto.height;
                    const imgRatio = imgW / Math.max(1, imgH);
                    if (imgRatio > ratioObj.ratio) {
                      baseW = ratioObj.ratio / imgRatio;
                    } else {
                      baseH = imgRatio / ratioObj.ratio;
                    }
                  }
                  const nw = Math.max(0.25, Math.min(1, baseW * factor));
                  const nh = Math.max(0.25, Math.min(1, baseH * factor));
                  const cx = tr.crop.x + tr.crop.w / 2;
                  const cy = tr.crop.y + tr.crop.h / 2;
                  updateActiveTransform((prev) => ({
                    ...prev,
                    crop: {
                      w: nw,
                      h: nh,
                      x: Math.max(0, Math.min(1 - nw, cx - nw / 2)),
                      y: Math.max(0, Math.min(1 - nh, cy - nh / 2)),
                    },
                  }));
                }}
                onReset={() => {
                  const ratioObj = RATIOS.find((r) => r.id === tr.aspectRatio);
                  applyAspectRatio(tr.aspectRatio, ratioObj?.ratio ?? null);
                }}
                ariaLabel="Масштаб обрезки"
              />
            </div>

            {(tr.crop.w < 0.99 || tr.crop.h < 0.99) && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] mono-muted">
                  <span>Сдвиг области (X / Y)</span>
                </div>
                <div className="space-y-1">
                  <MonoSlider
                    min={0}
                    max={Math.max(1, Math.round((1 - tr.crop.w) * 100))}
                    value={Math.round(tr.crop.x * 100)}
                    defaultValue={Math.round(((1 - tr.crop.w) / 2) * 100)}
                    onChange={(v) =>
                      updateActiveTransform((prev) => ({
                        ...prev,
                        crop: { ...prev.crop, x: Math.min(1 - prev.crop.w, v / 100) },
                      }))
                    }
                    onReset={() =>
                      updateActiveTransform((prev) => ({
                        ...prev,
                        crop: { ...prev.crop, x: (1 - prev.crop.w) / 2 },
                      }))
                    }
                    ariaLabel="Сдвиг кадра X"
                  />
                  <MonoSlider
                    min={0}
                    max={Math.max(1, Math.round((1 - tr.crop.h) * 100))}
                    value={Math.round(tr.crop.y * 100)}
                    defaultValue={Math.round(((1 - tr.crop.h) / 2) * 100)}
                    onChange={(v) =>
                      updateActiveTransform((prev) => ({
                        ...prev,
                        crop: { ...prev.crop, y: Math.min(1 - prev.crop.h, v / 100) },
                      }))
                    }
                    onReset={() =>
                      updateActiveTransform((prev) => ({
                        ...prev,
                        crop: { ...prev.crop, y: (1 - prev.crop.h) / 2 },
                      }))
                    }
                    ariaLabel="Сдвиг кадра Y"
                  />
                </div>
              </div>
            )}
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
