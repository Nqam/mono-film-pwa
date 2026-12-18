import { useRef, useState } from 'react';
import type { CurvePoint, ToneCurves } from '../types/filter';
import { buildCurveLut } from '../engine/curves';

type ChannelKey = keyof ToneCurves;

interface ToneCurveEditorProps {
  curves: ToneCurves;
  onChange: (next: ToneCurves) => void;
}

const CHANNELS: Array<{ key: ChannelKey; label: string; color: string }> = [
  { key: 'rgb', label: 'RGB', color: 'var(--mono-fg)' },
  { key: 'r', label: 'R', color: '#ef4444' },
  { key: 'g', label: 'G', color: '#22c55e' },
  { key: 'b', label: 'B', color: '#3b82f6' },
];

export function ToneCurveEditor({ curves, onChange }: ToneCurveEditorProps) {
  const [channel, setChannel] = useState<ChannelKey>('rgb');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const lastTapRef = useRef<{ idx: number; time: number }>({ idx: -1, time: 0 });
  const activePointerIdRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);

  const pts = [...curves[channel]].sort((a, b) => a.x - b.x);
  const lut = buildCurveLut(pts);

  // Build smooth SVG polyline from baked 256 LUT
  const pathPoints: string[] = [];
  for (let i = 0; i < 256; i += 4) {
    const x = (i / 255) * 200;
    const y = (1 - lut[i] / 255) * 200;
    pathPoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  pathPoints.push(`200,${((1 - lut[255] / 255) * 200).toFixed(1)}`);

  const toNormalized = (clientX: number, clientY: number): CurvePoint | null => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const updateChannelPoints = (nextPts: CurvePoint[]) => {
    onChange({
      ...curves,
      [channel]: nextPts.sort((a, b) => a.x - b.x),
    });
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== null) return;
    const target = e.target as SVGElement;
    if (target.dataset.ptIndex !== undefined) return;
    const raw = toNormalized(e.clientX, e.clientY);
    if (!raw) return;
    activePointerIdRef.current = e.pointerId;
    dragMovedRef.current = false;
    const clampedX = Math.max(0.04, Math.min(0.96, raw.x));
    const nearbyIdx = pts.findIndex((p) => Math.abs(p.x - clampedX) < 0.03);
    if (nearbyIdx !== -1) {
      setDragIndex(nearbyIdx);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const pt = { x: clampedX, y: raw.y };
    const next = [...pts, pt].sort((a, b) => a.x - b.x);
    const newIdx = next.findIndex((p) => p === pt);
    updateChannelPoints(next);
    setDragIndex(newIdx);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragIndex === null || activePointerIdRef.current !== e.pointerId) return;
    const pt = toNormalized(e.clientX, e.clientY);
    if (!pt) return;
    dragMovedRef.current = true;
    lastTapRef.current = { idx: -1, time: 0 };
    const next = pts.map((p, idx) => {
      if (idx !== dragIndex) return p;
      const minX = idx === 0 ? 0 : pts[idx - 1].x + 0.02;
      const maxX = idx === pts.length - 1 ? 1 : pts[idx + 1].x - 0.02;
      const nextX =
        idx === 0
          ? 0
          : idx === pts.length - 1
            ? 1
            : minX <= maxX
              ? Math.max(minX, Math.min(maxX, pt.x))
              : p.x;
      return {
        x: nextX,
        y: pt.y,
      };
    });
    updateChannelPoints(next);
  };

  const activeColor = CHANNELS.find((c) => c.key === channel)?.color ?? 'var(--mono-fg)';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {CHANNELS.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                setChannel(c.key);
                setDragIndex(null);
                activePointerIdRef.current = null;
                lastTapRef.current = { idx: -1, time: 0 };
              }}
              className={`px-2 py-1 rounded-full text-[10px] font-mono border flex items-center gap-1 ${
                channel === c.key ? 'mono-inv font-semibold border-transparent' : 'mono-border mono-muted'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c.color }} />
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-[10px]">
          <button
            type="button"
            onClick={() =>
              updateChannelPoints([
                { x: 0, y: 0.04 },
                { x: 0.25, y: 0.2 },
                { x: 0.75, y: 0.82 },
                { x: 1, y: 0.98 },
              ])
            }
            className="px-2 py-0.5 rounded border mono-border mono-muted"
          >
            S-Кривая
          </button>
          <button
            type="button"
            onClick={() =>
              updateChannelPoints([
                { x: 0, y: 0 },
                { x: 1, y: 1 },
              ])
            }
            className="px-2 py-0.5 rounded border mono-border mono-muted"
          >
            Сброс
          </button>
        </div>
      </div>

      <div className="flex justify-center">
        <svg
          ref={svgRef}
          viewBox="0 0 200 200"
          className="w-full max-w-[230px] aspect-square rounded-lg border mono-border mono-surface touch-none select-none"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => {
            setDragIndex(null);
            activePointerIdRef.current = null;
          }}
          onPointerCancel={() => {
            setDragIndex(null);
            activePointerIdRef.current = null;
          }}
        >
          {/* 4x4 grid */}
          {[50, 100, 150].map((v) => (
            <g key={v} opacity="0.2">
              <line x1={v} y1={0} x2={v} y2={200} stroke="currentColor" strokeWidth="1" />
              <line x1={0} y1={v} x2={200} y2={v} stroke="currentColor" strokeWidth="1" />
            </g>
          ))}
          <line x1={0} y1={200} x2={200} y2={0} stroke="currentColor" strokeOpacity="0.2" strokeDasharray="3 3" />

          <polyline
            fill="none"
            stroke={activeColor}
            strokeWidth="2"
            points={pathPoints.join(' ')}
          />

          {pts.map((p, idx) => (
            <g key={idx}>
              <circle
                data-pt-index={idx}
                cx={p.x * 200}
                cy={(1 - p.y) * 200}
                r={16}
                fill="transparent"
                className="cursor-grab"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (activePointerIdRef.current !== null) return;
                  const now = Date.now();
                  if (
                    idx > 0 &&
                    idx < pts.length - 1 &&
                    !dragMovedRef.current &&
                    lastTapRef.current.idx === idx &&
                    now - lastTapRef.current.time < 320
                  ) {
                    updateChannelPoints(pts.filter((_, i) => i !== idx));
                    lastTapRef.current = { idx: -1, time: 0 };
                    setDragIndex(null);
                    activePointerIdRef.current = null;
                    return;
                  }
                  activePointerIdRef.current = e.pointerId;
                  dragMovedRef.current = false;
                  lastTapRef.current = { idx, time: now };
                  setDragIndex(idx);
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
              />
              <circle
                cx={p.x * 200}
                cy={(1 - p.y) * 200}
                r={6.5}
                fill="var(--mono-bg)"
                stroke={activeColor}
                strokeWidth="2.5"
                className="pointer-events-none"
              />
            </g>
          ))}
        </svg>
      </div>
      <p className="text-[10px] mono-muted text-center">
        Нажмите на график, чтобы добавить точку. Двойной тап по точке удаляет её.
      </p>
    </div>
  );
}
