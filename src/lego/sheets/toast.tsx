"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/**
 * THE TOAST (mockup app.js:95 `toast(m, undo)`): the one `#toast` with the message `<span>` and, when there is something to undo, the «تراجع» button; it stays 5.2 s with an undo, else 2.4 s;
 * a new toast replaces the old one (and drops its undo), the undo hides the toast and runs. `<LegoToastHost>` (scope + view) sits in a root that stands alone (src/lego/root.tsx); inside the shell the scope sits above the page and the view in the shell's root, once; any screen calls `useLegoToast()(message, undo?)`.
 * The element is always there (hidden, a polite live region) so a screen reader hears the message; the mockup's CSS (`#toast`, `animation:up`) does the look and turns the motion off for reduced motion.
 */
type Show = (message: string, undo?: () => void) => void;
const Ctx = createContext<Show>(() => {});

/** How long a toast stays (app.js:95). */
export const toastMs = (hasUndo: boolean): number => (hasUndo ? 5200 : 2400);

export const useLegoToast = (): Show => useContext(Ctx);

type State = { message: string; undo?: () => void } | null;
const StateCtx = createContext<{ t: State; hide: () => void } | null>(null);

/**
 * The toast's state: who may call `show` (every screen and panel under it), and the one thing that draws it. `<LegoToastScope>` holds the state; `<LegoToastView>` draws the single `#toast`.
 * Inside the site's shell the scope sits once above the whole page and the view once in the shell's root, so the header panels and the screen share ONE `#toast` (an id must be unique in a page).
 */
export function LegoToastScope({ children }: { children: ReactNode }) {
  const [t, setT] = useState<State>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback<Show>((message, undo) => {
    if (timer.current) clearTimeout(timer.current);
    setT({ message, ...(undo ? { undo } : {}) });
    timer.current = setTimeout(() => setT(null), toastMs(!!undo));
  }, []);
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setT(null);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const value = useMemo(() => ({ t, hide }), [t, hide]);
  return (
    <Ctx.Provider value={show}>
      <StateCtx.Provider value={value}>{children}</StateCtx.Provider>
    </Ctx.Provider>
  );
}

export function LegoToastView() {
  const s = useContext(StateCtx);
  const t = s?.t ?? null;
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
    <div id="toast" role="status" aria-live="polite" hidden={!t} ref={el} style={{ zIndex: 42 }}>
      {t ? <span>{t.message}</span> : null}
      {t?.undo ? (
        <button
          type="button"
          onClick={() => {
            const f = t.undo;
            s?.hide();
            f?.();
          }}
        >
          تراجع
        </button>
      ) : null}
    </div>
  );
}

/** A scope and its view together: the root of a page that is not inside the shell. */
export function LegoToastHost({ children }: { children: ReactNode }) {
  return (
    <LegoToastScope>
      {children}
      <LegoToastView />
    </LegoToastScope>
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
