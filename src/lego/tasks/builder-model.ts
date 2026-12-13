/**
 * LANE P3-tasks — the pure side of the builder (the mockup's `vBuilder`, app.js:192): what a piece says, who carries it out, what a dry run says per piece, what a run that is going adds to a piece. The list of steps and every change to it stay
 * the site's own (`src/core/job-draft.ts`: `insertStep` · `moveStep` · `setPiece` …); nothing here saves anything. Pure.
 */
import { bestActor, cutFor, type DoerCtx } from "@/core/doer";
import type { DraftStep } from "@/core/job-draft";
import { FREE_PIECE, capabilitiesOf, isPieceKey, pieceDef, sentenceSegments, validatePiece, type Line, type PieceContext } from "@/core/pieces";
import type { DryStep } from "@/core/piece-run";
import { NOT_CONFIRMED, NO_PROOF, type Lamp } from "@/core/run-state";
import type { PieceCatalog } from "@/server/lego";
import { OWNER_KEY } from "./actors";
import { freeKindOf } from "./catalog";

/** The kind (key of `T`) a step shows as: its piece, or — for a step written before pieces — the look of the node type it makes. */
export function kindOfStep(s: DraftStep): string {
  if (s.piece && isPieceKey(s.piece)) return s.piece;
  return freeKindOf(s.verb === "decide" ? "condition" : s.verb === "wait_me" ? "approval" : s.verb === "tell" ? "notify" : "step");
}

export interface DoerView {
  /** the actor key (`site` · `owner` · a directory key), null = nobody can */
  key: string | null;
  /** the owner did not choose: the site picked (or nobody fits) */
  auto: boolean;
  /** the system this doer is cut off from, for this piece */
  cutFrom: string | null;
  none: boolean;
}

/** Who carries a step out, by the site's rule (`bestActor`): the owner's choice stands (the screen only warns when it cannot reach); a step written before pieces is the job's own doer. */
export function doerOf(s: DraftStep, ctx: DoerCtx, reach: PieceCatalog["reach"], jobAssignee: string | null): DoerView {
  const def = s.piece && isPieceKey(s.piece) ? pieceDef(s.piece) : undefined;
  if (!def) return { key: s.doer?.key ?? jobAssignee, auto: !s.doer, cutFrom: null, none: !(s.doer?.key ?? jobAssignee) };
  const pick = bestActor({ key: def.key, slots: s.slots }, { ...ctx, jobAssignee }, s.doer ?? null);
  const d = pick.doer;
  if (!d) return { key: null, auto: true, cutFrom: pick.skipped.find((k) => k.reason === "cut")?.system ?? null, none: true };
  return { key: d.key === "owner" ? OWNER_KEY : d.key, auto: !s.doer, cutFrom: cutFor(d, { slots: s.slots }, reach), none: false };
}

/** The sentence of a step as the mockup draws it (app.js:35 `sentH`): the verb, then text and chips; and the small second line. */
export interface SentenceView {
  verb: string;
  main: Line;
  tail: Line | null;
}
export function sentenceOf(s: DraftStep, ctx: PieceContext): SentenceView | null {
  if (!s.piece || !isPieceKey(s.piece)) return null;
  const { main, tail } = sentenceSegments({ key: s.piece, slots: s.slots, otherwise: s.otherwise }, ctx);
  return { verb: pieceDef(s.piece)!.sentence.split("{")[0]!.trim(), main, tail };
}

/** What the owner can switch pieces by: the capabilities of his systems (a piece no system could carry out is not offered). */
export const capsOf = (c: Pick<PieceCatalog, "systems">): ReadonlySet<string> => new Set(capabilitiesOf(c.systems));

// ───────────────────────────── the try-run («جرّبها») ─────────────────────────────

/** What a piece says after the try (app.js:265 `R.res`): `lines` with a tone — `ok` a check, `warn` a warning, `rule` a shield. */
export interface ResLine {
  tone: "ok" | "warn" | "rule";
  text: string;
}
export type ResMap = Record<number, ResLine[]>;

const HOW: Record<DryStep["how"], string> = { site: "الموقع بينفّذها", handoff: "بتنسلّم", approval: "بانتظار قرارك", trigger: "البداية" };
const LINK: Record<string, string> = { ok: "الوصلة شغّالة", limited: "الوصلة بحدود", cut: "الوصلة مقطوعة", unknown: "ما حدا بلّغ عن الوصلة" };

