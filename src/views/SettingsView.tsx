import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ExternalLink, FolderOpen, Github, RefreshCw, Smartphone, Upload } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { MonoSlider } from '../components/MonoSlider';
import { checkAndApplyPwaUpdate } from '../utils/pwaUpdater';
import { webglRenderer } from '../engine/webglRenderer';
import {
  supportsAvifExport,
  supportsDirectoryPicker,
  triggerDownloadBlob,
} from '../utils/exportHelper';

export function SettingsView({
  hasPendingUpdate,
  remoteVersion,
}: {
  hasPendingUpdate: boolean;
  remoteVersion?: string | null;
}) {
  const settings = useAppStore((s) => s.settings);
  const customPresets = useAppStore((s) => s.customPresets);
  const favoriteIds = useAppStore((s) => s.favoriteIds);
  const photos = useAppStore((s) => s.photos);
  const activePhotoId = useAppStore((s) => s.activePhotoId);
  const saveDirectoryHandle = useAppStore((s) => s.saveDirectoryHandle);
  const setSaveDirectoryHandle = useAppStore((s) => s.setSaveDirectoryHandle);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const exportUserLibraryJson = useAppStore((s) => s.exportUserLibraryJson);
  const importUserLibraryJson = useAppStore((s) => s.importUserLibraryJson);

  const [avifSupported, setAvifSupported] = useState(true);
  useEffect(() => {
    void supportsAvifExport().then(setAvifSupported);
  }, []);

  const activePhoto = photos.find((p) => p.id === activePhotoId) ?? photos[0] ?? null;

  const [checking, setChecking] = useState(false);
  const [updateMsg, setUpdateMsg] = useState(
    hasPendingUpdate
      ? `Доступна новая версия ${remoteVersion ? `v${remoteVersion}` : ''} на GitHub Pages!`
      : `Установлена сборка v${__APP_VERSION__} (${__BUILD_ID__})`,
  );
  const [importStatus, setImportStatus] = useState<{ msg: string; isError?: boolean } | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (checking) return;
    setUpdateMsg(
      hasPendingUpdate
        ? `Доступна новая версия ${remoteVersion ? `v${remoteVersion}` : ''} на GitHub Pages!`
        : `Установлена сборка v${__APP_VERSION__} (${__BUILD_ID__})`,
    );
  }, [hasPendingUpdate, remoteVersion, checking]);

  const diag = useMemo(() => webglRenderer.getDiagnostics(), []);

  const handleUpdate = async () => {
    setChecking(true);
    setUpdateMsg('Проверка обновлений на GitHub Pages…');
    try {
      const res = await checkAndApplyPwaUpdate();
      if (res.status === 'updated') {
        setUpdateMsg('Обновление загружено! Перезапуск…');
      } else if (res.status === 'up-to-date') {
        setUpdateMsg(`У вас самая свежая версия v${res.remote?.version ?? __APP_VERSION__}.`);
      } else {
        setUpdateMsg('Нет сети — работает оффлайн-версия PWA.');
      }
    } catch {
      setUpdateMsg('Не удалось проверить обновления. Попробуйте позже.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="mono-appbar">
        <span className="text-xs font-semibold uppercase tracking-wider">Настройки и PWA</span>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar p-3.5 pb-6 space-y-3.5 text-xs">
        {/* GitHub PWA Update Card */}
        <section
          className={`p-3.5 rounded-xl border mono-surface space-y-2.5 ${
            hasPendingUpdate ? 'border-amber-400' : 'mono-border'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold">Обновление приложения (GitHub)</span>
            <span className="flex items-center gap-1.5 text-[10px] font-mono mono-text-success">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              v{__APP_VERSION__}
            </span>
          </div>
          <p className="text-[11px] mono-muted">{updateMsg}</p>
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleUpdate()}
            className="w-full py-2.5 rounded-xl mono-inv text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Проверка…' : 'Обновить версию с GitHub'}
          </button>
          <div className="pt-1 border-t mono-border flex items-center justify-between gap-2 text-[11px]">
            <a
              href="https://github.com/Nqam/mono-film-pwa"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 mono-muted hover:opacity-100"
            >
              <Github className="w-3.5 h-3.5" />
              <span>GitHub репозиторий</span>
              <ExternalLink className="w-3 h-3 opacity-60" />
            </a>
            <a
              href="https://github.com/Nqam/mono-film-pwa/actions"
              target="_blank"
              rel="noopener noreferrer"
              className="mono-muted hover:opacity-100 underline underline-offset-2"
            >
              Деплой / Логи
            </a>
          </div>
        </section>

        {/* Interface Customization */}
        <section className="p-3.5 rounded-xl border mono-border mono-surface space-y-3">
          <div className="text-[10px] uppercase tracking-wider mono-muted">Кастомизация интерфейса</div>

          <div className="flex items-center justify-between gap-2">
            <span>Тема</span>
            <div className="flex gap-1">
              {(
                [
                  { id: 'oled', label: 'OLED' },
                  { id: 'paper', label: 'Светлая' },
                  { id: 'system', label: 'Авто' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateSettings({ theme: t.id })}
                  className={`px-2.5 py-1 rounded-md text-[11px] border ${
                    settings.theme === t.id ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span>Шрифт UI</span>
            <div className="flex gap-1">
              {(
                [
                  { id: 'system', label: 'iOS' },
                  { id: 'sans', label: 'Sans' },
                  { id: 'serif', label: 'Serif' },
                  { id: 'mono', label: 'Mono' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updateSettings({ uiFont: f.id })}
                  className={`px-2 py-1 rounded-md text-[11px] border ${
                    settings.uiFont === f.id ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span>Акцент иконок</span>
            <div className="flex gap-1.5">
              {(
                [
                  { id: 'amber', color: '#f59e0b', label: 'Янтарный' },
                  { id: 'coral', color: '#fb7185', label: 'Коралловый' },
                  { id: 'sky', color: '#38bdf8', label: 'Небесный' },
                  { id: 'emerald', color: '#34d399', label: 'Изумрудный' },
                  { id: 'mono', color: '#a3a3a3', label: 'Монохром' },
                ] as const
              ).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-label={`Акцент ${a.label}`}
                  onClick={() => updateSettings({ accentPalette: a.id })}
                  className={`w-6 h-6 rounded-full border border-black/15 ${
                    settings.accentPalette === a.id
                      ? 'ring-2 ring-[var(--mono-fg)] ring-offset-2 ring-offset-[var(--mono-surface)]'
                      : ''
                  }`}
                  style={{ backgroundColor: a.color }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span>Сетки</span>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    studioGridCols:
                      settings.studioGridCols === 3 ? 4 : settings.studioGridCols === 4 ? 2 : 3,
                  })
                }
                className="px-2 py-1 rounded border mono-border"
              >
                Студия: {settings.studioGridCols}×
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    filterGridCols:
                      settings.filterGridCols === 3 ? 4 : settings.filterGridCols === 4 ? 2 : 3,
                  })
                }
                className="px-2 py-1 rounded border mono-border"
              >
                Фильтры: {settings.filterGridCols}×
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    batchGridCols:
                      settings.batchGridCols === 2 ? 3 : settings.batchGridCols === 3 ? 4 : 2,
                  })
                }
                className="px-2 py-1 rounded border mono-border"
              >
                Пакет: {settings.batchGridCols}×
              </button>
            </div>
          </div>
        </section>

        {/* Performance & Export */}
        <section className="p-3.5 rounded-xl border mono-border mono-surface space-y-3">
          <div className="text-[10px] uppercase tracking-wider mono-muted">Энергия, GPU и Экспорт</div>

          <div className="flex items-center justify-between gap-2">
            <span>Качество превью</span>
            <div className="flex gap-1">
              {(
                [
                  { id: 'eco', label: 'Эко' },
                  { id: 'balanced', label: 'Баланс' },
                  { id: 'max', label: 'Макс' },
                ] as const
              ).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => updateSettings({ previewQuality: q.id })}
                  className={`px-2 py-1 rounded-md text-[11px] border ${
                    settings.previewQuality === q.id
                      ? 'mono-inv font-semibold border-transparent'
                      : 'mono-border mono-muted'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span>Разрешение экспорта</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'original', label: 'Ориг. (50Мп)' },
                  { id: '4k', label: '4K' },
                  { id: '2k', label: '2K' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => updateSettings({ exportMaxResolution: r.id })}
                  className={`px-2.5 py-1.5 rounded-md text-[10px] border ${
                    settings.exportMaxResolution === r.id
                      ? 'mono-inv font-semibold border-transparent'
                      : 'mono-border mono-muted'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span>Формат сохранения</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'image/jpeg', label: 'JPEG' },
                  { id: 'image/webp', label: 'WebP' },
                  { id: 'image/png', label: 'PNG' },
                  { id: 'image/avif', label: 'AVIF' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => updateSettings({ exportFormat: fmt.id })}
                  className={`px-2.5 py-1.5 rounded-md text-[10px] border font-mono ${
                    settings.exportFormat === fmt.id
                      ? 'mono-inv font-semibold border-transparent'
                      : 'mono-border mono-muted'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          {settings.exportFormat === 'image/avif' && !avifSupported && (
            <p className="text-[10px] mono-text-warn">
              Браузер не поддерживает кодирование AVIF — при сохранении будет использован WebP/JPEG.
            </p>
          )}

          {settings.exportFormat !== 'image/png' && (
            <div className="space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span>Качество ({settings.exportFormat === 'image/jpeg' ? 'JPEG' : settings.exportFormat === 'image/webp' ? 'WebP' : 'AVIF'})</span>
                <span className="font-mono mono-muted">{Math.round(settings.exportQuality * 100)}%</span>
              </div>
              <MonoSlider
                min={75}
                max={100}
                value={Math.round(settings.exportQuality * 100)}
                defaultValue={95}
                onChange={(v) => updateSettings({ exportQuality: v / 100 })}
                onReset={() => updateSettings({ exportQuality: 0.95 })}
                ariaLabel="Качество сохранения"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span>Сохранение</span>
            <div className="flex gap-1">
              {(
                [
                  { id: 'auto', label: 'Авто' },
                  { id: 'download', label: 'В Галерею' },
                  { id: 'share', label: 'Поделиться' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => updateSettings({ exportSaveMode: m.id })}
                  className={`px-2 py-1 rounded-md text-[10px] border ${
                    settings.exportSaveMode === m.id
                      ? 'mono-inv font-semibold border-transparent'
                      : 'mono-border mono-muted'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {supportsDirectoryPicker() && (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">
                {saveDirectoryHandle ? `Папка: ${saveDirectoryHandle.name}` : 'Папка сохранения'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {saveDirectoryHandle && (
                  <button
                    type="button"
                    onClick={() => setSaveDirectoryHandle(null)}
                    className="text-[10px] mono-muted underline"
                  >
                    Сброс
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setFolderError(null);
                    try {
                      const picker = (
                        window as unknown as {
                          showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
                        }
                      ).showDirectoryPicker;
                      const dir = await picker({ mode: 'readwrite' });
                      setSaveDirectoryHandle(dir);
                    } catch (err) {
                      if ((err as Error)?.name !== 'AbortError') {
                        setFolderError('Не удалось выбрать эту папку (нет прав доступа).');
                      }
                    }
                  }}
                  className="px-2.5 py-1 rounded-md border mono-border text-[10px] flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" />
                  Выбрать папку
                </button>
              </div>
            </div>
          )}
          {folderError && <p className="text-[10px] mono-text-danger">{folderError}</p>}

          <p className="text-[10px] mono-muted leading-relaxed">
            На Android фото сохраняются напрямую в Галерею (альбом «Загрузки»). На iPhone — через меню «Поделиться» → «Сохранить изображение».
          </p>

          <div className="pt-1 border-t mono-border text-[10px] mono-muted flex justify-between">
            <span>Движок: {diag.webgl2 ? 'WebGL2 GPU' : 'Canvas2D'}</span>
            <span>
              {activePhoto
                ? `Фото: ${((activePhoto.width * activePhoto.height) / 1_000_000).toFixed(1)} Мп · `
                : ''}
              GPU: {diag.maxTextureSize}px
            </span>
          </div>
        </section>

        {/* Presets Backup */}
        <section className="p-3.5 rounded-xl border mono-border mono-surface space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider mono-muted">Мои пресеты и бэкап</span>
            <span className="text-[10px] font-mono mono-muted">
              Своих: {customPresets.length} · ★ {favoriteIds.length}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const json = exportUserLibraryJson();
                triggerDownloadBlob(
                  new Blob([json], { type: 'application/json' }),
                  'mono-presets-backup.json',
                );
              }}
              className="py-2 rounded-lg border mono-border flex items-center justify-center gap-1.5 text-[11px]"
            >
              <Download className="w-3.5 h-3.5" />
              Экспорт JSON
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="py-2 rounded-lg border mono-border flex items-center justify-center gap-1.5 text-[11px]"
            >
              <Upload className="w-3.5 h-3.5" />
              Импорт JSON
            </button>
          </div>
          {importStatus && (
            <p
              className={`text-[10px] ${
                importStatus.isError ? 'mono-text-danger' : 'mono-text-success'
              }`}
            >
              {importStatus.msg}
            </p>
          )}
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                try {
                  const res = importUserLibraryJson(await f.text());
                  setImportStatus({
                    msg: `Импортировано пресетов: ${res.addedPresets}, избранного: ${res.addedFavs}`,
                  });
                } catch {
                  setImportStatus({ msg: 'Ошибка чтения JSON-файла', isError: true });
                }
              }
              e.target.value = '';
            }}
          />
        </section>

        {/* iPhone Install Guide */}
        <section className="p-3.5 rounded-xl border mono-border mono-surface flex items-start gap-2.5 text-[11px] mono-muted">
          <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <p>
            Для установки на iPhone: откройте сайт в <strong>Safari</strong> → нажмите{' '}
            <strong>«Поделиться»</strong> → <strong>«На экран „Домой“»</strong>. Приложение будет
            запускаться на весь экран и работать без интернета.
          </p>
        </section>
      </div>
    </div>
  );
}
