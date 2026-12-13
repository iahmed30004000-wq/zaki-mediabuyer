/**
 * THE HANDOFF QUEUE, the server side (v3 · F, v6 · P1-1). A handoff is work the app hands to Claude (or a person): the owner's
 * «شغّل هلق», or a step that failed / timed out / waits on a connection, or «كمّل من هون» after the owner's decision. It carries what is
 * needed to do it; taking it moves the workflow's run to «running», answering it moves the run on (or leaves it as it ended). Nothing here
 * spends or approves anything — the queue only hands work over and takes results back, and what the results say passes the same
 * customer-data filter as every number Claude sends.
 *
 * v6 (docs/rebuild-v6/01-model.md §7): a request has an end (`expiresAt`), a taker has a lease (`leaseUntil`) and a code (`claimNonce`), the
 * request goes to the job's own agent (`Workflow.assigneeKey`), only that agent takes or answers it, and an answer does not turn a failure
 * into a success.
 */
import { randomBytes } from "node:crypto";
import { RUN_KINDS, executorOf, hasRoom, isRunKind, onExpiry, queueOrder } from "@/core/executors";
import { z } from "zod";
import type { Handoff, Prisma } from "@prisma/client";
import { AGENT_HANDOFF_KINDS, KIND_AR, STATUS_AR, assigneeLabel, canMove, claimGate, completeGate, expiryFor, firstStep, isExpired, leaseUntil, newRunRef, queueAssignee, waitingMinutes, type HandoffKind, type HandoffStatus } from "@/core/handoff";
import { refuseIfPrivate } from "@/core/push-rows";
import { ProblemLine } from "@/core/stuck-rule";
import { stringsIn } from "@/core/lego-push";
import { cleanBag, cleanItems } from "@/core/run-bag";
import { dayBlock, dayText } from "@/core/week";
import { cutLinkFor } from "./reach-guard";
import { enforceRepeats, loadRuleLikes } from "./run-rules";
import { isTerminalRun, nodeStatusOnComplete, statusOnComplete } from "@/core/run-state";
import { GraphSchema, type NodeStates } from "@/core/workflow";
import { doersWith, hasSettingOf, isNeed, reaches, waitsForLaptop } from "@/core/needs";
import { WAIT_WORDS } from "@/core/presence";
import { getSetting } from "./settings";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { loadJob } from "./job-map";
import { UnknownJob, logRun, type LogRunCall, type RunView } from "./workflows";

const json = (v: unknown) => v as Prisma.InputJsonValue;

export class HandoffRefused extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** Who is asking: the token's agent (null for an old token that is tied to nobody), or the owner signed in on the site. */
export interface HandoffWho {
  actorKey?: string | null;
  owner?: boolean;
}

const text = (n: number) => z.string().trim().min(1).max(n);
const Inputs = z.record(z.string(), z.union([z.string().max(200), z.number().finite()])).refine((o) => Object.keys(o).length <= 20, "حتى 20 مدخل");

export const HandoffCreate = z
  .object({
    workflow: text(60).describe("مفتاح الورك فلو (daily-check، night-round…)"),
    kind: z.enum(AGENT_HANDOFF_KINDS).default("needs_input").describe("manual_run · node_failed · missing_connection · timeout · needs_input"),
    node: text(40).optional().describe("الخطوة اللي واقفة (id من خطوات الورك فلو)"),
    title: text(160).describe("سطر واحد: شو واقف"),
    need: text(500).optional().describe("شو لازم يصير بالضبط عشان تكمل"),
    last_error: text(500).optional(),
    prompt: text(2000).optional(),
    inputs: Inputs.optional().describe("المدخلات {الاسم: القيمة} — بلا بيانات زبائن"),
    assignee: text(40).optional().describe("claude (الافتراضي) · claude_desktop · hermes · muse · أو مفتاح شخص"),
    run_ref: text(80).optional().describe("معرّف التشغيل إذا الخطوة من تشغيل شغّال (نفس ref لـ log_run)"),
  })
  .strict();
export type HandoffCreateT = z.infer<typeof HandoffCreate> | (Omit<z.infer<typeof HandoffCreate>, "kind"> & { kind: HandoffKind });

