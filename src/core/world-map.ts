/**
 * LEGO · W1 — THE MAP OF THE WORLD (docs/lego/world-pack): every system of the owner is a room on a street, in sections, three to a row; the office («المكتب») is on top, where whoever has nothing to do sits. Pure geometry in the mockup's own
 * units (a phone-wide map of 390 × height): the layout, the door of a room, the spot inside it, and the way from one door to another along the lanes between the rooms. `world-walk.ts` makes people walk it; the 3D scene draws it.
 */

export const MW = 390;
export const MG = 12;
export const MGAP = 14;
export const MRW = (MW - 2 * MG - 2 * MGAP) / 3;
export const MRH = 58;
export const MCOR = 30;
export const MSL = 24;
export const HOME_H = 176;

/** The sections of the street and which of the starter systems are in each; a system the owner added himself goes in the last one. */
export const SECTIONS: readonly { title: string; keys: readonly string[] }[] = [
  { title: "أنظمتنا", keys: ["orders", "workspace", "landing", "replies", "videobank", "mediabuyer"] },
  { title: "جوجل", keys: ["sheets", "drive", "email"] },
  { title: "السوشال", keys: ["fbgroups", "fbpages", "instagram", "tiktok", "youtube", "x", "whatsapp", "telegram"] },
  { title: "الإعلانات والأدوات", keys: ["adsmanager", "adlibrary", "store", "shipping", "web", "n8n", "imagetool", "voicetool", "videotool", "device"] },
];
export const OTHER_SECTION = "أنظمة تانية";

/** The colour of a room: the brand colour of the starter systems the mockup gave, else a stable one from the key. */
const COLOR: Readonly<Record<string, string>> = {
  orders: "#F2994A", workspace: "#5B7CFA", landing: "#22B07D", replies: "#9B6CF0", videobank: "#E5679A", mediabuyer: "#2D9CDB",
  sheets: "#1FA463", drive: "#F4B400", email: "#EA4335",
  fbgroups: "#1877F2", fbpages: "#1877F2", instagram: "#D9468E", tiktok: "#25F4EE", youtube: "#FF0033", x: "#3B3F4C", whatsapp: "#25D366", telegram: "#2AABEE",
  adsmanager: "#0866FF", adlibrary: "#4A6CF7", store: "#FB7701", web: "#7A8197", n8n: "#8E6CF2", imagetool: "#4285F4", voicetool: "#5F6368", videotool: "#C0392B", shipping: "#6B7280", device: "#6B7280",
};
const FALLBACK = ["#5B7CFA", "#22B07D", "#9B6CF0", "#E5679A", "#2D9CDB", "#F2994A", "#8E6CF2", "#C0392B"];
export const hashOf = (s: string): number => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
export const systemColor = (key: string): string => COLOR[key] ?? FALLBACK[hashOf(key) % FALLBACK.length]!;

export interface Section {
  title: string;
  keys: string[];
}
/** The sections that hold at least one of the owner's systems, in the order of the street; the systems he added himself are the last section. */
export function sectionsFor(keys: readonly string[]): Section[] {
  const have = new Set(keys);
  const placed = new Set<string>();
  const out: Section[] = [];
  for (const s of SECTIONS) {
    const ks = s.keys.filter((k) => have.has(k));
    ks.forEach((k) => placed.add(k));
    if (ks.length) out.push({ title: s.title, keys: ks });
  }
  const rest = keys.filter((k) => !placed.has(k));
  if (rest.length) out.push({ title: OTHER_SECTION, keys: rest });
  return out;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** the y of the lane in front of the room's door */
  cy: number;
}
export interface MapLayout {
  rooms: Record<string, Rect>;
  /** the label of each section (its y) */
  labels: { title: string; y: number }[];
  home: Rect;
  /** the whole height of the map */
  H: number;
  sections: Section[];
}

export function mapLayout(sections: readonly Section[]): MapLayout {
  let y = 10;
  const home: Rect = { x: MG, y, w: MW - 2 * MG, h: HOME_H, cy: y + HOME_H + MCOR / 2 };
  y += HOME_H + MCOR;
  const rooms: Record<string, Rect> = {};
  const labels: { title: string; y: number }[] = [];
  for (const s of sections) {
    labels.push({ title: s.title, y });
    y += MSL;
    for (let i = 0; i < s.keys.length; i += 3) {
      s.keys.slice(i, i + 3).forEach((k, j) => {
        rooms[k] = { x: MG + j * (MRW + MGAP), y, w: MRW, h: MRH, cy: y + MRH + MCOR / 2 };
      });
      y += MRH + MCOR;
    }
  }
  return { rooms, labels, home, H: y + 6, sections: [...sections] };
}

export interface Pt {
  x: number;
  y: number;
}

/** Where the i-th one standing at a room (or in the office) stands. */
export function spotIn(L: MapLayout, key: string | "home", i: number): Pt {
  const r = key === "home" ? L.home : L.rooms[key]!;
  const hm = key === "home";
  const cols = hm ? 6 : 3;
  const cw = (r.w - 16) / cols;
  return { x: r.x + 8 + cw * (i % cols) + cw / 2, y: r.y + (hm ? 78 + Math.floor(i / cols) * 46 : r.h - 8) };
}

export function doorPt(L: MapLayout, key: string | "home"): Pt {
  const r = key === "home" ? L.home : L.rooms[key]!;
  return { x: r.x + r.w / 2, y: r.cy };
}

/** The three lanes between the columns of rooms, and the two at the edges. */
export const lanesX = (): number[] => [4, MG + MRW + MGAP / 2, MG + 2 * MRW + MGAP * 1.5, MW - 4];

/** The way from where one is (`from`: a room or the office) to a room's door and on to a spot: out of the door, along a lane, in at the other door. */
export function pathTo(L: MapLayout, from: string | "home", to: string | "home", spot?: Pt): Pt[] {
  const fd = doorPt(L, from);
  const td = doorPt(L, to);
  const pts: Pt[] = [{ x: fd.x, y: fd.y }];
  if (Math.abs(fd.y - td.y) > 1) {
    const lx = lanesX().reduce((b, x) => (Math.abs(x - fd.x) + Math.abs(x - td.x) < Math.abs(b - fd.x) + Math.abs(b - td.x) ? x : b), lanesX()[0]!);
    pts.push({ x: lx, y: fd.y }, { x: lx, y: td.y });
  }
  pts.push({ x: td.x, y: td.y });
  if (spot) pts.push(spot);
  return pts;
}

/** map units → world units of the 3D scene (a unit of the map is a tenth of a unit of the world) */
export const U = 0.1;
export const wx = (x: number): number => (x - MW / 2) * U;
export const wz = (y: number): number => y * U;
