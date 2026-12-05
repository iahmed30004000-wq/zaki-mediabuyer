/**
 * WHAT A `push_jobs` MAY CHANGE — pure (docs/rebuild-v6/01-model.md §11, W-13). The agent's map is a hint, not an order: what the owner edited by hand
 * (`Workflow.ownerEdited`) is never written over, a step that is no longer in the agent's list is marked (not left behind as if nothing happened, not
 * deleted), and a step that comes back is switched on again. Nothing here reads a database.
 */
import { SHEET_FIELDS, carrySheet, type ResultKind } from "./job-sheet";
import { normalizeTargets, sheetTargetsOf, type SheetTarget } from "./sheet-target";
import { isPieceKey, pieceToNode, type Doer, type Slots } from "./pieces";
import type { Executor, WfEdge, WfGraph, WfNode } from "./workflow";

/** The fields of a job the owner can edit by hand — the names of the columns, as `ownerEdited` keeps them. */
export const OWNER_FIELDS = ["name", "description", "schedule", "scheduleText", "kind", "runsAt", "endsAt", "note", "number", "domain", "rules", "expectedMin", "resultTopic", "countries", "storeKey", "pageKeys", "sheetTargets"] as const;
export type OwnerField = (typeof OWNER_FIELDS)[number];

/** What the owner's own save of a job (the settings sheet, the schedule) marks as «his»: only what really changed. */
export function ownerEditedFields(
  patch: { name?: string; description?: string | null; schedule?: string | null; rules?: string | null; expectedMin?: number | null; resultTopic?: string | null; countries?: string[]; storeKey?: string | null; pageKeys?: string[]; sheetTargets?: readonly SheetTarget[] },
  before: { name: string; description: string | null; schedule: string | null; rules?: string | null; expectedMin?: number | null; resultTopic?: string | null; countries?: string[]; storeKey?: string | null; pageKeys?: string[]; sheetTargets?: unknown },
): OwnerField[] {
  const out: OwnerField[] = [];
  if (patch.name !== undefined && patch.name !== before.name) out.push("name");
  if (patch.description !== undefined && patch.description !== before.description) out.push("description");
  // the cron and the words that say it are one thing: if he moved the time, the agent's words for the old one must not come back
  if (patch.schedule !== undefined && patch.schedule !== before.schedule) out.push("schedule", "scheduleText");
  // T10: the task sheet's two fields are his the moment he changes them (an agent's push does not write over them)
  if (patch.rules !== undefined && (patch.rules || null) !== (before.rules ?? null)) out.push("rules");
  if (patch.expectedMin !== undefined && patch.expectedMin !== (before.expectedMin ?? null)) out.push("expectedMin");
  if (patch.resultTopic !== undefined && patch.resultTopic !== (before.resultTopic ?? null)) out.push("resultTopic");
  // T10 · D174: where the task works (its countries, store and pages) is his too once he changes it; lists are compared as sets
  const set = (a: readonly string[] | undefined) => JSON.stringify([...new Set(a ?? [])].sort());
  if (patch.countries !== undefined && set(patch.countries) !== set(before.countries)) out.push("countries");
  if (patch.storeKey !== undefined && patch.storeKey !== (before.storeKey ?? null)) out.push("storeKey");
  if (patch.pageKeys !== undefined && set(patch.pageKeys) !== set(before.pageKeys)) out.push("pageKeys");
  // D222: the file + tab of the sheet is his too once he changes it
  if (patch.sheetTargets !== undefined && JSON.stringify(normalizeTargets(patch.sheetTargets)) !== JSON.stringify(normalizeTargets(sheetTargetsOf(before.sheetTargets)))) out.push("sheetTargets");
  return out;
}

/** The union of what was already his and what he just edited (no duplicates, a stable order). */
export const mergeOwnerEdited = (current: readonly string[], added: readonly string[]): string[] => [...new Set([...current, ...added])].sort();