export const HandoffComplete = z
  .object({
    note: text(300).optional().describe("سطر: شو انعمل"),
    result: z.record(z.string(), z.union([z.string().max(80), z.number().finite()])).refine((o) => Object.keys(o).length <= 20, "حتى 20 رقم").optional().describe("النتيجة {الاسم: القيمة}"),
    text: text(1500).optional().describe("النص اللي بتكمّل عليه القطعة الجاية (رسالة، منشور، ملخص) — بلا بيانات زبون"),
    items: z.array(z.record(z.string().max(24), z.union([z.string().max(120), z.number().finite(), z.boolean()])).refine((o) => Object.keys(o).length <= 12, "حتى 12 خانة للعنصر")).max(200).optional().describe("قائمة العناصر اللي بتكمّل عليها القطعة الجاية: [{اسم: قيمة}] قصيرة، بلا بيانات زبون"),
    run_status: z.enum(["running", "ok", "failed"]).optional().describe("كيف انتهى التشغيل: ok · failed · running. بلا run_status التشغيل بيضل على حالته (تشغيل فشل ما بينقلب نجاح)؛ تشغيل طلبه المالك ما فشلت خطوة منه بيصير ok"),
    claim: z.string().trim().min(1).max(80).optional().describe("رمز الاستلام اللي إجاك بـ claim_handoff — بلاه بيطلب إنك تكون المكلّف"),
    problem: ProblemLine.optional().describe("جواب طلب «خطوة واقفة»: {problem, cause, fix, who} — سطر لكل وحدة. بيتخزّن على المشكلة بس لو الطلب فتحه الموقع"),
  })
  .strict();
export type HandoffCompleteT = z.infer<typeof HandoffComplete>;

export interface HandoffView {
  id: string;
  workflowKey: string;
  workflowName: string | null;
  runRef: string | null;
  nodeId: string | null;
  kind: HandoffKind;
  kindLabel: string;
  title: string;
  context: { job?: string; need?: string; lastError?: string; prompt?: string; inputs?: Record<string, string | number>; steps?: { id: string; label: string }[]; day?: string; how?: string };
  assignee: string;
  assigneeLabel: string;
  status: HandoffStatus;
  statusLabel: string;
  claimedBy: string | null;
  claimedAt: string | null;
  result: Record<string, string | number> | null;
  resultNote: string | null;
  doneBy: string | null;
  doneAt: string | null;
  createdAt: string;
  waitingMin: number;
  /** nobody took it by then: it ends */
  expiresAt: string | null;
  /** taken but silent after this: it reopens */
  leaseUntil: string | null;
  scheduledFor: string | null;
}

function toView(h: Handoff, names: Map<string, string>, now = Date.now()): HandoffView {
  return {
    id: h.id,
    workflowKey: h.workflowKey,
    workflowName: names.get(h.workflowKey) ?? null,
    runRef: h.runRef,
    nodeId: h.nodeId,
    kind: h.kind as HandoffKind,
    kindLabel: KIND_AR[h.kind as HandoffKind] ?? h.kind,
    title: h.title,
    context: (h.context as HandoffView["context"]) ?? {},
    assignee: h.assignee,
    assigneeLabel: assigneeLabel(h.assignee),
    status: h.status as HandoffStatus,
    statusLabel: STATUS_AR[h.status as HandoffStatus] ?? h.status,
    claimedBy: h.claimedBy,
    claimedAt: h.claimedAt?.toISOString() ?? null,
    result: (h.result as HandoffView["result"]) ?? null,
    resultNote: h.resultNote,
    doneBy: h.doneBy,
    doneAt: h.doneAt?.toISOString() ?? null,
    createdAt: h.createdAt.toISOString(),
    waitingMin: waitingMinutes(h.createdAt.toISOString(), now),
    expiresAt: h.expiresAt?.toISOString() ?? null,
    leaseUntil: h.leaseUntil?.toISOString() ?? null,
    scheduledFor: h.scheduledFor?.toISOString() ?? null,
  };
}

async function views(rows: Handoff[]): Promise<HandoffView[]> {
  const keys = [...new Set(rows.map((r) => r.workflowKey))];
  // D211: nothing to name is not a question for the database (an empty `in` still cost a round trip)
  const names = new Map((keys.length ? await db.workflow.findMany({ where: { key: { in: keys } }, select: { key: true, name: true } }) : []).map((w) => [w.key, w.name]));
  const now = Date.now();
  return rows.map((r) => toView(r, names, now));
}

/** how long Muse has to take a request before it reads «ميوز ما استلم» */
const MUSE_CLAIM_MIN = 30;

const knownExecutor = (key: string): boolean => !!executorOf(key);

/** How many runs an executor holds now, and how many it may. */
async function load(key: string): Promise<{ holding: number; concurrency: number }> {
  const [holding, who] = await Promise.all([db.handoff.count({ where: { status: "claimed", assignee: key, kind: { in: [...RUN_KINDS] } } }), db.actor.findUnique({ where: { key }, select: { concurrency: true } })]);
  return { holding, concurrency: who?.concurrency ?? executorOf(key)!.concurrency };
}

