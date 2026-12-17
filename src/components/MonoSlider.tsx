import { useEffect, useRef } from 'react';

interface MonoSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Touch-safe directional slider:
 * Vertical swipes pass straight through for smooth scrolling on iPhone;
 * only an explicit horizontal drag (|dx| > 8px and |dx| > |dy| * 1.25) or a quick clean tap updates the value.
 */
export function MonoSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
  className = '',
}: MonoSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({ min, max, step, onChange });
  propsRef.current = { min, max, step, onChange };

  const computeValueFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return value;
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
    let axis: 'x' | 'y' | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      maxDist = 0;
      axis = null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || axis === 'y') return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      maxDist = Math.max(maxDist, Math.hypot(dx, dy));

      if (axis === null) {
        if (Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(dx)) {
          axis = 'y';
          return;
        }
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          axis = 'x';
        } else {
          return;
        }
      }

      if (axis === 'x') {
        e.preventDefault();
        propsRef.current.onChange(computeValueFromClientX(t.clientX));
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const dt = Date.now() - startTime;
      if (axis === null && maxDist < 5 && dt < 220 && e.changedTouches.length > 0) {
        propsRef.current.onChange(computeValueFromClientX(e.changedTouches[0].clientX));
      }
      axis = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onChange(computeValueFromClientX(e.clientX));

    const onMouseMove = (mv: MouseEvent) => {
      propsRef.current.onChange(computeValueFromClientX(mv.clientX));
    };
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const pct =
    max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;

  return (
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
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(min, value - step));
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(max, value + step));
        }
      }}
      style={{ touchAction: 'pan-y' }}
      className={`relative h-7 flex items-center select-none cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded ${className}`}
    >
      <div className="w-full h-[2px] rounded-full mono-border bg-[var(--mono-border)] relative">
        <div
          className="h-full rounded-full opacity-70"
          style={{ width: `${pct}%`, backgroundColor: 'var(--mono-fg)' }}
        />
      </div>
      <div
        className="absolute w-4 h-4 rounded-full -translate-x-1/2 pointer-events-none"
        style={{
          left: `${pct}%`,
          backgroundColor: 'var(--mono-fg)',
          border: '2px solid var(--mono-bg)',
          boxShadow: '0 0 0 1px var(--mono-fg)',
        }}
      />
    </div>
  );
}