/** Drops from `data` every column the owner edited by hand; returns what is left and the names that were kept as they are. */
export function withoutOwnerEdited<T extends Record<string, unknown>>(data: T, ownerEdited: readonly string[]): { data: Partial<T>; kept: string[] } {
  const kept: string[] = [];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (ownerEdited.includes(k)) kept.push(k);
    else out[k] = v;
  }
  return { data: out as Partial<T>, kept };
}

/** The text a step carries when the agent's list no longer has it (the step is switched off, never deleted). */
export const GONE_DESC = "غابت عن خريطة Claude — طفّيناها";

export interface BranchIn {
  id: string;
  label: string;
  desc?: string;
  enabled?: boolean;
  /** LEGO · L4: the step is a piece of the catalog (`label` is then its sentence, made by the site); `doer` says who carries it out */
  piece?: string;
  slots?: Slots;
  otherwise?: string;
  doer?: Doer;
  /** T10: the task sheet of the step. A key left out is not touched; `null` takes that field off */
  sheet?: SheetIn;
}

/** The sheet fields of a branch as a push writes them (`null` clears one). */
export interface SheetIn {
  startedBy?: string | null;
  handoffTo?: string | null;
  resultTo?: { kind: ResultKind; name: string; ref?: string } | null;
  expectedMin?: number | null;
  rules?: string | null;
}

/** `node` with the sheet fields of `sheet` written (a `null` takes the field off); `wrote` names the fields whose value really changed. */
export function withSheetIn(node: WfNode, sheet: SheetIn | undefined): { node: WfNode; wrote: string[] } {
  if (!sheet) return { node, wrote: [] };
  let out = node;
  const wrote: string[] = [];
  for (const k of SHEET_FIELDS) {
    const v = sheet[k];
    if (v === undefined) continue;
    if (JSON.stringify(v ?? null) === JSON.stringify(out[k] ?? null)) continue;
    const { [k]: _gone, ...rest } = out;
    void _gone;
    out = v === null ? (rest as WfNode) : ({ ...rest, [k]: v } as WfNode);
    wrote.push(k);
  }
  return { node: out, wrote };
}

/** A step the agent carries out itself — the ones its own list speaks for (a person's step, an n8n call, a gate are not its to drop). */
const agentStep = (n: WfNode): boolean => n.type === "step" && (n.executor === undefined || n.executor.startsWith("claude") || n.executor === "hermes" || n.executor === "muse");

/** The node a branch is: a piece of the catalog (its words, its doer, its kind), or the plain step the map always had. */
export const stepNode = (b: BranchIn, executor: Executor = "claude_mcp"): WfNode => withSheetIn(plainStepNode(b, executor), b.sheet).node;

/** D209 · ب: `executor` is the task's own carrier — a step nobody was chosen for is carried out by whoever the task is for (it was always «Claude» here, even for Muse's tasks). */
const plainStepNode = (b: BranchIn, executor: Executor): WfNode => {
  if (b.piece && isPieceKey(b.piece)) {
    const node = pieceToNode({ key: b.piece, slots: b.slots, otherwise: b.otherwise }, { id: b.id, ...(b.doer ? { doer: b.doer } : {}) });
    return { ...(node.type === "step" ? { dataSource: "mcp" as const } : {}), ...node, label: b.label, ...(node.executor ? {} : { executor }), ...(b.desc ? { desc: b.desc } : {}), ...(b.enabled === false ? { disabled: true } : {}) };
  }
  return { id: b.id, type: "step", label: b.label, ...(b.desc ? { desc: b.desc } : {}), executor, dataSource: "mcp", permission: "green", ...(b.enabled === false ? { disabled: true } : {}) };
};

export interface BranchMerge {
  /** the new drawing, or null when nothing changed */
  graph: WfGraph | null;
  added: string[];
  /** steps the list no longer has: now switched off and marked */
  gone: string[];
  /** steps that were gone and are back */
  revived: string[];
  /** the sheet fields written per step (T10), and the steps whose sheet was kept as the owner left it */
  sheet: { id: string; wrote: string[] }[];
  sheetKept: string[];
}

