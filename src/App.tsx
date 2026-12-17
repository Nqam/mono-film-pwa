import { useEffect, useState } from 'react';
import { useAppStore } from './store/useAppStore';
import { initPwaUpdater } from './utils/pwaUpdater';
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

  useEffect(() => {
    void hydrate();
    initPwaUpdater(() => setHasUpdate(true));
  }, [hydrate]);

  // Keep app shell locked to real visualViewport height (iOS Safari / Android Chrome / PWA)
  useEffect(() => {
    const updateViewportHeight = () => {
      const h = window.visualViewport?.height ?? window.innerHeight;
      document.documentElement.style.setProperty('--app-height', `${Math.round(h)}px`);
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };
    updateViewportHeight();
    window.addEventListener('resize', updateViewportHeight);
    window.visualViewport?.addEventListener('resize', updateViewportHeight);
    window.visualViewport?.addEventListener('scroll', updateViewportHeight);
    return () => {
      window.removeEventListener('resize', updateViewportHeight);
      window.visualViewport?.removeEventListener('resize', updateViewportHeight);
      window.visualViewport?.removeEventListener('scroll', updateViewportHeight);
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
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', resolved === 'oled' ? '#000000' : '#fafafa');
      }
      const metaAppleStatus = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
      if (metaAppleStatus) {
        metaAppleStatus.setAttribute('content', resolved === 'oled' ? 'black-translucent' : 'default');
      }
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme, settings.uiFont, settings.accentPalette]);

  return (
    <div
      style={{ height: 'var(--app-height, 100%)' }}
      className="w-full max-w-xl mx-auto flex flex-col mono-bg overflow-hidden sm:border-x mono-border"
    >
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'studio' && <StudioView />}
        {activeTab === 'filters' && <FilterGridView />}
        {activeTab === 'lab' && <ConstructorView />}
        {activeTab === 'transform' && <TransformView />}
        {activeTab === 'batch' && <BatchView />}
        {activeTab === 'settings' && <SettingsView hasPendingUpdate={hasUpdate} />}
      </main>
      <BottomNav hasUpdate={hasUpdate} />
    </div>
  );
}

export default App;
