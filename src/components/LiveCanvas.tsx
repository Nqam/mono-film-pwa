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
  onHistogram,
}: LiveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);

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
      onHistogram(webglRenderer.computeHistogram(work));
    }

    if (transform && finalCanvas !== work) {
      finalCanvas.width = 1;
      finalCanvas.height = 1;
    }
  }, [photoId, source, params, intensity, transform, lut, showOriginal, onHistogram]);

  return (
    <div
      className="relative flex items-center justify-center w-full h-full select-none"
      onPointerDown={() => enableBeforeAfter && setShowOriginal(true)}
      onPointerUp={() => setShowOriginal(false)}
      onPointerLeave={() => setShowOriginal(false)}
      onPointerCancel={() => setShowOriginal(false)}
    >
      <canvas
        ref={canvasRef}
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
