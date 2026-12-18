import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Check, FileCode2, Maximize2, RotateCcw, Save, X, ZoomIn, ZoomOut } from 'lucide-react';
import { BUILTIN_PRESETS } from '../data/presets';
import { useAppStore, resolveEffectiveParams } from '../store/useAppStore';
import { LiveCanvas } from '../components/LiveCanvas';
import { FullscreenPreviewModal } from '../components/FullscreenPreviewModal';
import { MonoSlider } from '../components/MonoSlider';
import { SplitHandle } from '../components/SplitHandle';
import { ToneCurveEditor } from '../components/ToneCurveEditor';
import { parseCubeLut } from '../engine/cubeParser';
import { pushBackHandler } from '../utils/backHandler';
import type { FilterParams, HSLBandKey } from '../types/filter';

type LabSection = 'light' | 'color' | 'hsl' | 'curves' | 'tone' | 'film';

const SECTIONS: Array<{ id: LabSection; label: string; dot: string }> = [
  { id: 'light', label: 'Свет', dot: '#facc15' },
  { id: 'color', label: 'Цвет', dot: '#38bdf8' },
  { id: 'hsl', label: 'HSL', dot: '#a855f7' },
  { id: 'curves', label: 'Кривые', dot: '#e5e5e5' },
  { id: 'tone', label: 'Тон', dot: '#fb923c' },
  { id: 'film', label: 'Плёнка', dot: '#f43f5e' },
];

const HSL_BANDS: Array<{ key: HSLBandKey; label: string; color: string }> = [
  { key: 'red', label: 'Красный', color: '#ef4444' },
  { key: 'orange', label: 'Оранжевый', color: '#f97316' },
  { key: 'yellow', label: 'Жёлтый', color: '#eab308' },
  { key: 'green', label: 'Зелёный', color: '#22c55e' },
  { key: 'aqua', label: 'Бирюзовый', color: '#06b6d4' },
  { key: 'blue', label: 'Синий', color: '#3b82f6' },
  { key: 'purple', label: 'Фиолетовый', color: '#a855f7' },
  { key: 'magenta', label: 'Пурпурный', color: '#ec4899' },
];

const ACCENT_DOTS = ['#f59e0b', '#fb7185', '#38bdf8', '#34d399', '#a855f7', '#e5e5e5'];

function SliderRow({
  label,
  value,
  min,
  max,
  defaultVal = 0,
  dot,
  onChange,
  onReset,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultVal?: number;
  dot?: string;
  onChange: (v: number) => void;
  onReset: () => void;
}) {
  const tapTimeRef = useRef(0);
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <button
          type="button"
          onClick={() => {
            const now = Date.now();
            if (now - tapTimeRef.current < 320) {
              onReset();
              tapTimeRef.current = 0;
            } else {
              tapTimeRef.current = now;
            }
          }}
          className="flex items-center gap-1.5 text-left"
          title="Двойной тап сбрасывает значение"
        >
          {dot && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dot }} />}
          <span>{label}</span>
        </button>
        <span className="font-mono text-[10px] mono-muted min-w-[24px] text-right">{value}</span>
      </div>
      <MonoSlider
        min={min}
        max={max}
        value={value}
        defaultValue={defaultVal}
        onChange={onChange}
        onReset={onReset}
        ariaLabel={label}
      />
    </div>
  );
}

function RgbHistogramCanvas({ hist }: { hist: { r: number[]; g: number[]; b: number[] } }) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 96;
    const h = 36;
    if (cv.width !== w * dpr || cv.height !== h * dpr) {
      cv.width = w * dpr;
      cv.height = h * dpr;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bins = hist.r.length;
    const drawCurve = (vals: number[], stroke: string, fill: string) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < bins; i++) {
        const x = (i / Math.max(1, bins - 1)) * w;
        const y = h - Math.max(1, vals[i] * (h - 2));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    ctx.globalCompositeOperation = 'screen';
    drawCurve(hist.r, 'rgba(239,68,68,0.85)', 'rgba(239,68,68,0.28)');
    drawCurve(hist.g, 'rgba(34,197,94,0.85)', 'rgba(34,197,94,0.28)');
    drawCurve(hist.b, 'rgba(59,130,246,0.85)', 'rgba(59,130,246,0.28)');
    ctx.globalCompositeOperation = 'source-over';
  }, [hist]);

  return (
    <canvas
      ref={cvRef}
      style={{ width: 96, height: 36 }}
      className="absolute top-3 right-3 rounded-md bg-black/75 border border-white/15 p-1 pointer-events-none"
      aria-label="RGB-гистограмма"
    />
  );
}

