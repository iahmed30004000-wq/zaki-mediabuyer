"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * THE TOAST (mockup app.js `toast(m, undo)`): `#toast` with the message span and, when there is something to undo, the «تراجع» button (5.2 s, else 2.4 s).
 * `<LegoToastHost>` sits once in the root (src/lego/root.tsx); any screen calls `useLegoToast()(message, undo?)`. Lead stub of the lane P3-sheets-motion.
 */
type Show = (message: string, undo?: () => void) => void;
const Ctx = createContext<Show>(() => {});

export const useLegoToast = (): Show => useContext(Ctx);

export function LegoToastHost({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ message: string; undo?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback<Show>((message, undo) => {
    if (timer.current) clearTimeout(timer.current);
    setT(undo ? { message, undo } : { message });
    timer.current = setTimeout(() => setT(null), undo ? 5200 : 2400);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {t ? (
        <div id="toast" role="status">
          <span>{t.message}</span>
          {t.undo ? (
            <button
              type="button"
              onClick={() => {
                t.undo?.();
                setT(null);
              }}
            >
              تراجع
            </button>
          ) : null}
        </div>
      ) : null}
    </Ctx.Provider>
  );
}

/** The mockup's `buzz`: a short vibration where the phone has one. */
export const buzz = (): void => {
  try {
    navigator.vibrate?.(14);
  } catch {
    /* no vibration */
  }
};
