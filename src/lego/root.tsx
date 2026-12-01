import type { ReactNode } from "react";
import { baloo } from "./font";
import { LegoToastHost, LegoToastView } from "./sheets";
import { Sprite } from "./sprite";
import "./lego.css";
import "./contrast.css";

/**
 * THE LEGO ROOT (D113). Every screen of the mockup renders inside it: `<div class="lego" dir="rtl">` carries the mockup's tokens (light, and dark when the site is dark),
 * its face (`--font-baloo`) and its CSS (src/lego/lego.css — imported HERE and nowhere else, so no other page gets it).
 * It does not touch the site's shell or navigation. Outside `.lego` the site's own rules (CLAUDE.md UI ratchet) still hold.
 *
 * ONE PER DOCUMENT (an `id` must be unique in a page, and the page has the shell's root plus the screen's root): the icon sprite (`<symbol id="i-…">`) and the `#toast` belong to the shell's root
 * (`chrome`) — the screen's root, which is the default, draws neither and finds the toast through the scope the shell holds above the page. A root that is NOT inside the shell (a test, a bare page)
 * says `alone` and brings both itself.
 */
export function LegoRoot({ children, className, chrome, alone }: { children: ReactNode; className?: string; chrome?: boolean; alone?: boolean }) {
  const cls = ["lego", baloo.variable, className].filter(Boolean).join(" ");
  if (alone)
    return (
      <div className={cls} dir="rtl" lang="ar">
        <Sprite />
        <LegoToastHost>{children}</LegoToastHost>
      </div>
    );
  return (
    <div className={cls} dir="rtl" lang="ar">
      {chrome ? <Sprite /> : null}
      {children}
      {chrome ? <LegoToastView /> : null}
    </div>
  );
}
