import type { ReactNode } from "react";
import { InboxCard } from "@/components/inbox/inbox-card";
import type { TasksMapped } from "@/lego/tasks";

/**
 * v7 · 1-B: the decision is on the row. The card of each task that waits on the owner's decision (by the task's key): the decision card's own buttons, compact when the whole request fits the row and the full
 * card when it names an amount, carries numbers or comes from a red step (src/core/row-decision.ts). The list does not draw the decisions of the office: only the one each row waits on.
 * The data that goes to the browser carries NO copy of the item (the card has it once, as its own props): `data` comes back without `extra[..].decision`.
 */
export function rowDecisionNodes<T extends Pick<TasksMapped, "extra">>(data: T): { nodes: Record<string, ReactNode>; data: T } {
  const nodes: Record<string, ReactNode> = {};
  const extra: TasksMapped["extra"] = {};
  for (const [id, x] of Object.entries(data.extra)) {
    if (x.decision) nodes[id] = <InboxCard item={x.decision.item} compact={x.decision.compact} />;
    const { decision: _drop, ...rest } = x;
    extra[id] = rest;
  }
  return { nodes, data: { ...data, extra } };
}