/** The answer of the dry run on the SAVED job (`/api/workflow/:key/try`), one entry per piece in order (the start step is left out). */
export function resFromDry(steps: readonly DryStep[]): ResMap {
  const out: ResMap = {};
  steps
    .filter((s) => s.how !== "trigger")
    .forEach((s, i) => {
      const lines: ResLine[] = [{ tone: "ok", text: `${s.who ? `${s.who} — ` : ""}${HOW[s.how]}${s.from ? ` · من ${s.from}` : ""}${s.link ? ` · ${LINK[s.link] ?? s.link}` : ""}` }];
      if (s.how === "approval") lines.push({ tone: "ok", text: `رح يطلع لك قرار بزرّين. وإذا رفضت: ${s.ifNo ?? "وقّف"}` });
      for (const r of s.rules) lines.push({ tone: "rule", text: r });
      for (const m of s.missing) lines.push({ tone: "warn", text: `ناقص: ${m}` });
      out[i] = lines;
    });
  return out;
}

/** The preview of a draft that is not saved yet: who would carry each piece out, and what is wrong with it — nothing runs and nothing is asked of the server. */
export function resFromDraft(steps: readonly DraftStep[], ctx: PieceContext, doers: readonly DoerView[], name: (key: string) => string, systemName: (key: string) => string): ResMap {
  const out: ResMap = {};
  steps.forEach((s, i) => {
    const lines: ResLine[] = [];
    const d = doers[i];
    if (d?.key) lines.push({ tone: "ok", text: `${d.auto ? "الأنسب: " : ""}${name(d.key)}` });
    if (d?.cutFrom) lines.push({ tone: "warn", text: `${d.none ? "كل المتاحين مقطوعين عن" : "مقطوع عن"} ${systemName(d.cutFrom)} — اختار منفّذ تاني` });
    else if (d?.none) lines.push({ tone: "warn", text: "ما في حدا بيوصل لهالقطعة" });
    const check = s.piece ? validatePiece({ key: s.piece, slots: s.slots, otherwise: s.otherwise }, ctx) : null;
    if (check && !check.ok) lines.push({ tone: "warn", text: check.errors[0] ?? "فيها شي ناقص" });
    if (lines.length) out[i] = lines;
  });
  return out;
}

export interface TryView {
  res: ResMap;
  done: boolean;
  /** the preview found nothing missing */
  ok: boolean;
}
export const tryOk = (res: ResMap): boolean => !Object.values(res).some((l) => l.some((x) => x.tone === "warn"));

/** The words of the banner after a try (app.js:196; a try here touches nothing, so «اشتغلت» is «جاهزة»). */
export const tryBanner = (ok: boolean): string => (ok ? "خلصت التجربة وكل القطع جاهزة" : "وقفت التجربة: في شي ناقص");

// ───────────────────────────── a run that is going ─────────────────────────────

export interface NodeRun {
  lamp: Lamp;
  /** D209 · ج: reported done with nothing to show for it (or only guessed): the piece says «ما وصل تأكيد», never «تمّت» */
  unconfirmed?: boolean;
  /** D216: the agent said done and showed nothing: «بلا دليل» */
  noProof?: boolean;
  /** what the agent gave to show it happened */
  proof?: string | null;
  note?: string | null;
  error?: string | null;
}

/** What a run that is going adds to a piece (mockup: `.now` on the current piece and its `.res` lines), from the node states the site stored. Nothing for a piece the run has not reached. */
export function runLines(n: NodeRun | undefined, claudeTook: boolean): ResLine[] {
  if (!n) return [];
  if (n.noProof) return [{ tone: "warn", text: NO_PROOF }];
  if (n.unconfirmed) return [{ tone: "warn", text: NOT_CONFIRMED }];
  if (n.lamp === "done") return [{ tone: "ok", text: n.note?.trim() || "تمّت" }, ...(n.proof?.trim() ? [{ tone: "ok" as const, text: `الدليل: ${n.proof.trim()}` }] : [])];
  if (n.lamp === "fail") {
    const out: ResLine[] = [{ tone: "warn", text: `وقفت${n.error?.trim() ? `: ${n.error.trim()}` : ""}` }];
    if (claudeTook) out.push({ tone: "ok", text: "Claude استلمها وبيكمّلها بدالها" });
    return out;
  }
  if (n.lamp === "wait") return [{ tone: "ok", text: n.note?.trim() || "ناطرة" }];
  return [];
}

export { FREE_PIECE };
