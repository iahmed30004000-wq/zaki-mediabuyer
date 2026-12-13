/**
 * A STUCK STEP GOES TO CLAUDE BY ITSELF — the server side (v7 · step 3-B, D246). The decisions are in src/core/stuck-rule.ts; this file reads what they need, writes the one problem and the one request, and counts.
 *
 * OFF until the owner types his cap and chooses how far a fix goes: until then it writes ONE row a day (`StuckDay`) with the stuck steps it WOULD have opened a request for. It never calls Meta, and what a stuck doer wrote reaches
 * the request only inside capped fields (and, when the guard refuses a word in it, the request goes out without them).
 */
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ammanKey } from "@/core/dates";
import { AWAKE_WITHIN_MIN } from "@/core/presence";
import { refuseIfPrivate } from "@/core/push-rows";
import { DAY_KEYS_MAX, stoppedStep, ATTEMPT_PREFIX, ProblemLine, dayCount, decide, isAttemptRef, requestOf, ruleOn, safeKey, safeTwiceOf, stuckKey, stuckSettingOf, type ProblemLineT, type StuckCase, type StuckCause } from "@/core/stuck-rule";
import { GraphSchema } from "@/core/workflow";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { createHandoff, HandoffRefused } from "./handoffs";
import { requestApproval } from "./approvals";
import { endApprovalWithRun } from "./approval-end";
import { createNotification } from "./notify";
import { getSetting, setSetting } from "./settings";

const SITE: Actor = { type: "system", id: "stuck-rule" };
/** `Handoff.createdBy` of a request the rule opened (see `actorKey` in handoffs.ts) */
const RULE_ACTOR_KEY = "system:stuck-rule";
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 12);
/** the run reference of the rule's request: one per stuck step, and the thing its failure is recognised by */
export const attemptRef = (key: string) => `${ATTEMPT_PREFIX}${hash(key)}`;

export interface NoteInput {
  jobKey: string;
  nodeId: string | null;
  /** the slot (ISO) of the stuck step, or the run's own reference */
  slot: string;
  cause: StuckCause;
  /** the doer's actor key (an agent the site hears from), or null for a person / unknown */
  doerKey: string | null;
  /** the run whose step stuck: the rule's own request is recognised by its reference */
  runRef?: string | null;
  /** what the stuck doer logged and its last error — data, capped */
  report?: { logged?: string | null; lastError?: string | null };
  /** the step stopped for the owner's computer (the marker of 1-B): never stuck */
  laptop?: boolean;
  now?: Date;
}

export type NoteResult =
  | { did: "skipped"; why: string }
  | { did: "counted"; count: number }
  | { did: "joined" }
  | { did: "capped" }
  | { did: "opened"; to: "claude" | "owner"; problemId: string };

/** An agent the site hears from whose last word is recent. */
async function awake(actorKey: string | null, now: Date): Promise<boolean> {
  if (!actorKey) return false;
  const a = await db.actor.findUnique({ where: { key: actorKey }, select: { lastSeenAt: true } });
  return !!a?.lastSeenAt && now.getTime() - a.lastSeenAt.getTime() <= AWAKE_WITHIN_MIN * 60_000;
}

