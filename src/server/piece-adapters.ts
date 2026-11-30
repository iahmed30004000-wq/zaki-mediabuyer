/**
 * WHAT THE SITE RUNS BY ITSELF (LEGO · L9/L10): a piece whose doer is the site and that has an adapter here is run in the worker; any other piece goes to its agent or person through the handoff queue. An adapter never
 * throws — a failure is a result — and what it leaves is one short line (`shortResult`), never a customer's data. L9 brings the engine and the first adapter; L10 adds the rest, one at a time.
 */
import type { WfNode } from "@/core/workflow";
import { shortResult } from "@/core/piece-run";
import { createNotification } from "./notify";

export interface AdapterCtx {
  workflow: string;
  workflowName: string;
  runRef: string;
  node: WfNode;
  /** the short result of the piece before this one */
  prev: string | null;
  now: Date;
}
export type AdapterResult = { ok: true; note: string } | { ok: false; error: string; retryable: boolean };
export type Adapter = (c: AdapterCtx) => Promise<AdapterResult>;

const URGENCY = { "بصمت": "yellow", "برنّة": "orange", "برنّة عالية": "red" } as const;

/** «نبّهني»: a notice to the owner — once per run and piece (its key), with what the piece before it found. */
const notify: Adapter = async (c) => {
  const how = c.node.slots?.how ?? "برنّة";
  const urgency = URGENCY[how as keyof typeof URGENCY] ?? "orange";
  const body = shortResult(c.prev) ?? undefined;
  const r = await createNotification({ urgency, title: c.workflowName.slice(0, 200), ...(body ? { body } : {}), href: `/tasks/${c.workflow}`, source: "workflow", key: `run:${c.runRef}:${c.node.id}` });
  return { ok: true, note: r.created ? "انبعت إشعار للمالك" : "الإشعار انبعت قبل" };
};

export const ADAPTERS: Readonly<Record<string, Adapter>> = { notify };
export const adapterKeys = (): ReadonlySet<string> => new Set(Object.keys(ADAPTERS));
