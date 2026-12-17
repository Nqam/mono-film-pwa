import { useEffect, useRef, useState } from 'react';
import { Archive, Check, Download, Plus, Share2 } from 'lucide-react';
import { BUILTIN_PRESETS } from '../data/presets';
import { useAppStore, resolveEffectiveParams } from '../store/useAppStore';
import { MonoSlider } from '../components/MonoSlider';
import { webglRenderer } from '../engine/webglRenderer';
import { renderPhotoToFile, saveBatchFiles, shareFilesExplicit } from '../utils/exportHelper';
import type { PhotoItem } from '../types/filter';

function BatchThumb({
  photo,
  selected,
  onToggle,
}: {
  photo: PhotoItem;
  selected: boolean;
  onToggle: () => void;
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
      onClick={onToggle}
      className={`relative aspect-[4/5] rounded-lg overflow-hidden border transition ${
        selected ? 'border-emerald-400 ring-1 ring-emerald-400' : 'mono-border opacity-45'
      }`}
    >
      <canvas ref={cvRef} className="w-full h-full object-cover block" />
      <span
        className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center border ${
          selected
            ? 'bg-emerald-400 text-black border-emerald-400'
            : 'bg-black/60 text-white border-white/50'
        }`}
      >
        {selected && <Check className="w-3 h-3" strokeWidth={3} />}
      </span>
    </button>
  );
}

export function BatchView() {
  const photos = useAppStore((s) => s.photos);
  const selectedIds = useAppStore((s) => s.selectedPhotoIds);
  const customPresets = useAppStore((s) => s.customPresets);
  const favoriteIds = useAppStore((s) => s.favoriteIds);
  const importedLuts = useAppStore((s) => s.importedLuts);
  const settings = useAppStore((s) => s.settings);
  const saveDirectoryHandle = useAppStore((s) => s.saveDirectoryHandle);

  const importFiles = useAppStore((s) => s.importFiles);
  const applyPresetToBatch = useAppStore((s) => s.applyPresetToBatch);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  // Local batch inclusion state (fixes "Снять все" so 0/N works cleanly)
  const [includedIds, setIncludedIds] = useState<Set<string>>(() =>
    selectedIds.length > 0 ? new Set(selectedIds) : new Set(photos.map((p) => p.id)),
  );

  // Keep newly imported photos included automatically
  const prevCountRef = useRef(photos.length);
  useEffect(() => {
    if (photos.length > prevCountRef.current) {
      setIncludedIds((prev) => {
        const next = new Set(prev);
        for (const p of photos) next.add(p.id);
        return next;
      });
    }
    prevCountRef.current = photos.length;
  }, [photos]);

  const effectiveSelected = photos
    .filter((p) => includedIds.has(p.id))
    .map((p) => p.id);

  const cycleBatchGrid = () => {
    const next = settings.batchGridCols === 2 ? 3 : settings.batchGridCols === 3 ? 4 : 2;
    updateSettings({ batchGridCols: next });
  };

  const [presetScope, setPresetScope] = useState<'fav' | 'custom' | 'all'>('fav');
  const [batchPresetId, setBatchPresetId] = useState<string>('a6');
  const [intensity, setIntensity] = useState(100);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [batchToast, setBatchToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allPresets = [...customPresets, ...BUILTIN_PRESETS];
  const visiblePresets = allPresets.filter((pr) => {
    if (presetScope === 'fav') return favoriteIds.includes(pr.id);
    if (presetScope === 'custom') return pr.category === 'custom';
    return true;
  });

  const applySelectedPreset = (presetId: string, nextIntensity = intensity) => {
    setBatchPresetId(presetId);
    applyPresetToBatch(effectiveSelected, presetId, nextIntensity);
  };

  const handleBatchExport = async (mode: 'auto' | 'zip' | 'share') => {
    const targets = photos.filter((p) => effectiveSelected.includes(p.id));
    if (targets.length === 0) return;

    setProgress({ done: 0, total: targets.length });
    try {
      const files: File[] = [];
      for (let i = 0; i < targets.length; i++) {
        const { file } = await renderPhotoToFile(
          targets[i],
          customPresets,
          importedLuts,
          settings.exportFormat,
          settings.exportQuality,
          settings.exportMaxResolution,
        );
        files.push(file);
        setProgress({ done: i + 1, total: targets.length });
        // Yield a frame so iOS/Android stays responsive & avoids thermal spikes
        await new Promise((r) => setTimeout(r, 15));
      }
      if (mode === 'share') {
        const ok = await shareFilesExplicit(files);
        setBatchToast(ok ? `Отправлено ${files.length} фото` : 'Системное меню Поделиться недоступно');
      } else {
        const res = await saveBatchFiles(files, mode, settings.exportSaveMode, saveDirectoryHandle);
        setBatchToast(res.label);
      }
      setTimeout(() => setBatchToast(null), 2800);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="mono-appbar">
        <span className="text-xs font-semibold uppercase tracking-wider">Пакетная обработка</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleBatchGrid}
            className="text-[11px] font-mono px-2 py-1 rounded border mono-border mono-muted"
            title="Размер сетки"
          >
            {settings.batchGridCols}×
          </button>
          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (effectiveSelected.length === photos.length) {
                  setIncludedIds(new Set());
                } else {
                  setIncludedIds(new Set(photos.map((p) => p.id)));
                }
              }}
              className="text-[11px] mono-muted"
            >
              {effectiveSelected.length === photos.length ? 'Снять все' : 'Выбрать все'}
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-7 h-7 rounded-full mono-inv flex items-center justify-center"
            aria-label="Добавить фото"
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

      {photos.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <p className="text-xs mono-muted">Загрузите несколько фото, чтобы применить фильтр сразу ко всей серии.</p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-xl mono-inv text-xs font-semibold"
          >
            + Выбрать фотографии
          </button>
        </div>
      ) : (
        <>
          {/* Preset Strip */}
          <div className="px-4 py-2 border-b mono-border space-y-2 shrink-0 mono-surface">
            <div className="flex items-center justify-between text-[10px]">
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'fav', label: '★ Избранное' },
                    { id: 'custom', label: 'Мои' },
                    { id: 'all', label: `Все (${allPresets.length})` },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setPresetScope(s.id)}
                    className={`px-2 py-0.5 rounded-full ${
                      presetScope === s.id ? 'mono-inv font-semibold' : 'mono-muted'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <span className="font-mono mono-muted">Сила: {intensity}%</span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {visiblePresets.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => applySelectedPreset(pr.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono border flex items-center gap-1 whitespace-nowrap ${
                    batchPresetId === pr.id
                      ? 'mono-inv font-semibold border-transparent'
                      : 'mono-border mono-muted'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: pr.accentColor }}
                  />
                  {pr.code}
                </button>
              ))}
            </div>

            <MonoSlider
              min={0}
              max={100}
              value={intensity}
              defaultValue={100}
              onChange={(v) => {
                setIntensity(v);
                applyPresetToBatch(effectiveSelected, batchPresetId, v);
              }}
              onReset={() => {
                setIntensity(100);
                applyPresetToBatch(effectiveSelected, batchPresetId, 100);
              }}
              ariaLabel="Интенсивность пакетного фильтра"
              scrollSafe={false}
            />
          </div>

          {/* Photo Grid */}
          <div className="flex-1 overflow-y-auto no-scrollbar p-2.5 pb-6">
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${settings.batchGridCols}, minmax(0, 1fr))`,
              }}
            >
              {photos.map((ph) => (
                <BatchThumb
                  key={ph.id}
                  photo={ph}
                  selected={includedIds.has(ph.id)}
                  onToggle={() => {
                    setIncludedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(ph.id)) next.delete(ph.id);
                      else next.add(ph.id);
                      return next;
                    });
                  }}
                />
              ))}
            </div>
          </div>

          {/* Export Footer */}
          <div className="p-3 border-t mono-border mono-surface space-y-2 shrink-0">
            {progress && (
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span>Рендер 4K…</span>
                  <span>
                    {progress.done}/{progress.total}
                  </span>
                </div>
                <div className="h-1.5 rounded-full mono-surface-2 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{ width: `${(progress.done / progress.total) * 100}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                disabled={Boolean(progress) || effectiveSelected.length === 0}
                onClick={() => void handleBatchExport('auto')}
                className="col-span-2 py-2.5 rounded-xl mono-inv text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Сохранить ({effectiveSelected.length})
              </button>
              <button
                type="button"
                disabled={Boolean(progress) || effectiveSelected.length === 0}
                onClick={() => void handleBatchExport('zip')}
                className="py-2.5 rounded-xl border mono-border text-xs font-medium flex items-center justify-center gap-1 disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                ZIP
              </button>
              <button
                type="button"
                disabled={Boolean(progress) || effectiveSelected.length === 0}
                onClick={() => void handleBatchExport('share')}
                aria-label="Поделиться"
                title="Поделиться"
                className="py-2.5 rounded-xl border mono-border text-xs font-medium flex items-center justify-center disabled:opacity-50"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
            </div>
            {batchToast && (
              <p className="text-[11px] text-emerald-400 text-center font-medium">{batchToast}</p>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className="w-full text-[10px] mono-muted text-center"
            >
              Нажмите на фото выше, чтобы исключить его из сохранения
            </button>
          </div>
        </>
      )}
    </div>
  );
}
