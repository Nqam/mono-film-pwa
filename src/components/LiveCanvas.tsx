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
  const onHistogramRef = useRef(onHistogram);
  onHistogramRef.current = onHistogram;
  const mouseCleanupRef = useRef<(() => void) | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [gradedVersion, setGradedVersion] = useState(0);

  const zoomStateRef = useRef({ zoom, pan, onZoomPanChange, enableBeforeAfter });
  zoomStateRef.current = { zoom, pan, onZoomPanChange, enableBeforeAfter };

  const clampPan = (z: number, p: { x: number; y: number }) => {
    if (z <= 1.02 || !wrapRef.current) return { x: 0, y: 0 };
    const rect = wrapRef.current.getBoundingClientRect();
    const cv = canvasRef.current;
    const baseW = cv && cv.offsetWidth > 0 ? cv.offsetWidth : rect.width;
    const baseH = cv && cv.offsetHeight > 0 ? cv.offsetHeight : rect.height;
    const maxX = Math.max(0, (baseW * z - rect.width) / 2);
    const maxY = Math.max(0, (baseH * z - rect.height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, p.x)),
      y: Math.max(-maxY, Math.min(maxY, p.y)),
    };
  };

  // Reset hold-to-compare when switching photo or disabling before/after
  useEffect(() => {
    setShowOriginal(false);
  }, [photoId, enableBeforeAfter]);

  // Cleanup offscreen grading buffer & any active mouse listeners on unmount
  useEffect(() => {
    return () => {
      mouseCleanupRef.current?.();
      if (offscreenRef.current) {
        offscreenRef.current.width = 0;
        offscreenRef.current.height = 0;
        offscreenRef.current = null;
      }
      if (histTimerRef.current !== null) {
        window.clearTimeout(histTimerRef.current);
        histTimerRef.current = null;
      }
    };
  }, []);

  // Pass 1: WebGL2 grade source -> offscreenRef (only when color/filter/photo changes)
  useEffect(() => {
    const work = offscreenRef.current ?? document.createElement('canvas');
    offscreenRef.current = work;

    if (showOriginal) {
      if (work.width !== source.width) work.width = source.width;
      if (work.height !== source.height) work.height = source.height;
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

    setGradedVersion((v) => v + 1);

    if (onHistogramRef.current && !showOriginal) {
      const now = performance.now();
      const emitHist = () => {
        lastHistAtRef.current = performance.now();
        onHistogramRef.current?.(webglRenderer.computeHistogram(work));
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
  }, [photoId, source, params, intensity, lut, showOriginal]);

  // Emit histogram immediately when caller enables it after initial render
  useEffect(() => {
    if (onHistogram && !showOriginal && offscreenRef.current && offscreenRef.current.width > 1) {
      onHistogram(webglRenderer.computeHistogram(offscreenRef.current));
    }
  }, [onHistogram, showOriginal]);

  // Pass 2: Composite transform/border/text from graded buffer -> visible canvas
  useEffect(() => {
    const out = canvasRef.current;
    const work = offscreenRef.current;
    if (!out || !work || work.width <= 0 || work.height <= 0) return;

    const finalCanvas = transform ? compositeTransformAndText(work, transform) : work;

    if (out.width !== finalCanvas.width) out.width = finalCanvas.width;
    if (out.height !== finalCanvas.height) out.height = finalCanvas.height;
    const outCtx = out.getContext('2d');
    if (outCtx) {
      outCtx.clearRect(0, 0, out.width, out.height);
      outCtx.drawImage(finalCanvas, 0, 0);
    }

    if (transform && finalCanvas !== work) {
      finalCanvas.width = 0;
      finalCanvas.height = 0;
    }
  }, [gradedVersion, transform]);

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
    let lastTapX = 0;
    let lastTapY = 0;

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
          if (now - lastTapTime < 260 && Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY) < 28) {
            clearHold();
            setShowOriginal(false);
            const nextZ = z > 1.2 ? 1 : 2.5;
            cb(nextZ, { x: 0, y: 0 });
            lastTapTime = 0;
            return;
          }
          lastTapTime = now;
          lastTapX = t.clientX;
          lastTapY = t.clientY;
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
      if (e.touches.length === 1 && isPinching) {
        // Re-anchor pan smoothly when lifting one finger from a pinch
        isPinching = false;
        isPanning = false;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startPan = { ...zoomStateRef.current.pan };
        lastTapTime = 0;
        return;
      }
      if (e.touches.length < 2) isPinching = false;
      if (e.touches.length === 0) isPanning = false;
    };

    const onWheel = (e: WheelEvent) => {
      const { zoom: z, pan: p, onZoomPanChange: cb } = zoomStateRef.current;
      if (!cb) return;
      e.preventDefault();
      const normDelta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const nextZ = Math.max(1, Math.min(5, z * Math.exp(-normDelta * 0.002)));
      const nextP = nextZ <= 1.02 ? { x: 0, y: 0 } : clampPan(nextZ, p);
      cb(Number(nextZ.toFixed(2)), nextP);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      clearHold();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (onZoomPanChange && zoom > 1.01) {
      e.preventDefault();
      mouseCleanupRef.current?.();
      const sx = e.clientX;
      const sy = e.clientY;
      const sp = { ...pan };
      const onMove = (mv: MouseEvent) => {
        const cur = zoomStateRef.current;
        if (!cur.onZoomPanChange) return;
        cur.onZoomPanChange(
          cur.zoom,
          clampPan(cur.zoom, { x: sp.x + (mv.clientX - sx), y: sp.y + (mv.clientY - sy) }),
        );
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        mouseCleanupRef.current = null;
      };
      mouseCleanupRef.current = onUp;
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
        <span className="absolute top-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded bg-black/75 text-white border border-white/20 pointer-events-none">
          Оригинал
        </span>
      )}
    </div>
  );
}
