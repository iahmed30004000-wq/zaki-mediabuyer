/**
 * LANE W2-gltf-characters — the PURE half of the 3D people and bots (no three.js here, so it is tested without WebGL): which model a desk wears, its colours (the mockup's `w3Pick` + `look` + `w3Model`), and which clip it plays from what the site says (the mockup's `w3Step`).
 */
import type { WorldDeskView } from "@/core/world";

/** The mockup's string hash (`hsh`): the same desk key always gets the same face, shirt and model. */
export function hsh(s: string): number {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

export const FEMALE_MODELS = ["Casual_Female", "Casual2_Female", "Suit_Female"] as const;
export const MALE_MODELS = ["Casual_Male", "Casual2_Male", "Casual3_Male", "Suit_Male"] as const;
export const OWNER_MODEL = "Casual2_Male";
export const BOT_MODEL = "RobotExpressive";

export const SKIN = ["#D4A285", "#C38E6B", "#B28B67", "#E2B596", "#8D5B3E"] as const;
export const SHIRT = ["#FF4133", "#2B44FF", "#2FB67C", "#FFB020", "#8A5CF6", "#F25C8E", "#18A0B8"] as const;
/** the hijab colours of the women */
export const HIJAB = ["#8991DC", "#89C5CC", "#E8A0BF", "#F2C14E", "#7FC8A9", "#C3A6FF", "#F09A8C"] as const;
export const HAIR = ["#2B2220", "#3B2A22", "#1E1A1A", "#4A3426", "#2E2A36"] as const;
export const PANTS = ["#2B3A67", "#3A3F5C", "#55463A", "#2F4F4F"] as const;
/** a bot's body colour, from the tone the kit gave its desk (1…6); a switched-off one is grey */
export const BOT_COLORS = ["#FF9A52", "#35C9A8", "#FF7A8A", "#7AA7FF", "#5FD0A0", "#8A9BBD"] as const;
export const BOT_OFF = "#AEB4C6";
export const BOT_GREY = "#E6E9F2";
/** Ahmad (the owner's desk): a dark grey t-shirt, black hair and beard, dark pants */
export const OWNER_LOOK = { skin: "#D9A587", shirt: "#45484F", hair: "#17130F", pants: "#2A2D38", face: "#211B1B" } as const;
export const FACE = "#211B1B";

/** drawn heights in world units (the mockup: 1.7 a person, 1.55 the robot) */
export const PERSON_HEIGHT = 1.7;
export const BOT_HEIGHT = 1.55;

export interface CharLook {
  model: string;
  isBot: boolean;
  isOwner: boolean;
  fem: boolean;
  height: number;
  /** a bot's body */
  body: string;
  skin: string;
  shirt: string;
  hair: string;
  pants: string;
  face: string;
  /** a woman wears the hood and drape over her hair; Ahmad the beard */
  hood: boolean;
  beard: boolean;
}

const at = <T,>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;

/** The model a desk wears: the bot is RobotExpressive, Ahmad (the owner) Casual2_Male, a woman a female model, a man a male one. No «Worker» models. */
export function pickModel(desk: Pick<WorldDeskView, "key" | "kind" | "fem">): string {
  if (desk.kind === "agent") return BOT_MODEL;
  if (desk.kind === "owner") return OWNER_MODEL;
  const h = hsh(desk.key);
  return desk.fem ? at(FEMALE_MODELS, h >> 3) : at(MALE_MODELS, h >> 3);
}

/** Every colour of a desk, by its role (bot · owner · woman · man) and its key's hash. */
export function characterLook(desk: Pick<WorldDeskView, "key" | "kind" | "fem" | "tone" | "off">): CharLook {
  const h = hsh(desk.key);
  const isBot = desk.kind === "agent";
  const isOwner = desk.kind === "owner";
  const fem = !isBot && !isOwner && !!desk.fem;
  const tone = Number.isFinite(desk.tone) ? Math.max(1, Math.round(desk.tone)) : 1;
  return {
    model: pickModel(desk),
    isBot,
    isOwner,
    fem,
    height: isBot ? BOT_HEIGHT : PERSON_HEIGHT,
    body: desk.off ? BOT_OFF : at(BOT_COLORS, tone - 1),
    skin: isOwner ? OWNER_LOOK.skin : at(SKIN, h),
    shirt: isOwner ? OWNER_LOOK.shirt : at(SHIRT, h >> 2),
    hair: isOwner ? OWNER_LOOK.hair : fem ? at(HIJAB, h >> 6) : at(HAIR, h >> 3),
    pants: isOwner ? OWNER_LOOK.pants : at(PANTS, h >> 10),
    face: FACE,
    hood: fem,
    beard: isOwner,
  };
}

/** The colour a material of the model takes, by the material's name (the mockup's `n==='shirt'`…). `null` = leave it as the artist made it. */
export function materialColor(look: CharLook, materialName: string): string | null {
  const n = materialName.toLowerCase();
  if (look.isBot) return n === "main" ? look.body : n === "grey" ? BOT_GREY : null;
  if (n === "shirt") return look.shirt;
  if (n === "pants" || n === "black") return look.pants;
  if (n === "hair") return look.hair;
  if (n === "skin") return look.skin;
  if (n === "face") return look.face;
  return null;
}

/* ───── the clips ───── */

export type ClipKey = "idle" | "walk" | "work" | "yes" | "fail";

/**
 * Which clip from what the site says now: walking → walk; a shut door → fail; working in a system → the bot nods (yes), a person keeps his pose (the mockup's `work` is `Idle`); else idle. With reduced motion a bot at work stands still instead of nodding in a loop.
 */
export function chooseClip(p: { phase: string; moving: boolean; atSystem: boolean }, isBot: boolean, reducedMotion = false): ClipKey {
  if (p.moving || p.phase === "walk") return "walk";
  if (p.phase === "blocked") return "fail";
  if (p.phase === "work" && p.atSystem) return isBot && !reducedMotion ? "yes" : "work";
  return "idle";
}

/** The names each clip may have in the GLB, best first (Quaternius: Idle · Walk · Yes … ; RobotExpressive: Idle · Walking · Yes · No · Death …). */
export const CLIP_NAMES: Record<ClipKey, { person: readonly string[]; bot: readonly string[] }> = {
  idle: { person: ["Idle"], bot: ["Idle"] },
  walk: { person: ["Walk", "Walking"], bot: ["Walking", "Walk"] },
  work: { person: ["Idle"], bot: ["Sitting", "Idle"] },
  yes: { person: ["Yes", "PickUp"], bot: ["Yes", "PickUp"] },
  fail: { person: ["Defeat", "No"], bot: ["Defeat", "No"] },
};

/** The clip name this model has for a key (falls back to the idle one, then to none). */
export function resolveClip(key: ClipKey, available: readonly string[], isBot: boolean): string | null {
  const names = CLIP_NAMES[key][isBot ? "bot" : "person"];
  return names.find((n) => available.includes(n)) ?? CLIP_NAMES.idle[isBot ? "bot" : "person"].find((n) => available.includes(n)) ?? null;
}

/** Clips that play once and hold their last frame (a defeat does not twitch); the nod loops while he works. */
export const ONE_SHOT: ReadonlySet<ClipKey> = new Set<ClipKey>(["fail"]);

/** The cross-fade, in seconds, from one clip to the next. The first pose is not faded in. */
export function fadeFor(from: ClipKey | null, to: ClipKey): number {
  if (!from) return 0;
  if (to === "fail") return 0.15;
  return 0.25;
}

/** Where a model file lives: the assets lane's list, else the public copy. */
export function modelUrl(models: Readonly<Record<string, string>>, name: string): string {
  return models[name] ?? `/world/models/${name}.glb`;
}
