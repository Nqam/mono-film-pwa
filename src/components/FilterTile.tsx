import { memo, useEffect, useRef, useState } from 'react';
import { enqueueThumbRender } from '../engine/thumbQueue';
import { thumbPreviewCache } from '../engine/imageLoader';
import type { ImportedLut, Preset } from '../types/filter';

interface FilterTileProps {
  photoId: string;
  thumbSource: HTMLCanvasElement;
  preset: Preset;
  isActive: boolean;
  isFavorite: boolean;
  lut?: ImportedLut;
  onSelect: (presetId: string) => void;
  onToggleFav: (presetId: string) => void;
}

export const FilterTile = memo(function FilterTile({
  photoId,
  thumbSource,
  preset,
  isActive,
  isFavorite,
  lut,
  onSelect,
  onToggleFav,
}: FilterTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cacheKey = `${photoId}:${preset.id}:${preset.createdAt ?? 0}`;
  const [imgSrc, setImgSrc] = useState<string | null>(
    () => thumbPreviewCache.get(cacheKey) ?? null,
  );
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    setImgSrc(thumbPreviewCache.get(cacheKey) ?? null);
  }, [cacheKey]);

  useEffect(() => {
    if (imgSrc) return;
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: '160px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [imgSrc]);

  useEffect(() => {
    if (!isVisible || imgSrc) return;
    return enqueueThumbRender({
      cacheKey,
      photoCacheKey: `${photoId}_thumb_${thumbSource.width}x${thumbSource.height}`,
      thumbSource,
      preset,
      lut,
      onDone: (url) => setImgSrc(url),
    });
  }, [isVisible, imgSrc, cacheKey, photoId, thumbSource, preset, lut]);

  return (
    <div
      ref={containerRef}
      className={`relative rounded-md overflow-hidden border text-left transition select-none ${
        isActive ? 'border-amber-400 ring-1 ring-amber-400' : 'mono-border'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(preset.id)}
        className="w-full block text-left"
        aria-label={`Фильтр ${preset.name}`}
      >
        <div className="aspect-square w-full mono-surface-2 overflow-hidden">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={preset.name}
              className="w-full h-full object-cover block"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full animate-pulse mono-surface-2" />
          )}
        </div>
        <div className="px-1.5 py-1 pr-7 flex items-center mono-surface text-[10px] font-mono">
          <span className="flex items-center gap-1 font-semibold truncate">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: preset.accentColor }}
            />
            {preset.code}
          </span>
        </div>
      </button>
      <button
        type="button"
        aria-label={isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
        onClick={() => onToggleFav(preset.id)}
        className={`absolute right-0 bottom-0 min-w-[26px] min-h-[24px] flex items-center justify-center text-[11px] leading-none ${
          isFavorite ? 'mono-text-warn' : 'opacity-30 hover:opacity-80'
        }`}
      >
        ★
      </button>
    </div>
  );
});
