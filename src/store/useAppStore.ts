import { create } from 'zustand';
import { del as idbDel, get as idbGet, keys as idbKeys, set as idbSet } from 'idb-keyval';
import { BUILTIN_PRESETS } from '../data/presets';
import {
  cloneFilterParams,
  createFilterParams,
  DEFAULT_FILTER_PARAMS,
  DEFAULT_SETTINGS,
  type AppSettings,
  type AppTab,
  type FilterParams,
  type ImportedLut,
  type PhotoItem,
  type Preset,
  type TransformParams,
} from '../types/filter';
import {
  createDemoPhotos,
  decodeBlobToCanvases,
  loadPhotoFile,
  restorePhotoFromBlob,
  thumbPreviewCache,
  type PersistedPhotoMeta,
} from '../engine/imageLoader';
import { cancelThumbJobs } from '../engine/thumbQueue';
import { webglRenderer } from '../engine/webglRenderer';

const STORAGE_KEY_LIBRARY = 'mono_user_library_v1';
const STORAGE_KEY_LUTS = 'mono_luts_v1';
const STORAGE_KEY_SESSION = 'mono_session_v1';
const photoBlobKey = (id: string) => `mono_photo_blob_${id}`;

interface PersistedSession {
  activePhotoId: string | null;
  activeTab: AppTab;
  items: PersistedPhotoMeta[];
}

interface PersistedPhotoBlob {
  bytes: ArrayBuffer;
  type: string;
}

interface PersistedLibrary {
  customPresets: Preset[];
  favoriteIds: string[];
  settings: AppSettings;
  // Legacy inline LUT storage (migrated automatically to STORAGE_KEY_LUTS)
  importedLuts?: Array<{ id: string; name: string; size: number; data: number[] | Uint8Array }>;
}

interface AppState {
  hydrated: boolean;
  activeTab: AppTab;
  photos: PhotoItem[];
  activePhotoId: string | null;
  selectedPhotoIds: string[];
  isImporting: boolean;

  customPresets: Preset[];
  favoriteIds: string[];
  importedLuts: ImportedLut[];
  settings: AppSettings;
  saveDirectoryHandle: FileSystemDirectoryHandle | null;

  // Actions
  setSaveDirectoryHandle: (handle: FileSystemDirectoryHandle | null) => void;
  hydrate: () => Promise<void>;
  setActiveTab: (tab: AppTab) => void;
  importFiles: (
    files: FileList | File[],
    options?: { navigate?: boolean },
  ) => Promise<{ added: number; failed: number }>;
  loadDemoPhotos: () => Promise<void>;
  selectPhoto: (id: string) => void;
  togglePhotoSelection: (id: string) => void;
  selectAllPhotos: () => void;
  clearPhotoSelection: () => void;
  removePhotos: (ids: string[]) => Promise<void>;
  clearAllPhotos: () => Promise<void>;

  applyPresetToPhoto: (photoId: string, presetId: string) => void;
  setPhotoIntensity: (photoId: string, intensity: number) => void;
  forkPresetToLab: (presetId: string) => void;
  updateActiveLabParams: (updater: (prev: FilterParams) => FilterParams) => void;
  resetActiveLabParams: () => void;
  updateActiveTransform: (updater: (prev: TransformParams) => TransformParams) => void;

  saveCustomPreset: (meta: {
    code: string;
    name: string;
    accentColor: string;
    forkedFrom?: string;
  }) => Preset | null;
  updateCustomPreset: (
    id: string,
    patch: { code?: string; name?: string; accentColor?: string; params?: FilterParams },
  ) => void;
  deleteCustomPreset: (id: string) => void;
  toggleFavorite: (presetId: string) => void;
  addImportedLut: (lut: ImportedLut) => void;
  deleteImportedLut: (id: string) => void;

  applyPresetToBatch: (photoIds: string[], presetId: string, intensity?: number) => void;
  setBatchIntensity: (photoIds: string[], intensity: number) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;

  exportUserLibraryJson: () => string;
  importUserLibraryJson: (jsonText: string) => { addedPresets: number; addedFavs: number };
}

let sessionClearGen = 0;
let hydrateStarted = false;
const deletedPhotoIds = new Set<string>();

