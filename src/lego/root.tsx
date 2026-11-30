import type { ReactNode } from "react";
import { baloo } from "./font";
import { LegoToastHost } from "./sheets";
import { Sprite } from "./sprite";
import "./lego.css";

/**
 * THE LEGO ROOT (D113). Every screen of the mockup renders inside it: `<div class="lego" dir="rtl">` carries the mockup's tokens (light, and dark when the site is dark),
 * its face (`--font-baloo`) and its CSS (src/lego/lego.css — imported HERE and nowhere else, so no other page gets it), and holds the icon sprite once.
 * It does not touch the site's shell or navigation. Outside `.lego` the site's own rules (CLAUDE.md UI ratchet) still hold.
 */
export function LegoRoot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={["lego", baloo.variable, className].filter(Boolean).join(" ")} dir="rtl" lang="ar">
      <Sprite />
      <LegoToastHost>{children}</LegoToastHost>
    </div>
  );
}
