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
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme, settings.uiFont, settings.accentPalette]);

  return (
    <div className="fixed inset-0 w-full max-w-xl mx-auto flex flex-col mono-bg overflow-hidden sm:border-x mono-border">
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
