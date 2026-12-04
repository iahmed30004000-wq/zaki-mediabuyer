"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "../icon";
import { createSheetHistory, DRAG_BACK_TRANSITION, dragCloses, dragOffset, dragStarts, FOCUSABLE, trapTarget, type HistoryEnv } from "./sheet-logic";

/** The page's one history entry for the open sheet(s) (mockup app.js:96–97): browser Back closes the sheet. */
const browserEnv: HistoryEnv = {
  hasEntry: () => {
    try {
      return !!(history.state && history.state.sh);
    } catch {
      return false;
    }
  },
  push: () => {
    try {
      history.pushState({ sh: 1 }, "");
    } catch {
      /* no history */
    }
  },
  back: () => {
    try {
      history.back();
    } catch {
      /* no history */
    }
  },
  release: () => {
    try {
      const { sh: _sh, ...rest } = (history.state ?? {}) as Record<string, unknown>;
      void _sh;
      history.replaceState(rest, "");
    } catch {
      /* no history */
    }
  },
  later: (fn) => void setTimeout(fn, 0),
};
const sheetHistory = createSheetHistory(browserEnv);

/** The sheets that are open, the last one on top: Escape and Tab belong to that one only (a picker opened from a desk sheet is above it). Without this Escape closed both in the same tick and Back was asked twice — it left the page. */
const openStack: symbol[] = [];

