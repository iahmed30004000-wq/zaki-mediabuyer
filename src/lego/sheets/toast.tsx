"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * THE TOAST (mockup app.js:95 `toast(m, undo)`): the one `#toast` with the message `<span>` and, when there is something to undo, the «تراجع» button; it stays 5.2 s with an undo, else 2.4 s;
 * a new toast replaces the old one (and drops its undo), the undo hides the toast and runs. `<LegoToastHost>` sits once in the root (src/lego/root.tsx); any screen calls `useLegoToast()(message, undo?)`.
 * The element is always there (hidden, a polite live region) so a screen reader hears the message; the mockup's CSS (`#toast`, `animation:up`) does the look and turns the motion off for reduced motion.
 */
type Show = (message: string, undo?: () => void) => void;
const Ctx = createContext<Show>(() => {});

/** How long a toast stays (app.js:95). */
export const toastMs = (hasUndo: boolean): number => (hasUndo ? 5200 : 2400);

export const useLegoToast = (): Show => useContext(Ctx);

export function LegoToastHost({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ message: string; undo?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback<Show>((message, undo) => {
    if (timer.current) clearTimeout(timer.current);
    setT({ message, ...(undo ? { undo } : {}) });
    timer.current = setTimeout(() => setT(null), toastMs(!!undo));
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  // a second toast while one is up plays the entrance again (the mockup re-renders the element)
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const e = el.current;
    if (!t || !e) return;
    e.style.animation = "none";
    void e.offsetWidth;
    e.style.animation = "";
  }, [t]);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div id="toast" role="status" aria-live="polite" hidden={!t} ref={el} style={{ zIndex: 42 }}>
        {t ? <span>{t.message}</span> : null}
        {t?.undo ? (
          <button
            type="button"
            onClick={() => {
              const f = t.undo;
              if (timer.current) clearTimeout(timer.current);
              setT(null);
              f?.();
            }}
          >
            تراجع
          </button>
        ) : null}
      </div>
    </Ctx.Provider>
  );
}

/** The mockup's `buzz` (app.js:98): a short vibration where the phone has one. */
export const buzz = (): void => {
  try {
    navigator.vibrate?.(14);
  } catch {
    /* no vibration */
  }
};
