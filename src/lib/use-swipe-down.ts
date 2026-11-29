"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";

/**
 * Swipe down on a handle to close: the thing follows the finger (a transform only) and closes when it was pulled past `threshold` px, else it springs back.
 * Returns the pointer handlers for the handle and a ref for the element that moves.
 */
export function useSwipeDown<T extends HTMLElement>(onClose: () => void, threshold = 72) {
  const target = useRef<T | null>(null);
  const start = useRef<number | null>(null);
  const move = (dy: number, animate: boolean) => {
    const el = target.current;
    if (!el) return;
    el.style.transition = animate ? "transform 160ms ease-out" : "none";
    el.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
  };
  return {
    ref: target,
    handlers: {
      onPointerDown: (e: ReactPointerEvent) => {
        start.current = e.clientY;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      },
      onPointerMove: (e: ReactPointerEvent) => {
        if (start.current !== null) move(Math.max(0, e.clientY - start.current), false);
      },
      onPointerUp: (e: ReactPointerEvent) => {
        if (start.current === null) return;
        const dy = e.clientY - start.current;
        start.current = null;
        if (dy > threshold) {
          move(0, false);
          onClose();
        } else move(0, true);
      },
      onPointerCancel: () => {
        start.current = null;
        move(0, true);
      },
    },
  };
}