/** The mockup's z-index (20 / 21) is below the site's bottom bar (z-30) and header (z-20), which sit in the page here, not inside `#app` as in the mockup: lifted over them (the toast too, in toast.tsx). */
/** Did this click follow a link to another address of the site (a plain tap, same tab)? Then the page is about to change and the sheet must not pull the history back under it. */
export function followsSiteLink(e: { target: unknown; defaultPrevented?: boolean; button?: number; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean }, origin: string): boolean {
  if (e.defaultPrevented || (e.button ?? 0) !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const t = e.target as { closest?: (s: string) => unknown } | null;
  const a = t && typeof t.closest === "function" ? (t.closest("a[href]") as { href: string; target?: string; hasAttribute?: (n: string) => boolean } | null) : null;
  if (!a || (a.target && a.target !== "_self") || (a.hasAttribute && a.hasAttribute("download"))) return false;
  try {
    return new URL(a.href, origin).origin === origin;
  } catch {
    return false;
  }
}

export const Z_SCRIM = 40;
export const Z_SHEET = 41;

const focusables = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((e) => !e.closest("[hidden]") && (e.offsetWidth > 0 || e.offsetHeight > 0 || e.getClientRects().length > 0));

/**
 * THE SHEET (mockup app.js `sheet(title, body)` / `closeSheet`): a scrim and a bottom sheet with the grab bar, the title row with the close button (`.ib`, icon `x`) and the body (`.sh-b`). Same ids and classes as the mockup (`#scrim`, `#sheet`, `.grab`, `.sh-h`, `.sh-b`):
 * its CSS is the mockup's (the lego stylesheet). What it does, like the mockup:
 *  - closes on the scrim, the × button, Escape, a pull down on the grab bar / the title (touch and mouse: the sheet follows the finger, past 90 px it closes, else it slides back),
 *    a pull down in the body when the body is at its top (not from a field), and the phone's Back (it pushes one history entry `{sh:1}`; a close any other way goes back over it);
 *  - keeps the Tab key inside it and gives the focus back to what opened it; no motion beyond the mockup's own (its CSS turns off under `prefers-reduced-motion`).
 * `open=false` renders nothing. One sheet at a time per page (ids). The API (`open`, `title`, `onClose`, `children`) is the contract every lane uses.
 */
export function LegoSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();
  const me = useRef(Symbol("sheet"));

  // the history entry + Back
  useEffect(() => {
    if (!open) return;
    const id = me.current;
    openStack.push(id);
    sheetHistory.opened();
    const pop = () => closeRef.current();
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      const at = openStack.indexOf(id);
      if (at >= 0) openStack.splice(at, 1);
      sheetHistory.closed();
    };
  }, [open]);

  // focus in, focus back
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const el = ref.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [open]);

  // Escape, and the Tab trap
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || openStack[openStack.length - 1] !== me.current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const el = ref.current;
      if (!el) return;
      const list = focusables(el);
      const at = list.indexOf(document.activeElement as HTMLElement);
      const to = trapTarget(list.length, at, e.shiftKey);
      if (to === null) return;
      e.preventDefault();
      (to === "self" ? el : list[to]!).focus();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);

  // the drag (app.js:442–445): touch like the mockup, mouse / pen with the pointer
  useEffect(() => {
    if (!open) return;
    let y0: number | null = null;
    let dy = 0;
    const sheet = () => ref.current;
    const begin = (target: EventTarget | null, y: number) => {
      const s = sheet();
      const t = target instanceof Element ? target : null;
      if (!s || !t || !s.contains(t)) return false;
      const body = s.querySelector<HTMLElement>(".sh-b");
      y0 = dragStarts({ onHandle: !!t.closest(".grab,.sh-h"), bodyScrollTop: body ? body.scrollTop : null, onField: !!t.closest("input,textarea") }) ? y : null;
      dy = 0;
      return y0 !== null;
    };
    const move = (y: number) => {
      const s = sheet();
      if (y0 === null || !s) return;
      dy = dragOffset(y0, y);
      if (dy > 0) {
        s.style.transition = "none";
        s.style.transform = `translateY(${dy}px)`;
      }
    };
    const end = () => {
      const s = sheet();
      if (y0 === null || !s) return;
      s.style.transition = DRAG_BACK_TRANSITION;
      const close = dragCloses(dy);
      s.style.transform = "";
      y0 = null;
      if (close) closeRef.current();
    };
    const ts = (e: TouchEvent) => void begin(e.target, e.touches[0]?.clientY ?? 0);
    const tm = (e: TouchEvent) => move(e.touches[0]?.clientY ?? 0);
    const te = () => end();
    const pd = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      const t = e.target instanceof Element ? e.target : null;
      // the mouse drags only from the handle (a drag in the body selects text)
      if (!t || !t.closest(".grab,.sh-h") || t.closest("button")) return;
      if (begin(e.target, e.clientY)) {
        try {
          sheet()?.setPointerCapture(e.pointerId);
        } catch {
          /* capture is only a nicety */
        }
      }
    };
    const pm = (e: PointerEvent) => {
      if (e.pointerType !== "touch") move(e.clientY);
    };
    const pu = (e: PointerEvent) => {
      if (e.pointerType !== "touch") end();
    };
    document.addEventListener("touchstart", ts, { passive: true });
    document.addEventListener("touchmove", tm, { passive: true });
    document.addEventListener("touchend", te);
    document.addEventListener("touchcancel", te);
    document.addEventListener("pointerdown", pd);
    document.addEventListener("pointermove", pm);
    document.addEventListener("pointerup", pu);
    document.addEventListener("pointercancel", pu);
    return () => {
      document.removeEventListener("touchstart", ts);
      document.removeEventListener("touchmove", tm);
      document.removeEventListener("touchend", te);
      document.removeEventListener("touchcancel", te);
      document.removeEventListener("pointerdown", pd);
      document.removeEventListener("pointermove", pm);
      document.removeEventListener("pointerup", pu);
      document.removeEventListener("pointercancel", pu);
    };
  }, [open]);

  if (!open) return null;
  return (
    <>
      <div id="scrim" style={{ zIndex: Z_SCRIM }} onClick={() => closeRef.current()} />
      <section id="sheet" ref={ref} onClickCapture={(e) => { if (followsSiteLink(e, window.location.origin)) sheetHistory.leave(); }} role="dialog" aria-modal="true" tabIndex={-1} {...(title ? { "aria-labelledby": titleId } : { "aria-label": "نافذة" })} style={{ outline: "none", zIndex: Z_SHEET }}>
        <div className="grab" aria-hidden="true" style={{ touchAction: "none" }} />
        <div className="sh-h" style={{ touchAction: "none" }}>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ib" aria-label="سكّر" onClick={() => closeRef.current()}>
            <Icon n="x" />
          </button>
        </div>
        <div className="sh-b" style={{ overscrollBehavior: "contain" }}>
          {children}
        </div>
      </section>
    </>
  );
}
