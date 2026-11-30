/**
 * LANE W2-billboard-chars — the pure parts of the picture characters, the name tag and the bubble (no three.js, no DOM): the waddle, the float and the shake as functions of time, the round-picture test from the picture's size, which picture a desk gets,
 * and what the bubble over his head says and in which colours. The mockup's `w3Bill` · `w3BillStep` · `w3Bubble`, split so they can be tested.
 */
import type { WorldDeskView } from "@/core/world";
import type { Pose } from "../../types";

/** The presets that have a picture by default (a desk of that preset with no picture of his own gets `chars[key]`). W1-assets adds the rest through `DEFAULT_AVATAR_PRESETS`. */
export const BASE_AVATAR_PRESETS: Readonly<Record<string, string>> = { muse: "muse", claude: "claude", grok: "grok" };

/** A picture is «round» (a face, a badge) when it is almost square: it floats above the floor instead of standing on it. */
export function isRoundPicture(width: number, height: number): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  const asp = width / height;
  return asp > 0.95 && asp < 1.05;
}

export interface BillboardSize {
  /** width / height of the picture (1 when the size is unknown) */
  asp: number;
  round: boolean;
  /** drawn height in world units */
  H: number;
  /** how high the picture's foot is above the shadow */
  lift: number;
}

export function billboardSize(width: number, height: number): BillboardSize {
  const ok = width > 0 && height > 0;
  const asp = ok ? width / height : 1;
  const round = isRoundPicture(width, height);
  return { asp, round, H: round ? 1.25 : 1.75, lift: round ? 0.55 : 0.2 };
}

export interface BillStepInput {
  t: number;
  phase: Pose["phase"];
  /** working on a system (not sitting in the office) */
  working: boolean;
  round: boolean;
  H: number;
  lift: number;
  /** the owner asked for less motion: no breathing, no floating, no sway at the desk; walking and the shake of a shut door stay (they say something) */
  reduced?: boolean;
}
export interface BillStep {
  /** the picture's y above the character's origin */
  y: number;
  /** rotation of the sprite, radians */
  tilt: number;
  /** vertical stretch (the breathing); the width gets `2 - sy` */
  sy: number;
  /** the picture's tint: red-ish when blocked */
  tint: string;
}

export const BILL_TINT = "#ffffff";
export const BILL_TINT_BLOCKED = "#FF8F8F";

/** Walks with a waddle, shakes when the door is shut, works with a small bounce, breathes when idle (and a round one floats). */
export function billStep(i: BillStepInput): BillStep {
  const { t } = i;
  let bob = 0;
  let tilt = 0;
  let sy = 1;
  if (i.phase === "walk") {
    bob = Math.abs(Math.sin(t * 9)) * 0.13;
    tilt = Math.sin(t * 9) * 0.09;
  } else if (i.phase === "blocked") {
    tilt = Math.sin(t * 32) * 0.07;
  } else if (i.phase === "work" && i.working) {
    if (!i.reduced) {
      bob = Math.abs(Math.sin(t * 5)) * 0.04;
      tilt = Math.sin(t * 2.6) * 0.05;
    }
  } else if (!i.reduced) {
    sy = 1 + Math.sin(t * 2.1) * 0.018;
  }
  const float = i.round && !i.reduced ? Math.sin(t * 2.2 + i.H) * 0.08 : 0;
  return { y: i.lift + bob + float, tilt, sy, tint: i.phase === "blocked" ? BILL_TINT_BLOCKED : BILL_TINT };
}

/** The picture a desk is drawn with: his own, else the default of his preset (muse · claude · grok …), else none (he is a 3D model). */
export function resolveAvatar(
  desk: Pick<WorldDeskView, "avatarUrl" | "preset">,
  chars: Readonly<Record<string, string>>,
  defaults: Readonly<Record<string, string>> = {},
): string | null {
  if (desk.avatarUrl) return desk.avatarUrl;
  if (!desk.preset) return null;
  const key = { ...BASE_AVATAR_PRESETS, ...defaults }[desk.preset];
  return (key && chars[key]) || null;
}

/** Does the billboard factory take this desk? (a picture of his own, or a preset that has a default picture) */
export function wantsBillboard(desk: Pick<WorldDeskView, "avatarUrl" | "preset">, defaults: Readonly<Record<string, string>> = {}): boolean {
  if (desk.avatarUrl) return true;
  return !!desk.preset && Object.prototype.hasOwnProperty.call({ ...BASE_AVATAR_PRESETS, ...defaults }, desk.preset);
}

// ───────────────────────────── the bubble ─────────────────────────────

export type BubbleKind = "work" | "wait" | "bad";
export interface BubbleSpec {
  kind: BubbleKind;
  text: string;
  bg: string;
  fg: string;
  /** the colour the piece's icon is drawn in (white on red, dark otherwise) */
  iconColor: string;
  icon: string | null;
  /** the bubble repaints only when this changes */
  key: string;
}

export const BUBBLE_BAD_TEXT = "مسكّر!";
const BUBBLE = {
  bad: { bg: "#E0383B", fg: "#ffffff" },
  wait: { bg: "#FFC533", fg: "#171A2B" },
  work: { bg: "#ffffff", fg: "#171A2B" },
} as const;

/** What the bubble shows for a pose's `bubble`: red «مسكّر!» when the door is shut, amber when he waits, white with the piece's icon when he works. null = no bubble. */
export function bubbleSpec(b: Pose["bubble"]): BubbleSpec | null {
  if (!b) return null;
  const c = BUBBLE[b.kind] ?? BUBBLE.work;
  const text = b.kind === "bad" ? BUBBLE_BAD_TEXT : (b.text ?? "");
  const icon = b.icon || null;
  return { kind: b.kind, text, bg: c.bg, fg: c.fg, iconColor: c.fg, icon, key: `${b.kind}|${icon ?? ""}|${text}` };
}

/** An icon svg (white, as the world's `iconSvg` gives it) drawn in another colour. */
export function tintSvg(svg: string, color: string): string {
  return svg.replace(/#ffffff|#fff(?![0-9a-f])|currentColor|\bwhite\b/gi, color);
}

// ───────────────────────────── the name tag ─────────────────────────────

/** The name tag repaints only when this changes: the name and the logo. */
export const nameTagKey = (d: Pick<WorldDeskView, "name" | "logoUrl">): string => `${d.name}|${d.logoUrl ?? ""}`;
