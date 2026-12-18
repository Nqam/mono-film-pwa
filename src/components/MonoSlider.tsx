import { useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';

interface MonoSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
  defaultValue?: number;
  onReset?: () => void;
  onDragStateChange?: (dragging: boolean) => void;
  ariaLabel?: string;
  className?: string;
  /** When true (default), vertical swipes pass through for list scrolling. Set false on standalone bars. */
  scrollSafe?: boolean;
}

/**
 * Touch-safe directional slider with edge-gesture inset and optional 1-tap reset button.
 */
export function MonoSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  defaultValue,
  onReset,
  onDragStateChange,
  ariaLabel,
  className = '',
  scrollSafe = true,
}: MonoSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({ value, min, max, step, onChange, scrollSafe, onDragStateChange });
  propsRef.current = { value, min, max, step, onChange, scrollSafe, onDragStateChange };

  const computeValueFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return propsRef.current.value;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return propsRef.current.value;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const { min: mn, max: mx, step: st } = propsRef.current;
    const raw = mn + ratio * (mx - mn);
    const snapped = Math.round((raw - mn) / st) * st + mn;
    return Math.max(mn, Math.min(mx, Number(snapped.toFixed(4))));
  };

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let maxDist = 0;
    let nearThumb = false;
    let axis: 'x' | 'y' | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (!propsRef.current.scrollSafe) {
        e.preventDefault();
        axis = 'x';
        propsRef.current.onDragStateChange?.(true);
        propsRef.current.onChange(computeValueFromClientX(t.clientX));
        return;
      }

      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      maxDist = 0;
      axis = null;

      const rect = el.getBoundingClientRect();
      const { value: val, min: mn, max: mx } = propsRef.current;
      const pct = mx > mn ? (val - mn) / (mx - mn) : 0;
      const thumbX = rect.left + pct * rect.width;
      nearThumb = Math.abs(t.clientX - thumbX) <= 22;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || axis === 'y') return;
      const t = e.touches[0];

      if (!propsRef.current.scrollSafe || axis === 'x') {
        if (e.cancelable) e.preventDefault();
        propsRef.current.onChange(computeValueFromClientX(t.clientX));
        return;
      }

      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      maxDist = Math.max(maxDist, Math.hypot(dx, dy));

      if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx) * (nearThumb ? 1.4 : 1.35)) {
        axis = 'y';
        return;
      }
      const horizThresh = nearThumb ? 4 : 5;
      if (Math.abs(dx) > horizThresh && Math.abs(dx) >= Math.abs(dy)) {
        axis = 'x';
        if (e.cancelable) e.preventDefault();
        propsRef.current.onDragStateChange?.(true);
        propsRef.current.onChange(computeValueFromClientX(t.clientX));
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length > 0) return;
      if (!propsRef.current.scrollSafe) {
        axis = null;
        propsRef.current.onDragStateChange?.(false);
        return;
      }
      const dt = Date.now() - startTime;
      if (axis === null && maxDist < 5 && dt < 220 && e.changedTouches.length > 0) {
        propsRef.current.onChange(computeValueFromClientX(e.changedTouches[0].clientX));
      }
      if (axis === 'x') {
        propsRef.current.onDragStateChange?.(false);
      }
      axis = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  const mouseCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => mouseCleanupRef.current?.(), []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    mouseCleanupRef.current?.();
    onDragStateChange?.(true);
    onChange(computeValueFromClientX(e.clientX));

    const onMouseMove = (mv: MouseEvent) => {
      propsRef.current.onChange(computeValueFromClientX(mv.clientX));
    };
    const onMouseUp = () => {
      propsRef.current.onDragStateChange?.(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      mouseCleanupRef.current = null;
    };
    mouseCleanupRef.current = onMouseUp;
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const pct =
    max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  const isModified = defaultValue !== undefined ? value !== defaultValue : true;

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {/* Edge-safe horizontal inset keeps 0%/100% thumb away from Android back-swipe edge */}
      <div className="flex-1 px-2.5">
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={ariaLabel}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          onMouseDown={handleMouseDown}
          onKeyDown={(e) => {
            const round = (v: number) => Number(Math.max(min, Math.min(max, v)).toFixed(4));
            if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              onChange(round(value - step));
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              onChange(round(value + step));
            } else if (e.key === 'PageDown') {
              e.preventDefault();
              onChange(round(value - step * 10));
            } else if (e.key === 'PageUp') {
              e.preventDefault();
              onChange(round(value + step * 10));
            } else if (e.key === 'Home') {
              e.preventDefault();
              onChange(min);
            } else if (e.key === 'End') {
              e.preventDefault();
              onChange(max);
            }
          }}
          style={{ touchAction: scrollSafe ? 'pan-y' : 'none' }}
          className={`relative ${
            scrollSafe ? 'h-9' : 'h-10'
          } flex items-center select-none cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded`}
        >
          <div className="w-full h-[2px] rounded-full mono-border bg-[var(--mono-border)] relative">
            <div
              className="h-full rounded-full opacity-75"
              style={{ width: `${pct}%`, backgroundColor: 'var(--mono-fg)' }}
            />
          </div>
          <div
            className="absolute w-[18px] h-[18px] rounded-full -translate-x-1/2 pointer-events-none"
            style={{
              left: `${pct}%`,
              backgroundColor: 'var(--mono-fg)',
              border: '2px solid var(--mono-bg)',
              boxShadow: '0 0 0 1px var(--mono-fg)',
            }}
          />
        </div>
      </div>

      {onReset && (
        <button
          type="button"
          onClick={onReset}
          disabled={!isModified}
          aria-label={`Сбросить ${ariaLabel ?? 'значение'}`}
          title="Сбросить"
          className={`w-7 h-7 rounded-md border mono-border flex items-center justify-center shrink-0 transition-opacity ${
            isModified ? 'opacity-100' : 'opacity-30 cursor-default'
          }`}
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
