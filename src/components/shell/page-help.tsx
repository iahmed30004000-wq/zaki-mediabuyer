"use client";

import { useEffect } from "react";
import { guideOf } from "@/lib/guide";
import "driver.js/dist/driver.css";
import "@/components/ui/tour.css";

/** Runs the page tour with driver.js (loaded only when somebody asks for it). Steps whose target is not on the page are skipped. */
export async function runTour(key: string) {
  const { driver } = await import("driver.js");
  const steps = guideOf(key).tour
    .filter((s) => document.querySelector(`[data-tour="${s.target}"]`))
    .map((s) => ({ element: `[data-tour="${s.target}"]`, popover: { title: s.title, description: s.text } }));
  if (!steps.length) return;
  driver({ steps, showProgress: true, progressText: "{{current}} من {{total}}", nextBtnText: "التالي", prevBtnText: "رجوع", doneBtnText: "خلصت", popoverClass: "zaki-tour" }).drive();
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
