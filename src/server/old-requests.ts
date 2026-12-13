/**
 * The old requests and the morning note of what ended with no decision (v7 · 1-B, D242). Rules in src/core/old-requests.ts, the end itself in src/server/approval-end.ts.
 * Reads: the list is ONE thin read of the open slot requests that have no end yet (almost always empty: nothing more is read then), plus the workflows and slot runs of those only.
 * Closing never approves, never touches a request that no slot opened, checks the caller's capability on each request and writes one log row for each.
 */
import { endOfRequest } from "@/core/approval-end";
import { CLOSE_BATCH, batchesOf, closable, remember, type OldRequest } from "@/core/old-requests";
import { NO_DECISION_REASONS } from "@/core/missed-week";
import { can } from "@/core/roles";
import { db } from "./db";
import { approvalCapability } from "./approvals";
import { endApprovalWithRun } from "./approval-end";
import { memo } from "./memo";
import { getSetting, setSetting } from "./settings";

const OPEN = ["pending", "postponed"];

export interface OldList {
  /** how many, and the moment the list was drawn (a press closes only what was made before it) */
  count: number;
  drawnAt: Date;
  items: OldRequest[];
}

export async function listOldRequests(now = new Date()): Promise<OldList> {
  const empty: OldList = { count: 0, drawnAt: now, items: [] };
  const rows = await db.approval.findMany({
    where: { status: { in: OPEN }, expiresAt: null, workflowKey: { not: null }, runRef: { not: null } },
    select: { id: true, workflowKey: true, runRef: true, createdAt: true, status: true, postponedUntil: true },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  if (!rows.length) return empty;
  const kept = new Set((await getSetting("approvals.old_kept")) as string[]);
  // (one the owner put off that is still asleep is not listed: the close skips it, so the list and the close agree)
  const live = rows.filter((r) => !kept.has(r.id) && !(r.status === "postponed" && r.postponedUntil && r.postponedUntil.getTime() > now.getTime()));
  if (!live.length) return empty;
  const wfs = await db.workflow.findMany({ where: { key: { in: [...new Set(live.map((r) => r.workflowKey!))] } }, select: { id: true, key: true, schedule: true, approvalEnds: true } });
  const byKey = new Map(wfs.map((w) => [w.key, w]));
  const runs = await db.workflowRun.findMany({ where: { workflowId: { in: wfs.map((w) => w.id) }, ref: { in: [...new Set(live.map((r) => r.runRef!))] }, trigger: "schedule" }, select: { workflowId: true, ref: true, scheduledFor: true, startedAt: true } });
  const slot = new Map(runs.map((r) => [`${r.workflowId}\u0000${r.ref}`, r.scheduledFor ?? r.startedAt]));
  const items: OldRequest[] = [];
  for (const r of live) {
    const wf = byKey.get(r.workflowKey!);
    const at = wf ? slot.get(`${wf.id}\u0000${r.runRef}`) : undefined;
    const end = wf && at ? endOfRequest(wf, at) : null;
    if (end && end.at.getTime() <= now.getTime()) items.push({ id: r.id, createdAt: r.createdAt });
  }
  return { count: items.length, drawnAt: now, items };
}

export interface CloseResult {
  closed: number;
  /** the ones this caller may not decide (left open) */
  refused: number;
  /** how many are still listed after this press (a press closes at most one fixed number) */
  left: number;
}

/** «سكّرها كلها»: ends the requests of the list drawn at `until`, in fixed batches. Each one is checked against the caller's role, ended with its run, and logged. */
export async function closeOldRequests(caller: { id: string; role: Parameters<typeof can>[0] }, until: Date, now = new Date()): Promise<CloseResult> {
  // exactly what the card listed: the list as of the moment it was drawn (never later than now)
  const list = await listOldRequests(new Date(Math.min(until.getTime(), now.getTime())));
  const kept = (await getSetting("approvals.old_kept")) as string[];
  const take = closable(list.items, until, kept);
  let closed = 0;
  let refused = 0;
  for (const batch of batchesOf(take.map((r) => r.id), CLOSE_BATCH)) {
    const rows = await db.approval.findMany({ where: { id: { in: batch } } });
    for (const a of rows) {
      if (!can(caller.role, approvalCapability(a))) {
        refused += 1;
        continue;
      }
      // never one that no slot opened (the list holds only slot requests; this is the second look) and never one the owner already answered
      if (!a.workflowKey || !a.runRef || !OPEN.includes(a.status)) continue;
      if ((await endApprovalWithRun(a.id, "time", now, { type: "user", id: caller.id }, { slotOnly: true })) === "ended") closed += 1;
    }
  }
  // what the card will still list (a fresh read: a request answered meanwhile is not «left»)
  const after = await listOldRequests(now);
  return { closed, refused, left: after.count };
}

/** «خلّيها»: the card stops listing these (they stay open, as they were). */
export async function keepOldRequests(caller: { id: string; role: Parameters<typeof can>[0] }, until: Date, now = new Date()): Promise<number> {
  const list = await listOldRequests(new Date(Math.min(until.getTime(), now.getTime())));
  const mine = list.items.filter((r) => r.createdAt.getTime() <= until.getTime()).map((r) => r.id);
  // only the ones this caller may decide (the same check as closing): a role that may not decide a request cannot hide it from the card for everyone
  const rows = mine.length ? await db.approval.findMany({ where: { id: { in: mine } } }) : [];
  const ids = rows.filter((a) => can(caller.role, approvalCapability(a))).map((a) => a.id);
  if (ids.length) await setSetting("approvals.old_kept", remember((await getSetting("approvals.old_kept")) as string[], ids), caller.id);
  return ids.length;
}

export interface EndedNote {
  count: number;
  names: string[];
}

/** What ended with no decision since the owner last closed the note (the last day at most): one thin read, once. */
export async function loadEndedNote(now = new Date()): Promise<EndedNote | null> {
  const told = (await getSetting("approvals.ended_told_at")) as string | null;
  const from = new Date(Math.max(told ? new Date(told).getTime() : 0, now.getTime() - 24 * 3_600_000));
  // kept for 30 seconds (the home asks on every load); the key carries when the owner last closed it, so closing it shows at once
  return memo(`ended-note:${told ?? "-"}`, 30_000, async () => {
    const rows = await db.workflowRun.findMany({ where: { status: "skipped", endReason: { in: [...NO_DECISION_REASONS] }, finishedAt: { gt: from, lte: now } }, select: { workflowId: true }, orderBy: { finishedAt: "desc" }, take: 20 });
    if (!rows.length) return null;
    const wfs = await db.workflow.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.workflowId))] } }, select: { id: true, name: true } });
    return { count: rows.length, names: wfs.map((w) => w.name).slice(0, 4) };
  });
}

export async function markEndedNoteTold(by: string, now = new Date()): Promise<void> {
  await setSetting("approvals.ended_told_at", now.toISOString(), by);
}
