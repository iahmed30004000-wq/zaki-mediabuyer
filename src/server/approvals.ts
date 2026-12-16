/**
 * DECISIONS THAT WAIT FOR THE OWNER (v4 · A `request_approval` / `get_approvals`, C). Claude asks; the owner answers on
 * the site (or in the phone app, which is the same site); Claude reads the answer on its next run and acts.
 *
 * Four answers: موافق · رفض · أجّل (15 دقيقة / ساعة / الصبح) · ألغِ الطلب. Only the owner can give one, and only a session
 * can — never Telegram, never a token. A request that is not answered by its expiry expires; a postponed one comes back
 * by itself. Whether it RINGS depends on the switch (صاحي / نايم) and its urgency — src/core/mode.ts says how.
 */
import { cache } from "react";
import { z } from "zod";
import type { Approval } from "@prisma/client";
import { approvalCapabilityOf, expiryAfterPostpone } from "@/core/approval-rules";
import { ENDED_STATUSES, ENDED_WORD, endOfRequest, isEndedStatus } from "@/core/approval-end";
import { ownedWhere } from "@/core/hub-agents";
import { OWNER_WAIT_WORD } from "@/core/owner-wait";
import { can } from "@/core/roles";
import { nextRuns } from "@/core/cron";
import type { Urgency } from "@/core/mode";
import type { DeliveryWord } from "@/core/notify-plan";
import { refuseIfPrivate } from "@/core/push-rows";
import { isTerminalRun, runSteps } from "@/core/run-state";
import { GraphSchema } from "@/core/workflow";
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { createHandoff } from "./handoffs";
import { endApprovalWithRun } from "./approval-end";
import { logRun } from "./workflows";
import { HttpError } from "./auth";
import { createNotification, dispatchNotification } from "./notify";
import { getSetting } from "./settings";

const text = (max: number) => z.string().trim().min(1).max(max);
const NumberRow = z.object({ label: text(60), value: z.union([text(60), z.number().finite()]).transform((v) => String(v)) }).strict();
const Option = z.object({ key: text(30), label: text(60) }).strict();

export const ApprovalInput = z
  .object({
    ref: text(80).optional().describe("معرّف من عندك — إذا بعتّ نفس الطلب مرتين بيبقى طلب وحد"),
    title: text(160).describe("عنوان القرار"),
    why: text(400).describe("سطر واحد: ليش"),
    urgency: z.enum(["red", "orange", "yellow"]).describe("red بيرنّ · orange إشعار بصوت · yellow صامت"),
    kind: text(40).optional().describe("نوع القرار (مثلاً cap_raise) — المالك بيحدد أي أنواع بتصحّيه وهو نايم"),
    amount: z.number().nonnegative().max(1_000_000).optional().describe("المبلغ بالدولار إن وُجد"),
    numbers: z.array(NumberRow).max(12).optional().describe("الأرقام الأساسية: [{label, value}]"),
    options: z.array(Option).min(2).max(5).optional().describe("الخيارات [{key, label}] — الافتراضي موافق/رفض"),
    analysis: z
      .object({ text: text(2000).optional().describe("نص الرسالة اللي بتنبعت للفريق (لطلب send_message)"), decision: text(600).optional(), analysis: text(1500).optional(), if_yes: text(600).optional(), if_no: text(600).optional(), recommendation: text(600).optional() })
      .strict()
      .optional()
      .describe("صفحة «ليش؟»: القرار · التحليل · المآل إذا نعم/لا · التوصية"),
    expires_in_min: z.number().int().min(1).max(10_080).optional().describe("بعد كم دقيقة بينتهي الطلب لحاله"),
    workflow: text(60).optional().describe("مفتاح الورك فلو اللي طلبه"),
    run_ref: text(80).optional().describe("معرّف التشغيل (نفس ref لـ log_run) — القرار بيظهر على خطوته"),
    node_id: text(40).optional().describe("الخطوة اللي طلبت القرار (id من خطوات الورك فلو)"),
  })
  .strict();
export type ApprovalInputT = z.infer<typeof ApprovalInput>;

