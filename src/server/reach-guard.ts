/**
 * THE REACH CHECK, EVERYWHERE (LEGO · L13): an agent that reported «cut» from the system of a piece does not take that piece — not through `claim_handoff`, not through `log_run`, and `get_jobs` tells it before it tries. The piece is marked,
 * the request goes down the fallback chain (Claude, then the owner), and the agent is told in Arabic. It holds whether or not the site is the one driving the run.
 */
import { cutReason, fallbackAssignee, systemOf } from "@/core/doer";
import type { WfNode } from "@/core/workflow";
import { db } from "./db";

export interface CutLink {
  /** the system's key and name */
  system: string;
  systemName: string;
  doerName: string;
  /** who the piece goes to instead */
  fallback: "claude" | "owner";
  /** the sentence the agent is told */
  say: string;
}

/** Is this actor cut off from the system a node's piece is for? (`null` = not known to be: only an explicit «cut» counts.) */
export async function cutLinkFor(actorKey: string | null | undefined, node: Pick<WfNode, "slots" | "piece"> | undefined): Promise<CutLink | null> {
  if (!actorKey || !node?.piece) return null;
  const system = systemOf(node.slots);
  if (!system) return null;
  const row = await db.actorReach.findFirst({ where: { actorKey, system, state: "cut" } });
  if (!row) return null;
  const [sys, actor] = await Promise.all([db.systemRow.findUnique({ where: { key: system }, select: { name: true } }), db.actor.findUnique({ where: { key: actorKey }, select: { name: true } })]);
  const systemName = sys?.name ?? system;
  const doerName = actor?.name ?? actorKey;
  return { system, systemName, doerName, fallback: fallbackAssignee(actorKey), say: cutReason(doerName, systemName) };
}