async function savePhotoBlobToIdb(photo: PhotoItem, gen: number): Promise<void> {
  try {
    const bytes = await photo.file.arrayBuffer();
    // Skip writing if photo was deleted or session cleared while reading bytes
    if (gen !== sessionClearGen || deletedPhotoIds.has(photo.id)) return;
    const record: PersistedPhotoBlob = {
      bytes,
      type: photo.file.type || 'image/jpeg',
    };
    await idbSet(photoBlobKey(photo.id), record);
    if (gen !== sessionClearGen || deletedPhotoIds.has(photo.id)) {
      await idbDel(photoBlobKey(photo.id)).catch(() => {});
    }
  } catch {
    // Ignore quota errors gracefully
  }
}

function buildSessionPayload(state: AppState): PersistedSession {
  return {
    activePhotoId: state.activePhotoId,
    activeTab: state.activeTab,
    items: state.photos.map((p) => ({
      id: p.id,
      name: p.name,
      width: p.width,
      height: p.height,
      presetId: p.presetId,
      intensity: p.intensity,
      customParams: p.customParams,
      transform: p.transform,
      createdAt: p.createdAt,
    })),
  };
}

let sessionSaveTimer: number | null = null;
function scheduleSessionSave(getState: () => AppState): void {
  if (sessionSaveTimer !== null) {
    window.clearTimeout(sessionSaveTimer);
  }
  sessionSaveTimer = window.setTimeout(() => {
    sessionSaveTimer = null;
    void idbSet(STORAGE_KEY_SESSION, buildSessionPayload(getState())).catch(() => {});
  }, 250);
}

export function flushSessionSave(): void {
  if (sessionSaveTimer !== null) {
    window.clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
  }
  const st = useAppStore.getState();
  if (!st.hydrated) return;
  void idbSet(STORAGE_KEY_SESSION, buildSessionPayload(st)).catch(() => {});
}
let librarySaveTimer: number | null = null;
function schedulePersistLibrary(getState: () => AppState): void {
  if (librarySaveTimer !== null) {
    window.clearTimeout(librarySaveTimer);
  }
  librarySaveTimer = window.setTimeout(() => {
    librarySaveTimer = null;
    void persistLibrary(getState());
  }, 300);
}

async function persistLibrary(state: AppState) {
  try {
    const payload: PersistedLibrary = {
      customPresets: state.customPresets,
      favoriteIds: state.favoriteIds,
      settings: state.settings,
    };
    await idbSet(STORAGE_KEY_LIBRARY, payload);
  } catch {
    // Ignore quota errors gracefully
  }
}

async function persistLuts(luts: ImportedLut[]) {
  try {
    // Store typed Uint8Array directly via structured clone (avoids 8x JS number array overhead)
    await idbSet(
      STORAGE_KEY_LUTS,
      luts.map((l) => ({
        id: l.id,
        name: l.name,
        size: l.size,
        data: l.data,
      })),
    );
  } catch {
    // Ignore quota errors gracefully
  }
}

function normalizeCustomPreset(raw: Preset): Preset {
  return {
    ...raw,
    category: 'custom',
    isCustom: true,
    params: createFilterParams(raw.params),
  };
}

function getActivePhoto(state: AppState): PhotoItem | undefined {
  return state.photos.find((p) => p.id === state.activePhotoId) ?? state.photos[0];
}

