/**
 * THE ICON MOTION DATA — copied from the mockup (docs/lego/world-pack/mockup/src/app.js:160–163), nothing invented: `ICA` (icon name → motion name), `fxH` (the effect children of each motion: floating numbers, dust, bubbles…) and `axOf`.
 * The CSS of every motion (`.ax-*`, `.fx`, `.nums`, `.dust`…) is the mockup's, already in the lego stylesheet. tests/lego-sheets.test.ts holds this file equal to the mockup's own functions.
 */
import type { IconMotion, IconMotionMap } from "../types";

/** app.js:160 `ICA`: the Phosphor icon name → the motion it does while its piece works. */
export const ICA: IconMotionMap = {
  "cursor-click": "click",
  "hand-palm": "stop",
  prohibit: "stop",
  calculator: "calc",
  "list-numbers": "calc",
  scales: "scale",
  "chart-pie-slice": "pie",
  gauge: "gauge",
  "magnifying-glass": "search",
  detective: "search",
  binoculars: "look",
  eye: "blink",
  funnel: "funnel",
  broom: "sweep",
  trophy: "shine",
  star: "twinkle",
  "puzzle-piece": "snap",
  "arrows-split": "split",
  tag: "swing",
  signpost: "swing",
  article: "write",
  "pen-nib": "write",
  highlighter: "write",
  "file-text": "write",
  folders: "rows",
  newspaper: "rows",
  table: "rows",
  kanban: "rows",
  flask: "bubble",
  image: "flash",
  "film-slate": "clap",
  microphone: "wave",
  megaphone: "wave",
  "hourglass-medium": "flip",
  handshake: "shake2",
  "chat-circle-dots": "type",
  "bell-ringing": "ring",
  bell: "ring",
  alarm: "ring",
  "envelope-simple": "fly",
  "floppy-disk": "save",
  "cloud-arrow-up": "up",
  lightning: "zapi",
  "book-open": "read",
  "copy-simple": "dup",
  "warning-octagon": "alarm",
  "check-circle": "tick",
  "seal-check": "tick",
  clock: "tock",
};

/**
 * What a motion adds inside the icon's box (app.js:161 `fxH`): one `<b class="fx …">` whose children are `<em>` (with the text, or empty), a `<u>` (the click ring), or a ghost copy of the icon (`dup`).
 * `cls` = the classes after `fx`; `ems` = the texts of the `<em>` children (empty strings = empty `<em>`).
 */
export interface FxSpec {
  cls: string;
  ems?: readonly string[];
  u?: true;
  ghost?: true;
}
const e = (n: number): string[] => Array.from({ length: n }, () => "");
export const FX: Readonly<Record<string, FxSpec>> = {
  click: { cls: "", u: true },
  calc: { cls: "nums", ems: ["7", "+5", "=12"] },
  scale: { cls: "nums", ems: ["⚖", "50%", "✓"] },
  pie: { cls: "nums", ems: ["30%", "50%", "70%"] },
  gauge: { cls: "nums", ems: ["↑", "80", "✓"] },
  sweep: { cls: "dust", ems: e(3) },
  bubble: { cls: "bub", ems: e(3) },
  wave: { cls: "arcs", ems: e(2) },
  type: { cls: "dots3", ems: e(3) },
  rows: { cls: "rows", ems: e(3) },
  write: { cls: "line" },
  shine: { cls: "glint" },
  twinkle: { cls: "glint" },
  split: { cls: "split", ems: e(2) },
  flash: { cls: "flash" },
  save: { cls: "flash ok" },
  zapi: { cls: "flash y" },
  funnel: { cls: "drops", ems: e(3) },
  dup: { cls: "ghost", ghost: true },
  alarm: { cls: "flash r" },
  tick: { cls: "ring" },
  search: { cls: "ring s" },
};

/** The motion of an icon, or null when nobody moves it (it stays calm). */
export const motionOf = (ic: string): string | null => (Object.prototype.hasOwnProperty.call(ICA, ic) ? ICA[ic]! : null);

/** app.js:163 `axOf(ic, on)` without the markup: the classes the icon's box takes (`' ax ax-click'`, or `''` while it is not `on` or has no motion) and the motion. `on` is only ever real state. */
export function axOf(ic: string, on: boolean): Pick<IconMotion, "c"> & { g: string | null } {
  const g = on ? motionOf(ic) : null;
  return g ? { c: ` ax ax-${g}`, g } : { c: "", g: null };
}
