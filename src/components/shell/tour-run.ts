import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import "@/components/ui/tour.css";
import { guideOf } from "@/lib/guide";

/** The tour itself (driver.js and its two style sheets): a module of its own so that a page does not carry them until somebody asks for «فرجيني» (`runTour` in page-help.tsx loads this). */
export function driveTour(key: string): void {
  const steps = guideOf(key).tour
    .filter((s) => document.querySelector(`[data-tour="${s.target}"]`))
    .map((s) => ({ element: `[data-tour="${s.target}"]`, popover: { title: s.title, description: s.text } }));
  if (!steps.length) return;
  driver({ steps, showProgress: true, progressText: "{{current}} من {{total}}", nextBtnText: "التالي", prevBtnText: "رجوع", doneBtnText: "خلصت", popoverClass: "zaki-tour" }).drive();
}
