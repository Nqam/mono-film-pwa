import { useEffect, useRef, useState } from 'react';
import { Eye, X, ZoomIn, ZoomOut } from 'lucide-react';
import { LiveCanvas } from './LiveCanvas';
import { pushBackHandler } from '../utils/backHandler';
import type { FilterParams, ImportedLut, TransformParams } from '../types/filter';

interface FullscreenPreviewModalProps {
  open: boolean;
  onClose: () => void;
  photoId: string;
  source: HTMLCanvasElement;
  params: FilterParams;
  intensity: number;
  transform?: TransformParams;
  lut?: ImportedLut;
  label?: string;
}

export function FullscreenPreviewModal({
  open,
  onClose,
  photoId,
  source,
  params,
  intensity,
  transform,
  lut,
  label,
}: FullscreenPreviewModalProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compareOriginal, setCompareOriginal] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      setZoom((z) => (z === 1 ? z : 1));
      setPan((p) => (p.x === 0 && p.y === 0 ? p : { x: 0, y: 0 }));
      setCompareOriginal(false);
      return;
    }
    const unregisterBack = pushBackHandler(() => onCloseRef.current());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Полноэкранный просмотр"
      className="fixed inset-0 z-50 bg-black text-white flex flex-col select-none"
    >
      {/* Top Floating Bar */}
      <div
        style={{
          paddingTop: 'max(12px, calc(env(safe-area-inset-top, 0px) + 8px))',
          paddingLeft: 'max(14px, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(14px, env(safe-area-inset-right, 0px))',
        }}
        className="flex items-center justify-between gap-3 pb-2 shrink-0"
      >
        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-mono tracking-wide truncate ${
            compareOriginal
              ? 'bg-amber-400 text-black font-semibold'
              : 'bg-white/10 text-white/90 border border-white/15'
          }`}
        >
          {compareOriginal ? 'ОРИГИНАЛ (До фильтра)' : label || 'Просмотр'}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть полноэкранный режим"
          className="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center hover:bg-white/20 shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Fullscreen Canvas */}
      <div className="flex-1 min-h-0 p-2 flex items-center justify-center overflow-hidden">
        <LiveCanvas
          photoId={photoId}
          source={source}
          params={params}
          intensity={compareOriginal ? 0 : intensity}
          transform={transform}
          lut={lut}
          enableBeforeAfter={false}
          zoom={zoom}
          pan={pan}
          onZoomPanChange={(z, p) => {
            setZoom(z);
            setPan(p);
          }}
        />
      </div>

      {/* Bottom Floating Controls */}
      <div
        style={{
          paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
          paddingLeft: 'max(14px, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(14px, env(safe-area-inset-right, 0px))',
        }}
        className="flex items-center justify-between gap-3 pt-2 shrink-0"
      >
        <button
          type="button"
          onClick={() => setCompareOriginal(!compareOriginal)}
          className={`px-3.5 py-2 rounded-full text-xs font-medium flex items-center gap-1.5 border transition ${
            compareOriginal
              ? 'bg-amber-400 text-black border-transparent font-semibold'
              : 'bg-white/10 text-white border-white/15'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>{compareOriginal ? 'Оригинал' : 'До / После'}</span>
        </button>

        <div className="flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2 py-1">
          <button
            type="button"
            aria-label="Уменьшить масштаб"
            disabled={zoom <= 1}
            onClick={() => {
              const next = Math.max(1, Number((zoom - 0.5).toFixed(1)));
              if (next <= 1.01) {
                setPan({ x: 0, y: 0 });
              } else if (zoom > 1.01) {
                const scale = (next - 1) / (zoom - 1);
                setPan((p) => ({ x: p.x * scale, y: p.y * scale }));
              }
              setZoom(next);
            }}
            className="p-1.5 rounded-full disabled:opacity-35 hover:bg-white/10"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Сбросить масштаб"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className={`px-2 py-0.5 rounded-full text-[11px] font-mono transition ${
              zoom > 1.02
                ? 'bg-amber-400 text-black font-semibold'
                : 'text-white/85'
            }`}
          >
            {zoom > 1.02 ? `${zoom.toFixed(1)}× ✕` : '1.0×'}
          </button>
          <button
            type="button"
            aria-label="Увеличить масштаб"
            disabled={zoom >= 5}
            onClick={() => setZoom(Math.min(5, Number((zoom + 0.5).toFixed(1))))}
            className="p-1.5 rounded-full disabled:opacity-35 hover:bg-white/10"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
