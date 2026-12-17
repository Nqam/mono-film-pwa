import { useEffect, useRef, useState } from 'react';
import { webglRenderer } from '../engine/webglRenderer';
import { compositeTransformAndText } from '../engine/transformCompositor';
import type { FilterParams, ImportedLut, TransformParams } from '../types/filter';

interface LiveCanvasProps {
  photoId: string;
  source: HTMLCanvasElement;
  params: FilterParams;
  intensity: number;
  transform?: TransformParams;
  lut?: ImportedLut;
  className?: string;
  enableBeforeAfter?: boolean;
  zoom?: number;
  pan?: { x: number; y: number };
  onZoomPanChange?: (nextZoom: number, nextPan: { x: number; y: number }) => void;
  onHistogram?: (hist: { r: number[]; g: number[]; b: number[] }) => void;
}

export function LiveCanvas({
  photoId,
  source,
  params,
  intensity,
  transform,
  lut,
  className = '',
  enableBeforeAfter = true,
  zoom = 1,
  pan = { x: 0, y: 0 },
  onZoomPanChange,
  onHistogram,
}: LiveCanvasProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const histTimerRef = useRef<number | null>(null);
  const lastHistAtRef = useRef<number>(0);
  const [showOriginal, setShowOriginal] = useState(false);

  const zoomStateRef = useRef({ zoom, pan, onZoomPanChange, enableBeforeAfter });
  zoomStateRef.current = { zoom, pan, onZoomPanChange, enableBeforeAfter };

  const clampPan = (z: number, p: { x: number; y: number }) => {
    if (z <= 1.02 || !wrapRef.current) return { x: 0, y: 0 };
    const rect = wrapRef.current.getBoundingClientRect();
    const maxX = (rect.width * (z - 1)) / 2;
    const maxY = (rect.height * (z - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, p.x)),
      y: Math.max(-maxY, Math.min(maxY, p.y)),
    };
  };

  useEffect(() => {
    const out = canvasRef.current;
    if (!out) return;

    const work = offscreenRef.current ?? document.createElement('canvas');
    offscreenRef.current = work;

    if (showOriginal) {
      work.width = source.width;
      work.height = source.height;
      work.getContext('2d')?.drawImage(source, 0, 0);
    } else {
      webglRenderer.renderTo2DCanvas(
        `${photoId}_preview_${source.width}x${source.height}`,
        source,
        work,
        params,
        intensity,
        lut,
      );
    }

    const finalCanvas = transform
      ? compositeTransformAndText(work, transform)
      : work;

    out.width = finalCanvas.width;
    out.height = finalCanvas.height;
    const outCtx = out.getContext('2d');
    if (outCtx) {
      outCtx.clearRect(0, 0, out.width, out.height);
      outCtx.drawImage(finalCanvas, 0, 0);
    }

    if (onHistogram && !showOriginal) {
      const now = performance.now();
      const emitHist = () => {
        lastHistAtRef.current = performance.now();
        onHistogram(webglRenderer.computeHistogram(work));
      };
      if (histTimerRef.current !== null) {
        window.clearTimeout(histTimerRef.current);
        histTimerRef.current = null;
      }
      if (now - lastHistAtRef.current >= 120) {
        emitHist();
      } else {
        histTimerRef.current = window.setTimeout(emitHist, 120);
      }
    }

    if (transform && finalCanvas !== work) {
      finalCanvas.width = 1;
      finalCanvas.height = 1;
    }

    return () => {
      if (histTimerRef.current !== null) {
        window.clearTimeout(histTimerRef.current);
        histTimerRef.current = null;
      }
    };
  }, [photoId, source, params, intensity, transform, lut, showOriginal, onHistogram]);

  // Pinch-to-zoom, pan, double-tap, and smart hold-to-compare
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    let holdTimer: number | null = null;
    let startX = 0;
    let startY = 0;
    let startPan = { x: 0, y: 0 };
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let isPinching = false;
    let isPanning = false;
    let lastTapTime = 0;

    const clearHold = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
    };

    const touchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      const { zoom: z, pan: p, onZoomPanChange: cb, enableBeforeAfter: ba } = zoomStateRef.current;
      if (e.touches.length === 2 && cb) {
        e.preventDefault();
        clearHold();
        setShowOriginal(false);
        isPinching = true;
        isPanning = false;
        pinchStartDist = touchDist(e.touches[0], e.touches[1]);
        pinchStartZoom = z;
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0];
        startX = t.clientX;
        startY = t.clientY;
        startPan = { ...p };
        isPinching = false;
        isPanning = false;

        if (cb) {
          const now = Date.now();
          if (now - lastTapTime < 260) {
            clearHold();
            setShowOriginal(false);
            const nextZ = z > 1.2 ? 1 : 2.5;
            cb(nextZ, { x: 0, y: 0 });
            lastTapTime = 0;
            return;
          }
          lastTapTime = now;
        }

        if (ba) {
          clearHold();
          holdTimer = window.setTimeout(() => {
            if (!isPinching && !isPanning) {
              setShowOriginal(true);
            }
          }, 180);
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const { zoom: z, onZoomPanChange: cb } = zoomStateRef.current;
      if (e.touches.length === 2 && isPinching && cb) {
        e.preventDefault();
        clearHold();
        const dist = touchDist(e.touches[0], e.touches[1]);
        const nextZ = Math.max(1, Math.min(5, pinchStartZoom * (dist / Math.max(1, pinchStartDist))));
        const nextPan = nextZ <= 1.02 ? { x: 0, y: 0 } : clampPan(nextZ, zoomStateRef.current.pan);
        cb(Number(nextZ.toFixed(2)), nextPan);
        return;
      }

      if (e.touches.length === 1 && !isPinching) {
        const t = e.touches[0];
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        if (Math.hypot(dx, dy) > 6) {
          clearHold();
          setShowOriginal(false);
          if (z > 1.01 && cb) {
            e.preventDefault();
            isPanning = true;
            cb(z, clampPan(z, { x: startPan.x + dx, y: startPan.y + dy }));
          }
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      clearHold();
      setShowOriginal(false);
      if (e.touches.length < 2) isPinching = false;
      if (e.touches.length === 0) isPanning = false;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      clearHold();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (onZoomPanChange && zoom > 1.01) {
      e.preventDefault();
      const sx = e.clientX;
      const sy = e.clientY;
      const sp = { ...pan };
      const onMove = (mv: MouseEvent) => {
        onZoomPanChange(zoom, clampPan(zoom, { x: sp.x + (mv.clientX - sx), y: sp.y + (mv.clientY - sy) }));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }
    if (enableBeforeAfter) {
      setShowOriginal(true);
    }
  };

  return (
    <div
      ref={wrapRef}
      style={{ touchAction: onZoomPanChange ? 'none' : undefined }}
      className="relative flex items-center justify-center w-full h-full overflow-hidden select-none"
      onMouseDown={handleMouseDown}
      onMouseUp={() => setShowOriginal(false)}
      onMouseLeave={() => setShowOriginal(false)}
      onDoubleClick={() => {
        if (!onZoomPanChange) return;
        const nextZ = zoom > 1.2 ? 1 : 2.5;
        onZoomPanChange(nextZ, { x: 0, y: 0 });
      }}
      onWheel={(e) => {
        if (!onZoomPanChange) return;
        e.preventDefault();
        const nextZ = Math.max(1, Math.min(5, zoom - e.deltaY * 0.0025));
        const nextP = nextZ <= 1.02 ? { x: 0, y: 0 } : clampPan(nextZ, pan);
        onZoomPanChange(Number(nextZ.toFixed(2)), nextP);
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: 'center center',
          willChange: zoom > 1 ? 'transform' : undefined,
        }}
        className={`max-w-full max-h-full object-contain rounded-sm transition-opacity ${className}`}
      />
      {enableBeforeAfter && showOriginal && (
        <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded bg-black/75 text-white border border-white/20 pointer-events-none">
          Оригинал
        </span>
      )}
    </div>
  );
}
