/**
 * THE START WATCHDOG, the job (v7 · H2, D262) — once a minute beside the site's clock. Off (does nothing, one setting read) while the owner's hub switch (H1) is off or N is empty.
 * A flagged task gets a stamp (once, claimed by a conditional write so two workers cannot both), ONE notice to the owner (held while he sleeps), and — when the task is tied to a job — the job's step is offered
 * to the next doer of his order; to Claude only inside the day's cap of stuck steps. It never changes the task's assignee, executor or status.
 */
import { ammanKey } from "@/core/dates";
import { assigneeLabel, isClaude } from "@/core/handoff";
import { hubAgentsOf } from "@/core/hub-agents";
import { LOOKBACK_MS, WATCHED_AGENTS, noticeOf, nextDoer, planFlags, startWatchOf, FLAG_WORD, type Flag } from "@/core/start-watch";
import { ruleOn, stuckSettingOf } from "@/core/stuck-rule";
import { audit, type Actor } from "@/server/audit";
import { db } from "@/server/db";
import { HandoffRefused, createHandoff } from "@/server/handoffs";
import { createNotification } from "@/server/notify";
import { getSetting } from "@/server/settings";
import { capAlarm, reserveSlot } from "@/server/stuck-rule";

const SITE: Actor = { type: "system", id: "start-watch" };

export type StartWatchResult = { off: true } | { flagged: number; offered: number };

export async function runStartWatch(now = new Date()): Promise<StartWatchResult> {
  const hub = hubAgentsOf(await getSetting("hub.agents"));
  if (!hub.on) return { off: true };
  const s = startWatchOf(await getSetting("hub.start_watch"));
  if (s.minutes === null) return { off: true };
  // judged from the LATER of the two switches: before «بلّشت» could be said nothing was late
  const from = Math.max(now.getTime() - LOOKBACK_MS, s.since ? new Date(s.since).getTime() : 0, hub.since ? new Date(hub.since).getTime() : 0);
  const tasks = await db.task.findMany({
    // only the agents' tasks (the same rule as `isAgentKey`), so people's overdue tasks never fill the window
    where: { archivedAt: null, doneAt: null, dueAt: { gte: new Date(from), lte: now }, status: { in: ["new", "doing"] }, AND: [{ OR: [{ assignee: { in: [...WATCHED_AGENTS] } }, { assignee: { startsWith: "claude" } }] }, { OR: [{ startedAt: null, notStartedFlaggedAt: null }, { startedAt: { not: null }, notDoneFlaggedAt: null }] }] },
    select: { id: true, title: true, status: true, assignee: true, dueAt: true, startedAt: true, doneAt: true, archivedAt: true, notStartedFlaggedAt: true, notDoneFlaggedAt: true, linkType: true, linkId: true },
    orderBy: { dueAt: "asc" },
    take: 200,
  });
  let flagged = 0;
  let offered = 0;
  for (const f of planFlags(tasks, s, now)) {
    const t = tasks.find((x) => x.id === f.id)!;
    // the stamp is claimed first (only the writer that flips it goes on): a second worker or a second minute does nothing; and the task must still be as the plan saw it (an agent that said «بلّشت» a second ago is not flagged)
    const claim = await db.task.updateMany({ where: { id: t.id, doneAt: null, ...(f.kind === "not_started" ? { notStartedFlaggedAt: null, startedAt: null, status: "new" } : { notDoneFlaggedAt: null, status: "doing" }) }, data: f.kind === "not_started" ? { notStartedFlaggedAt: now } : { notDoneFlaggedAt: now } });
    if (!claim.count) continue;
    try {
      const n = noticeOf(f.kind, t.title, assigneeLabel(t.assignee ?? ""), s.minutes);
      await createNotification({ urgency: "yellow", audience: "owner", title: n.title, body: n.body, href: "/tasks", source: "workflow", key: `task.${f.kind}:${t.id}`, kind: `task.${f.kind}` });
    } catch (e) {
      // the notice failed: the stamp is given back and the owner is told in the next minute (the notice is idempotent by its key); one bad task never stops the others
      await db.task.updateMany({ where: { id: t.id }, data: f.kind === "not_started" ? { notStartedFlaggedAt: null } : { notDoneFlaggedAt: null } }).catch(() => undefined);
      console.error("start watch: a notice failed:", e instanceof Error ? e.message : e);
      continue;
    }
    flagged++;
    // from here the owner knows: a failure of the audit line or of the offer is logged and never repeated
    try {
      await audit(SITE, "task.flagged", { type: "task", id: t.id }, { after: { kind: f.kind } });
      // «بلّشت وما خلصت»: the agent is working and late — the owner is told, and the work is NOT handed to somebody else (it would be done twice)
      if (f.kind === "not_started" && (await offer(f, t, s.order, now))) offered++;
    } catch (e) {
      console.error("start watch: an offer failed:", e instanceof Error ? e.message : e);
    }
  }
  return { flagged, offered };
}

/** The job step the task stands for goes to the next doer of the owner's order. A task tied to no job is only flagged (a handoff needs a job). */
async function offer(f: Flag, t: { id: string; title: string; assignee: string | null; linkType: string | null; linkId: string | null }, order: readonly string[], now: Date): Promise<boolean> {
  const to = nextDoer(order, t.assignee);
  if (!to || t.linkType !== "workflow" || !t.linkId) return false;
  const wf = await db.workflow.findUnique({ where: { key: t.linkId }, select: { key: true, archivedAt: true } });
  if (!wf || wf.archivedAt) return false;
  let day: string | null = null;
  if (isClaude(to)) {
    const setting = stuckSettingOf(await getSetting("tasks.stuck_to_claude"));
    if (!ruleOn(setting)) return false;
    day = ammanKey(now);
    if (!(await reserveSlot(day, setting.cap ?? 0))) {
      await capAlarm(day, setting.cap ?? 0, now);
      return false;
    }
  }
  try {
    await createHandoff({ workflow: wf.key, kind: "needs_input", title: `${FLAG_WORD[f.kind]}: ${t.title}`.slice(0, 160), need: "المهمة وقفت عند اللي كانت إلو: كمّلها لو بتقدر، وإلا قول ليش.", assignee: to }, SITE);
    return true;
  } catch (e) {
    // a slot taken for Claude is given back only when the request was refused (nothing was made); any other failure leaves it taken and is not retried
    if (e instanceof HandoffRefused) {
      if (day) await db.stuckDay.updateMany({ where: { day, opened: { gt: 0 } }, data: { opened: { decrement: 1 } } });
      await audit(SITE, "task.flag_offer_refused", { type: "task", id: t.id }, { after: { to } });
      return false;
    }
    throw e;
  }
}
