import type { FamilyKey } from "@/core/pieces";

/**
 * The six families of pieces and the colour each one wears (D86): the categorical tokens `cat-1…cat-6`, which both themes already carry. Written out in full so Tailwind sees every class.
 * `bg` is the piece; the text on it is `accent-fg` (white on the light page, dark on the night page where the colours are pale); `chip` is a word inside it: the `surface-1` panel with the family colour as ink.
 */
export interface Tone {
  bg: string;
  chipInk: string;
  tab: string;
  ink: string;
}

/** A rule as a sentence wears the colour of its meaning (L7, D92): red for «ممنوع» and «وقّف», green for «لازم», orange for approval, time and limits. */
export type RuleToneKey = "ruleRed" | "ruleGreen" | "ruleGold";
export type ToneKey = FamilyKey | "start" | "legacy" | RuleToneKey;

export const FAMILY_TONE: Record<ToneKey, Tone> = {
  get: { bg: "bg-cat-4", chipInk: "text-cat-4", tab: "bg-cat-4", ink: "text-cat-4" },
  proc: { bg: "bg-cat-6", chipInk: "text-cat-6", tab: "bg-cat-6", ink: "text-cat-6" },
  ai: { bg: "bg-cat-1", chipInk: "text-cat-1", tab: "bg-cat-1", ink: "text-cat-1" },
  flow: { bg: "bg-cat-5", chipInk: "text-cat-5", tab: "bg-cat-5", ink: "text-cat-5" },
  ppl: { bg: "bg-cat-2", chipInk: "text-cat-2", tab: "bg-cat-2", ink: "text-cat-2" },
  out: { bg: "bg-cat-3", chipInk: "text-cat-3", tab: "bg-cat-3", ink: "text-cat-3" },
  // the trigger («إيمتى») is ink, not a family; a free-text step is a quiet panel
  start: { bg: "bg-accent", chipInk: "text-accent", tab: "bg-accent", ink: "text-accent" },
  legacy: { bg: "bg-surface-2", chipInk: "text-fg", tab: "bg-surface-2", ink: "text-fg" },
  ruleRed: { bg: "bg-danger", chipInk: "text-danger", tab: "bg-danger", ink: "text-danger" },
  ruleGreen: { bg: "bg-ok", chipInk: "text-ok", tab: "bg-ok", ink: "text-ok" },
  ruleGold: { bg: "bg-warn", chipInk: "text-warn", tab: "bg-warn", ink: "text-warn" },
};

/** The colour of the text on a piece. A trigger (ink) and a family colour both carry `accent-fg`; the quiet free-text panel carries `fg`. */
export const ON_TONE: Record<ToneKey, string> = {
  get: "text-accent-fg",
  proc: "text-accent-fg",
  ai: "text-accent-fg",
  flow: "text-accent-fg",
  ppl: "text-accent-fg",
  out: "text-accent-fg",
  start: "text-accent-fg",
  legacy: "text-fg",
  ruleRed: "text-danger-fg",
  ruleGreen: "text-ok-fg",
  ruleGold: "text-warn-fg",
};

/** The six categorical tokens by number, for a character's colour and a person's desk (1…6). */
export const CAT_FILL = ["fill-cat-1", "fill-cat-2", "fill-cat-3", "fill-cat-4", "fill-cat-5", "fill-cat-6"] as const;
export const CAT_FILL_SOFT = ["fill-cat-1/30", "fill-cat-2/30", "fill-cat-3/30", "fill-cat-4/30", "fill-cat-5/30", "fill-cat-6/30"] as const;
export const CAT_STROKE = ["stroke-cat-1", "stroke-cat-2", "stroke-cat-3", "stroke-cat-4", "stroke-cat-5", "stroke-cat-6"] as const;
export const CAT_BG = ["bg-cat-1", "bg-cat-2", "bg-cat-3", "bg-cat-4", "bg-cat-5", "bg-cat-6"] as const;
export type CatNumber = 1 | 2 | 3 | 4 | 5 | 6;
export const catIndex = (n: number | undefined): number => (n && n >= 1 && n <= 6 ? n - 1 : 0);
