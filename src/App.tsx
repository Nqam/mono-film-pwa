import { useEffect, useRef, useState } from 'react';
import { useAppStore } from './store/useAppStore';
import {
  checkAndApplyPwaUpdate,
  fetchRemoteVersion,
  initPwaUpdater,
  isRemoteNewer,
} from './utils/pwaUpdater';
import { BottomNav } from './components/BottomNav';
import { StudioView } from './views/StudioView';
import { FilterGridView } from './views/FilterGridView';
import { ConstructorView } from './views/ConstructorView';
import { TransformView } from './views/TransformView';
import { BatchView } from './views/BatchView';
import { SettingsView } from './views/SettingsView';

export function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const settings = useAppStore((s) => s.settings);
  const hydrate = useAppStore((s) => s.hydrate);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [remoteVer, setRemoteVer] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const lastCheckRef = useRef(0);

  useEffect(() => {
    void hydrate();
    if (window.location.search.includes('v=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    initPwaUpdater((info) => {
      setHasUpdate(true);
      if (info?.version) setRemoteVer(info.version);
    });

    const checkRemote = async () => {
      const now = Date.now();
      if (now - lastCheckRef.current < 180_000) return;
      lastCheckRef.current = now;
      const info = await fetchRemoteVersion();
      if (isRemoteNewer(info)) {
        setHasUpdate(true);
        setRemoteVer(info!.version);
      }
    };

    void checkRemote();
    const onVis = () => {
      if (document.visibilityState === 'visible') void checkRemote();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [hydrate]);

  // Sync theme, font, accent, and <meta name="theme-color">
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const resolved =
        settings.theme === 'system'
          ? media.matches
            ? 'oled'
            : 'paper'
          : settings.theme;
      const root = document.documentElement;
      root.classList.remove(
        'theme-oled',
        'theme-paper',
        'font-ui-system',
        'font-ui-sans',
        'font-ui-serif',
        'font-ui-mono',
        'accent-amber',
        'accent-coral',
        'accent-sky',
        'accent-emerald',
        'accent-mono',
      );
      root.classList.add(
        resolved === 'oled' ? 'theme-oled' : 'theme-paper',
        `font-ui-${settings.uiFont}`,
        `accent-${settings.accentPalette}`,
      );
      const metaTheme = document.getElementById('theme-color-meta');
      if (metaTheme) {
        metaTheme.setAttribute('content', resolved === 'oled' ? '#0c0c0c' : '#ffffff');
      }
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme, settings.uiFont, settings.accentPalette]);

  return (
    <div className="app-shell sm:border-x mono-border">
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'studio' && <StudioView />}
        {activeTab === 'filters' && <FilterGridView />}
        {activeTab === 'lab' && <ConstructorView />}
        {activeTab === 'transform' && <TransformView />}
        {activeTab === 'batch' && <BatchView />}
        {activeTab === 'settings' && <SettingsView hasPendingUpdate={hasUpdate} />}
      </main>
      {hasUpdate && !bannerDismissed && (
        <div className="px-3 py-2 bg-amber-400 text-black text-xs font-medium flex items-center justify-between gap-2 shrink-0 z-30">
          <span>Доступно обновление {remoteVer ? `v${remoteVer}` : ''} с GitHub</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void checkAndApplyPwaUpdate()}
              className="px-2.5 py-1 rounded bg-black text-white text-[11px] font-semibold"
            >
              Обновить
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Скрыть"
              className="px-1.5 py-0.5 font-bold"
            >
              ✕
            </button>
          </div>
        </div>
      )}
      <BottomNav hasUpdate={hasUpdate} />
    </div>
  );
}

export default App;
