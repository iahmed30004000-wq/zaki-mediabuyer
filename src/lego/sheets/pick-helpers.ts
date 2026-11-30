/**
 * The pure helpers of the two pickers — ported from the W5 versions (src/components/tasks/char-picker.tsx · logo-picker.tsx), which src/lego may not import (tests/lego-outside.test.ts: nothing under src/lego reads `@/components`).
 * tests/lego-sheets.test.ts holds the two copies equal.
 */
import type { WorldAppearanceInput, WorldSnapshot, WorldUploadAnswer } from "@/core/world";
import type { CallResult } from "@/lib/call";
import { resizeToWebp } from "@/lib/world-image";
import { saveWorldAppearance, uploadWorldImage } from "@/lib/world-api";

export { CHAR_NAMES, CHAR_PRESETS } from "./char-presets";

/** One tile of the grid (`.chop`): a preset picture, and whether it is the one the bot has now. */
export interface CharTile {
  key: string;
  url: string;
  on: boolean;
}

/** The presets as tiles, in order; the tile whose address is the current picture is marked (an upload of his own marks none). */
export function charTiles(presets: readonly { key: string; url: string }[], current: string | null): CharTile[] {
  return presets.filter((p) => p.url).map((p) => ({ key: p.key, url: p.url, on: current !== null && current === p.url }));
}

/** The bot has a picture of his own (not one of the presets): it shows as its own tile. */
export function ownPicture(presets: readonly { url: string }[], current: string | null): string | null {
  return current && !presets.some((p) => p.url === current) ? current : null;
}

export type PickStep = "resize" | "upload" | "save";

/** The sentence to show when a step did not work: the site's own sentence when it gave one, else a plain one for that step. */
export function pickErrorSentence(step: PickStep, error: string | null | undefined, offline = false): string {
  const said = (error ?? "").trim();
  if (offline && said) return said;
  if (said && !/^صار خطأ \(\d+\)$/.test(said)) return said;
  if (step === "resize") return "ما قدرنا نقرا الصورة. جرّب صورة تانية.";
  if (step === "upload") return "ما انرفعت الصورة. جرّب مرة تانية.";
  return "ما انحفظت الشخصية. جرّب مرة تانية.";
}

/** Only a picture can be a character. */
export const isPictureFile = (f: { type: string }): boolean => f.type.startsWith("image/");

/** The picture a desk has now, from the world the site last said (null: none, he is a 3D model). */
export function currentAvatarOf(world: Pick<WorldSnapshot, "desks"> | undefined | null, deskKey: string): string | null {
  return world?.desks.find((d) => d.key === deskKey)?.avatarUrl ?? null;
}

/** The name of a desk or a room in the world the page already holds (null: not known yet). */
export function nameOf(world: Pick<WorldSnapshot, "desks" | "systems"> | undefined | null, kind: "desk" | "system", key: string): string | null {
  const row = kind === "desk" ? world?.desks.find((d) => d.key === key) : world?.systems.find((s) => s.key === key);
  return row?.name?.trim() || null;
}

/** The logo a desk or a room has now, from the same world (null: none). */
export function currentLogoOf(world: Pick<WorldSnapshot, "desks" | "systems"> | undefined | null, kind: "desk" | "system", key: string): string | null {
  const row = kind === "desk" ? world?.desks.find((d) => d.key === key) : world?.systems.find((s) => s.key === key);
  return row?.logoUrl ?? null;
}

// ───────────────────────────── the logo ─────────────────────────────

/** The kinds of picture the site takes; the picture is shrunk to 512 px high before it is sent. */
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
/** What we accept before shrinking: a phone photo is big, but past this it is not a logo. */
export const LOGO_MAX_BYTES = 10 * 1024 * 1024;

/** Why the chosen file cannot be a logo, in the owner's words; null when it can. */
export function logoFileProblem(file: { type: string; size: number }): string | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return "هاد مش صورة بتنفع. اختار صورة PNG أو JPG أو WebP.";
  if (file.size <= 0) return "الملف فاضي. اختار صورة تانية.";
  if (file.size > LOGO_MAX_BYTES) return "الصورة كبيرة كتير. اختار وحدة أصغر من 10 ميغا.";
  return null;
}

/** What a save of the logo does: send the chosen picture, take the logo off, or nothing (nothing was chosen, or there was no logo to take off). */
export type LogoChoice = { file: File | null; clear: boolean };
export function logoPlan(choice: LogoChoice, current: string | null): "upload" | "clear" | "none" {
  if (choice.file) return "upload";
  if (choice.clear && current) return "clear";
  return "none";
}

/** The sentence for a call that did not work: what the site said, else a plain one. */
export function logoErrorSentence(r: Pick<CallResult<unknown>, "error" | "offline">): string {
  if (r.offline) return "ما في اتصال بالنت. جرّب مرة تانية.";
  return r.error || "ما انحفظ الشعار. جرّب مرة تانية.";
}

export interface LogoSaveDeps {
  resize: (file: Blob, maxH?: number) => Promise<Blob>;
  upload: (file: Blob) => Promise<CallResult<WorldUploadAnswer>>;
  save: (input: WorldAppearanceInput) => Promise<CallResult<{ ok: true }>>;
}
export const LOGO_DEPS: LogoSaveDeps = { resize: resizeToWebp, upload: uploadWorldImage, save: saveWorldAppearance };

/** The whole logo save: shrink → send → write to the desk/room. Never throws; the answer is the new address (null = logo taken off) or the sentence to show. */
export async function saveLogo(kind: "desk" | "system", keyOf: string, choice: LogoChoice, current: string | null, deps: LogoSaveDeps = LOGO_DEPS): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const plan = logoPlan(choice, current);
  if (plan === "none") return { ok: false, error: "اختار صورة أول." };
  try {
    let url: string | null = null;
    if (plan === "upload" && choice.file) {
      const problem = logoFileProblem(choice.file);
      if (problem) return { ok: false, error: problem };
      const png = await deps.resize(choice.file, 512);
      const up = await deps.upload(png);
      if (!up.ok || !up.data?.url) return { ok: false, error: logoErrorSentence(up) };
      url = up.data.url;
    }
    const saved = await deps.save({ kind, key: keyOf, logoUrl: url });
    if (!saved.ok) return { ok: false, error: logoErrorSentence(saved) };
    return { ok: true, url };
  } catch {
    return { ok: false, error: "ما قدرت أجهّز الصورة. جرّب صورة تانية." };
  }
}
