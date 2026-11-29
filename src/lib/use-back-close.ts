"use client";

import { useEffect, useRef } from "react";

/**
 * A sheet or a tray that is open has a history entry of its own, so the phone's back button closes IT and not the page behind it (docs/lego/SPEC.md · 2.5).
 * Opening pushes one entry; closing by any other way (a swipe, a key, a tap outside) takes that entry back, so the history never grows by what was closed.
 */
export function useBackClose(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const marker = { zkSheet: Math.random().toString(36).slice(2) };
    window.history.pushState({ ...(window.history.state ?? {}), ...marker }, "");
    let poppedByBack = false;
    const onPop = () => {
      poppedByBack = true;
      closeRef.current();
    };
    window.addEventListener("popstate", onPop, { once: true });
    return () => {
      window.removeEventListener("popstate", onPop);
      if (poppedByBack) return;
      // closed some other way: the entry we added is still there — take it back. Next tick, and only if it is still the current one: a strict-mode remount
      // (or a sheet that opens straight after another closes) has already pushed its own, and that one must not be undone
      setTimeout(() => {
        if ((window.history.state as { zkSheet?: string } | null)?.zkSheet === marker.zkSheet) window.history.back();
      }, 0);
    };
  }, [open]);
}