const actorKey = (a: Actor) => (a.id ? `${a.type}:${a.id}` : a.type).slice(0, 60);

/**
 * D130: before a request ends — a task that bends waits while its executor is full («بالدور»), a task that must start on time goes to its fallback executor
 * («راحت للبديل»). True when the request lives on.
 */
async function keepWaiting(h: { id: string; workflowKey: string; runRef: string | null; assignee: string; scheduledFor: Date | null; createdAt: Date }, now: Date): Promise<boolean> {
  if (!knownExecutor(h.assignee)) return false;
  const wf = await db.workflow.findUnique({ where: { key: h.workflowKey }, select: { id: true, flexible: true, lateMin: true, fallbackKey: true, graceMin: true, enabled: true } });
  if (!wf || !wf.enabled) return false;
  const next = onExpiry({ ...(await load(h.assignee)), flexible: wf.flexible, due: h.scheduledFor ?? h.createdAt, now, assignee: h.assignee, fallback: wf.fallbackKey });
  if (next.do === "miss") return false;
  const data = next.do === "wait" ? { expiresAt: next.until } : { assignee: next.to, expiresAt: new Date(now.getTime() + (wf.lateMin ?? wf.graceMin) * 60_000) };
  const r = await db.handoff.updateMany({ where: { id: h.id, status: "open", expiresAt: { lte: now } }, data });
  if (!r.count) return false;
  const summary = next.do === "wait" ? "بالدور — المنفّذ مشغول" : `راحت للمنفّذ البديل: ${executorOf(next.to)?.name ?? next.to}`;
  if (h.runRef) await db.workflowRun.updateMany({ where: { workflowId: wf.id, ref: h.runRef, status: "queued" }, data: { summary } });
  if (next.do === "fallback") await audit({ type: "system", id: "queue" }, "handoff.fallback", { type: "handoff", id: h.id }, { before: { assignee: h.assignee }, after: { assignee: next.to } });
  return true;
}

/**
 * One request whose time is up ends here (nobody took it by `expiresAt`), and the run it held up is `missed`: it never started. Conditional on the
 * request still being open, so two callers (the watchdog and a reader) end it once. Returns the run it missed, when there was one.
 */
export async function expireHandoff(id: string, now = new Date()): Promise<{ ended: boolean; runId: string | null; jobKey: string | null }> {
  const h = await db.handoff.findUnique({ where: { id }, select: { id: true, workflowKey: true, runRef: true, assignee: true, scheduledFor: true, createdAt: true } });
  if (!h) return { ended: false, runId: null, jobKey: null };
  if (await keepWaiting(h, now)) return { ended: false, runId: null, jobKey: h.workflowKey };
  const r = await db.handoff.updateMany({ where: { id, status: "open", expiresAt: { lte: now } }, data: { status: "cancelled", doneBy: "auto", doneAt: now, resultNote: "انتهت مهلتها — ما حدا أخدها" } });
  if (!r.count) return { ended: false, runId: null, jobKey: h.workflowKey };
  let runId: string | null = null;
  if (h.runRef) {
    const wf = await db.workflow.findUnique({ where: { key: h.workflowKey }, select: { id: true } });
    if (wf) {
      const run = await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: h.runRef } }, select: { id: true, status: true } });
      // n8n's run keeps what the push said went wrong; only a run still «waiting for it» reads «ما استلم»
      if (h.assignee === "n8n") await db.workflowRun.updateMany({ where: { workflowId: wf.id, ref: h.runRef, status: "queued", summary: { startsWith: "بانتظار" } }, data: { summary: "n8n ما استلم" } });
      const silent = h.assignee === "muse" || h.assignee === "hermes" ? `${executorOf(h.assignee)!.name} ما استلم` : null;
      const m = await db.workflowRun.updateMany({ where: { workflowId: wf.id, ref: h.runRef, status: { in: ["queued", "waiting"] } }, data: { status: "missed", endReason: "missed", finishedAt: now, ...(silent ? { summary: silent } : {}) } });
      if (m.count && run) runId = run.id;
    }
  }
  return { ended: true, runId, jobKey: h.workflowKey };
}

/**
 * The requests whose time is up (nobody took them by `expiresAt`) end here, and the run each held up is `missed`: it never started. Cheap —
 * one read when there is nothing to end — and safe to call from anywhere (the watchdog ends them too, once a minute, and says so).
 */