export async function noteStuck(i: NoteInput): Promise<NoteResult> {
  const now = i.now ?? new Date();
  const wf = await db.workflow.findUnique({ where: { key: i.jobKey } });
  if (!wf || wf.archivedAt) return { did: "skipped", why: "no_job" };
  const setting = stuckSettingOf(await getSetting("tasks.stuck_to_claude"));
  const active = ruleOn(setting);
  // the rule's own attempt is recognised by the REQUEST it made (created by the rule's actor), not by a run reference an agent can write
  const attempt = isAttemptRef(i.runRef) && i.runRef ? await db.handoff.findFirst({ where: { workflowKey: wf.key, runRef: i.runRef, createdBy: RULE_ACTOR_KEY }, select: { id: true } }) : null;
  const byRule = !!attempt;
  const graph = GraphSchema.safeParse(wf.graph);
  const node = graph.success && i.nodeId ? graph.data.nodes.find((n) => n.id === i.nodeId) : undefined;
  const nodeId = node ? node.id : null;

  // the open problem of this task and step (or, for the rule's own attempt, the one whose request this run is)
  let open = await db.taskProblem.findFirst({ where: { jobKey: wf.key, nodeId, status: { in: ["open", "owner", "answered"] } }, orderBy: { openedAt: "desc" } });
  if (attempt) {
    const own = await db.taskProblem.findFirst({ where: { handoffId: attempt.id } });
    if (own) open = own;
  }
  const safe = safeTwiceOf(await getSetting("tasks.safe_twice")).includes(safeKey(wf.key, nodeId));
  const c: StuckCase = {
    jobKey: wf.key,
    jobName: wf.name,
    permission: wf.permission,
    nodeId,
    nodeLabel: node?.label ?? null,
    slot: i.slot,
    cause: i.cause,
    doer: i.doerKey,
    doerAwake: byRule ? true : await awake(i.doerKey, now),
    laptop: i.laptop === true,
    safeTwice: safe,
    byRule,
    problemWithOwner: open?.status === "owner",
    problemOpen: !!open,
  };
  const d = decide(c);
  if (d.do === "skip") return { did: "skipped", why: d.why };
  const key = stuckKey(c);

  if (d.do === "join") {
    if (!open) return { did: "skipped", why: "no_problem" };
    if (active) await db.taskProblem.update({ where: { id: open.id }, data: { repeats: { increment: 1 } } });
    return { did: "joined" };
  }

  if (!active) return { did: "counted", count: await countWould(c, now) };

  if (d.do === "owner") return toOwner(c, d.why, key, open?.id ?? null, i, now);

  // to Claude: under the owner's daily cap (a slot is taken first, atomically, so two calls at once cannot pass it together); when it is full ONE alarm for the day
  const day = ammanKey(now);
  const row = await openProblem(c, d.mode, key, now);
  if (!row) return { did: "joined" };
  if (!(await reserveSlot(day, setting.cap ?? 0))) {
    await db.taskProblem.delete({ where: { id: row.id } }).catch(() => undefined);
    await capAlarm(day, setting.cap ?? 0, now);
    return { did: "capped" };
  }
  const fix = setting.fix ?? "propose";
  const built = requestOf(c, d.mode, fix, i.report ?? {});
  const ref = attemptRef(key);
  const make = (req: typeof built) =>
    createHandoff({ workflow: wf.key, kind: "node_failed", ...(nodeId ? { node: nodeId } : {}), title: req.title, need: req.need, ...(req.last_error ? { last_error: req.last_error } : {}), prompt: req.prompt, inputs: req.inputs, assignee: "claude", run_ref: ref }, SITE, now);
  let made: Awaited<ReturnType<typeof make>>;
  try {
    // what the stuck doer wrote may carry a word the guard refuses: the request still goes, without those words
    const refused = refuseIfPrivate(built.title, built.need, built.last_error, built.prompt, ...Object.values(built.inputs));
    made = await make(refused ? requestOf(c, d.mode, fix, {}) : built);
  } catch (e) {
    if (e instanceof HandoffRefused && e.status === 409) {
      // the request is already there (this very step): nothing new
      await db.taskProblem.delete({ where: { id: row.id } }).catch(() => undefined);
      await db.stuckDay.updateMany({ where: { day, opened: { gt: 0 } }, data: { opened: { decrement: 1 } } });
      return { did: "joined" };
    }
    await db.taskProblem.delete({ where: { id: row.id } }).catch(() => undefined);
    await db.stuckDay.updateMany({ where: { day, opened: { gt: 0 } }, data: { opened: { decrement: 1 } } });
    throw e;
  }
  // a request nobody takes ends at the task's own window (its grace, editable on its page) — never an open request for ever; the problem then goes to the owner once
  await db.handoff.updateMany({ where: { id: made.handoff.id, status: "open", expiresAt: null }, data: { expiresAt: new Date(now.getTime() + Math.max(wf.graceMin, 30) * 60_000) } });
  await db.taskProblem.update({ where: { id: row.id }, data: { handoffId: made.handoff.id } });
  await audit(SITE, "stuck.opened", { type: "task_problem", id: row.id }, { after: { job: wf.key, node: nodeId, cause: i.cause, mode: d.mode } });
  // a step that is not green or not «safe to do twice» is not redone: the owner has the decision too
  if (d.owner) await putBeforeOwner(row.id, c, key, now, "cause_only");
  return { did: "opened", to: "claude", problemId: row.id };
}