/**
 * The drawing with the agent's list merged in by id. New steps are appended; titles are updated; the agent may switch a step off but never one the owner
 * switched off back on; a step the agent's list no longer names (and that it carries out) is switched off and marked; one that comes back is switched on
 * again. A list that is empty says nothing about the steps (it is not «I do nothing»).
 */
export function mergeBranches(graph: WfGraph, branches: readonly BranchIn[], opts: { /** steps whose sheet the owner edited by hand: a push does not write it */ keepSheet?: ReadonlySet<string>; /** the task's own carrier: the executor of a new step nobody was chosen for */ executor?: Executor } = {}): BranchMerge {
  const nodes: WfNode[] = graph.nodes.map((n) => ({ ...n }));
  const edges: WfEdge[] = [...graph.edges];
  const added: string[] = [];
  const gone: string[] = [];
  const revived: string[] = [];
  const sheet: { id: string; wrote: string[] }[] = [];
  const sheetKept: string[] = [];
  let changed = false;
  const named = new Set(branches.map((b) => b.id));

  for (const b of branches) {
    const at = nodes.findIndex((n) => n.id === b.id);
    if (at >= 0) {
      let n = nodes[at]!;
      // a piece: the node is made again from the piece (its place on the board, its switch and its note stay)
      if (b.piece && isPieceKey(b.piece)) {
        const made = stepNode({ ...b, enabled: undefined }, opts.executor);
        const next: WfNode = carrySheet(n, { ...made, ...(n.x !== undefined ? { x: n.x } : {}), ...(n.y !== undefined ? { y: n.y } : {}), ...(n.disabled ? { disabled: true } : {}), ...(n.desc ? { desc: n.desc } : {}) });
        if (JSON.stringify(next) !== JSON.stringify(n)) {
          nodes[at] = next;
          n = next;
          changed = true;
        }
      }
      if (n.label !== b.label) (n.label = b.label), (changed = true);
      if (n.desc === GONE_DESC) {
        // back in the list: it is on again (it was switched off only because it was gone), with the agent's words
        revived.push(n.id);
        delete n.disabled;
        if (b.desc !== undefined) n.desc = b.desc;
        else delete n.desc;
        if (b.enabled === false) n.disabled = true;
        changed = true;
      } else {
        if (b.desc !== undefined && n.desc !== b.desc) (n.desc = b.desc), (changed = true);
        if (b.enabled === false && !n.disabled) (n.disabled = true), (changed = true);
      }
      // T10: the sheet of the step — what the owner edited by hand is kept; what the agent says is written, a `null` takes the field off
      if (b.sheet) {
        if (opts.keepSheet?.has(b.id)) sheetKept.push(b.id);
        else {
          const w = withSheetIn(nodes[at]!, b.sheet);
          if (w.wrote.length) {
            nodes[at] = w.node;
            sheet.push({ id: b.id, wrote: w.wrote });
            changed = true;
          }
        }
      }
    } else {
      const last = nodes[nodes.length - 1];
      const made = stepNode(b, opts.executor);
      nodes.push(made);
      if (last) edges.push({ from: last.id, to: b.id });
      added.push(b.id);
      const wrote = SHEET_FIELDS.filter((k) => made[k] !== undefined);
      if (wrote.length) sheet.push({ id: b.id, wrote: [...wrote] });
      changed = true;
    }
  }
  if (branches.length) {
    for (const n of nodes) {
      if (named.has(n.id) || !agentStep(n) || n.disabled) continue;
      n.disabled = true;
      n.desc = GONE_DESC;
      gone.push(n.id);
      changed = true;
    }
  }
  return { graph: changed ? { nodes, edges } : null, added, gone, revived, sheet, sheetKept };
}
