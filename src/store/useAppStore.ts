import { create } from 'zustand';
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { BUILTIN_PRESETS } from '../data/presets';
import {
  cloneFilterParams,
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
  loadPhotoFile,
  restorePhotoFromBlob,
  thumbPreviewCache,
  type PersistedPhotoMeta,
} from '../engine/imageLoader';
import { webglRenderer } from '../engine/webglRenderer';

const STORAGE_KEY_LIBRARY = 'mono_user_library_v1';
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
  importedLuts: Array<{ id: string; name: string; size: number; data: number[] }>;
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
  importFiles: (files: FileList | File[]) => Promise<void>;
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
  deleteCustomPreset: (id: string) => void;
  toggleFavorite: (presetId: string) => void;
  addImportedLut: (lut: ImportedLut) => void;

  applyPresetToBatch: (photoIds: string[], presetId: string, intensity?: number) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;

  exportUserLibraryJson: () => string;
  importUserLibraryJson: (jsonText: string) => { addedPresets: number; addedFavs: number };
}

async function savePhotoBlobToIdb(photo: PhotoItem): Promise<void> {
  try {
    const bytes = await photo.file.arrayBuffer();
    const record: PersistedPhotoBlob = {
      bytes,
      type: photo.file.type || 'image/jpeg',
    };
    await idbSet(photoBlobKey(photo.id), record);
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
async function persistLibrary(state: AppState) {
  try {
    const payload: PersistedLibrary = {
      customPresets: state.customPresets,
      favoriteIds: state.favoriteIds,
      settings: state.settings,
      importedLuts: state.importedLuts.map((l) => ({
        id: l.id,
        name: l.name,
        size: l.size,
        data: Array.from(l.data),
      })),
    };
    await idbSet(STORAGE_KEY_LIBRARY, payload);
  } catch {
    // Ignore quota errors gracefully
  }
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
    try {
      navigator.storage?.persist?.().catch(() => {});
      const [savedLib, savedSession] = await Promise.all([
        idbGet<PersistedLibrary>(STORAGE_KEY_LIBRARY),
        idbGet<PersistedSession>(STORAGE_KEY_SESSION),
      ]);

      const settings = savedLib?.settings
        ? { ...DEFAULT_SETTINGS, ...savedLib.settings }
        : DEFAULT_SETTINGS;

      if (savedLib) {
        set({
          customPresets: Array.isArray(savedLib.customPresets) ? savedLib.customPresets : [],
          favoriteIds: Array.isArray(savedLib.favoriteIds)
            ? savedLib.favoriteIds
            : ['a6', 'm5', 'kp4', '800t', 'b5', 'tx4'],
          settings,
          importedLuts: Array.isArray(savedLib.importedLuts)
            ? savedLib.importedLuts.map((l) => ({
                id: l.id,
                name: l.name,
                size: l.size,
                data: new Uint8Array(l.data),
              }))
            : [],
        });
      }

      if (savedSession && Array.isArray(savedSession.items) && savedSession.items.length > 0) {
        set({ isImporting: true });
        try {
          const restored: PhotoItem[] = [];
          for (const meta of savedSession.items) {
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
            const validActive = restored.some((p) => p.id === savedSession.activePhotoId)
              ? savedSession.activePhotoId
              : restored[0].id;
            set({
              photos: restored,
              activePhotoId: validActive,
              activeTab: savedSession.activeTab || 'studio',
            });
          }
        } finally {
          set({ isImporting: false });
        }
      }
    } catch {
      // Fallback to defaults
    }
    set({ hydrated: true });
  },

  setActiveTab: (tab) => {
    set({ activeTab: tab });
    scheduleSessionSave(get);
  },

  importFiles: async (fileList) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|hif|avif|bmp)$/i.test(f.name));
    if (files.length === 0) return;

    set({ isImporting: true });
    try {
      const quality = get().settings.previewQuality;
      const loaded: PhotoItem[] = [];
      for (const file of files) {
        try {
          const item = await loadPhotoFile(file, quality);
          loaded.push(item);
          void savePhotoBlobToIdb(item);
        } catch {
          // Skip unreadable files without crashing batch
        }
      }
      if (loaded.length > 0) {
        set((state) => {
          const nextPhotos = [...loaded, ...state.photos];
          return {
            photos: nextPhotos,
            activePhotoId: loaded[0].id,
            activeTab: loaded.length === 1 ? 'filters' : 'studio',
          };
        });
        scheduleSessionSave(get);
      }
    } finally {
      set({ isImporting: false });
    }
  },

  loadDemoPhotos: async () => {
    set({ isImporting: true });
    try {
      const demos = await createDemoPhotos();
      for (const d of demos) {
        void savePhotoBlobToIdb(d);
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
    const removeSet = new Set(ids);
    const toRemove = get().photos.filter((p) => removeSet.has(p.id));
    for (const p of toRemove) {
      p.thumbSource.width = 1;
      p.thumbSource.height = 1;
      p.previewSource.width = 1;
      p.previewSource.height = 1;
      webglRenderer.invalidateCacheKey(p.id);
      void idbDel(photoBlobKey(p.id)).catch(() => {});
    }
    thumbPreviewCache.clear();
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
  },

  clearAllPhotos: async () => {
    const allPhotos = get().photos;
    for (const p of allPhotos) {
      p.thumbSource.width = 1;
      p.thumbSource.height = 1;
      p.previewSource.width = 1;
      p.previewSource.height = 1;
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
    const active = state.photos.find((p) => p.id === state.activePhotoId);
    if (!active) return;

    const baseParams = preset
      ? cloneFilterParams(preset.params)
      : cloneFilterParams(DEFAULT_FILTER_PARAMS);

    set({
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
      const active = state.photos.find((p) => p.id === state.activePhotoId);
      if (!active) return state;
      const all = [...state.customPresets, ...BUILTIN_PRESETS];
      const preset = all.find((x) => x.id === active.presetId);
      const currentParams = active.customParams
        ? active.customParams
        : cloneFilterParams(preset?.params ?? DEFAULT_FILTER_PARAMS);
      const nextParams = updater(cloneFilterParams(currentParams));
      return {
        photos: state.photos.map((p) =>
          p.id === active.id ? { ...p, customParams: nextParams } : p,
        ),
      };
    });
    scheduleSessionSave(get);
  },

  resetActiveLabParams: () => {
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === state.activePhotoId
          ? { ...p, presetId: 'orig', customParams: cloneFilterParams(DEFAULT_FILTER_PARAMS), intensity: 100 }
          : p,
      ),
    }));
    scheduleSessionSave(get);
  },

  updateActiveTransform: (updater) => {
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === state.activePhotoId ? { ...p, transform: updater(p.transform) } : p,
      ),
    }));
    scheduleSessionSave(get);
  },

  saveCustomPreset: ({ code, name, accentColor, forkedFrom }) => {
    const state = get();
    const active = state.photos.find((p) => p.id === state.activePhotoId);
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

    const nextState = {
      customPresets: [newPreset, ...state.customPresets],
      favoriteIds: state.favoriteIds.includes(newPreset.id)
        ? state.favoriteIds
        : [newPreset.id, ...state.favoriteIds],
      photos: state.photos.map((p) =>
        p.id === active.id ? { ...p, presetId: newPreset.id, customParams: null } : p,
      ),
    };
    set(nextState);
    void persistLibrary(get());
    scheduleSessionSave(get);
    return newPreset;
  },

  deleteCustomPreset: (id) => {
    set((state) => ({
      customPresets: state.customPresets.filter((p) => p.id !== id),
      favoriteIds: state.favoriteIds.filter((fid) => fid !== id),
    }));
    void persistLibrary(get());
  },

  toggleFavorite: (presetId) => {
    set((state) => ({
      favoriteIds: state.favoriteIds.includes(presetId)
        ? state.favoriteIds.filter((id) => id !== presetId)
        : [presetId, ...state.favoriteIds],
    }));
    void persistLibrary(get());
  },

  addImportedLut: (lut) => {
    set((state) => ({
      importedLuts: [lut, ...state.importedLuts],
    }));
    void persistLibrary(get());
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

  updateSettings: (partial) => {
    set((state) => ({
      settings: { ...state.settings, ...partial },
    }));
    void persistLibrary(get());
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
    const incomingPresets = Array.isArray(parsed.customPresets)
      ? parsed.customPresets.filter((p) => p && p.id && p.params && !existingIds.has(p.id))
      : [];
    const incomingFavs = Array.isArray(parsed.favoriteIds) ? parsed.favoriteIds : [];

    set((state) => ({
      customPresets: [...incomingPresets, ...state.customPresets],
      favoriteIds: Array.from(new Set([...state.favoriteIds, ...incomingFavs])),
    }));
    void persistLibrary(get());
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
