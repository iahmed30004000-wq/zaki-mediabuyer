/**
 * LANE W4-icon-motion-css — the map from a piece's icon to the motion it does while its piece works (`ICA` / `fxH` / `axOf` of the mockup), pure.
 * The mockup draws Phosphor icons; the app draws Lucide (src/components/ui/piece-icons.ts), so the map is keyed by the Lucide name the catalog gives, one entry per
 * icon that the mockup moves (or its same-meaning twin). An icon nobody moves has no entry: it stays calm.
 */

/** Every motion group, in the order of the mockup stylesheet. Each one is the CSS class `ax-<group>` in `icon-motion.css`. */
export const ICON_MOTION_GROUPS = [
  "click", "stop", "calc", "scale", "pie", "gauge", "search", "look", "blink", "funnel", "sweep", "shine", "twinkle", "snap", "split", "swing", "write", "rows", "bubble", "flash",
  "clap", "wave", "flip", "shake2", "type", "ring", "fly", "save", "up", "zapi", "read", "dup", "alarm", "tick", "tock",
] as const;
export type IconMotionGroup = (typeof ICON_MOTION_GROUPS)[number];

/** Icon name (a key of PIECE_ICONS) → the motion group it does. */
export const ICON_MOTION: Readonly<Record<string, IconMotionGroup>> = {
  MousePointerClick: "click",
  Calculator: "calc",
  Hash: "calc",
  Scale: "scale",
  Gauge: "gauge",
  Search: "search",
  Telescope: "look",
  Eye: "blink",
  ScanEye: "blink",
  Filter: "funnel",
  Trophy: "shine",
  Star: "twinkle",
  Split: "split",
  GitBranch: "split",
  Tag: "swing",
  PenLine: "write",
  FilePen: "write",
  FileText: "write",
  FolderTree: "rows",
  Table2: "rows",
  Sheet: "rows",
  Image: "flash",
  ImagePlus: "flash",
  Clapperboard: "clap",
  Mic: "wave",
  Megaphone: "wave",
  AudioLines: "wave",
  Timer: "tock",
  Handshake: "shake2",
  MessageCircle: "type",
  MessagesSquare: "type",
  BellRing: "ring",
  Bell: "ring",
  Mail: "fly",
  Send: "fly",
  Save: "save",
  Upload: "up",
  Zap: "zapi",
  BookOpen: "read",
  BookMarked: "read",
  ClipboardCheck: "tick",
  ShieldCheck: "tick",
};

/** The class a piece's icon wears while its piece works (`ax-calc` …), or null when that icon does nothing. */
export function iconMotionClass(iconName: string): string | null {
  const g = Object.hasOwn(ICON_MOTION, iconName) ? ICON_MOTION[iconName] : undefined;
  return g ? `ax-${g}` : null;
}

/**
 * The extra elements a motion needs next to the icon (`fxH` of the mockup), as data so the component stays a few lines:
 * `kind` is the class suffix of the effect box (`ax-fx ax-fx-<kind>`), `items` are the little children (a text each, or empty), `ghost` repeats the icon itself.
 */
export interface IconFx {
  kind: string;
  items: readonly string[];
  /** a second copy of the icon that fades away (the copy motion) */
  ghost?: boolean;
  /** the colour the flash/ring takes: a theme token, never a hex */
  tone?: "ok" | "warn" | "danger" | "s";
}

const dots = (n: number): readonly string[] => Array.from({ length: n }, () => "");

const FX: Partial<Record<IconMotionGroup, IconFx>> = {
  click: { kind: "click", items: [""] },
  calc: { kind: "nums", items: ["7", "+5", "=12"] },
  scale: { kind: "nums", items: ["⚖", "50%", "✓"] },
  pie: { kind: "nums", items: ["30%", "50%", "70%"] },
  gauge: { kind: "nums", items: ["↑", "80", "✓"] },
  sweep: { kind: "dust", items: dots(3) },
  bubble: { kind: "bub", items: dots(3) },
  wave: { kind: "arcs", items: dots(2) },
  type: { kind: "dots3", items: dots(3) },
  rows: { kind: "rows", items: dots(3) },
  write: { kind: "line", items: [] },
  shine: { kind: "glint", items: [] },
  twinkle: { kind: "glint", items: [] },
  split: { kind: "split", items: dots(2) },
  flash: { kind: "flash", items: [] },
  save: { kind: "flash", items: [], tone: "ok" },
  zapi: { kind: "flash", items: [], tone: "warn" },
  funnel: { kind: "drops", items: dots(3) },
  dup: { kind: "ghost", items: [], ghost: true },
  alarm: { kind: "flash", items: [], tone: "danger" },
  tick: { kind: "ring", items: [] },
  search: { kind: "ring", items: [], tone: "s" },
};

/** The effect of a motion class (`ax-calc`) or group (`calc`), or null when the motion is the icon alone. */
export function iconFx(motion: string | null): IconFx | null {
  if (!motion) return null;
  const g = motion.replace(/^ax-/, "") as IconMotionGroup;
  return FX[g] ?? null;
}

/** The class list of an effect box: `ax-fx ax-fx-nums`, `ax-fx ax-fx-flash ax-fx-ok` … */
export function iconFxClass(fx: IconFx): string {
  return ["ax-fx", `ax-fx-${fx.kind}`, fx.tone ? `ax-fx-${fx.tone}` : ""].filter(Boolean).join(" ");
}
