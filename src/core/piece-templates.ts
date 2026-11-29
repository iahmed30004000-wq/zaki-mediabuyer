/**
 * THE EIGHT SHAPES (docs/lego/SPEC.md · L3, A.5) as templates of «مهمة جديدة ← من قالب»: only the ORDER of the pieces — no number, no name, no system the owner did not have (a system chip is
 * the first of his that can do the piece, and he changes it with a tap), nothing about his business. They join the six older templates (`job-templates.ts`) in the same list.
 * Pure: the catalog is a parameter.
 */
import { defaultSlots, pieceContext, pieceDef, pieceVerb, SHAPES, type PieceContext } from "./pieces";
import { emptyDraft, pieceStep, type JobDraft } from "./job-draft";

export interface ShapeTemplate {
  key: string;
  title: string;
  /** «دوّر ← شيل المكرر ← قيّم»: the verbs of its pieces */
  hint: string;
  /** the pieces, in order (the tile draws them as little coloured squares) */
  pieces: readonly string[];
  build: (ctx?: PieceContext) => JobDraft;
}

const TRAILING = new Set(["مقابل", "على", "من", "بـ", "لـ", "حسب", "مع", "في"]);
/** The verb of a piece without the preposition that waits for its chip: «شيل المكرر مقابل» → «شيل المكرر». */
export function shortVerb(key: string): string {
  const words = pieceVerb(key).split(" ");
  while (words.length > 1 && TRAILING.has(words[words.length - 1]!)) words.pop();
  return words.join(" ");
}

export const SHAPE_TEMPLATES: readonly ShapeTemplate[] = SHAPES.map((shape) => ({
  key: `shape_${shape.key}`,
  title: shape.name,
  hint: shape.pieces.map(shortVerb).join(" ← "),
  pieces: shape.pieces,
  build: (ctx?: PieceContext) => {
    const c = ctx ?? pieceContext({ systems: [], actors: [] });
    const steps = shape.pieces.map((key) => pieceStep(key, {}, c, defaultSlots(key, c)));
    // no name, no doer: the owner gives both. «كل يوم 09:30» is only where the clock starts.
    return { ...emptyDraft({ domain: "ads", assigneeKey: "", when: { kind: "daily", time: "09:30" }, steps }), name: "" };
  },
}));

/** The draft a shape starts from (null for a key that is not one). */
export function shapeDraft(key: string, ctx?: PieceContext): JobDraft | null {
  return SHAPE_TEMPLATES.find((t) => t.key === key)?.build(ctx) ?? null;
}

/** Every piece of a shape exists in the catalog (held by a test): a shape never names a piece that is not there. */
export const shapeIsSound = (key: string): boolean => !!SHAPES.find((s) => `shape_${s.key}` === key)?.pieces.every((p) => !!pieceDef(p));
