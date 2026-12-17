import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';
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
  thumbPreviewCache,
} from '../engine/imageLoader';
import { webglRenderer } from '../engine/webglRenderer';

const STORAGE_KEY_LIBRARY = 'mono_user_library_v1';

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

  // Actions
  hydrate: () => Promise<void>;
  setActiveTab: (tab: AppTab) => void;
  importFiles: (files: FileList | File[]) => Promise<void>;
  loadDemoPhotos: () => Promise<void>;
  selectPhoto: (id: string) => void;
  togglePhotoSelection: (id: string) => void;
  selectAllPhotos: () => void;
  clearPhotoSelection: () => void;
  removePhotos: (ids: string[]) => void;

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

  hydrate: async () => {
    try {
      const saved = await idbGet<PersistedLibrary>(STORAGE_KEY_LIBRARY);
      if (saved) {
        set({
          customPresets: Array.isArray(saved.customPresets) ? saved.customPresets : [],
          favoriteIds: Array.isArray(saved.favoriteIds)
            ? saved.favoriteIds
            : ['a6', 'm5', 'kp4', '800t', 'b5', 'tx4'],
          settings: { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) },
          importedLuts: Array.isArray(saved.importedLuts)
            ? saved.importedLuts.map((l) => ({
                id: l.id,
                name: l.name,
                size: l.size,
                data: new Uint8Array(l.data),
              }))
            : [],
          hydrated: true,
        });
        return;
      }
    } catch {
      // Fallback to defaults
    }
    set({ hydrated: true });
  },

  setActiveTab: (tab) => set({ activeTab: tab }),

  importFiles: async (fileList) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|avif)$/i.test(f.name));
    if (files.length === 0) return;

    set({ isImporting: true });
    try {
      const quality = get().settings.previewQuality;
      const loaded: PhotoItem[] = [];
      for (const file of files) {
        try {
          loaded.push(await loadPhotoFile(file, quality));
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
      }
    } finally {
      set({ isImporting: false });
    }
  },

  loadDemoPhotos: async () => {
    set({ isImporting: true });
    try {
      const demos = await createDemoPhotos();
      set((state) => ({
        photos: [...demos, ...state.photos],
        activePhotoId: demos[0].id,
        activeTab: 'filters',
      }));
    } finally {
      set({ isImporting: false });
    }
  },

  selectPhoto: (id) => set({ activePhotoId: id }),

  togglePhotoSelection: (id) =>
    set((state) => ({
      selectedPhotoIds: state.selectedPhotoIds.includes(id)
        ? state.selectedPhotoIds.filter((x) => x !== id)
        : [...state.selectedPhotoIds, id],
    })),

  selectAllPhotos: () =>
    set((state) => ({ selectedPhotoIds: state.photos.map((p) => p.id) })),

  clearPhotoSelection: () => set({ selectedPhotoIds: [] }),

  removePhotos: (ids) =>
    set((state) => {
      const removeSet = new Set(ids);
      for (const id of ids) {
        webglRenderer.invalidateCacheKey(id);
      }
      thumbPreviewCache.clear();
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
    }),

  applyPresetToPhoto: (photoId, presetId) =>
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === photoId
          ? { ...p, presetId, customParams: null, intensity: 100 }
          : p,
      ),
    })),

  setPhotoIntensity: (photoId, intensity) =>
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === photoId ? { ...p, intensity } : p,
      ),
    })),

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
  },

  updateActiveLabParams: (updater) =>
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
    }),

  resetActiveLabParams: () =>
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === state.activePhotoId
          ? { ...p, presetId: 'orig', customParams: cloneFilterParams(DEFAULT_FILTER_PARAMS), intensity: 100 }
          : p,
      ),
    })),

  updateActiveTransform: (updater) =>
    set((state) => ({
      photos: state.photos.map((p) =>
        p.id === state.activePhotoId ? { ...p, transform: updater(p.transform) } : p,
      ),
    })),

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