export async function endExpired(now = new Date(), key?: string): Promise<number> {
  const stale = await db.handoff.findMany({ where: { status: "open", expiresAt: { lte: now }, ...(key ? { workflowKey: key } : {}) }, select: { id: true } });
  let n = 0;
  for (const h of stale) if ((await expireHandoff(h.id, now)).ended) n += 1;
  return n;
}

/**
 * Hands a piece of work over, to the job's own agent. A «manual_run» (or «resume») is one run waiting in the queue (`queued`): it ends 6 hours
 * after it was asked (a scheduled one: its slot + graceMin) if nobody takes it. Asking again while one is open returns the open one, with how
 * long it has been waiting. A stuck step shows the run as «waiting» with the step marked «handoff».
 */
export async function createHandoff(input: HandoffCreateT, actor: Actor, now = new Date(), opts: { card?: string; scheduledFor?: Date | null; trigger?: "schedule" | "manual" | "event"; /** D216: the request is for a slot that is already late: its time to be taken counts from here, not from the slot */ expiresFrom?: Date | null } = {}): Promise<{ handoff: HandoffView; created: boolean; since?: string }> {
  const refusal = refuseIfPrivate(input.title, input.need, input.last_error, input.prompt, ...Object.values(input.inputs ?? {}).map(String));
  if (refusal) throw new HandoffRefused(refusal);
  const wf = await loadJob(input.workflow);
  if (!wf || wf.archivedAt) throw new UnknownJob((await db.workflow.findMany({ where: { archivedAt: null }, select: { key: true }, orderBy: { key: "asc" } })).map((w) => w.key));
  const graph = GraphSchema.parse(wf.graph);
  const kind = input.kind as HandoffKind;
  const queued = kind === "manual_run" || kind === "resume";

  if (queued) await endExpired(now, wf.key);
  if (kind === "manual_run" && opts.scheduledFor && input.run_ref) {
    // a slot's own request (the watchdog asks for it): one per slot, whatever else is open — the run it makes carries the slot's ref
    const had = await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: input.run_ref } }, select: { id: true } });
    if (had) throw new HandoffRefused("هالموعد إله تشغيل من قبل", 409);
  } else if (kind === "manual_run") {
    // a run a button on a card asked for is one at a time per CARD (its inputs say which); «شغّل هلق» is one at a time per workflow
    const open = await db.handoff.findFirst({ where: { workflowKey: wf.key, kind: "manual_run", status: { in: ["open", "claimed"] }, ...(opts.card ? { context: { path: ["inputs", "card_id"], equals: opts.card } } : {}) } });
    if (open) return { handoff: (await views([open]))[0]!, created: false, since: open.createdAt.toISOString() };
  }
  const node = input.node ?? (kind === "manual_run" ? firstStep(graph)?.id : undefined);
  if (node && !graph.nodes.some((n) => n.id === node)) throw new HandoffRefused(`node: «${node}» مش بخطوات ${wf.key} — الخطوات: ${graph.nodes.map((n) => n.id).join("، ")}`);

  // an agent's request (a stuck step, a timeout…) never reopens a run that ended or that the owner cancelled: only the site's own queued requests may write the run
  if (!queued && input.run_ref) {
    const known = await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: input.run_ref } }, select: { status: true, endReason: true } });
    if (known && (isTerminalRun(known.status) || known.endReason === "cancelled")) throw new HandoffRefused("التشغيل خلص / ألغاه المالك — ما بينفع تفتح تسليم عليه. اعمل تشغيل جديد بـ ref جديد", 409);
  }
  const ref = input.run_ref ?? newRunRef(kind, now, randomBytes(3).toString("hex"));
  const steps = graph.nodes.filter((n) => n.type !== "trigger" && !n.disabled).map((n) => ({ id: n.id, label: n.label }));
  // v7 · step 4-A: a task that needs the laptop's browser while its own doer is not the laptop's: the request goes to the laptop's doer (if the owner named one), and its run waits «مستنية اللابتوب» — the routine is never woken for it
  // (the setting is read only for a task that says it needs the laptop; the clock's own request names its doer by the default, and that is the one the laptop's doer replaces)
  const byDefault = !input.assignee || input.assignee === queueAssignee(wf.assigneeKey);
  const hasSaved = queued && byDefault && wf.needs === "laptop_browser" ? hasSettingOf(await getSetting("agents.has")) : {};
  const waitLaptop = queued && byDefault && waitsForLaptop({ needs: isNeed(wf.needs) ? wf.needs : null, assigneeKey: wf.assigneeKey }, hasSaved);
  const laptopDoer = waitLaptop ? (doersWith("laptop_browser", Object.keys(hasSaved), hasSaved)[0] ?? null) : null;
  const assignee = laptopDoer ?? input.assignee ?? queueAssignee(wf.assigneeKey);
  // «الأيام»: what the day of this run adds (or puts in place of the steps) travels with the request
  const day = dayBlock(wf.week, opts.scheduledFor ?? now);
  const row = await db.handoff.create({
    data: {
      workflowKey: wf.key,
      runRef: ref,
      nodeId: node ?? null,
      kind,
      title: input.title,
      context: json({
        job: wf.key,
        ...(input.need ?? wf.description ? { need: input.need ?? wf.description } : {}),
        ...(input.last_error ? { lastError: input.last_error } : {}),
        ...(input.prompt ? { prompt: input.prompt } : {}),
        ...(input.inputs ? { inputs: input.inputs } : {}),
        steps,
        ...(day ? { day: dayText(day) } : {}),
        how: `${day ? "اقرا «day» أول: هو شغل هاليوم. " : ""}خذها بـ claim_handoff (بيرجّعلك رمز claim)، نفّذ الخطوات وسجّلها بـ log_run (job=${wf.key}, ref=${ref})، وبعدها complete_handoff مع الرمز.`,
      }),
      assignee,
      createdBy: actorKey(actor),
      createdAt: now,
      ...(opts.scheduledFor ? { scheduledFor: opts.scheduledFor } : {}),
      // A16: Muse reads its requests every half hour, so it has at least that long to take one
      // a task that must start on time has its own window (D130)
      ...(queued ? { expiresAt: expiryFor({ scheduledFor: opts.expiresFrom ?? opts.scheduledFor, graceMin: !wf.flexible && wf.lateMin ? wf.lateMin : assignee === "muse" ? Math.max(wf.graceMin, MUSE_CLAIM_MIN) : wf.graceMin, now }) } : {}),
    },
  });
  const waitingOn = waitLaptop ? WAIT_WORDS.laptop : `بانتظار ${assigneeLabel(assignee)}`;
  await logRun(
    {
      job: wf.key,
      ref,
      status: queued ? "queued" : "waiting",
      ...(opts.trigger ? { trigger: opts.trigger } : kind === "manual_run" ? { trigger: "manual" as const } : {}),
      ...(opts.scheduledFor ? { scheduled_for: opts.scheduledFor.toISOString() } : {}),
      summary: queued ? waitingOn : `بانتظار تسليم: ${input.title}`.slice(0, 300),
      ...(node && !queued ? { node: { id: node, status: "handoff" as const, note: input.title.slice(0, 200) } } : {}),
    },
    actor,
    "ui",
    now,
    { site: true },
  );
  await audit(actor, "handoff.create", { type: "handoff", id: row.id }, { after: { workflow: wf.key, kind, assignee: row.assignee } });
  return { handoff: (await views([row]))[0]!, created: true };
}

