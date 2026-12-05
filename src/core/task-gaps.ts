/**
 * THE GUARD OF WHAT IS MISSING (D209 · أ) — pure. A task is READY when every step that is on has: its words (no chip left empty), somebody to carry it out, and — when somebody is chosen — a way to reach its system.
 * Anything else is a GAP, said in the owner's words, one per step, with the step it is about:
 *   · `slot`  — a chip with no word («ناقص: الصفحة، المدة»), or a step the owner has not defined yet (its label says «ناقص …»);
 *   · `doer`  — nobody can carry the step out (no assignee on the task, no agent that fits);
 *   · `cut`   — the one who carries it out reported he cannot reach its system (`report_reach` said «cut»): red from the moment the task is saved, not when a run stops on it.
 * The same function answers the screen (the badge «ناقص N» on the head of a task and on its card, the red word on the step) and `push_jobs` (`gaps`), so the two never disagree. Nothing here reads a database or changes a task.
 */
import { bestActor, cutFor, type DoerCtx } from "./doer";
import { isIncompleteLabel } from "./alert-digest";
import { isPieceKey, pieceContext, pieceDef, validatePiece, type Doer, type PieceContext } from "./pieces";
import { stepOrder, type WfGraph, type WfNode } from "./workflow";

export type GapKind = "slot" | "doer" | "cut";

export interface TaskGap {
  /** the id of the step (the node) */
  id: string;
  /** its place among the steps that run, from 1 */
  n: number;
  kind: GapKind;
  /** the sentence, in the owner's words: «ناقص: الصفحة، المدة» · «ما حدا بينفّذها» · «Muse مقطوع عن Meta — اختار منفّذ تاني» */
  text: string;
  /** for `slot`: the keys of the empty chips (the screen paints those red) */
  slots?: string[];
}

export interface GapCtx {
  piece?: PieceContext;
  doers: DoerCtx;
  /** the task's own assignee: the doer of a step nobody was chosen for */
  jobAssignee: string | null;
  /** key → name, for the sentences («Muse مقطوع عن Meta») */
  names?: (key: string) => string;
  systemName?: (key: string) => string;
}

const nameOf = (c: GapCtx, key: string): string => (key === "site" ? "الموقع" : key === "owner" ? "المالك" : (c.names?.(key) ?? key));

/** Who carries a step out, by the site's own rule: the one it names, else the piece's best (the task's assignee first), else — for a step written before pieces — the task's assignee. Null: nobody. */
export function doerOfNode(n: Pick<WfNode, "piece" | "slots" | "executor" | "assignee" | "type">, ctx: DoerCtx, jobAssignee: string | null): Doer | null {
  const named: Doer | null = n.assignee ? { key: n.assignee, kind: n.executor === "person" ? "person" : n.assignee === "site" ? "site" : "agent" } : null;
  const piece = n.piece && isPieceKey(n.piece) ? n.piece : null;
  if (!piece) {
    if (named) return named;
    return jobAssignee ? { key: jobAssignee, kind: ctx.actors.find((a) => a.key === jobAssignee)?.kind ?? "agent" } : null;
  }
  return bestActor({ key: piece, slots: n.slots }, { ...ctx, jobAssignee }, named).doer ?? named;
}

/** The gaps of a task, step by step, in the order the steps run. A step that is switched off is not counted (it does not run), and the start is not a step. */
export function taskGaps(graph: Pick<WfGraph, "nodes" | "edges">, c: GapCtx): TaskGap[] {
  const out: TaskGap[] = [];
  const steps = stepOrder({ nodes: [...graph.nodes], edges: [...graph.edges] }).filter((n) => n.type !== "trigger");
  steps.forEach((n, i) => {
    if (n.disabled) return;
    const at = { id: n.id, n: i + 1 };
    const known = n.piece && isPieceKey(n.piece);
    if (known) {
      const def = pieceDef(n.piece)!;
      const check = validatePiece({ key: def.key, slots: n.slots, otherwise: n.otherwise }, c.piece);
      if (check.missing.length) {
        const specs = [...def.slots, ...(def.tail ? [def.tail.slot] : [])];
        const labels = check.missing.map((k) => (k === "otherwise" ? def.tail?.slot.label : specs.find((s) => s.key === k)?.label) ?? k);
        out.push({ ...at, kind: "slot", text: `ناقص: ${labels.join("، ")}`, slots: check.missing });
      }
    } else if (isIncompleteLabel(n.label)) {
      out.push({ ...at, kind: "slot", text: `ناقص: ${n.label.replace(/^\s*ناقص\s*[:：]?\s*/, "").trim() || "ما حدا عرّفها"}` });
    }
    // an approval is the owner's own; nothing to check about who carries it out
    if (n.type === "approval") return;
    const who = doerOfNode(n, c.doers, c.jobAssignee);
    if (!who) {
      out.push({ ...at, kind: "doer", text: "ما حدا بينفّذها — اختار منفّذ" });
      return;
    }
    const cut = known ? cutFor(who, { slots: n.slots }, c.doers.reach) : null;
    if (cut) out.push({ ...at, kind: "cut", text: `${nameOf(c, who.key)} مقطوع عن ${c.systemName?.(cut) ?? cut} — اختار منفّذ تاني` });
  });
  return out;
}

/** How many steps have something missing (a step with two gaps is one): the number on the badge «ناقص N». */
export const gapSteps = (gaps: readonly TaskGap[]): number => new Set(gaps.map((g) => g.id)).size;

/** The badge words: «جاهزة» or «ناقص 2». */
export const readyWords = (gaps: readonly TaskGap[]): string => (gaps.length ? `ناقص ${gapSteps(gaps)}` : "جاهزة");

/** The gaps of one step as one line (a step can have both an empty word and a cut link). */
export const stepGapLine = (gaps: readonly TaskGap[], id: string): string | null => {
  const mine = gaps.filter((g) => g.id === id);
  return mine.length ? mine.map((g) => g.text).join(" · ") : null;
};

/** The catalog the site already loads for the builder, as far as the guard needs it (structural: no import of the server's types). */
export interface GapCatalog {
  systems: readonly { key: string; name: string; capabilities: readonly string[]; active: boolean }[];
  objects?: readonly { system: string; capability: string; label: string; permission?: unknown }[];
  actors: readonly { key: string; name: string; kind: "agent" | "person"; thinks: boolean; deskOrder: number | null }[];
  reach: readonly { actorKey: string; system: string; state: string }[];
}

/** The guard's context from the builder's catalog and the task's own assignee. The catalog lists only the team that is on (`active`), so every one in it is. */
export function gapCtxOf(catalog: GapCatalog, jobAssignee: string | null, metricLabels?: Readonly<Record<string, string>>): GapCtx {
  const actor = (k: string) => catalog.actors.find((a) => a.key === k)?.name ?? k;
  const system = (k: string) => catalog.systems.find((s) => s.key === k)?.name ?? k;
  return {
    piece: pieceContext(catalog as Parameters<typeof pieceContext>[0], metricLabels),
    doers: { actors: catalog.actors.map((a) => ({ key: a.key, kind: a.kind, active: true, thinks: a.thinks, deskOrder: a.deskOrder })), reach: catalog.reach },
    jobAssignee,
    names: actor,
    systemName: system,
  };
}
