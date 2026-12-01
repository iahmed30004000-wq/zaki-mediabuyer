"use client";

import { useEffect } from "react";

/** Runs the page tour with driver.js (loaded only when somebody asks for it: its script and its two style sheets are in `tour-run.ts`). Steps whose target is not on the page are skipped. */
export async function runTour(key: string) {
  const { driveTour } = await import("./tour-run");
  driveTour(key);
}

/** The shell's «فرجيني» (drawn in src/lego/shell, which may not import components) asks for the tour with this event; `TourListener` (mounted once by the layout) answers it. */
export const TOUR_EVENT = "mb:tour";

export function TourListener() {
  useEffect(() => {
    const on = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (typeof key === "string") void runTour(key);
    };
    window.addEventListener(TOUR_EVENT, on);
    return () => window.removeEventListener(TOUR_EVENT, on);
  }, []);
  return null;
}