export interface HandoffFilter {
  status?: HandoffStatus[];
  /** «claude» means every kind of Claude (claude · claude_desktop · claude_task) */
  assignee?: string;
  workflow?: string;
  limit?: number;
}

/** What waits for someone (or has been answered): a request whose time is up is not offered. */
export async function listHandoffs(f: HandoffFilter = {}, now = new Date()): Promise<HandoffView[]> {
  const status = f.status?.length ? f.status : (["open", "claimed"] as HandoffStatus[]);
  const rows = await db.handoff.findMany({
    where: {
      status: { in: status },
      AND: [{ OR: [{ status: { not: "open" } }, { expiresAt: null }, { expiresAt: { gt: now } }] }],
      ...(f.workflow ? { workflowKey: f.workflow } : {}),
      ...(f.assignee ? (f.assignee === "claude" ? { assignee: { startsWith: "claude" } } : { assignee: f.assignee }) : {}),
    },
    // newest first, then put in the queue's order below: past the limit it is the oldest that are left out, never the latest slot (v7 · 3-A)
    orderBy: { createdAt: "desc" },
    take: Math.min(f.limit ?? 50, 200),
  });
  // the queue's order: the more urgent task first, then the one due earlier
  const priorityKeys = [...new Set(rows.map((r) => r.workflowKey))];
  const priority = new Map((priorityKeys.length ? await db.workflow.findMany({ where: { key: { in: priorityKeys } }, select: { key: true, priority: true } }) : []).map((w) => [w.key, w.priority]));
  return views(queueOrder(rows, (r) => ({ priority: priority.get(r.workflowKey), due: r.scheduledFor ?? r.createdAt })));
}

async function mustFind(id: string): Promise<Handoff> {
  const row = await db.handoff.findUnique({ where: { id } });
  if (!row) throw new HandoffRefused("التسليم مش موجود", 404);
  return row;
}

