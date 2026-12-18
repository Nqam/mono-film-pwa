import { Aperture, Grid2X2, Layers, Settings, SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { AppTab } from '../types/filter';

const TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'studio', label: 'Студия' },
  { id: 'filters', label: 'Фильтры' },
  { id: 'lab', label: 'Лаб' },
  { id: 'batch', label: 'Пакет' },
  { id: 'settings', label: 'Опции' },
];

export function BottomNav({ hasUpdate }: { hasUpdate?: boolean }) {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const renderIcon = (id: AppTab, active: boolean) => {
    const cls = 'w-5 h-5';
    switch (id) {
      case 'studio':
        return <Grid2X2 className={cls} strokeWidth={active ? 2 : 1.5} />;
      case 'filters':
        return <Aperture className={cls} strokeWidth={active ? 2 : 1.5} />;
      case 'lab':
        return <SlidersHorizontal className={cls} strokeWidth={active ? 2 : 1.5} />;
      case 'batch':
        return <Layers className={cls} strokeWidth={active ? 2 : 1.5} />;
      case 'settings':
        return <Settings className={cls} strokeWidth={active ? 2 : 1.5} />;
      default:
        return null;
    }
  };

  return (
    <nav
      aria-label="Основная навигация"
      className="mono-bottombar select-none"
    >
      {TABS.map((t) => {
        const active =
          activeTab === t.id || (t.id === 'filters' && activeTab === 'transform');
        return (
          <button
            key={t.id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => setActiveTab(t.id)}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] py-1 transition-opacity ${
              active ? 'opacity-100' : 'opacity-45 hover:opacity-75'
            }`}
          >
            {renderIcon(t.id, active)}
            {t.id === 'lab' && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-[28%] w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'var(--mono-accent)' }}
              />
            )}
            {t.id === 'settings' && hasUpdate && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-[28%] w-1.5 h-1.5 rounded-full bg-emerald-400"
              />
            )}
            <span className="text-[10px] tracking-wider uppercase font-medium">
              {t.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
