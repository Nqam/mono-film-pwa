import { useEffect, useRef, useState } from 'react';
import { flushSessionSave, useAppStore } from './store/useAppStore';
import {
  fetchRemoteVersion,
  initPwaUpdater,
  isRemoteNewer,
} from './utils/pwaUpdater';
import { invokeTopBackHandler } from './utils/backHandler';
import { BottomNav } from './components/BottomNav';
import { StudioView } from './views/StudioView';
import { FilterGridView } from './views/FilterGridView';
import { ConstructorView } from './views/ConstructorView';
import { TransformView } from './views/TransformView';
import { BatchView } from './views/BatchView';
import { SettingsView } from './views/SettingsView';

export function App() {
  const hydrated = useAppStore((s) => s.hydrated);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const settings = useAppStore((s) => s.settings);
  const hydrate = useAppStore((s) => s.hydrate);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [remoteVer, setRemoteVer] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [exitToast, setExitToast] = useState(false);
  const checkingRef = useRef(false);
  const remoteVerRef = useRef<string | null>(null);
  const lastBackAtRef = useRef(0);

  useEffect(() => {
    void hydrate();
    if (window.location.search.includes('v=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    initPwaUpdater((info) => {
      setHasUpdate(true);
      if (info?.version) {
        if (info.version !== remoteVerRef.current) {
          setBannerDismissed(false);
        }
        setRemoteVer(info.version);
        remoteVerRef.current = info.version;
      }
    });

    const checkRemote = async () => {
      if (checkingRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      checkingRef.current = true;
      try {
        const info = await fetchRemoteVersion();
        if (isRemoteNewer(info)) {
          setHasUpdate(true);
          if (info!.version !== remoteVerRef.current) {
            setBannerDismissed(false);
          }
          remoteVerRef.current = info!.version;
          setRemoteVer(info!.version);
        }
      } finally {
        checkingRef.current = false;
      }
    };

    void checkRemote();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void checkRemote();
      } else if (document.visibilityState === 'hidden') {
        flushSessionSave();
      }
    };
    const onPageShow = () => {
      void checkRemote();
    };
    const onPageHide = () => {
      flushSessionSave();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [hydrate]);

  // Guard against accidental Android back-swipe closing the PWA
  useEffect(() => {
    if (!window.history.state?.monoGuard) {
      window.history.pushState({ monoGuard: true }, '', window.location.href);
    }
    let toastTimer: number | null = null;
    let exiting = false;

    const onPopState = () => {
      if (exiting) return;
      // Close open modal/overlay first
      if (invokeTopBackHandler()) {
        window.history.pushState({ monoGuard: true }, '', window.location.href);
        return;
      }
      const curTab = useAppStore.getState().activeTab;
      if (curTab === 'transform' || curTab === 'lab') {
        useAppStore.getState().setActiveTab('filters');
        window.history.pushState({ monoGuard: true }, '', window.location.href);
        return;
      }
      if (curTab === 'filters' || curTab === 'batch' || curTab === 'settings') {
        useAppStore.getState().setActiveTab('studio');
        window.history.pushState({ monoGuard: true }, '', window.location.href);
        return;
      }

      const now = Date.now();
      if (now - lastBackAtRef.current < 1800) {
        exiting = true;
        window.removeEventListener('popstate', onPopState);
        window.history.back();
        return;
      }
      lastBackAtRef.current = now;
      window.history.pushState({ monoGuard: true }, '', window.location.href);
      setExitToast(true);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setExitToast(false), 1800);
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
    };
  }, []);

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
      {hasUpdate && !bannerDismissed && activeTab !== 'settings' && (
        <div
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 50px)' }}
          className="absolute left-3 right-3 z-40 rounded-xl bg-amber-400 text-black shadow-lg px-3 py-2 text-xs font-medium flex items-center justify-between gap-2"
        >
          <span>Доступно обновление {remoteVer ? `v${remoteVer}` : ''}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="px-3 py-1.5 min-h-[32px] rounded-lg bg-black text-white text-[11px] font-semibold"
            >
              Обновить →
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Скрыть"
              className="w-8 h-8 flex items-center justify-center rounded-lg font-bold"
            >
              ✕
            </button>
          </div>
        </div>
      )}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {!hydrated ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 select-none">
            <span className="text-lg font-bold tracking-[0.28em] uppercase">MONO</span>
            <span className="text-[11px] mono-muted">Восстановление сессии…</span>
          </div>
        ) : (
          <>
            {activeTab === 'studio' && <StudioView />}
            {activeTab === 'filters' && <FilterGridView />}
            {activeTab === 'lab' && <ConstructorView />}
            {activeTab === 'transform' && <TransformView />}
            {activeTab === 'batch' && <BatchView />}
            {activeTab === 'settings' && (
              <SettingsView hasPendingUpdate={hasUpdate} remoteVersion={remoteVer} />
            )}
          </>
        )}
      </main>
      <BottomNav hasUpdate={hasUpdate} />
      {exitToast && (
        <div
          style={{ bottom: 'calc(68px + env(safe-area-inset-bottom, 0px))' }}
          className="absolute left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-black/85 text-white text-[11px] border border-white/15 shadow-lg whitespace-nowrap pointer-events-none"
        >
          Смахните ещё раз, чтобы выйти
        </div>
      )}
    </div>
  );
}

export default App;