/** Moves the run the handoff holds up (the site writes it: it may reopen a run); a workflow that is gone since must not stop the answer from being recorded. */
async function moveRun(h: Handoff, change: Omit<LogRunCall, "job" | "ref">, actor: Actor, now: Date, opts: { endReason?: string } = {}): Promise<RunView | null> {
  if (!h.runRef) return null;
  try {
    return (await logRun({ job: h.workflowKey, ref: h.runRef, ...change }, actor, "ui", now, { site: true, ...opts })).run;
  } catch (e) {
    if (e instanceof UnknownJob) return null;
    throw e;
  }
}

const runOf = async (h: Handoff) => {
  if (!h.runRef) return null;
  const wf = await db.workflow.findUnique({ where: { key: h.workflowKey }, select: { id: true, maxRunMin: true } });
  if (!wf) return null;
  const run = await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: h.runRef } } });
  return { wf, run };
};

/**
 * Takes it: from now on the run is «running» and the step shows who has it. Only whoever it was given to may take it; the second taker is
 * told. The answer carries `claim` — the code the answer must show — and it is the only time it is said. The lease starts: silence for the job's
 * `maxRunMin` reopens the request.
 */
export async function claimHandoff(id: string, by: string, actor: Actor, now = new Date(), who: HandoffWho = {}): Promise<{ handoff: HandoffView; claim: string }> {
  const row = await mustFind(id);
  const gate = claimGate(row, { actorKey: who.actorKey ?? null, owner: who.owner });
  if (!gate.ok) throw new HandoffRefused(gate.message, gate.status);
  if (isExpired(row, now)) {
    await endExpired(now, row.workflowKey);
    throw new HandoffRefused("انتهت مهلة هالتسليم — ما حدا أخدها بوقتها", 409);
  }
  if (!canMove(row.status as HandoffStatus, "claimed") || row.status === "claimed") throw new HandoffRefused(`هالتسليم ${STATUS_AR[row.status as HandoffStatus] ?? row.status} — ما بينفع تاخده`, 409);
  const wf = await db.workflow.findUnique({ where: { key: row.workflowKey }, select: { maxRunMin: true, graph: true, needs: true } });
  // v7 · 4-A: a task that needs the laptop's browser is not taken by an agent that has none (the routine's Claude has tools only): it waits for the laptop's doer
  // (an older token tied to nobody always acted as Claude)
  if (!who.owner && isRunKind(row.kind) && wf?.needs === "laptop_browser" && !reaches("laptop_browser", who.actorKey ?? "claude", hasSettingOf(await getSetting("agents.has")))) {
    throw new HandoffRefused("المهمة بدها متصفح اللابتوب وإنت ما عندك — بتستنى منفّذ اللابتوب", 409);
  }
  // LEGO · L13: an agent cut from the piece's system does not take it — it is marked and goes down the fallback chain
  if (who.actorKey && row.nodeId && wf) {
    const parsed = GraphSchema.safeParse(wf.graph);
    const cut = parsed.success ? await cutLinkFor(who.actorKey, parsed.data.nodes.find((n) => n.id === row.nodeId)) : null;
    if (cut) {
      await db.handoff.updateMany({ where: { id, status: "open" }, data: { assignee: cut.fallback } });
      await moveRun(row, { node: { id: row.nodeId, status: "failed", note: `${cut.say} — راحت لـ${cut.fallback === "owner" ? "المالك" : "Claude"}`.slice(0, 200) } }, actor, now);
      await audit(actor, "handoff.cut_refused", { type: "handoff", id }, { after: { by: who.actorKey, system: cut.system, to: cut.fallback } });
      throw new HandoffRefused(`${cut.say}. التسليم راح لـ${cut.fallback === "owner" ? "المالك" : "Claude"}.`, 409);
    }
  }
  // D130: an executor holds only so many runs at once; the next one stays in its queue
  if (!who.owner && isRunKind(row.kind) && knownExecutor(row.assignee)) {
    const { holding, concurrency } = await load(row.assignee);
    if (!hasRoom(holding, concurrency)) throw new HandoffRefused(`إنت ماسك ${holding} هلق (حدّك ${concurrency}) — خلّصها وارجع خدها، هي بالدور`, 409);
  }
  const nonce = randomBytes(12).toString("base64url");
  const r = await db.handoff.updateMany({
    where: { id, status: "open", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    data: { status: "claimed", claimedBy: by, claimedAt: now, claimNonce: nonce, leaseUntil: leaseUntil(now, wf?.maxRunMin ?? 90) },
  });
  if (r.count === 0) throw new HandoffRefused("حدا تاني أخدها قبلك", 409);
  const taken = await mustFind(id);
  await moveRun(taken, { status: "running", ...(taken.nodeId ? { node: { id: taken.nodeId, status: "running" as const, note: `عند ${by}`.slice(0, 200) } } : {}) }, actor, now);
  await audit(actor, "handoff.claim", { type: "handoff", id }, { after: { by } });
  return { handoff: (await views([taken]))[0]!, claim: nonce };
}

/**
 * Answers it. With the claim code, or as the one it was given to (the owner, signed in, always). The run moves as `statusOnComplete` says: the
 * answer's own `run_status`; else it stays as it ended (a failure is never turned into a success), a stuck step only unblocks the run, and a run
 * that was asked for and has no failed step is `ok`. The summary and numbers are written only when sent. A request the run's end already
 * closed («doneBy: auto») may still be answered once, to leave its note.
 */
export async function completeHandoff(id: string, input: HandoffCompleteT, by: string, actor: Actor, now = new Date(), who: HandoffWho = {}): Promise<{ handoff: HandoffView; run: RunView | null }> {
  const refusal = refuseIfPrivate(input.note, ...Object.values(input.result ?? {}).map(String), ...stringsIn(input.items ?? []), input.text, ...Object.values(input.problem ?? {}));
  if (refusal) throw new HandoffRefused(refusal);
  const row = await mustFind(id);
  const gate = completeGate(row, { actorKey: who.actorKey ?? null, claim: input.claim, owner: who.owner });
  if (!gate.ok) throw new HandoffRefused(gate.message, gate.status);

  const closedByRun = row.status === "done" && row.doneBy === "auto";
  if (!closedByRun && !canMove(row.status as HandoffStatus, "done")) throw new HandoffRefused(`هالتسليم ${STATUS_AR[row.status as HandoffStatus] ?? row.status} — ما بينفع تجاوبه`, 409);
  const note = { resultNote: input.note ?? null, ...(input.result ? { result: json(input.result) } : {}) };
  const r = closedByRun
    ? await db.handoff.updateMany({ where: { id, status: "done", doneBy: "auto" }, data: { doneBy: by, doneAt: now, ...note } })
    : await db.handoff.updateMany({ where: { id, status: { in: ["open", "claimed"] } }, data: { status: "done", doneBy: by, doneAt: now, ...note } });
  if (r.count === 0) throw new HandoffRefused("انجاوبت قبل شوي", 409);
  const done = await mustFind(id);
  if (closedByRun) {
    await audit(actor, "handoff.complete", { type: "handoff", id }, { after: { by, runStatus: "unchanged" } });
    if (input.problem) await import("./stuck-rule").then((m) => m.recordAnswer(id, input.problem!, now)).catch((e) => console.error("problem line failed:", e instanceof Error ? e.message : e));
    return { handoff: (await views([done]))[0]!, run: null };
  }

  const found = await runOf(done);
  const current = found?.run ? { status: found.run.status, nodeStates: (found.run.nodeStates as unknown as NodeStates) ?? {} } : null;
  const status = statusOnComplete(done.kind, input.run_status, current);
  const nodeStatus = done.nodeId ? nodeStatusOnComplete(status, current?.nodeStates[done.nodeId]) : undefined;
  const run = await moveRun(
    done,
    {
      ...(status ? { status } : {}),
      ...(input.note ? { summary: input.note } : {}),
      ...(input.result ? { metrics: input.result } : {}),
      ...(done.nodeId && nodeStatus ? { node: { id: done.nodeId, status: nodeStatus, ...(input.note ? { note: input.note.slice(0, 200) } : {}) } } : {}),
    },
    actor,
    now,
  );
  await audit(actor, "handoff.complete", { type: "handoff", id }, { after: { by, runStatus: status ?? "unchanged" } });
  // v7 · 3-B: the one problem line of a request the stuck rule opened (a request of any other kind has no problem to put it on)
  if (input.problem) await import("./stuck-rule").then((m) => m.recordAnswer(id, input.problem!, now)).catch((e) => console.error("problem line failed:", e instanceof Error ? e.message : e));
  // v7 · 3-B: the rule's own request ended failed by this answer (not through log_run): the problem goes to the owner, once
  if (status === "failed" && done.runRef) await import("./stuck-rule").then((m) => (m.isAttemptRun(done.runRef) ? m.noteStuck({ jobKey: done.workflowKey, nodeId: done.nodeId, slot: done.runRef!, cause: "failed", doerKey: by, runRef: done.runRef, now }) : null)).catch((e) => console.error("stuck rule failed:", e instanceof Error ? e.message : e));
  // LEGO · L10: the list the piece leaves for the next one (short items, no customer data) is kept with the run
  if (input.items?.length && found?.run) {
    // «ممنوع يتكرر»: what the agent leaves is checked against what was done before inside the period (the repeats go; the rule's own answer happens)
    const wfRow = await db.workflow.findUnique({ where: { key: done.workflowKey }, select: { id: true, key: true, name: true, countries: true } });
    const rules = wfRow ? await loadRuleLikes({ key: wfRow.key, countries: wfRow.countries }) : [];
    const e = wfRow && done.nodeId ? await enforceRepeats(wfRow, { id: done.nodeId, label: done.title }, found.run.ref, cleanItems(input.items), rules, now) : { items: cleanItems(input.items), note: null };
    await db.workflowRun.update({ where: { id: found.run.id }, data: { bag: { ...cleanBag(found.run.bag), items: e.items } as never } });
  }
  // LEGO · L21: the text the piece leaves for the ones that send words
  if (input.text && found?.run) await db.workflowRun.update({ where: { id: found.run.id }, data: { bag: { ...cleanBag((await db.workflowRun.findUnique({ where: { id: found.run.id } }))?.bag), text: input.text.trim() } as never } });
  // LEGO · L9: a piece of a run the site started is done by somebody else — the site goes on with the rest of the chain (a dynamic import: step-exec uses this file)
  if (done.runRef && done.nodeId && done.workflowKey && nodeStatus === "done") {
    const { continueRun } = await import("./step-exec");
    await continueRun(done.workflowKey, done.runRef, actor, undefined);
  }
  return { handoff: (await views([done]))[0]!, run };
}

/** «شغّل هلق»: asks the job's agent to run it now — one request at a time per job (asking again returns the open one, and how long it has waited). */
export async function requestRun(key: string, actor: Actor, now = new Date()): Promise<{ handoff: HandoffView; created: boolean; since?: string }> {
  const wf = await loadJob(key);
  if (!wf || wf.archivedAt) throw new HandoffRefused("الورك فلو مش موجود", 404);
  if (!wf.enabled) throw new HandoffRefused("هالورك فلو مطفي — شغّله أول", 409);
  // v7 · 4-A: a task that waits for the laptop is not given to its own doer: createHandoff decides (the laptop's doer, and the run says «مستنية اللابتوب»)
  const laptop = waitsForLaptop({ needs: isNeed(wf.needs) ? wf.needs : null, assigneeKey: wf.assigneeKey }, hasSettingOf(await getSetting("agents.has")));
  return createHandoff({ workflow: wf.key, kind: "manual_run", title: `شغّل «${wf.name}» هلق`.slice(0, 160), ...(laptop ? {} : { assignee: queueAssignee(wf.assigneeKey) }) }, actor, now);
}

/** The owner gives it to someone else: back to «open», for that assignee (the old taker's code and lease are void). */
export async function reassignHandoff(id: string, assignee: string, actor: Actor): Promise<HandoffView> {
  const to = z.string().trim().min(1).max(40).safeParse(assignee);
  if (!to.success) throw new HandoffRefused("لمين؟ اكتب مفتاح الشخص أو الوكيل");
  const row = await mustFind(id);
  if (row.status !== "open" && !canMove(row.status as HandoffStatus, "open")) throw new HandoffRefused(`هالتسليم ${STATUS_AR[row.status as HandoffStatus] ?? row.status} — ما بينفع تغيّر مين عليه`, 409);
  const updated = await db.handoff.update({ where: { id }, data: { assignee: to.data, status: "open", claimedBy: null, claimedAt: null, claimNonce: null, leaseUntil: null } });
  await audit(actor, "handoff.reassign", { type: "handoff", id }, { before: { assignee: row.assignee }, after: { assignee: updated.assignee } });
  return (await views([updated]))[0]!;
}

/** The owner drops it: the run it held up is marked skipped (cancelled, so the agent is told to stop). Nothing is deleted. */
export async function cancelHandoff(id: string, actor: Actor, now = new Date()): Promise<HandoffView> {
  const row = await mustFind(id);
  if (!canMove(row.status as HandoffStatus, "cancelled")) throw new HandoffRefused(`هالتسليم ${STATUS_AR[row.status as HandoffStatus] ?? row.status}`, 409);
  const updated = await db.handoff.update({ where: { id }, data: { status: "cancelled", doneBy: actorKey(actor), doneAt: now } });
  await moveRun(updated, { status: "skipped", summary: "الغاها المالك" }, actor, now, { endReason: "cancelled" });
  await audit(actor, "handoff.cancel", { type: "handoff", id });
  return (await views([updated]))[0]!;
}