export interface ApprovalView {
  id: string;
  ref: string | null;
  title: string;
  why: string;
  analysis: ApprovalInputT["analysis"] | null;
  numbers: { label: string; value: string }[];
  options: { key: string; label: string }[];
  amount: number | null;
  urgency: Urgency;
  kind: string | null;
  status: string;
  source: string;
  workflowKey: string | null;
  /** v7 · H1 (D261): the actor key of the agent whose token asked (null for older rows and the site's own) */
  requestedBy?: string | null;
  runRef: string | null;
  nodeId: string | null;
  /** the agent carried the decision out (ack_approval) */
  actedAt: string | null;
  expiresAt: string | null;
  postponedUntil: string | null;
  chosenOption: string | null;
  decisionNote: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export function approvalView(a: Approval): ApprovalView {
  return {
    id: a.id,
    ref: a.ref,
    title: a.title,
    why: a.why,
    analysis: (a.analysis as ApprovalView["analysis"]) ?? null,
    numbers: (a.numbers as ApprovalView["numbers"]) ?? [],
    options: (a.options as ApprovalView["options"]) ?? [],
    amount: a.amount === null ? null : Number(a.amount),
    urgency: a.urgency as Urgency,
    kind: a.kind,
    status: a.status,
    source: a.source,
    workflowKey: a.workflowKey,
    requestedBy: a.requestedBy,
    runRef: a.runRef,
    nodeId: a.nodeId,
    actedAt: a.actedAt?.toISOString() ?? null,
    expiresAt: a.expiresAt?.toISOString() ?? null,
    postponedUntil: a.postponedUntil?.toISOString() ?? null,
    chosenOption: a.chosenOption,
    decisionNote: a.decisionNote,
    decidedBy: a.decidedBy,
    decidedAt: a.decidedAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
  };
}

export class Refused extends Error {}

const DEFAULT_OPTIONS = [{ key: "approve", label: "موافق" }, { key: "reject", label: "رفض" }];

/**
 * Tells the owner a decision waits (v6 · P7, docs/rebuild-v6/05-notify.md §2): the request becomes ONE notice (`approval.new`, key `approval:<id>`) and the one sender takes it to his phone
 * (his choice for this kind, his awake / asleep switch and the kinds he marked «يصحّيني» decide whether it rings, waits or stays in the bell). Nothing here calls Telegram or Firebase.
 * The notice only opens the decision: the money is approved on the site. Returns what is true now — queued for the phone, held for the morning, or only in the bell — never «it rang».
 * A failure to write the notice never undoes the request.
 */
async function announce(a: Approval, now: Date, keySuffix = ""): Promise<DeliveryWord> {
  try {
    const amount = a.amount !== null ? ` · المبلغ ${Number(a.amount)}$` : "";
    const n = await createNotification({
      urgency: a.urgency as Urgency,
      audience: "owner",
      kind: "approval.new",
      title: `بانتظار قرارك: ${a.title}`,
      body: `${a.why}${amount}. اضغط تفتح القرار — الموافقة من الموقع بس.`,
      href: `/inbox/${encodeURIComponent(`approval:${a.id}`)}`,
      source: "approval",
      key: `approval:${a.id}${keySuffix}`,
    });
    const d = await dispatchNotification(n.id, now);
    if (d.delivered) await db.approval.update({ where: { id: a.id }, data: { notifiedAt: now } });
    return d.delivery ?? "site_only";
  } catch (e) {
    console.error("approval notice failed:", e instanceof Error ? e.message : e);
    return "site_only";
  }
}

/**
 * v7 · 1-B — A REQUEST THAT IS TIED TO A STEP OF A RUN (the step is `nodeId` of run `runRef` of task `workflowKey`):
 *  · THE RUN SAYS WHAT IT WAITS ON: while the run waits, the step carries `approval`, so every screen reads the owner's wait from the run itself — none works it out from the task's drawing, and one that has no
 *    drawing at hand shows the same word;
 *  · IT HAS AN END when a scheduled slot opened it: the task's own (src/core/approval-end.ts), unless the caller gave one;
 *  · ONE OPEN REQUEST PER TASK AND STEP: an older open request of another slot for the same task and step closes as «انتخطّت: إجا طلب أجدد», together with the run it held.
 * A run that is not waiting, or has ended, is left as it is. A failure here never undoes the request.
 */
async function tieToRun(row: Approval, input: ApprovalInputT, actor: Actor, now: Date): Promise<void> {
  if (!row.workflowKey || !row.runRef || !row.nodeId) return;
  try {
    const wf = await db.workflow.findUnique({ where: { key: row.workflowKey } });
    const run = wf ? await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: row.runRef } } }) : null;
    if (!wf || !run) return;
    if (run.status === "waiting") await logRun({ job: wf.key, ref: row.runRef, node: { id: row.nodeId, status: "approval", note: OWNER_WAIT_WORD } }, actor, "ui", now, { site: true });
    if (run.trigger !== "schedule") return;
    if (!input.expires_in_min) {
      const end = endOfRequest(wf, run.scheduledFor ?? run.startedAt);
      if (end) await db.approval.update({ where: { id: row.id }, data: { expiresAt: end.at } });
    }
    // only OLDER slots are closed (a late run of an earlier slot never closes the request of a later one), and only ones opened the same way (an agent's request never closes one the owner or the site opened)
    const mine = (run.scheduledFor ?? run.startedAt).getTime();
    const open = await db.approval.findMany({ where: { workflowKey: row.workflowKey, nodeId: row.nodeId, kind: row.kind, source: row.source, status: { in: ["pending", "postponed"] }, id: { not: row.id }, runRef: { not: row.runRef } }, select: { id: true, runRef: true }, take: 100 });
    const runs = open.length ? await db.workflowRun.findMany({ where: { workflowId: wf.id, ref: { in: open.map((o) => o.runRef!) } }, select: { ref: true, scheduledFor: true, startedAt: true } }) : [];
    const at = new Map(runs.map((r) => [r.ref, (r.scheduledFor ?? r.startedAt).getTime()]));
    for (const o of open) if ((at.get(o.runRef!) ?? Infinity) < mine) await endApprovalWithRun(o.id, "superseded", now, actor);
  } catch (e) {
    console.error("request tie to run failed:", e instanceof Error ? e.message : e);
  }
}

