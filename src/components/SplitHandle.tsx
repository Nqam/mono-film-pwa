import { useEffect, useRef } from 'react';

interface SplitHandleProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  ratio: number;
  minRatio?: number;
  maxRatio?: number;
  defaultRatio?: number;
  onChange: (nextRatio: number) => void;
  onCommit?: (finalRatio: number) => void;
}

/**
 * Draggable horizontal divider bar to resize the large photo preview vs lower panel.
 * Double-tap or double-click resets to defaultRatio.
 */
export function SplitHandle({
  containerRef,
  ratio,
  minRatio = 18,
  maxRatio = 68,
  defaultRatio = 38,
  onChange,
  onCommit,
}: SplitHandleProps) {
  const handleRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({
    containerRef,
    ratio,
    minRatio,
    maxRatio,
    defaultRatio,
    onChange,
    onCommit,
  });
  propsRef.current = {
    containerRef,
    ratio,
    minRatio,
    maxRatio,
    defaultRatio,
    onChange,
    onCommit,
  };

  useEffect(() => {
    const el = handleRef.current;
    if (!el) return;

    let startY = 0;
    let startRatio = 0;
    let lastRatio = 0;
    let lastTapTime = 0;
    let active = false;

    const clamp = (val: number) =>
      Math.max(
        propsRef.current.minRatio,
        Math.min(propsRef.current.maxRatio, Number(val.toFixed(1))),
      );

    let moved = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      const now = Date.now();
      if (now - lastTapTime < 300) {
        const def = propsRef.current.defaultRatio;
        propsRef.current.onChange(def);
        propsRef.current.onCommit?.(def);
        lastTapTime = 0;
        active = false;
        return;
      }
      lastTapTime = now;
      active = true;
      moved = false;
      startY = e.touches[0].clientY;
      startRatio = propsRef.current.ratio;
      lastRatio = startRatio;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!active || e.touches.length !== 1) return;
      e.preventDefault();
      const dy = e.touches[0].clientY - startY;
      if (Math.abs(dy) > 4) {
        moved = true;
        lastTapTime = 0;
      }
      const containerH =
        propsRef.current.containerRef.current?.getBoundingClientRect().height ||
        window.innerHeight;
      const deltaPct = (dy / Math.max(200, containerH)) * 100;
      const next = clamp(startRatio + deltaPct);
      lastRatio = next;
      propsRef.current.onChange(next);
    };

    const onTouchEnd = () => {
      if (!active) return;
      active = false;
      if (moved && lastRatio !== startRatio) {
        propsRef.current.onCommit?.(lastRatio);
      }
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
    const startY = e.clientY;
    const startRatio = propsRef.current.ratio;
    let lastRatio = startRatio;

    const clamp = (val: number) =>
      Math.max(
        propsRef.current.minRatio,
        Math.min(propsRef.current.maxRatio, Number(val.toFixed(1))),
      );

    const onMove = (mv: MouseEvent) => {
      const containerH =
        propsRef.current.containerRef.current?.getBoundingClientRect().height || window.innerHeight;
      const deltaPct = ((mv.clientY - startY) / Math.max(200, containerH)) * 100;
      lastRatio = clamp(startRatio + deltaPct);
      propsRef.current.onChange(lastRatio);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      mouseCleanupRef.current = null;
      if (lastRatio !== startRatio) {
        propsRef.current.onCommit?.(lastRatio);
      }
    };
    mouseCleanupRef.current = onUp;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={handleRef}
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-valuemin={minRatio}
      aria-valuemax={maxRatio}
      aria-valuenow={Math.round(ratio)}
      aria-label="Изменить размер превью"
      title="Потяните вверх/вниз (двойной тап — сброс)"
      onMouseDown={handleMouseDown}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          const next = Math.max(minRatio, Number((ratio - 2).toFixed(1)));
          onChange(next);
          onCommit?.(next);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          const next = Math.min(maxRatio, Number((ratio + 2).toFixed(1)));
          onChange(next);
          onCommit?.(next);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onChange(defaultRatio);
          onCommit?.(defaultRatio);
        }
      }}
      onDoubleClick={() => {
        onChange(defaultRatio);
        onCommit?.(defaultRatio);
      }}
      style={{ touchAction: 'none' }}
      className="h-7 w-full flex items-center justify-center shrink-0 cursor-row-resize select-none border-t mono-border mono-surface"
    >
      <span className="w-10 h-1 rounded-full bg-[var(--mono-muted)] opacity-55" />
    </div>
  );
}
