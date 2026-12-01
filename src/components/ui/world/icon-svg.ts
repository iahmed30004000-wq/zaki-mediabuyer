/**
 * WORLD · T2c — «an icon as a white svg string» without `react-dom/server`. The world draws the little icons of its bubbles and signs on canvases, from an svg string. That string used to come from `renderToStaticMarkup`, and importing it put the whole
 * server renderer of React (≈ 200 KB, 60 KB gzipped) into the map's first script. A lucide icon is a pure component (an `svg` element with a few `path`-like children, no hooks), so its element tree is written out here directly, in the order and with the
 * names React's server renderer uses; tests/world-icon-svg.test.ts holds that the string is IDENTICAL to `renderToStaticMarkup`'s for every icon the site has.
 */
import { createElement, type ReactNode } from "react";
import { iconByName } from "@/components/ui/piece-icons";

/** React's attribute names for the few camelCase SVG attributes lucide writes (everything else lucide uses is already the attribute's own name). */
const ATTR: Readonly<Record<string, string>> = {
  className: "class",
  strokeWidth: "stroke-width",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
  strokeDasharray: "stroke-dasharray",
  strokeDashoffset: "stroke-dashoffset",
  strokeMiterlimit: "stroke-miterlimit",
  strokeOpacity: "stroke-opacity",
  fillOpacity: "fill-opacity",
  fillRule: "fill-rule",
  clipRule: "clip-rule",
};
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

interface El {
  type: unknown;
  props: Record<string, unknown>;
}

/** Writes a small element tree (host elements, function and forwardRef components that use no hooks) as a string, as `renderToStaticMarkup` does. */
export function staticMarkup(node: ReactNode | unknown): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return esc(String(node));
  if (Array.isArray(node)) return node.map(staticMarkup).join("");
  const { type, props } = node as El;
  if (typeof type === "string") {
    const attrs = Object.entries(props)
      .filter(([k, v]) => k !== "children" && k !== "ref" && v !== undefined && v !== null && v !== false)
      .map(([k, v]) => ` ${ATTR[k] ?? k}="${esc(String(v))}"`)
      .join("");
    return `<${type}${attrs}>${staticMarkup(props.children)}</${type}>`;
  }
  if (typeof type === "function") return staticMarkup((type as (p: Record<string, unknown>) => unknown)(props));
  const render = (type as { render?: (p: Record<string, unknown>, ref: null) => unknown } | null)?.render;
  if (typeof render === "function") return staticMarkup(render(props, null));
  throw new Error("staticMarkup: an element it cannot write");
}

/** An icon of a lucide name as a white svg string (the world draws it on a canvas). */
export function iconSvg(name: string): string {
  const Icon = iconByName(name);
  return staticMarkup(createElement(Icon, { color: "#ffffff", size: 256, strokeWidth: 2.2 })).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
}