/** Creates (or finds, by `ref`) a request for the owner's decision. Throws Refused when the text carries private data. */
export async function requestApproval(input: ApprovalInputT, actor: Actor, now = new Date(), opts: { requestedBy?: string | null; /** false: the caller sends ONE notice for a round of requests */ announce?: boolean } = {}): Promise<{ approval: ApprovalView; created: boolean; delivery: DeliveryWord | "already" }> {
  // step 13: «وقّف؟» and its `pause:` refs are the site's own — an agent can neither open one (the owner's yes would make the site pause what the agent chose) nor take a ref first (the site's request would then never open)
  if (actor.type === "agent" && (input.kind === "pause_request" || input.ref?.startsWith("pause:") || input.kind === "task_confirm" || input.ref?.startsWith("confirm:"))) throw new Refused("هالنوع من الطلبات للموقع وحدو");
  if (input.ref) {
    const found = await db.approval.findUnique({ where: { ref: input.ref } });
    if (found) return { approval: approvalView(found), created: false, delivery: "already" };
  }
  const refusal = refuseIfPrivate(input.title, input.why, input.kind, ...(input.numbers ?? []).flatMap((n) => [n.label, n.value]), ...(input.options ?? []).flatMap((o) => [o.key, o.label]), ...Object.values(input.analysis ?? {}));
  if (refusal) throw new Refused(refusal);

  const wakeKinds = (await getSetting("owner.wake_kinds")) as string[];
  const wakeOwner = !!input.kind && wakeKinds.includes(input.kind);
  const row = await db.approval.create({
    data: {
      ref: input.ref ?? null,
      title: input.title,
      why: input.why,
      analysis: input.analysis ?? undefined,
      numbers: input.numbers ?? undefined,
      options: input.options ?? DEFAULT_OPTIONS,
      amount: input.amount ?? null,
      urgency: input.urgency,
      kind: input.kind ?? null,
      source: actor.type === "agent" ? "mcp" : "user",
      workflowKey: input.workflow ?? null,
      requestedBy: opts.requestedBy ?? null,
      runRef: input.run_ref ?? null,
      nodeId: input.node_id ?? null,
      expiresAt: input.expires_in_min ? new Date(now.getTime() + input.expires_in_min * 60_000) : null,
      wakeOwner,
    },
  });
  await tieToRun(row, input, actor, now);
  const delivery = opts.announce === false ? ("site_only" as const) : await announce(row, now);
  await audit(actor, "approval.request", { type: "approval", id: row.id }, { after: { title: row.title, urgency: row.urgency, amount: input.amount, delivery } });
  return { approval: approvalView(row), created: true, delivery };
}

/**
 * Brings back what was postponed, then expires what ran out. Cheap: it is called whenever approvals are read. A postponed request does not end
 * while it sleeps (W-10): it comes back first, with its expiry moved past the moment it returns when that had already gone by.
 */