/** One row of the problem per stuck step: a second one of the same key is the first (null = it was there). */
async function openProblem(c: StuckCase, mode: string | null, key: string, now: Date, status = "open") {
  try {
    return await db.taskProblem.create({ data: { key, jobKey: c.jobKey, nodeId: c.nodeId, cause: c.cause, status, mode, openedAt: now } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

const WHY_OWNER = {
  cause_only: "ما بتنعاد لحالها لأنها ما بتتكرر بأمان. Claude عم يدوّر على السبب، وسطر المشكلة بيطلع بصفحة المهمة.",
  claude_was_doer: "Claude كان هو المنفّذ ووقفت عنده، فما بنطلب منه نفسو. بدها نظرتك.",
  attempt_failed: "طلبنا من Claude يدوّر على السبب وما قدر (فشل أو ما حدا أخدو). بدها نظرتك.",
} as const;

/** The step goes to the owner's «بانتظار قرارك», once. */
async function putBeforeOwner(problemId: string, c: StuckCase, key: string, now: Date, why: "cause_only" | "claude_was_doer" | "attempt_failed" = "cause_only"): Promise<void> {
  const step = c.nodeLabel ?? "الخطوة";
  const made = await requestApproval(
    {
      ref: `stuck-${hash(key)}`,
      title: `وقفت «${step}» بمهمة «${c.jobName}»`.slice(0, 160),
      why: WHY_OWNER[why].slice(0, 400),
      urgency: "orange",
      kind: "stuck_step",
      options: [
        { key: "seen", label: "شفتها وبتابعها" },
        { key: "leave", label: "خلّيها هيك" },
      ],
      workflow: c.jobKey,
    },
    SITE,
    now,
  );
  await db.taskProblem.update({ where: { id: problemId }, data: { approvalId: made.approval.id } });
}

async function toOwner(c: StuckCase, why: "claude_was_doer" | "attempt_failed", key: string, openId: string | null, i: NoteInput, now: Date): Promise<NoteResult> {
  const was = openId ? await db.taskProblem.findUnique({ where: { id: openId } }) : null;
  if (was?.status === "closed") return { did: "skipped", why: "closed" };
  const row = was ? await db.taskProblem.update({ where: { id: was.id }, data: { status: "owner" } }) : await openProblem(c, null, key, now, "owner");
  if (!row) return { did: "joined" };
  // one decision for the owner per problem: a cause-only problem already has its own
  if (!was?.approvalId) await putBeforeOwner(row.id, c, key, now, why);
  await audit(SITE, "stuck.owner", { type: "task_problem", id: row.id }, { after: { job: c.jobKey, node: c.nodeId, why, cause: i.cause } });
  return { did: "opened", to: "owner", problemId: row.id };
}

/** While the rule is off: the day's row of what it would have opened — one entry per task and step (`stuck:job:node`), so a task failing every few minutes does not grow the row. */
async function countWould(c: StuckCase, now: Date): Promise<number> {
  const day = ammanKey(now);
  const key = `stuck:${c.jobKey}:${c.nodeId ?? "-"}`;
  const row = await db.stuckDay.findUnique({ where: { day } });
  const keys = Array.isArray(row?.wouldKeys) ? (row!.wouldKeys as string[]) : [];
  if (keys.includes(key) || keys.length >= DAY_KEYS_MAX) return dayCount(keys);
  const next = [...keys, key];
  await db.stuckDay.upsert({ where: { day }, create: { day, wouldKeys: next }, update: { wouldKeys: next } });
  return dayCount(next);
}

/** Takes one of the day's slots: a single conditional write, so the cap holds under two calls at once. */
export async function reserveSlot(day: string, cap: number): Promise<boolean> {
  if (cap < 1) return false;
  await db.stuckDay.upsert({ where: { day }, create: { day }, update: {} });
  const r = await db.stuckDay.updateMany({ where: { day, opened: { lt: cap } }, data: { opened: { increment: 1 } } });
  return r.count > 0;
}

/** Above the owner's cap: ONE alarm for the day (the one who flips the flag first sends it). */
export async function capAlarm(day: string, cap: number, now: Date): Promise<void> {
  const r = await db.stuckDay.updateMany({ where: { day, capAlarm: false }, data: { capAlarm: true } });
  if (!r.count) return;
  await createNotification({
    urgency: "orange",
    audience: "owner",
    title: "وصل سقف طلبات Claude لهاليوم",
    body: `وقفت خطوات أكتر من ${cap} اليوم. ما بنفتح طلب جديد لحد بكرا. تقدر ترفع السقف من الإعدادات.`.slice(0, 200),
    href: "/settings/advanced/automation",
    source: "workflow",
    key: `stuck.cap:${day}`,
    kind: "stuck.cap",
  });
  await audit(SITE, "stuck.cap", { type: "setting", id: "tasks.stuck_to_claude" }, { after: { day, cap, at: now.toISOString() } });
}

// ───────────────────────────── the answer, and the end ─────────────────────────────

/** The one problem line an answer left (stored on the problem of the request it answers; any other request has none). */
export async function recordAnswer(handoffId: string, raw: ProblemLineT, now = new Date()): Promise<boolean> {
  const p = ProblemLine.parse(raw);
  const data = { problem: p.problem, causeText: p.cause, fix: p.fix, who: p.who, answeredAt: now };
  const a = await db.taskProblem.updateMany({ where: { handoffId, status: "open" }, data: { ...data, status: "answered" } });
  const b = a.count ? { count: 0 } : await db.taskProblem.updateMany({ where: { handoffId, status: "owner" }, data });
  return a.count + b.count > 0;
}

/** The task ran well again: its problems end (the line stays, as history). A run the rule itself asked for does not end it. */
export async function closeProblems(jobKey: string, ref: string, now = new Date()): Promise<void> {
  if (isAttemptRef(ref)) return;
  // the decision put before the owner for these problems ends with them (a task that runs well needs no «بانتظار قرارك»)
  const withCard = await db.taskProblem.findMany({ where: { jobKey, status: { in: ["open", "owner", "answered"] }, approvalId: { not: null } }, select: { approvalId: true } });
  for (const p of withCard) if (p.approvalId) await endApprovalWithRun(p.approvalId, "time", now, SITE).catch(() => undefined);
  await db.taskProblem.updateMany({ where: { jobKey, status: { in: ["open", "owner", "answered"] } }, data: { status: "closed", closedAt: now } });
}

// ───────────────────────────── what the screens read ─────────────────────────────

export interface ProblemOut {
  id: string;
  jobKey: string;
  nodeId: string | null;
  cause: string;
  status: string;
  problem: string | null;
  causeText: string | null;
  fix: string | null;
  who: string | null;
  repeats: number;
  openedAt: string;
}

const out = (p: { id: string; jobKey: string; nodeId: string | null; cause: string; status: string; problem: string | null; causeText: string | null; fix: string | null; who: string | null; repeats: number; openedAt: Date }): ProblemOut => ({ ...p, openedAt: p.openedAt.toISOString() });

/** The problems that are not closed: for the task page (by key) and the home page (all, newest first, a few). */
export async function listProblems(opts: { jobKey?: string; limit?: number } = {}): Promise<ProblemOut[]> {
  const rows = await db.taskProblem.findMany({ where: { ...(opts.jobKey ? { jobKey: opts.jobKey } : {}), status: { in: ["open", "owner", "answered"] } }, orderBy: { openedAt: "desc" }, take: opts.limit ?? 20 });
  return rows.map(out);
}

/** The panel's numbers: the setting, today's count of what the rule would have opened (or did), and the steps marked «safe to do twice». */
export async function stuckStatus(now = new Date()) {
  const setting = stuckSettingOf(await getSetting("tasks.stuck_to_claude"));
  const row = await db.stuckDay.findUnique({ where: { day: ammanKey(now) } });
  return { setting, active: ruleOn(setting), would: dayCount(row?.wouldKeys), opened: row?.opened ?? 0, safeTwice: safeTwiceOf(await getSetting("tasks.safe_twice")) };
}

export async function saveStuckSetting(next: { on?: boolean; cap?: number | null; fix?: string | null }, userId: string): Promise<void> {
  const was = stuckSettingOf(await getSetting("tasks.stuck_to_claude"));
  const merged = stuckSettingOf({ on: next.on ?? was.on, cap: next.cap === undefined ? was.cap : next.cap, fix: next.fix === undefined ? was.fix : next.fix });
  await setSetting("tasks.stuck_to_claude", merged, userId);
  await audit({ type: "user", id: userId }, "stuck.setting", { type: "setting", id: "tasks.stuck_to_claude" }, { before: was, after: merged });
}

export async function markSafeTwice(jobKey: string, nodeId: string, on: boolean, userId: string): Promise<void> {
  const k = safeKey(jobKey, nodeId);
  const keys = safeTwiceOf(await getSetting("tasks.safe_twice")).filter((x) => x !== k);
  await setSetting("tasks.safe_twice", { keys: on ? [...keys, k] : keys }, userId);
  await audit({ type: "user", id: userId }, "stuck.safe_twice", { type: "setting", id: "tasks.safe_twice" }, { after: { job: jobKey, node: nodeId, on } });
}

/** The step that really stopped in a run's states (see `stoppedStep`). */
export const stoppedStepOf = (states: unknown) => stoppedStep(states as Parameters<typeof stoppedStep>[0]);

/** Is this run reference the shape of the rule's own request (the rule still checks the request itself before it believes it)? */
export const isAttemptRun = (ref: string | null | undefined): boolean => isAttemptRef(ref);
