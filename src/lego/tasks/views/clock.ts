"use client";

import { useEffect, useState } from "react";

/**
 * The real clock for the views that read it (the «هلق» marker, «الجاية» in the list, the board's «جاية اليوم»): re-read every half minute while the tab is visible, and again when it comes back. It starts at the clock the data was
 * drawn at, so the server and the browser draw the same first frame. `live` = false freezes it (the dev harness). It is a clock, not a poll: no request is made.
 */
export function useClock(startIso: string | undefined, live = true): number {
  const [now, setNow] = useState(() => (startIso ? Date.parse(startIso) : 0) || 0);
  useEffect(() => {
    if (!live) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(() => document.visibilityState === "visible" && tick(), 30_000);
    const vis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [live]);
  return now;
}