export async function refreshApprovals(now = new Date()): Promise<{ expired: number; woken: number }> {
  const due = await db.approval.findMany({ where: { status: "postponed", postponedUntil: { lte: now } } });
  let woken = 0;
  for (const a of due) {
    const expiresAt = expiryAfterPostpone({ expiresAt: a.expiresAt, createdAt: a.createdAt, until: now });
    const woke = await db.approval.updateMany({ where: { id: a.id, status: "postponed" }, data: { status: "pending", postponedUntil: null, notifiedAt: null, expiresAt } });
    if (woke.count) {
      woken += 1;
      // it comes back as a new notice (its own key: the first one is already in the bell)
      await announce({ ...a, status: "pending", notifiedAt: null, expiresAt }, now, `:back:${a.postponedUntil?.getTime() ?? now.getTime()}`);
    }
  }
  // (a page ends at most 20: the clock does the rest through the same function — each end costs several queries)
  // a postponed one that is still asleep is not expired (it ends after it has come back and nobody answered). v7 · 1-B: ONE function ends a request together with the run it held — the clock calls the same one
  const dueExpired = await db.approval.findMany({ where: { OR: [{ status: "pending" }, { status: "postponed", postponedUntil: null }], expiresAt: { lte: now } }, select: { id: true }, orderBy: { expiresAt: "asc" }, take: 20 });
  let expired = 0;
  for (const d of dueExpired) {
    // one request that cannot end (the run refuses a write) must not stop the page or the ones behind it: it stays first in this order, so the page would fail every time; the clock reports it
    try {
      if ((await endApprovalWithRun(d.id, "time", now, undefined, { sweep: true })) === "ended") expired += 1;
    } catch (e) {
      console.error("approval sweep: could not end", d.id, e instanceof Error ? e.message : e);
    }
  }
  return { expired, woken };
}

const refreshedForThisPage = cache(() => refreshApprovals(new Date()));

export const APPROVAL_STATUSES = ["pending", "approved", "rejected", "postponed", "cancelled", "expired", ...ENDED_STATUSES] as const;

/**
 * What Claude reads: the open ones, and what was decided in the last 48 hours that it has not carried out yet (`ack_approval` marks one carried
 * out, and it is not offered again — W-06). A request by id or by status is read as it is, acked or not.
 */
/** The decisions of one actor: its token asked them, or they hang on a task assigned to it. */
async function ownedFilter(actorKey: string | null): Promise<Record<string, unknown>> {
  const flows = await db.workflow.findMany({ where: { OR: ownedWhere(actorKey, "assigneeKey") }, select: { key: true } });
  return { OR: [...ownedWhere(actorKey, "requestedBy"), ...(flows.length ? [{ workflowKey: { in: flows.map((w) => w.key) } }] : [])] };
}

