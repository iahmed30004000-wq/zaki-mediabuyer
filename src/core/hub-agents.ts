/**
 * THE MEDIA BUYER AS THE HUB, step H1 (D261) — pure. An agent (Claude · Hermes · Muse) works from the site with its OWN token: it reads the tasks and the decisions that are its own, says «بلّشت» and «خلصت» (with a proof), and cannot
 * read or touch another's. The whole thing is OFF until the owner switches it on (the setting `hub.agents`, default off): off = every tool answers exactly as it did before.
 *
 * Nothing here reads a database or a clock. Whose a task is = the same rule the handoff queue uses (`actorOwnsAssignee`): a token tied to nobody is Claude, and «claude» covers every kind of Claude.
 */
import { actorOwnsAssignee } from "./handoff";

export interface HubAgentsSettings {
  /** the owner's switch: off by default */
  on: boolean;
  /** when the owner switched it on (ISO) — what waits for «بلّشت» (H2) is judged from this moment, never from before anybody could say it */
  since: string | null;
}
export const DEFAULT_HUB_AGENTS: HubAgentsSettings = { on: false, since: null };

export function hubAgentsOf(raw: unknown): HubAgentsSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const since = typeof o.since === "string" && !Number.isNaN(new Date(o.since).getTime()) ? new Date(o.since).toISOString() : null;
  return { on: o.on === true, since: o.on === true ? since : null };
}

/** A task is an agent's when it is assigned to it; a task assigned to nobody is nobody's (the owner's screens see it, a token does not). */
export const taskIsMine = (actorKey: string | null | undefined, t: { assignee: string | null }): boolean => !!t.assignee && actorOwnsAssignee(actorKey, t.assignee);

/**
 * A decision is an agent's when its token asked it (`requestedBy`), or when it hangs on a job (a Workflow) assigned to the agent. A decision with neither (an old row, one the site made) is not any token's.
 * `workflowAssignee` is the assignee of the job the decision hangs on (null when it hangs on none).
 */
export function approvalIsMine(actorKey: string | null | undefined, a: { requestedBy: string | null; workflowAssignee: string | null }): boolean {
  if (a.requestedBy) return actorOwnsAssignee(actorKey, a.requestedBy);
  return !!a.workflowAssignee && actorOwnsAssignee(actorKey, a.workflowAssignee);
}

export const PROOF_MAX = 500;

export type StampResult = { ok: true; data: { startedAt?: Date; startedBy?: string; doneAt?: Date | null; proof?: string | null } } | { ok: false; message: string };

/**
 * What an agent's status change writes on the task (only when the switch is on):
 *  · «بلّشت» (→ doing): the first time only — a task that already has a start keeps it;
 *  · «خلصت» (→ done): needs a proof (a plain sentence), and also stamps a start the agent never said (so the day still shows who did it).
 * Moving a task to any other status writes nothing here.
 */
export function stampFor(before: { status: string; startedAt: Date | null }, next: { status?: string; proof?: string }, actorKey: string | null | undefined, now: Date): StampResult {
  const me = actorKey ?? "claude";
  // «خلصت» again on a task already done: the proof is replaced (a correction), the end stays
  if (before.status === "done" && next.status === "done") {
    const proof = next.proof?.trim();
    return proof ? { ok: true, data: { proof } } : { ok: true, data: {} };
  }
  // a task moved away from «done» is open again: it no longer carries an end or a proof
  const reopened = before.status === "done" && !!next.status && next.status !== "done" ? ({ doneAt: null, proof: null } as const) : null;
  if (reopened && next.proof !== undefined) return { ok: false, message: "الإثبات بينكتب مع «خلصت» (status=done) بس" };
  if (reopened && next.status !== "doing") return { ok: true, data: reopened };
  if (!next.status || next.status === before.status) {
    if (next.proof !== undefined) return { ok: false, message: "الإثبات بينكتب مع «خلصت» (status=done) بس" };
    return { ok: true, data: {} };
  }
  if (next.status === "doing") {
    if (next.proof !== undefined) return { ok: false, message: "الإثبات بينكتب مع «خلصت» (status=done) بس" };
    return { ok: true, data: { ...(reopened ?? {}), ...(before.startedAt ? {} : { startedAt: now, startedBy: me }) } };
  }
  if (next.status === "done") {
    const proof = next.proof?.trim();
    if (!proof) return { ok: false, message: "ما بتخلّص مهمة بلا إثبات: ابعت proof (جملة بسيطة شو انعمل وين)" };
    return { ok: true, data: { doneAt: now, proof, ...(before.startedAt ? {} : { startedAt: now, startedBy: me }) } };
  }
  if (next.proof !== undefined) return { ok: false, message: "الإثبات بينكتب مع «خلصت» (status=done) بس" };
  return { ok: true, data: {} };
}

/** The `where` pieces of "assigned to this actor" (equal, or any Claude kind for a Claude) — the query asks for its own rows, so a limit never pushes them out. */
export function ownedWhere(actorKey: string | null | undefined, field: string): Record<string, unknown>[] {
  const me = actorKey ?? "claude";
  return [{ [field]: me }, ...(me.startsWith("claude") ? [{ [field]: { startsWith: "claude" } }] : [])];
}