export const useAppStore = create<AppState>((set, get) => ({
  hydrated: false,
  activeTab: 'studio',
  photos: [],
  activePhotoId: null,
  selectedPhotoIds: [],
  isImporting: false,

  customPresets: [],
  favoriteIds: ['a6', 'm5', 'kp4', '800t', 'b5', 'tx4'],
  importedLuts: [],
  settings: DEFAULT_SETTINGS,
  saveDirectoryHandle: null,

  setSaveDirectoryHandle: (handle) => set({ saveDirectoryHandle: handle }),

  hydrate: async () => {
    if (hydrateStarted) return;
    hydrateStarted = true;
    try {
      navigator.storage?.persist?.().catch(() => {});
      const [savedLib, savedLuts, savedSession] = await Promise.all([
        idbGet<PersistedLibrary>(STORAGE_KEY_LIBRARY),
        idbGet<ImportedLut[]>(STORAGE_KEY_LUTS),
        idbGet<PersistedSession>(STORAGE_KEY_SESSION),
      ]);

      const settings = savedLib?.settings
        ? { ...DEFAULT_SETTINGS, ...savedLib.settings }
        : DEFAULT_SETTINGS;

      let loadedLuts: ImportedLut[] = [];
      if (Array.isArray(savedLuts)) {
        loadedLuts = savedLuts.map((l) => ({
          id: l.id,
          name: l.name,
          size: l.size,
          data: l.data instanceof Uint8Array ? l.data : new Uint8Array(l.data),
        }));
      } else if (Array.isArray(savedLib?.importedLuts) && savedLib.importedLuts.length > 0) {
        // Migrate legacy inline LUTs to dedicated IDB key
        loadedLuts = savedLib.importedLuts.map((l) => ({
          id: l.id,
          name: l.name,
          size: l.size,
          data: l.data instanceof Uint8Array ? l.data : new Uint8Array(l.data),
        }));
        void persistLuts(loadedLuts);
      }

      if (savedLib || loadedLuts.length > 0) {
        set({
          customPresets: Array.isArray(savedLib?.customPresets)
            ? savedLib.customPresets.filter((p) => p && p.id && p.params).map(normalizeCustomPreset)
            : [],
          favoriteIds: Array.isArray(savedLib?.favoriteIds)
            ? savedLib.favoriteIds
            : ['a6', 'm5', 'kp4', '800t', 'b5', 'tx4'],
          settings,
          importedLuts: loadedLuts,
        });
      }

      if (savedSession && Array.isArray(savedSession.items) && savedSession.items.length > 0) {
        set({ isImporting: true });
        try {
          const restored: PhotoItem[] = [];
          for (const meta of savedSession.items) {
            if (deletedPhotoIds.has(meta.id)) continue;
            try {
              const blobRec = await idbGet<PersistedPhotoBlob>(photoBlobKey(meta.id));
              if (!blobRec?.bytes) continue;
              const blob = new Blob([blobRec.bytes], { type: blobRec.type || 'image/jpeg' });
              restored.push(await restorePhotoFromBlob(blob, meta, settings.previewQuality));
            } catch {
              // Skip corrupted entry
            }
          }
          if (restored.length > 0) {
            set((state) => {
              // Merge instead of overwriting any photos imported while hydrating
              const existingIds = new Set(state.photos.map((p) => p.id));
              const newOnes = restored.filter((p) => !existingIds.has(p.id));
              const merged = [...state.photos, ...newOnes];
              const validActive =
                state.activePhotoId && merged.some((p) => p.id === state.activePhotoId)
                  ? state.activePhotoId
                  : merged.some((p) => p.id === savedSession.activePhotoId)
                    ? savedSession.activePhotoId
                    : merged[0].id;
              return {
                photos: merged,
                activePhotoId: validActive,
                activeTab: state.photos.length > 0 ? state.activeTab : savedSession.activeTab || 'studio',
              };
            });
          }
        } finally {
          set({ isImporting: false });
        }
      }

      // Prune orphaned mono_photo_blob_* records asynchronously
      void idbKeys()
        .then((allKeys) => {
          const liveIds = new Set(get().photos.map((p) => p.id));
          const orphans = allKeys.filter(
            (k): k is string =>
              typeof k === 'string' &&
              k.startsWith('mono_photo_blob_') &&
              !liveIds.has(k.slice('mono_photo_blob_'.length)),
          );
          if (orphans.length > 0) {
            return Promise.all(orphans.map((k) => idbDel(k).catch(() => {})));
          }
        })
        .catch(() => {});
    } catch {
      // Fallback to defaults
    }
    set({ hydrated: true });
  },

  setActiveTab: (tab) => {
    set({ activeTab: tab });
    scheduleSessionSave(get);
  },

  importFiles: async (fileList, options) => {
    const navigate = options?.navigate !== false;
    const files = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith('image/') ||
        /\.(jpe?g|png|webp|heic|heif|hif|avif|bmp)$/i.test(f.name),
    );
    if (files.length === 0) return { added: 0, failed: 0 };

    set({ isImporting: true });
    let failed = 0;
    const gen = sessionClearGen;
    try {
      const quality = get().settings.previewQuality;
      const loaded: PhotoItem[] = [];
      for (const file of files) {
        try {
          const item = await loadPhotoFile(file, quality);
          loaded.push(item);
          void savePhotoBlobToIdb(item, gen);
        } catch {
          failed++;
        }
      }
      if (loaded.length > 0) {
        set((state) => {
          const nextPhotos = [...loaded, ...state.photos];
          return {
            photos: nextPhotos,
            activePhotoId: navigate ? loaded[0].id : state.activePhotoId ?? loaded[0].id,
            activeTab: navigate
              ? loaded.length === 1
                ? 'filters'
                : 'studio'
              : state.activeTab,
          };
        });
        scheduleSessionSave(get);
      }
      return { added: loaded.length, failed };
    } finally {
      set({ isImporting: false });
    }
  },

  loadDemoPhotos: async () => {
    set({ isImporting: true });
    const gen = sessionClearGen;
    try {
      const demos = await createDemoPhotos();
      for (const d of demos) {
        void savePhotoBlobToIdb(d, gen);
      }
      set((state) => ({
        photos: [...demos, ...state.photos],
        activePhotoId: demos[0].id,
        activeTab: 'filters',
      }));
      scheduleSessionSave(get);
    } finally {
      set({ isImporting: false });
    }
  },

  selectPhoto: (id) => {
    set({ activePhotoId: id });
    scheduleSessionSave(get);
  },

  togglePhotoSelection: (id) =>
    set((state) => ({
      selectedPhotoIds: state.selectedPhotoIds.includes(id)
        ? state.selectedPhotoIds.filter((x) => x !== id)
        : [...state.selectedPhotoIds, id],
    })),

  selectAllPhotos: () =>
    set((state) => ({ selectedPhotoIds: state.photos.map((p) => p.id) })),

  clearPhotoSelection: () => set({ selectedPhotoIds: [] }),

  removePhotos: async (ids) => {
    if (ids.length === 0) return;
    const removeSet = new Set(ids);
    for (const id of ids) deletedPhotoIds.add(id);
    cancelThumbJobs(ids);

    const toRemove = get().photos.filter((p) => removeSet.has(p.id));
    for (const p of toRemove) {
      p.thumbSource.width = 0;
      p.thumbSource.height = 0;
      p.previewSource.width = 0;
      p.previewSource.height = 0;
      webglRenderer.invalidateCacheKey(p.id);
      thumbPreviewCache.deleteByPrefix(`${p.id}:`);
    }
    set((state) => {
      const remaining = state.photos.filter((p) => !removeSet.has(p.id));
      const nextActive =
        state.activePhotoId && !removeSet.has(state.activePhotoId)
          ? state.activePhotoId
          : remaining[0]?.id ?? null;
      return {
        photos: remaining,
        activePhotoId: nextActive,
        selectedPhotoIds: state.selectedPhotoIds.filter((id) => !removeSet.has(id)),
      };
    });
    scheduleSessionSave(get);
    await Promise.all(toRemove.map((p) => idbDel(photoBlobKey(p.id)).catch(() => {})));
  },

  clearAllPhotos: async () => {
    sessionClearGen++;
    if (sessionSaveTimer !== null) {
      window.clearTimeout(sessionSaveTimer);
      sessionSaveTimer = null;
    }
    cancelThumbJobs();
    const allPhotos = get().photos;
    for (const p of allPhotos) {
      deletedPhotoIds.add(p.id);
      p.thumbSource.width = 0;
      p.thumbSource.height = 0;
      p.previewSource.width = 0;
      p.previewSource.height = 0;
    }
    webglRenderer.clearAllSourceTextures();
    thumbPreviewCache.clear();
    set({
      photos: [],
      activePhotoId: null,
      selectedPhotoIds: [],
      activeTab: 'studio',
    });
    await Promise.all([
      idbDel(STORAGE_KEY_SESSION).catch(() => {}),
      ...allPhotos.map((p) => idbDel(photoBlobKey(p.id)).catch(() => {})),
    ]);
  },

  applyPresetToPhoto: (photoId, presetId) => {
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === photoId
          ? { ...p, presetId, customParams: null, intensity: 100 }
          : p,
      ),
    }));
    scheduleSessionSave(get);
  },

  setPhotoIntensity: (photoId, intensity) => {
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === photoId ? { ...p, intensity } : p,
      ),
    }));
    scheduleSessionSave(get);
  },

  forkPresetToLab: (presetId) => {
    const state = get();
    const all = [...state.customPresets, ...BUILTIN_PRESETS];
    const preset = all.find((x) => x.id === presetId);
    const active = getActivePhoto(state);
    if (!active) return;

    const baseParams = preset
      ? cloneFilterParams(preset.params)
      : cloneFilterParams(DEFAULT_FILTER_PARAMS);

    set({
      activePhotoId: active.id,
      photos: state.photos.map((p) =>
        p.id === active.id
          ? { ...p, presetId: preset?.id ?? 'orig', customParams: baseParams, intensity: 100 }
          : p,
      ),
      activeTab: 'lab',
    });
    scheduleSessionSave(get);
  },

  updateActiveLabParams: (updater) => {
    set((state) => {
      const active = getActivePhoto(state);
      if (!active) return state;
      const all = [...state.customPresets, ...BUILTIN_PRESETS];
      const preset = all.find((x) => x.id === active.presetId);
      const currentParams = active.customParams
        ? active.customParams
        : cloneFilterParams(preset?.params ?? DEFAULT_FILTER_PARAMS);
      const nextParams = updater(cloneFilterParams(currentParams));
      return {
        activePhotoId: active.id,
        photos: state.photos.map((p) =>
          p.id === active.id ? { ...p, customParams: nextParams } : p,
        ),
      };
    });
    scheduleSessionSave(get);
  },

  resetActiveLabParams: () => {
    set((state) => {
      const active = getActivePhoto(state);
      if (!active) return state;
      return {
        activePhotoId: active.id,
        photos: state.photos.map((p) =>
          p.id === active.id
            ? { ...p, presetId: 'orig', customParams: cloneFilterParams(DEFAULT_FILTER_PARAMS), intensity: 100 }
            : p,
        ),
      };
    });
    scheduleSessionSave(get);
  },

  updateActiveTransform: (updater) => {
    set((state) => {
      const active = getActivePhoto(state);
      if (!active) return state;
      return {
        activePhotoId: active.id,
        photos: state.photos.map((p) =>
          p.id === active.id ? { ...p, transform: updater(p.transform) } : p,
        ),
      };
    });
    scheduleSessionSave(get);
  },

  saveCustomPreset: ({ code, name, accentColor, forkedFrom }) => {
    const state = get();
    const active = getActivePhoto(state);
    if (!active) return null;

    const all = [...state.customPresets, ...BUILTIN_PRESETS];
    const activePreset = all.find((x) => x.id === active.presetId);
    const params = active.customParams
      ? cloneFilterParams(active.customParams)
      : cloneFilterParams(activePreset?.params ?? DEFAULT_FILTER_PARAMS);

    const newPreset: Preset = {
      id: `my_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: (code.trim() || 'MY').toUpperCase().slice(0, 6),
      name: name.trim() || 'Мой пресет',
      category: 'custom',
      description: forkedFrom ? `Создан на базе ${forkedFrom}` : 'Авторский пресет',
      accentColor: accentColor || '#f59e0b',
      params,
      isCustom: true,
      forkedFrom,
      createdAt: Date.now(),
    };

    set({
      activePhotoId: active.id,
      customPresets: [newPreset, ...state.customPresets],
      favoriteIds: state.favoriteIds.includes(newPreset.id)
        ? state.favoriteIds
        : [newPreset.id, ...state.favoriteIds],
      photos: state.photos.map((p) =>
        p.id === active.id ? { ...p, presetId: newPreset.id, customParams: null } : p,
      ),
    });
    schedulePersistLibrary(get);
    scheduleSessionSave(get);
    return newPreset;
  },

  updateCustomPreset: (id, patch) => {
    set((state) => {
      const active = getActivePhoto(state);
      const nextParams = patch.params
        ? cloneFilterParams(patch.params)
        : active?.customParams
          ? cloneFilterParams(active.customParams)
          : undefined;
      return {
        customPresets: state.customPresets.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(patch.code !== undefined
                  ? { code: (patch.code.trim() || p.code).toUpperCase().slice(0, 6) }
                  : {}),
                ...(patch.name !== undefined ? { name: patch.name.trim() || p.name } : {}),
                ...(patch.accentColor !== undefined ? { accentColor: patch.accentColor } : {}),
                ...(nextParams ? { params: nextParams } : {}),
              }
            : p,
        ),
        photos:
          active && active.presetId === id
            ? state.photos.map((ph) =>
                ph.id === active.id ? { ...ph, customParams: null } : ph,
              )
            : state.photos,
      };
    });
    thumbPreviewCache.clear();
    schedulePersistLibrary(get);
    scheduleSessionSave(get);
  },

  deleteCustomPreset: (id) => {
    set((state) => ({
      customPresets: state.customPresets.filter((p) => p.id !== id),
      favoriteIds: state.favoriteIds.filter((fid) => fid !== id),
      photos: state.photos.map((p) =>
        p.presetId === id ? { ...p, presetId: 'orig' } : p,
      ),
    }));
    schedulePersistLibrary(get);
    scheduleSessionSave(get);
  },

  toggleFavorite: (presetId) => {
    set((state) => ({
      favoriteIds: state.favoriteIds.includes(presetId)
        ? state.favoriteIds.filter((id) => id !== presetId)
        : [presetId, ...state.favoriteIds],
    }));
    schedulePersistLibrary(get);
  },

  addImportedLut: (lut) => {
    set((state) => ({
      importedLuts: [lut, ...state.importedLuts],
    }));
    void persistLuts(get().importedLuts);
  },

  deleteImportedLut: (id) => {
    webglRenderer.clearActiveLut();
    set((state) => ({
      importedLuts: state.importedLuts.filter((l) => l.id !== id),
      customPresets: state.customPresets.map((p) =>
        p.params.lutId === id ? { ...p, params: { ...p.params, lutId: undefined } } : p,
      ),
      photos: state.photos.map((ph) =>
        ph.customParams?.lutId === id
          ? { ...ph, customParams: { ...ph.customParams, lutId: undefined } }
          : ph,
      ),
    }));
    thumbPreviewCache.clear();
    void persistLuts(get().importedLuts);
    schedulePersistLibrary(get);
    scheduleSessionSave(get);
  },

  applyPresetToBatch: (photoIds, presetId, intensity = 100) => {
    const idSet = new Set(photoIds);
    set((state) => ({
      photos: state.photos.map((p) =>
        idSet.has(p.id)
          ? { ...p, presetId, customParams: null, intensity }
          : p,
      ),
    }));
    scheduleSessionSave(get);
  },

  setBatchIntensity: (photoIds, intensity) => {
    const idSet = new Set(photoIds);
    set((state) => ({
      photos: state.photos.map((p) =>
        idSet.has(p.id) ? { ...p, intensity } : p,
      ),
    }));
    scheduleSessionSave(get);
  },

  updateSettings: (partial) => {
    const prevQuality = get().settings.previewQuality;
    set((state) => ({
      settings: { ...state.settings, ...partial },
    }));
    schedulePersistLibrary(get);

    // Rebuild previewSource canvases for loaded photos when previewQuality changes
    if (partial.previewQuality && partial.previewQuality !== prevQuality) {
      const nextQuality = partial.previewQuality;
      const gen = sessionClearGen;
      void (async () => {
        const snapshot = get().photos;
        for (const ph of snapshot) {
          if (gen !== sessionClearGen || deletedPhotoIds.has(ph.id)) break;
          try {
            const { previewSource, thumbSource } = await decodeBlobToCanvases(ph.file, nextQuality);
            thumbSource.width = 0;
            thumbSource.height = 0;
            if (gen !== sessionClearGen || deletedPhotoIds.has(ph.id)) {
              previewSource.width = 0;
              previewSource.height = 0;
              break;
            }
            webglRenderer.invalidateCacheKey(ph.id);
            set((st) => ({
              photos: st.photos.map((item) => {
                if (item.id !== ph.id) return item;
                item.previewSource.width = 0;
                item.previewSource.height = 0;
                return { ...item, previewSource };
              }),
            }));
          } catch {
            // Keep existing previewSource if re-decode fails
          }
        }
      })();
    }
  },

  exportUserLibraryJson: () => {
    const s = get();
    return JSON.stringify(
      {
        app: 'MONO',
        version: 1,
        exportedAt: new Date().toISOString(),
        favoriteIds: s.favoriteIds,
        customPresets: s.customPresets,
        settings: s.settings,
      },
      null,
      2,
    );
  },

  importUserLibraryJson: (jsonText) => {
    const parsed = JSON.parse(jsonText) as Partial<PersistedLibrary>;
    const existingIds = new Set(get().customPresets.map((p) => p.id));
    const existingFavs = new Set(get().favoriteIds);
    const incomingPresets = Array.isArray(parsed.customPresets)
      ? parsed.customPresets
          .filter((p) => p && p.id && p.params && !existingIds.has(p.id))
          .map(normalizeCustomPreset)
      : [];
    const incomingFavs = Array.isArray(parsed.favoriteIds)
      ? parsed.favoriteIds.filter((id) => typeof id === 'string' && !existingFavs.has(id))
      : [];

    set((state) => ({
      customPresets: [...incomingPresets, ...state.customPresets],
      favoriteIds: Array.from(new Set([...state.favoriteIds, ...incomingFavs])),
    }));
    schedulePersistLibrary(get);
    return { addedPresets: incomingPresets.length, addedFavs: incomingFavs.length };
  },
}));

export function resolveEffectiveParams(
  photo: PhotoItem,
  customPresets: Preset[],
): FilterParams {
  if (photo.customParams) return photo.customParams;
  const all = [...customPresets, ...BUILTIN_PRESETS];
  const found = all.find((p) => p.id === photo.presetId);
  return found ? found.params : DEFAULT_FILTER_PARAMS;
}