export async function listApprovals(f: { /** v7 · H1 (D261): only the decisions this actor key asked, or that hang on a task assigned to it — asked in the query, so the limit applies to the agent's own */ ownedBy?: string | null; status?: string[]; ids?: string[]; since?: Date; limit?: number } = {}, nowGiven?: Date): Promise<ApprovalView[]> {
  const now = nowGiven ?? new Date();
  // D207: a page reads approvals from several places (the red number, the inbox, today's view…): the sweep below runs once per page, not once per read (it is two trips and a write each time)
  await (nowGiven ? refreshApprovals(nowGiven) : refreshedForThisPage());
  const since = f.since ?? new Date(now.getTime() - 48 * 3_600_000);
  const mine = f.ownedBy !== undefined ? await ownedFilter(f.ownedBy) : null;
  const rows = await db.approval.findMany({
    where: {
      ...(mine ? { AND: [mine] } : {}),
      ...(f.ids?.length
      ? { id: { in: f.ids } }
      : f.status?.length
        ? { status: { in: f.status }, ...(f.since ? { updatedAt: { gte: f.since } } : {}) }
        : { OR: [{ status: { in: ["pending", "postponed"] } }, { updatedAt: { gte: since }, actedAt: null }] }),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(f.limit ?? 50, 200),
  });
  return rows.map(approvalView);
}

export const DecisionInput = z
  .object({
    action: z.enum(["approve", "reject", "postpone", "cancel"]),
    option: text(30).optional(),
    note: text(400).optional(),
    until: z.union([z.enum(["15m", "1h", "morning"]), z.string().datetime({ offset: true })]).optional(),
  })
  .strict();
export type DecisionInputT = z.infer<typeof DecisionInput>;

/** «الصبح» = the next time his awake hour comes round (his schedule, 10:00 until he sets another). */
export async function morningAfter(now: Date): Promise<Date> {
  const awake = (await getSetting("owner.mode")).schedule.awake;
  const [h, m] = awake.split(":").map(Number);
  return nextRuns(`${m} ${h} * * *`, now, 1)[0]!;
}

/** Who may answer a request (docs/rebuild-v6/01-model.md §8): decided from what it carries — see src/core/approval-rules.ts. */
export const approvalCapability = (a: Pick<Approval, "kind" | "amount" | "analysis">): "owner_only" | "ops.send" =>
  approvalCapabilityOf({ kind: a.kind, amount: a.amount === null ? null : Number(a.amount), analysis: (a.analysis as { text?: unknown } | null) ?? null });

/** The owner's answer. Throws HttpError (403 for anybody else, 409 when it is no longer open). */
export async function decideApproval(id: string, d: DecisionInputT, caller: { id: string; role: Parameters<typeof can>[0] }, now = new Date()): Promise<ApprovalView> {
  const found = await db.approval.findUnique({ where: { id } });
  if (!found) throw new HttpError(404, "الطلب مش موجود");
  // a message to the team is the operations manager's to approve; everything else (money, stock, anything Claude asks) is the owner's
  const need = approvalCapability(found);
  if (!can(caller.role, need)) throw new HttpError(403, need === "ops.send" ? "رسايل الفريق بتنوافق من مسؤول التشغيل أو المالك" : "القرار للمالك");
  await refreshApprovals(now);

  let until: Date | null = null;
  if (d.action === "postpone") {
    until = d.until === "15m" || !d.until ? new Date(now.getTime() + 15 * 60_000) : d.until === "1h" ? new Date(now.getTime() + 3_600_000) : d.until === "morning" ? await morningAfter(now) : new Date(d.until);
    if (until <= now) throw new HttpError(400, "وقت التأجيل لازم يكون بالمستقبل");
  }
  // it must not end while it sleeps: the expiry moves past the moment it comes back
  const expiresAt = until ? expiryAfterPostpone({ expiresAt: found.expiresAt, createdAt: found.createdAt, until }) : found.expiresAt;
  const status = { approve: "approved", reject: "rejected", postpone: "postponed", cancel: "cancelled" }[d.action];
  const done = await db.approval.updateMany({
    // a request whose end has come is not answered, whether or not a sweep reached it yet (a backlog is ended a page at a time)
    where: { id, status: { in: ["pending", "postponed"] }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    data: { status, decidedBy: caller.id, decidedAt: now, decisionNote: d.note ?? null, chosenOption: d.option ?? (d.action === "approve" || d.action === "reject" ? d.action : null), postponedUntil: until, ...(until ? { expiresAt } : {}) },
  });
  if (!done.count) {
    // v7 · 1-B: a press that comes from another tab or a phone notice just as the request ends is answered the way a decided one is — with what happened to it
    let current = await db.approval.findUnique({ where: { id }, select: { status: true, expiresAt: true } });
    if (current && ["pending", "postponed"].includes(current.status) && current.expiresAt && current.expiresAt <= now) {
      await endApprovalWithRun(id, "time", now, undefined, { sweep: true }).catch((e) => console.error("approval end on press failed:", e instanceof Error ? e.message : e));
      current = await db.approval.findUnique({ where: { id }, select: { status: true, expiresAt: true } });
    }
    throw new HttpError(409, isEndedStatus(current?.status) ? `الطلب مش مفتوح — ${ENDED_WORD[current.status]}` : "الطلب مش مفتوح لهالقرار (انجاوب أو انتهى)");
  }
  await audit({ type: "user", id: caller.id }, "approval.decide", { type: "approval", id }, { after: { action: d.action, option: d.option, until: until?.toISOString() } });
  const decided = await db.approval.findUniqueOrThrow({ where: { id } });
  await afterDecision(decided, caller.id, now);
  return approvalView(decided);
}

/**
 * A decision that came from a step of a run puts the run back on its way (§8): approved → the step goes on and a request «كمّل من الخطوة N» goes to
 * the job's agent; rejected → the step is set aside and the request is for the step after it. A run that has ended, a step the job no longer has,
 * or any other answer (postpone · cancel) changes nothing here. A failure here never undoes the decision.
 */
async function afterDecision(a: Approval, userId: string, now: Date): Promise<void> {
  // D232: «أي منتج هاي الحملة؟» — the answer links the campaign to the product he picked
  if (a.kind === "product_pick") {
    try {
      await (await import("./product-pick")).applyProductPick(a, userId);
    } catch (e) {
      console.error("product pick failed:", e instanceof Error ? e.message : e);
    }
    return;
  }
  // step 13: «وقّف؟» — approved means the site pauses it now, as his own stop
  if (a.kind === "pause_request") {
    try {
      const done = await (await import("./pause-request")).applyPauseRequest(a, userId, now);
      // he said «وقّف» and it did not stop: he is told in red, never left thinking it is done
      if (!done && a.status === "approved") await db.alert.create({ data: { kind: "pause.failed", tone: "danger", text: `وافقت على الوقف بس ما انوقّف: ${a.title.replace(/^وقّف /, "").replace(/؟.*$/, "").slice(0, 80)}. وقّفو من الإعلانات.`, href: "/ads" } });
    } catch (e) {
      console.error("pause request failed:", e instanceof Error ? e.message : e);
    }
    return;
  }
  if (!a.runRef || !a.nodeId || !a.workflowKey || (a.status !== "approved" && a.status !== "rejected")) return;
  try {
    const wf = await db.workflow.findUnique({ where: { key: a.workflowKey } });
    if (!wf) return;
    const run = await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: a.runRef } } });
    if (!run || isTerminalRun(run.status)) return;
    const graph = GraphSchema.parse(wf.graph);
    // LEGO · L12: the gate of a piece in a run the site drives — its own answer (go on · stop · ask again · back to Claude), not a request to an agent
    const gate = graph.nodes.find((n) => n.id === a.nodeId);
    // «منفّذ بزر تأكيد»: the site's own confirm gate before a step it prepared — its own answer (the site runs the step · the run stops)
    if (a.kind === "task_confirm") {
      const { answerConfirm } = await import("./approval-gate");
      await answerConfirm(a, wf, userId, now);
      return;
    }
    if (gate?.piece === "approve" && (a.runRef.startsWith("site-") || wf.wake === "site_run")) {
      const { answerGate } = await import("./approval-gate");
      await answerGate(a, gate, wf, userId, now);
      return;
    }
    const steps = runSteps(graph);
    const at = steps.findIndex((n) => n.id === a.nodeId);
    if (at === -1) return;
    const target = a.status === "approved" ? steps[at] : steps[at + 1];
    const actor = { type: "user" as const, id: userId };
    // the step moves with the run in the same write: «queued» (waiting for the agent) or, when nothing is left to ask, «ok» — never «waiting», which would turn the step back into a gate
    const nodeUpdate = { id: a.nodeId, status: (a.status === "approved" ? "running" : "skipped") as "running" | "skipped", note: a.status === "approved" ? "المالك وافق" : "المالك رفض" };
    await logRun({ job: wf.key, ref: a.runRef, status: target ? "queued" : "ok", node: nodeUpdate, ...(target ? {} : { summary: "المالك رفض آخر خطوة" }) }, actor, "ui", now, { site: true });
    if (target) await createHandoff({ workflow: wf.key, kind: "resume", node: target.id, title: `كمّل من الخطوة ${steps.indexOf(target) + 1}: ${target.label}`.slice(0, 160), run_ref: a.runRef }, actor, now);
  } catch (e) {
    console.error("approval resume failed:", e instanceof Error ? e.message : e);
  }
}

/** «نفّذت هالقرار»: the agent says it carried a decision out; it is not offered to it again. Only a decided one can be acked. */
export async function ackApproval(id: string, actor: Actor, now = new Date()): Promise<ApprovalView> {
  const found = await db.approval.findUnique({ where: { id } });
  if (!found) throw new Refused("الطلب مش موجود");
  if (found.status === "pending" || found.status === "postponed") throw new Refused("الطلب لسا ما انقرر — ما في شي تنفّذه");
  if (!found.actedAt) {
    await db.approval.updateMany({ where: { id, actedAt: null }, data: { actedAt: now } });
    await audit(actor, "approval.ack", { type: "approval", id }, { after: { status: found.status } });
  }
  return approvalView(await db.approval.findUniqueOrThrow({ where: { id } }));
}
