import { useEffect, useRef, useState } from 'react';
import { webglRenderer } from '../engine/webglRenderer';
import { thumbPreviewCache } from '../engine/imageLoader';
import type { ImportedLut, Preset } from '../types/filter';

interface FilterTileProps {
  photoId: string;
  thumbSource: HTMLCanvasElement;
  preset: Preset;
  isActive: boolean;
  isFavorite: boolean;
  lut?: ImportedLut;
  onSelect: () => void;
  onToggleFav: () => void;
}

export function FilterTile({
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
  const [imgSrc, setImgSrc] = useState<string | null>(() =>
    thumbPreviewCache.get(`${photoId}:${preset.id}:${preset.createdAt ?? 0}`) ?? null,
  );
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    const cacheKey = `${photoId}:${preset.id}:${preset.createdAt ?? 0}`;
    const cached = thumbPreviewCache.get(cacheKey);
    if (cached) {
      setImgSrc(cached);
      return;
    }

    const raf = requestAnimationFrame(() => {
      const temp = document.createElement('canvas');
      webglRenderer.renderTo2DCanvas(
        `${photoId}_thumb_${thumbSource.width}x${thumbSource.height}`,
        thumbSource,
        temp,
        preset.params,
        100,
        lut,
      );
      const url = temp.toDataURL('image/jpeg', 0.82);
      temp.width = 1;
      temp.height = 1;
      thumbPreviewCache.set(cacheKey, url);
      setImgSrc(url);
    });
    return () => cancelAnimationFrame(raf);
  }, [isVisible, photoId, thumbSource, preset, lut]);

  return (
    <div
      ref={containerRef}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onSelect();
      }}
      className={`relative rounded-md overflow-hidden border text-left cursor-pointer transition select-none ${
        isActive ? 'border-amber-400 ring-1 ring-amber-400' : 'mono-border'
      }`}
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
      <div className="px-1.5 py-1 flex items-center justify-between mono-surface text-[10px] font-mono">
        <span className="flex items-center gap-1 font-semibold truncate">
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: preset.accentColor }}
          />
          {preset.code}
        </span>
        <button
          type="button"
          aria-label={isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFav();
          }}
          className={`px-0.5 leading-none ${
            isFavorite ? 'text-amber-400' : 'opacity-25 hover:opacity-70'
          }`}
        >
          ★
        </button>
      </div>
    </div>
  );
}