export function ConstructorView() {
  const photos = useAppStore((s) => s.photos);
  const activePhotoId = useAppStore((s) => s.activePhotoId);
  const customPresets = useAppStore((s) => s.customPresets);
  const importedLuts = useAppStore((s) => s.importedLuts);
  const settings = useAppStore((s) => s.settings);

  const updateActiveLabParams = useAppStore((s) => s.updateActiveLabParams);
  const resetActiveLabParams = useAppStore((s) => s.resetActiveLabParams);
  const saveCustomPreset = useAppStore((s) => s.saveCustomPreset);
  const updateCustomPreset = useAppStore((s) => s.updateCustomPreset);
  const addImportedLut = useAppStore((s) => s.addImportedLut);
  const deleteImportedLut = useAppStore((s) => s.deleteImportedLut);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [section, setSection] = useState<LabSection>('light');
  const [hslBand, setHslBand] = useState<HSLBandKey>('orange');
  const [showHist, setShowHist] = useState(true);
  const [hist, setHist] = useState<{ r: number[]; g: number[]; b: number[] } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [previewRatio, setPreviewRatio] = useState(settings.labPreviewRatio ?? 36);
  const [saveOpen, setSaveOpen] = useState(false);
  const [presetCode, setPresetCode] = useState('MY1');
  const [presetName, setPresetName] = useState('Мой пресет');
  const [presetAccent, setPresetAccent] = useState('#f59e0b');
  const [lutError, setLutError] = useState<string | null>(null);
  const lutInputRef = useRef<HTMLInputElement | null>(null);
  const viewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPreviewRatio(settings.labPreviewRatio ?? 36);
  }, [settings.labPreviewRatio]);

  const activePhoto = photos.find((p) => p.id === activePhotoId) ?? photos[0] ?? null;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activePhoto?.id]);

  useEffect(() => {
    if (!saveOpen) return;
    const unregister = pushBackHandler(() => setSaveOpen(false));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSaveOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [saveOpen]);

  const allPresets = useMemo(() => [...customPresets, ...BUILTIN_PRESETS], [customPresets]);

  if (!activePhoto) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <p className="text-xs mono-muted">Откройте фото в Студии, чтобы настраивать фильтры в Конструкторе.</p>
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className="px-4 py-2 rounded-xl mono-inv text-xs font-semibold"
        >
          Перейти в Студию
        </button>
      </div>
    );
  }

  const params = resolveEffectiveParams(activePhoto, customPresets);
  const basePreset = allPresets.find((p) => p.id === activePhoto.presetId);
  const activeLut = params.lutId
    ? importedLuts.find((l) => l.id === params.lutId)
    : undefined;

  const setNum = (key: keyof FilterParams, val: number) => {
    updateActiveLabParams((prev) => ({ ...prev, [key]: val }));
  };

  const handleCubeUpload = async (file: File) => {
    setLutError(null);
    try {
      const text = await file.text();
      const lut = parseCubeLut(text, file.name.replace(/\.cube$/i, ''));
      addImportedLut(lut);
      updateActiveLabParams((prev) => ({ ...prev, lutId: lut.id }));
    } catch (e) {
      setLutError((e as Error).message);
    }
  };

  return (
    <div ref={viewRef} className="flex flex-col h-full min-h-0">
      <header className="mono-appbar">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider">Конструктор</span>
          {basePreset && basePreset.id !== 'orig' && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded mono-surface-2 mono-muted">
              база: {basePreset.code}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowHist(!showHist)}
            className={`p-1.5 rounded-lg border ${showHist ? 'mono-inv border-transparent' : 'mono-border mono-muted'}`}
            title="RGB-гистограмма"
          >
            <BarChart3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetActiveLabParams}
            className="p-1.5 rounded-lg border mono-border mono-muted"
            title="Сбросить все настройки"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (basePreset?.isCustom) {
                setPresetCode(basePreset.code);
                setPresetName(basePreset.name);
                setPresetAccent(basePreset.accentColor);
              } else {
                const nextNum = customPresets.length + 1;
                setPresetCode(`MY${nextNum}`);
                setPresetName(`Мой пресет ${nextNum}`);
              }
              setSaveOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-lg mono-inv text-[11px] font-semibold flex items-center gap-1"
          >
            <Save className="w-3 h-3" />
            Сохранить
          </button>
        </div>
      </header>

      {/* Live Preview + RGB Histogram (resizable) */}
      <div
        style={{ height: `${previewRatio}%` }}
        className="relative px-3 py-2 flex items-center justify-center shrink-0 min-h-[110px] overflow-hidden"
      >
        <LiveCanvas
          photoId={activePhoto.id}
          source={activePhoto.previewSource}
          params={params}
          intensity={activePhoto.intensity}
          transform={activePhoto.transform}
          lut={activeLut}
          zoom={zoom}
          pan={pan}
          onZoomPanChange={(z, p) => {
            setZoom(z);
            setPan(p);
          }}
          onHistogram={showHist ? setHist : undefined}
        />

        {/* Fullscreen Button (top-left) */}
        <button
          type="button"
          onClick={() => setFullscreenOpen(true)}
          title="На весь экран"
          aria-label="Открыть фото на весь экран"
          className="absolute top-3 left-3 w-8 h-8 rounded-full bg-black/70 backdrop-blur border border-white/20 flex items-center justify-center text-white"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        {showHist && hist && <RgbHistogramCanvas hist={hist} />}

        <span className="absolute bottom-3 left-4 text-[9px] px-1.5 py-0.5 rounded bg-black/65 text-white/75 pointer-events-none">
          {zoom > 1.02 ? 'Перетаскивай · 2× тап' : 'Удерживай: До / После'}
        </span>

        {/* Zoom Controls + Reset Zoom */}
        <div className="absolute bottom-2.5 right-3 flex items-center gap-1 rounded-full bg-black/75 backdrop-blur border border-white/15 px-1.5 py-1 text-white">
          <button
            type="button"
            aria-label="Уменьшить масштаб"
            disabled={zoom <= 1}
            onClick={() => {
              const next = Math.max(1, Number((zoom - 0.5).toFixed(1)));
              if (next <= 1.01) {
                setPan({ x: 0, y: 0 });
              } else if (zoom > 1.01) {
                const scale = (next - 1) / (zoom - 1);
                setPan((p) => ({ x: p.x * scale, y: p.y * scale }));
              }
              setZoom(next);
            }}
            className="p-1 rounded-full disabled:opacity-35 hover:bg-white/10"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Сбросить масштаб"
            title="Сбросить масштаб (1×)"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono transition ${
              zoom > 1.02
                ? 'bg-amber-400 text-black font-semibold'
                : 'text-white/80'
            }`}
          >
            {zoom > 1.02 ? `${zoom.toFixed(1)}× ✕` : '1.0×'}
          </button>
          <button
            type="button"
            aria-label="Увеличить масштаб"
            disabled={zoom >= 5}
            onClick={() => setZoom(Math.min(5, Number((zoom + 0.5).toFixed(1))))}
            className="p-1 rounded-full disabled:opacity-35 hover:bg-white/10"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <SplitHandle
        containerRef={viewRef}
        ratio={previewRatio}
        minRatio={18}
        maxRatio={68}
        defaultRatio={36}
        onChange={setPreviewRatio}
        onCommit={(r) => updateSettings({ labPreviewRatio: r })}
      />

      {/* Section Tabs */}
      <div className="px-2 py-1.5 border-y mono-border flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            className={`px-2.5 py-1 rounded-full text-[11px] flex items-center gap-1.5 whitespace-nowrap transition ${
              section === s.id ? 'mono-inv font-semibold' : 'mono-muted'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: s.dot }} />
            {s.label}
          </button>
        ))}
      </div>

      {/* Tool Controls */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-3 pb-6 space-y-3">
        {section === 'light' && (
          <>
            <SliderRow label="Экспозиция" value={params.exposure} min={-100} max={100} dot="#facc15" onChange={(v) => setNum('exposure', v)} onReset={() => setNum('exposure', 0)} />
            <SliderRow label="Контраст" value={params.contrast} min={-100} max={100} onChange={(v) => setNum('contrast', v)} onReset={() => setNum('contrast', 0)} />
            <SliderRow label="Света (Highlights)" value={params.highlights} min={-100} max={100} onChange={(v) => setNum('highlights', v)} onReset={() => setNum('highlights', 0)} />
            <SliderRow label="Тени (Shadows)" value={params.shadows} min={-100} max={100} onChange={(v) => setNum('shadows', v)} onReset={() => setNum('shadows', 0)} />
            <SliderRow label="Белые (Whites)" value={params.whites} min={-100} max={100} onChange={(v) => setNum('whites', v)} onReset={() => setNum('whites', 0)} />
            <SliderRow label="Чёрные (Blacks)" value={params.blacks} min={-100} max={100} onChange={(v) => setNum('blacks', v)} onReset={() => setNum('blacks', 0)} />
            <SliderRow label="Выцветание (Fade)" value={params.fade} min={0} max={100} onChange={(v) => setNum('fade', v)} onReset={() => setNum('fade', 0)} />
          </>
        )}

        {section === 'color' && (
          <>
            <SliderRow label="Температура" value={params.temperature} min={-100} max={100} dot="#fb923c" onChange={(v) => setNum('temperature', v)} onReset={() => setNum('temperature', 0)} />
            <SliderRow label="Оттенок (Tint)" value={params.tint} min={-100} max={100} dot="#e879f9" onChange={(v) => setNum('tint', v)} onReset={() => setNum('tint', 0)} />
            <SliderRow label="Красочность (Vibrance)" value={params.vibrance} min={-100} max={100} dot="#38bdf8" onChange={(v) => setNum('vibrance', v)} onReset={() => setNum('vibrance', 0)} />
            <SliderRow label="Насыщенность" value={params.saturation} min={-100} max={100} onChange={(v) => setNum('saturation', v)} onReset={() => setNum('saturation', 0)} />
            <SliderRow label="Тон кожи (Skin Tone)" value={params.skinTone} min={-100} max={100} dot="#fda4af" onChange={(v) => setNum('skinTone', v)} onReset={() => setNum('skinTone', 0)} />
            <SliderRow label="Ч/Б смешивание" value={params.bw} min={0} max={100} onChange={(v) => setNum('bw', v)} onReset={() => setNum('bw', 0)} />
          </>
        )}

        {section === 'hsl' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-1">
              {HSL_BANDS.map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setHslBand(b.key)}
                  title={b.label}
                  aria-label={b.label}
                  className={`w-7 h-7 rounded-full border border-black/15 transition ${
                    hslBand === b.key
                      ? 'ring-2 ring-[var(--mono-fg)] ring-offset-1 ring-offset-[var(--mono-bg)] scale-110'
                      : 'opacity-75'
                  }`}
                  style={{ backgroundColor: b.color }}
                />
              ))}
            </div>
            <div className="text-[11px] font-medium text-center mono-muted">
              Канал: {HSL_BANDS.find((b) => b.key === hslBand)?.label}
            </div>
            <SliderRow
              label="Тон (Hue)"
              value={params.hsl[hslBand].hue}
              min={-100}
              max={100}
              onChange={(v) =>
                updateActiveLabParams((prev) => ({
                  ...prev,
                  hsl: { ...prev.hsl, [hslBand]: { ...prev.hsl[hslBand], hue: v } },
                }))
              }
              onReset={() =>
                updateActiveLabParams((prev) => ({
                  ...prev,
                  hsl: { ...prev.hsl, [hslBand]: { ...prev.hsl[hslBand], hue: 0 } },
                }))
              }
            />
            <SliderRow
              label="Насыщенность"
              value={params.hsl[hslBand].sat}
              min={-100}
              max={100}
              onChange={(v) =>
                updateActiveLabParams((prev) => ({
                  ...prev,
                  hsl: { ...prev.hsl, [hslBand]: { ...prev.hsl[hslBand], sat: v } },
                }))
              }
              onReset={() =>
                updateActiveLabParams((prev) => ({
                  ...prev,
                  hsl: { ...prev.hsl, [hslBand]: { ...prev.hsl[hslBand], sat: 0 } },
                }))
              }
            />
            <SliderRow
              label="Яркость"
              value={params.hsl[hslBand].lum}
              min={-100}
              max={100}
              onChange={(v) =>
                updateActiveLabParams((prev) => ({
                  ...prev,
                  hsl: { ...prev.hsl, [hslBand]: { ...prev.hsl[hslBand], lum: v } },
                }))
              }
              onReset={() =>
                updateActiveLabParams((prev) => ({
                  ...prev,
                  hsl: { ...prev.hsl, [hslBand]: { ...prev.hsl[hslBand], lum: 0 } },
                }))
              }
            />
          </div>
        )}

        {section === 'curves' && (
          <ToneCurveEditor
            curves={params.curves}
            onChange={(nextCurves) =>
              updateActiveLabParams((prev) => ({ ...prev, curves: nextCurves }))
            }
          />
        )}

        {section === 'tone' && (
          <>
            <SliderRow label="Оттенок теней (Hue)" value={params.shadowHue} min={0} max={360} defaultVal={220} dot="#60a5fa" onChange={(v) => setNum('shadowHue', v)} onReset={() => setNum('shadowHue', 220)} />
            <SliderRow label="Сила тона теней" value={params.shadowSat} min={0} max={100} onChange={(v) => setNum('shadowSat', v)} onReset={() => setNum('shadowSat', 0)} />
            <SliderRow label="Оттенок светов (Hue)" value={params.highlightHue} min={0} max={360} defaultVal={40} dot="#fbbf24" onChange={(v) => setNum('highlightHue', v)} onReset={() => setNum('highlightHue', 40)} />
            <SliderRow label="Сила тона светов" value={params.highlightSat} min={0} max={100} onChange={(v) => setNum('highlightSat', v)} onReset={() => setNum('highlightSat', 0)} />
            <SliderRow label="Баланс (Shadows ↔ Highlights)" value={params.splitBalance} min={-100} max={100} onChange={(v) => setNum('splitBalance', v)} onReset={() => setNum('splitBalance', 0)} />
          </>
        )}

        {section === 'film' && (
          <>
            <SliderRow label="Зерно плёнки (Grain)" value={params.grain} min={0} max={100} dot="#f59e0b" onChange={(v) => setNum('grain', v)} onReset={() => setNum('grain', 0)} />
            <SliderRow label="Размер зерна" value={params.grainSize} min={0} max={100} defaultVal={35} onChange={(v) => setNum('grainSize', v)} onReset={() => setNum('grainSize', 35)} />
            <SliderRow label="Халация (Halation)" value={params.halation} min={0} max={100} dot="#ef4444" onChange={(v) => setNum('halation', v)} onReset={() => setNum('halation', 0)} />
            <SliderRow label="Виньетка" value={params.vignette} min={-100} max={100} onChange={(v) => setNum('vignette', v)} onReset={() => setNum('vignette', 0)} />
            <SliderRow label="Чёткость (Clarity)" value={params.clarity} min={-100} max={100} onChange={(v) => setNum('clarity', v)} onReset={() => setNum('clarity', 0)} />
            <SliderRow label="Резкость (Sharpen)" value={params.sharpen} min={0} max={100} onChange={(v) => setNum('sharpen', v)} onReset={() => setNum('sharpen', 0)} />
            <SliderRow label="Хроматич. аберрация" value={params.chromaticAberration} min={0} max={100} onChange={(v) => setNum('chromaticAberration', v)} onReset={() => setNum('chromaticAberration', 0)} />

            <div className="pt-2 border-t mono-border flex items-center justify-between">
              <span className="text-xs">Инверсия (Негатив)</span>
              <button
                type="button"
                onClick={() =>
                  updateActiveLabParams((prev) => ({ ...prev, invert: !prev.invert }))
                }
                className={`px-3 py-1 rounded-full text-[11px] border ${
                  params.invert ? 'border-rose-400 text-rose-400 font-semibold' : 'mono-border mono-muted'
                }`}
              >
                {params.invert ? 'Вкл' : 'Выкл'}
              </button>
            </div>

            <div className="pt-2 border-t mono-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs">3D LUT (.cube)</span>
                <div className="flex items-center gap-2">
                  {params.lutId && (
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveLabParams((prev) => ({ ...prev, lutId: undefined }))
                      }
                      className="text-[10px] mono-muted underline"
                    >
                      Убрать LUT
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => lutInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg border mono-border text-[11px] flex items-center gap-1"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    Импорт .cube
                  </button>
                </div>
              </div>
              {activeLut && (
                <p className="text-[10px] mono-text-success">
                  Активен LUT: {activeLut.name} ({activeLut.size}³)
                </p>
              )}
              {lutError && <p className="text-[10px] mono-text-danger">{lutError}</p>}
              {importedLuts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {importedLuts.map((lut) => {
                    const isSel = params.lutId === lut.id;
                    return (
                      <div
                        key={lut.id}
                        className={`flex items-center rounded-full border text-[10px] overflow-hidden ${
                          isSel ? 'border-amber-400 mono-inv font-semibold' : 'mono-border mono-muted'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveLabParams((prev) => ({
                              ...prev,
                              lutId: isSel ? undefined : lut.id,
                            }))
                          }
                          className="px-2.5 py-1 truncate max-w-[140px]"
                        >
                          {lut.name} ({lut.size}³)
                        </button>
                        <button
                          type="button"
                          aria-label={`Удалить LUT ${lut.name}`}
                          onClick={() => deleteImportedLut(lut.id)}
                          className="px-1.5 py-1 opacity-70 hover:opacity-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <input
                ref={lutInputRef}
                type="file"
                accept=".cube"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleCubeUpload(f);
                  e.target.value = '';
                }}
              />
            </div>
          </>
        )}
      </div>

      {/* Save Custom Preset Modal */}
      {saveOpen && (
        <div
          onClick={() => setSaveOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 safe-top safe-bottom"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border mono-border mono-surface p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold">
              {basePreset?.isCustom ? `Сохранить «${basePreset.code}»` : 'Сохранить как свой пресет'}
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] mono-muted">Код</label>
                <input
                  type="text"
                  maxLength={6}
                  value={presetCode}
                  onChange={(e) => setPresetCode(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border mono-border mono-bg text-base sm:text-xs font-mono uppercase outline-none"
                />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[10px] mono-muted">Название</label>
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border mono-border mono-bg text-base sm:text-xs outline-none"
                />
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] mono-muted">Цветная метка</span>
              <div className="flex items-center gap-2">
                {ACCENT_DOTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Цвет метки ${c}`}
                    onClick={() => setPresetAccent(c)}
                    className={`w-7 h-7 rounded-full flex items-center justify-center ${
                      presetAccent === c
                        ? 'ring-2 ring-[var(--mono-fg)] ring-offset-2 ring-offset-[var(--mono-surface)]'
                        : ''
                    }`}
                    style={{ backgroundColor: c }}
                  >
                    {presetAccent === c && <Check className="w-3 h-3 text-black" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSaveOpen(false)}
                className="px-3 py-2 rounded-xl border mono-border text-xs"
              >
                Отмена
              </button>
              {basePreset?.isCustom && (
                <button
                  type="button"
                  onClick={() => {
                    updateCustomPreset(basePreset.id, {
                      code: presetCode,
                      name: presetName,
                      accentColor: presetAccent,
                    });
                    setSaveOpen(false);
                    setActiveTab('filters');
                  }}
                  className="flex-1 py-2 rounded-xl border border-amber-400 mono-text-warn text-xs font-semibold"
                >
                  Обновить
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  saveCustomPreset({
                    code: presetCode,
                    name: presetName,
                    accentColor: presetAccent,
                    forkedFrom: basePreset?.code,
                  });
                  setSaveOpen(false);
                  setActiveTab('filters');
                }}
                className="flex-1 py-2 rounded-xl mono-inv text-xs font-semibold"
              >
                {basePreset?.isCustom ? 'Как новый' : 'Сохранить'}
              </button>
            </div>
          </div>
        </div>
      )}
      <FullscreenPreviewModal
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        photoId={activePhoto.id}
        source={activePhoto.previewSource}
        params={params}
        intensity={activePhoto.intensity}
        transform={activePhoto.transform}
        lut={activeLut}
        label={`Конструктор${basePreset && basePreset.id !== 'orig' ? ` · ${basePreset.code}` : ''}`}
      />
    </div>
  );
}
