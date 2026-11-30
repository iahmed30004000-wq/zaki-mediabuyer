import { createElement } from "react";
import { iconByName } from "@/components/ui/piece-icons";
import { iconFx, iconFxClass, iconMotionClass } from "@/core/icon-motion";
import { cn } from "@/lib/utils";
import "./icon-motion.css";

/**
 * LANE W4-icon-motion-css — a piece's icon that does what the piece does (the cursor clicks, the calculator floats numbers, the broom sweeps, the bell rings) while `active`;
 * the plain calm icon otherwise (and for an icon nobody moves). `active` must come from a real run state, never from decoration. The extra effect elements are aria-hidden.
 * `className` sizes/colours the icon itself; the effects take the colour of the surrounding text.
 */
export function MotionIcon({ icon, active = false, className }: { icon: string; active?: boolean; className?: string }) {
  const motion = active ? iconMotionClass(icon) : null;
  const Icon = iconByName(icon);
  if (!motion) return createElement(Icon, { "aria-hidden": true, className: cn(className), ...({ "data-motion": "off" } as object) });
  const fx = iconFx(motion);
  return (
    <span aria-hidden className={cn("ax", motion)} data-motion="on">
      {createElement(Icon, { "aria-hidden": true, className: cn("ax-i", className) })}
      {fx ? (
        <b className={iconFxClass(fx)}>
          {fx.ghost ? createElement(Icon, { className: "ax-ghost-i" }) : fx.items.map((t, i) => <em key={i}>{t}</em>)}
        </b>
      ) : null}
    </span>
  );
}
