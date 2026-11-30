import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { ICON_MOTION, ICON_MOTION_GROUPS, iconFx, iconFxClass, iconMotionClass } from "@/core/icon-motion";

const css = readFileSync("src/components/ui/motion/icon-motion.css", "utf8");

describe("icon motion map", () => {
  it("every mapped icon is a real piece icon", () => {
    for (const name of Object.keys(ICON_MOTION)) expect(PIECE_ICONS[name], name).toBeTruthy();
  });
  it("maps the mockup's pairs", () => {
    expect(iconMotionClass("MousePointerClick")).toBe("ax-click");
    expect(iconMotionClass("Calculator")).toBe("ax-calc");
    expect(iconMotionClass("Bell")).toBe("ax-ring");
    expect(iconMotionClass("BellRing")).toBe("ax-ring");
    expect(iconMotionClass("Filter")).toBe("ax-funnel");
  });
  it("an unmapped or odd name is null (calm)", () => {
    expect(iconMotionClass("Plug")).toBeNull();
    expect(iconMotionClass("")).toBeNull();
    expect(iconMotionClass("constructor")).toBeNull();
    expect(iconMotionClass("toString")).toBeNull();
  });
  it("every class has a CSS rule", () => {
    for (const g of ICON_MOTION_GROUPS) expect(css, g).toMatch(new RegExp(`\\.ax-${g}\\b`));
    for (const g of new Set(Object.values(ICON_MOTION))) expect(ICON_MOTION_GROUPS).toContain(g);
  });
  it("every effect class has a CSS rule and every keyframe it names exists", () => {
    for (const g of ICON_MOTION_GROUPS) {
      const fx = iconFx(`ax-${g}`);
      if (!fx) continue;
      expect(css, g).toContain(`.ax-fx-${fx.kind}`);
      expect(iconFxClass(fx).startsWith("ax-fx ax-fx-")).toBe(true);
    }
    const used = [...css.matchAll(/animation(?:-name)?:\s*(axk-[\w-]+)/g)].map((m) => m[1]);
    for (const k of used) expect(css, k).toContain(`@keyframes ${k}`);
  });
  it("the floating numbers are the mockup's", () => {
    expect(iconFx("ax-calc")?.items).toEqual(["7", "+5", "=12"]);
    expect(iconFx("ax-scale")?.items).toEqual(["⚖", "50%", "✓"]);
    expect(iconFx("ax-ring")).toBeNull();
    expect(iconFx(null)).toBeNull();
  });
});

describe("icon motion css rules", () => {
  it("has no hex colour, no scale, and every animation sits under prefers-reduced-motion: no-preference", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/scale[XY]?\(/);
    expect(css).not.toMatch(/rgba?\(\s*\d/);
    const head = css.slice(0, css.indexOf("@media (prefers-reduced-motion: no-preference)")).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(head).not.toMatch(/animation|@keyframes/);
  });
});
