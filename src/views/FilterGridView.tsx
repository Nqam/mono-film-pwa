import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crop,
  Download,
  Maximize2,
  Pencil,
  Search,
  Star,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BUILTIN_PRESETS } from '../data/presets';
import { useAppStore, resolveEffectiveParams } from '../store/useAppStore';
import { LiveCanvas } from '../components/LiveCanvas';
import { FullscreenPreviewModal } from '../components/FullscreenPreviewModal';
import { MonoSlider } from '../components/MonoSlider';
import { SplitHandle } from '../components/SplitHandle';
import { FilterTile } from '../components/FilterTile';
import { renderPhotoToFile, saveSinglePhoto } from '../utils/exportHelper';
import type { PresetCategory } from '../types/filter';

type FilterTabId = 'all' | 'fav' | PresetCategory;

const FILTER_TABS: Array<{ id: FilterTabId; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'fav', label: '★ Избр.' },
  { id: 'custom', label: 'Мои' },
  { id: 'vsco', label: 'VSCO' },
  { id: 'film', label: 'Плёнка' },
  { id: 'cinema', label: 'Кино' },
  { id: 'bw', label: 'Ч/Б' },
  { id: 'unusual', label: 'Необычные' },
];

export function FilterGridView() {
  const photos = useAppStore((s) => s.photos);
  const activePhotoId = useAppStore((s) => s.activePhotoId);
  const customPresets = useAppStore((s) => s.customPresets);
  const favoriteIds = useAppStore((s) => s.favoriteIds);
  const importedLuts = useAppStore((s) => s.importedLuts);
  const settings = useAppStore((s) => s.settings);
  const saveDirectoryHandle = useAppStore((s) => s.saveDirectoryHandle);

  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const applyPresetToPhoto = useAppStore((s) => s.applyPresetToPhoto);
  const setPhotoIntensity = useAppStore((s) => s.setPhotoIntensity);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const forkPresetToLab = useAppStore((s) => s.forkPresetToLab);
  const deleteCustomPreset = useAppStore((s) => s.deleteCustomPreset);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const loadDemoPhotos = useAppStore((s) => s.loadDemoPhotos);

  const [catTab, setCatTab] = useState<FilterTabId>('all');
  const [previewCollapsed, setPreviewCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [previewRatio, setPreviewRatio] = useState(settings.filterPreviewRatio ?? 38);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const viewRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const confirmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPreviewRatio(settings.filterPreviewRatio ?? 38);
  }, [settings.filterPreviewRatio]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const activePhoto = photos.find((p) => p.id === activePhotoId) ?? photos[0] ?? null;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activePhoto?.id]);

  // Reset delete confirmation whenever switching presets
  useEffect(() => {
    setConfirmDelete(false);
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
  }, [activePhoto?.presetId]);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      if (!activePhoto?.id) return;
      applyPresetToPhoto(activePhoto.id, presetId);
    },
    [activePhoto?.id, applyPresetToPhoto],
  );

  const handleToggleFav = useCallback(
    (presetId: string) => {
      toggleFavorite(presetId);
    },
    [toggleFavorite],
  );
  const allPresets = useMemo(() => [...customPresets, ...BUILTIN_PRESETS], [customPresets]);

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPresets.filter((pr) => {
      if (catTab === 'fav' && !favoriteIds.includes(pr.id)) return false;
      if (catTab !== 'all' && catTab !== 'fav' && pr.category !== catTab) return false;
      if (!q) return true;
      return (
        pr.code.toLowerCase().includes(q) ||
        pr.name.toLowerCase().includes(q) ||
        pr.description.toLowerCase().includes(q)
      );
    });
  }, [allPresets, catTab, favoriteIds, query]);

  if (!activePhoto) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <p className="text-xs mono-muted">Сначала загрузите фото в Студии или откройте демо-снимки.</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="px-4 py-2 rounded-xl border mono-border text-xs"
          >
            В Студию
          </button>
          <button
            type="button"
            onClick={() => void loadDemoPhotos()}
            className="px-4 py-2 rounded-xl mono-inv text-xs font-semibold"
          >
            Демо-фото
          </button>
        </div>
      </div>
    );
  }

  const currentPreset =
    allPresets.find((p) => p.id === activePhoto.presetId) ?? BUILTIN_PRESETS[0];
  const effectiveParams = resolveEffectiveParams(activePhoto, customPresets);
  const activeLut = effectiveParams.lutId
    ? importedLuts.find((l) => l.id === effectiveParams.lutId)
    : undefined;
  const isFav = favoriteIds.includes(currentPreset.id);

  const cycleGrid = () => {
    const next = settings.filterGridCols === 3 ? 4 : settings.filterGridCols === 4 ? 2 : 3;
    updateSettings({ filterGridCols: next });
  };

  const showToast = (msg: string, ms = 2600) => {
    setSaveToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setSaveToast(null);
    }, ms);
  };

  const handleSave = async () => {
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
    <div ref={viewRef} className="relative flex flex-col h-full min-h-0">
      {/* Top Bar */}
      <header className="mono-appbar">
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className="text-xs mono-muted hover:opacity-80 shrink-0 whitespace-nowrap"
        >
          ← Студия
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: currentPreset.accentColor }}
          />
          <span className="text-xs font-semibold tracking-wider truncate">
            {currentPreset.code} · {currentPreset.name}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {currentPreset.isCustom && (
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
                  confirmTimerRef.current = window.setTimeout(() => {
                    confirmTimerRef.current = null;
                    setConfirmDelete(false);
                  }, 2500);
                } else {
                  if (confirmTimerRef.current !== null) {
                    window.clearTimeout(confirmTimerRef.current);
                    confirmTimerRef.current = null;
                  }
                  deleteCustomPreset(currentPreset.id);
                  applyPresetToPhoto(activePhoto.id, 'orig');
                  setConfirmDelete(false);
                }
              }}
              title="Удалить свой пресет"
              className={`px-2 py-1.5 rounded-lg border text-[10px] flex items-center gap-1 ${
                confirmDelete
                  ? 'border-rose-500 bg-rose-500/20 mono-text-danger font-semibold'
                  : 'mono-border mono-muted'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmDelete && <span>Удалить?</span>}
            </button>
          )}
          {previewCollapsed && (
            <>
              <button
                type="button"
                onClick={() => setFullscreenOpen(true)}
                title="На весь экран"
                aria-label="Открыть фото на весь экран"
                className="p-1.5 rounded-lg border mono-border"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => toggleFavorite(currentPreset.id)}
                title="В избранное"
                className="p-1.5 rounded-lg border mono-border"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    isFav ? 'text-amber-400 fill-amber-400' : 'mono-muted'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => forkPresetToLab(currentPreset.id)}
                title="Взять за основу в Конструкторе"
                className="p-1.5 rounded-lg border mono-border text-sky-400"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('transform')}
            className="p-1.5 rounded-lg border mono-border"
            title="Обрезка, инверсия, текст"
          >
            <Crop className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-2.5 py-1.5 rounded-lg mono-inv text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
          >
            <Download className="w-3 h-3" />
            {saving ? '…' : 'Сохр.'}
          </button>
        </div>
      </header>

      {/* Main Live Preview (collapsible & resizable) */}
      {!previewCollapsed && (
        <>
          <div
            style={{ height: `${previewRatio}%` }}
            className="relative px-3 py-2 flex items-center justify-center shrink-0 min-h-[144px] overflow-hidden"
          >
            <LiveCanvas
              photoId={activePhoto.id}
              source={activePhoto.previewSource}
              params={effectiveParams}
              intensity={activePhoto.intensity}
              transform={activePhoto.transform}
              lut={activeLut}
              zoom={zoom}
              pan={pan}
              onZoomPanChange={(z, p) => {
                setZoom(z);
                setPan(p);
              }}
            />

            {/* Zoom Controls + Reset Zoom (bottom-left) */}
            <div className="absolute bottom-2.5 left-3 flex items-center gap-1 rounded-full bg-black/75 backdrop-blur border border-white/15 px-1.5 py-1 text-white">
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

            {/* Floating Quick Actions */}
            <div className="absolute right-4 bottom-3 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => toggleFavorite(currentPreset.id)}
                title="В избранное"
                className="w-8 h-8 rounded-full bg-black/70 backdrop-blur border border-white/20 flex items-center justify-center"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    isFav ? 'text-amber-400 fill-amber-400' : 'text-white/75'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => forkPresetToLab(currentPreset.id)}
                title="Взять за основу в Конструкторе"
                className="w-8 h-8 rounded-full bg-black/70 backdrop-blur border border-white/20 flex items-center justify-center text-sky-400"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <SplitHandle
            containerRef={viewRef}
            ratio={previewRatio}
            minRatio={22}
            maxRatio={56}
            defaultRatio={38}
            onChange={setPreviewRatio}
            onCommit={(r) => updateSettings({ filterPreviewRatio: r })}
          />
        </>
      )}

      {/* Intensity Slider + Collapse Preview Toggle */}
      <div className="px-4 pb-1.5 pt-1 flex items-center gap-2 shrink-0">
        <span className="text-[10px] uppercase tracking-wider mono-muted">Сила</span>
        <div className="flex-1">
          <MonoSlider
            min={0}
            max={100}
            value={activePhoto.intensity}
            defaultValue={100}
            onChange={(v) => setPhotoIntensity(activePhoto.id, v)}
            onReset={() => setPhotoIntensity(activePhoto.id, 100)}
            ariaLabel="Сила фильтра"
            scrollSafe={false}
          />
        </div>
        <span className="text-[11px] font-mono w-8 text-right">{activePhoto.intensity}%</span>
        <button
          type="button"
          onClick={() => setPreviewCollapsed(!previewCollapsed)}
          aria-label={previewCollapsed ? 'Развернуть превью' : 'Свернуть превью'}
          title={previewCollapsed ? 'Развернуть большое превью' : 'Свернуть большое превью'}
          className="px-2 py-1 rounded-md border mono-border mono-muted flex items-center gap-1 text-[10px] shrink-0"
        >
          {previewCollapsed ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Превью</span>
            </>
          ) : (
            <ChevronUp className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Category Tabs + Search + Grid Density */}
      <div className="px-2.5 py-1.5 border-y mono-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {FILTER_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCatTab(t.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] whitespace-nowrap transition ${
                catTab === t.id ? 'mono-inv font-semibold' : 'mono-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (searchOpen) setQuery('');
              setSearchOpen(!searchOpen);
            }}
            className={`p-1 rounded border ${searchOpen ? 'mono-inv border-transparent' : 'mono-border mono-muted'}`}
            aria-label="Поиск фильтра"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={cycleGrid}
            className="text-[11px] font-mono px-1.5 py-0.5 rounded border mono-border"
          >
            {settings.filterGridCols}×
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="px-3 py-1.5 border-b mono-border mono-surface shrink-0">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по коду или названию (A6, Portra, 800T, Aero...)"
            className="w-full px-2.5 py-1.5 rounded-lg border mono-border mono-bg text-base sm:text-xs outline-none"
          />
        </div>
      )}

      {/* Live Filter Grid */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-2 pb-6">
        {filteredPresets.length === 0 ? (
          <div className="py-10 text-center text-xs mono-muted">
            Нет фильтров в этой категории
          </div>
        ) : (
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: `repeat(${settings.filterGridCols}, minmax(0, 1fr))`,
            }}
          >
            {filteredPresets.map((pr) => {
              const lut = pr.params.lutId
                ? importedLuts.find((l) => l.id === pr.params.lutId)
                : undefined;
              return (
                <FilterTile
                  key={pr.id}
                  photoId={activePhoto.id}
                  thumbSource={activePhoto.thumbSource}
                  preset={pr}
                  isActive={activePhoto.presetId === pr.id}
                  isFavorite={favoriteIds.includes(pr.id)}
                  lut={lut}
                  onSelect={handleSelectPreset}
                  onToggleFav={handleToggleFav}
                />
              );
            })}
          </div>
        )}
      </div>

      <FullscreenPreviewModal
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        photoId={activePhoto.id}
        source={activePhoto.previewSource}
        params={effectiveParams}
        intensity={activePhoto.intensity}
        transform={activePhoto.transform}
        lut={activeLut}
        label={`${currentPreset.code} · ${currentPreset.name} · ${activePhoto.intensity}%`}
      />
      {saveToast && (
        <div
          style={{ bottom: '12px' }}
          className="absolute left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-black/85 text-white text-[11px] border border-white/15 shadow-lg whitespace-nowrap pointer-events-none"
        >
          {saveToast}
        </div>
      )}
    </div>
  );
}
