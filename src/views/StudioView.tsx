import { useEffect, useRef, useState } from 'react';
import { Check, Layers, Plus, Sparkles, Trash2 } from 'lucide-react';
import { BUILTIN_PRESETS } from '../data/presets';
import { useAppStore, resolveEffectiveParams } from '../store/useAppStore';
import { webglRenderer } from '../engine/webglRenderer';
import type { PhotoItem } from '../types/filter';

function StudioPhotoCard({
  photo,
  selected,
  selectMode,
  badgeCode,
  accentColor,
  onTap,
}: {
  photo: PhotoItem;
  selected: boolean;
  selectMode: boolean;
  badgeCode: string;
  accentColor: string;
  onTap: () => void;
}) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const customPresets = useAppStore((s) => s.customPresets);
  const importedLuts = useAppStore((s) => s.importedLuts);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const params = resolveEffectiveParams(photo, customPresets);
    const lut = params.lutId
      ? importedLuts.find((l) => l.id === params.lutId)
      : undefined;
    webglRenderer.renderTo2DCanvas(
      `${photo.id}_thumb_${photo.thumbSource.width}x${photo.thumbSource.height}`,
      photo.thumbSource,
      cv,
      params,
      photo.intensity,
      lut,
    );
  }, [photo, customPresets, importedLuts]);

  return (
    <button
      type="button"
      onClick={onTap}
      className={`relative aspect-[4/5] w-full rounded-md overflow-hidden border transition ${
        selected ? 'border-emerald-400 ring-1 ring-emerald-400' : 'mono-border'
      }`}
    >
      <canvas ref={cvRef} className="w-full h-full object-cover block" />
      <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-mono font-semibold flex items-center gap-1 backdrop-blur-sm">
        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accentColor }} />
        {badgeCode}
      </span>
      {selectMode && (
        <span
          className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center border ${
            selected
              ? 'bg-emerald-400 text-black border-emerald-400'
              : 'bg-black/60 text-white border-white/50'
          }`}
        >
          {selected && <Check className="w-3 h-3" strokeWidth={3} />}
        </span>
      )}
    </button>
  );
}

export function StudioView() {
  const photos = useAppStore((s) => s.photos);
  const selectedIds = useAppStore((s) => s.selectedPhotoIds);
  const customPresets = useAppStore((s) => s.customPresets);
  const settings = useAppStore((s) => s.settings);
  const isImporting = useAppStore((s) => s.isImporting);

  const importFiles = useAppStore((s) => s.importFiles);
  const loadDemoPhotos = useAppStore((s) => s.loadDemoPhotos);
  const selectPhoto = useAppStore((s) => s.selectPhoto);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const togglePhotoSelection = useAppStore((s) => s.togglePhotoSelection);
  const clearPhotoSelection = useAppStore((s) => s.clearPhotoSelection);
  const removePhotos = useAppStore((s) => s.removePhotos);
  const clearAllPhotos = useAppStore((s) => s.clearAllPhotos);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [selectMode, setSelectMode] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const allPresets = [...customPresets, ...BUILTIN_PRESETS];

  const cycleGrid = () => {
    const next = settings.studioGridCols === 3 ? 4 : settings.studioGridCols === 4 ? 2 : 3;
    updateSettings({ studioGridCols: next });
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="mono-appbar">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold tracking-[0.26em]">MONO</span>
          {photos.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded mono-surface-2 mono-muted font-mono">
              {photos.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleGrid}
            className="text-[11px] font-mono px-2 py-1 rounded border mono-border mono-muted hover:opacity-80"
            title="Размер сетки"
          >
            {settings.studioGridCols}×
          </button>

          {photos.length > 0 && !selectMode && (
            <button
              type="button"
              onClick={() => {
                if (!confirmClearAll) {
                  setConfirmClearAll(true);
                  setTimeout(() => setConfirmClearAll(false), 3000);
                } else {
                  setConfirmClearAll(false);
                  void clearAllPhotos();
                }
              }}
              title="Очистить все загруженные фото и буфер"
              aria-label="Сбросить все фото"
              className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 transition ${
                confirmClearAll
                  ? 'border-rose-500 bg-rose-500/20 text-rose-400 font-semibold'
                  : 'mono-border mono-muted hover:opacity-80'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmClearAll && <span>Очистить?</span>}
            </button>
          )}

          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectMode) clearPhotoSelection();
                setConfirmClearAll(false);
                setSelectMode(!selectMode);
              }}
              className={`text-[11px] px-2.5 py-1 rounded border transition ${
                selectMode ? 'mono-inv font-semibold border-transparent' : 'mono-border'
              }`}
            >
              {selectMode ? 'Готово' : 'Выбрать'}
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-8 h-8 rounded-full mono-inv flex items-center justify-center"
            aria-label="Загрузить фото"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif,.hif,.avif,.webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void importFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="flex-1 overflow-y-auto no-scrollbar p-2.5 pb-6">
        {isImporting && (
          <div className="mb-2.5 p-2.5 rounded-lg border mono-border mono-surface text-xs text-center mono-muted">
            Загрузка и подготовка фотографий…
          </div>
        )}

        {photos.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center px-4 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl border mono-border mono-surface flex items-center justify-center relative">
              <div className="w-7 h-7 rounded-full border-2 border-current" />
              <span
                className="absolute top-3 right-3 w-2 h-2 rounded-full"
                style={{ backgroundColor: 'var(--mono-accent)' }}
              />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h1 className="text-base font-semibold tracking-tight">Студия плёночных фильтров</h1>
              <p className="text-xs mono-muted leading-relaxed">
                84 пресета в стиле VSCO и аналоговых плёнок, конструктор фильтров, текст, кадрирование и пакетное сохранение.
              </p>
            </div>
            <div className="flex flex-col w-full max-w-xs gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 rounded-xl mono-inv text-xs font-semibold tracking-wide"
              >
                + Загрузить фото из медиатеки
              </button>
              <button
                type="button"
                onClick={() => void loadDemoPhotos()}
                className="w-full py-2.5 rounded-xl border mono-border mono-surface text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Попробовать на демо-фото
              </button>
            </div>
          </div>
        ) : (
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: `repeat(${settings.studioGridCols}, minmax(0, 1fr))`,
            }}
          >
            {photos.map((ph) => {
              const pr = allPresets.find((x) => x.id === ph.presetId) ?? BUILTIN_PRESETS[0];
              const isCustom = Boolean(ph.customParams);
              return (
                <StudioPhotoCard
                  key={ph.id}
                  photo={ph}
                  selected={selectedIds.includes(ph.id)}
                  selectMode={selectMode}
                  badgeCode={isCustom ? `${pr.code}*` : pr.code}
                  accentColor={pr.accentColor}
                  onTap={() => {
                    if (selectMode) {
                      togglePhotoSelection(ph.id);
                    } else {
                      selectPhoto(ph.id);
                      setActiveTab('filters');
                    }
                  }}
                />
              );
            })}
          </div>
        )}
      </div>

      {selectMode && selectedIds.length > 0 && (
        <div className="px-3 py-2 border-t mono-border mono-surface flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              removePhotos(selectedIds);
              setSelectMode(false);
            }}
            className="px-3 py-2 rounded-lg border border-rose-500/40 text-rose-400 text-xs flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Удалить ({selectedIds.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectMode(false);
              setActiveTab('batch');
            }}
            className="flex-1 py-2 rounded-lg mono-inv text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            Пакетный фильтр ({selectedIds.length})
          </button>
        </div>
      )}
    </div>
  );
}
