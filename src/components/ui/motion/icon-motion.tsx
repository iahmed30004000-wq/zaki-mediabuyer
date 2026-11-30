import { createElement } from "react";
import { iconByName } from "@/components/ui/piece-icons";
import { cn } from "@/lib/utils";
import "./icon-motion.css";

/**
 * LANE W4-icon-motion-css — a piece's icon that does what the piece does (the cursor clicks, the calculator floats numbers, the broom sweeps, the bell rings) while `active`; calm otherwise.
 * STUB from Phase 0: the plain icon. Owned paths: this file, `icon-motion.css`, `src/core/icon-motion.ts`, `tests/icon-motion.test.ts`.
 */
export function MotionIcon({ icon, active = false, className }: { icon: string; active?: boolean; className?: string }) {
  return createElement(iconByName(icon), { "aria-hidden": true, className: cn(className), ...({ "data-motion": active ? "on" : "off" } as object) });
}
