/**
 * THE JOBS AS CHAINS OF PIECES (T8 · D161) — pure. A job that today is free-text steps for Claude / Muse / Hermes is rebuilt as a chain of pieces (src/core/pieces.ts): the steps the site can do itself
 * (read the orders, count, compare, filter, notify) become site pieces, what needs a model or a person stays a handoff with the right doer, anything that spends, publishes or scales sits behind an
 * approval piece, and what nobody has defined is a stop with its own sentence («ناقص: … — اكتبه بالخطوة»), never an invention.
 *
 * Rules of the conversion (so history is never broken):
 *   · the job keeps its key, its number, its schedule and its trigger; the step ids of the old steps are kept (an old step becomes the piece with the same id; extra pieces get ids of their own);
 *   · it is applied only to a job whose steps are STILL the original free text (the hash of the original titles — no names or figures are written in this public repo); a job the owner or Claude has since
 *     changed, or that is already pieces, is left alone and said so;
 *   · the mode stays «عارض»: the new version asks for a new passed «جرّب» before «منفّذ» (D145).
 */
import { createHash } from "node:crypto";
import { SITE_DOER, pieceToNode, renderSentence, starterCatalog, pieceContext, type Doer, type Slots } from "./pieces";
import { stepOrder } from "./workflow-pure";
import type { WfEdge, WfGraph, WfNode } from "./workflow";

export interface ChainStep {
  /** the id of the old step it replaces (kept for history), or a new one */
  id: string;
  piece: string;
  slots?: Slots;
  otherwise?: string;
  /** who carries it out; left out: the site for a site piece, the family's default otherwise */
  doer?: Doer;
  /** what is not defined yet, in the owner's words: the step says «ناقص: …» and stops until he types it */
  gap?: string;
  /** a plain note on the step, in the owner's words (never a stop) */
  desc?: string;
  /** the step was switched off by the owner in the original job: it stays off */
  disabled?: boolean;
}

/** A thing the chain reads or writes by name (an «غرض» of a system): added once if it is not there. */
export interface ChainObject {
  system: string;
  capability: string;
  label: string;
  /** what the site reads it as (a view of the orders, an address…) */
  ref: string;
}

export interface JobChain {
  key: string;
  /** sha256 of the original step titles (whitespace folded, one per line) — the proof that the job is still the original */
  fromHash: string;
  steps: readonly ChainStep[];
  objects?: readonly ChainObject[];
  /** what nobody defined, one sentence each (for docs/lego/parity/T8/NOTES.md and the report) */
  undefined?: readonly string[];
}

const fold = (s: string) => s.replace(/\s+/g, " ").trim();
export const titlesHash = (titles: readonly string[]): string => createHash("sha256").update(titles.map(fold).join("\n")).digest("hex");

export const SITE: Doer = SITE_DOER;
export const CLAUDE: Doer = { key: "claude", kind: "agent" };
export const MUSE: Doer = { key: "muse", kind: "agent" };
export const HERMES: Doer = { key: "hermes", kind: "agent" };
export const OWNER: Doer = { key: "owner", kind: "person" };

export type ChainState = "convert" | "already" | "changed";

/** What a job is in front of its chain: the original steps (convert), already pieces (already), or edited since (changed). */
export function chainState(chain: JobChain, graph: WfGraph): ChainState {
  const steps = stepOrder(graph).filter((n) => n.type !== "trigger");
  if (steps.some((n) => n.piece)) return "already";
  return titlesHash(steps.map((n) => n.label)) === chain.fromHash ? "convert" : "changed";
}

const ctx = () => {
  const c = starterCatalog();
  return pieceContext({ systems: c.systems, actors: [{ key: "claude", name: "Claude", kind: "agent" }, { key: "muse", name: "ميوز", kind: "agent" }, { key: "hermes", name: "هيرمز", kind: "agent" }] });
};

/** The node of one chain step. A gap rides in the node's `desc` («ناقص: …»): the planner reads it when a word is blank. */
export function chainNode(s: ChainStep): WfNode {
  const node = pieceToNode({ key: s.piece, slots: s.slots, otherwise: s.otherwise }, { id: s.id, ...(s.doer ? { doer: s.doer } : {}), ctx: ctx() });
  const withSource: WfNode = node.type === "step" && node.executor !== "system" ? { dataSource: "mcp", ...node } : node;
  return { ...withSource, ...(s.disabled ? { disabled: true } : {}), ...(s.gap ? { desc: `ناقص: ${s.gap}`.slice(0, 300) } : s.desc ? { desc: s.desc.slice(0, 300) } : {}) };
}

/** The new drawing: the job's own trigger first, then the chain in a line. Null when the job is not in front of its original steps. */
export function chainGraph(chain: JobChain, graph: WfGraph): WfGraph | null {
  if (chainState(chain, graph) !== "convert") return null;
  const trigger = stepOrder(graph).find((n) => n.type === "trigger") ?? graph.nodes.find((n) => n.type === "trigger");
  if (!trigger) return null;
  const nodes: WfNode[] = [trigger, ...chain.steps.map(chainNode)];
  const edges: WfEdge[] = nodes.slice(1).map((n, i) => ({ from: nodes[i]!.id, to: n.id }));
  return { nodes, edges };
}

/** The sentence of a step as the owner reads it (for the notes and the tests). */
export const stepSentence = (s: ChainStep): string => renderSentence({ key: s.piece, slots: s.slots, otherwise: s.otherwise }, ctx());
