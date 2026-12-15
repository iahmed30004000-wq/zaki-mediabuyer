/**
 * WORKFLOWS AND THEIR RUNS (v3 · F, v4 · A `log_run`, E). The jobs Claude runs are workflows the owner can see; when
 * Claude calls `log_run` the matching workflow moves — node by node — exactly as if a job runner reported it. The
 * workflow does not run anything here: it is the owner's window on the work, and the switch that can stop it (a disabled
 * workflow tells Claude so in the answer of every `log_run`).
 */
import { checkTaskLines } from "@/core/business-lines";
import { loadLines } from "./business-lines";
import { loadSheetFiles } from "./sheet-files";
import { randomBytes } from "node:crypto";
import { executorOf } from "@/core/executors";
import { z } from "zod";
import { PROOF_RULE, missingProofIds } from "@/server/proof-rule";
import { neverSentIds } from "./log-rule";
import { PROOF_KIND, syncProofRequest } from "./proof-request";
import { Prisma, type Workflow, type WorkflowRun } from "@prisma/client";
import { SheetTargetsSchema, normalizeTargets, sheetTargetsOf, sheetTargetsRefusal, type SheetTarget } from "@/core/sheet-target";
import { isActiveJob, missingWords, sheetGuardOn, sheetMissing, sheetVerdict, type SheetFacts } from "@/core/sheet-guard";
import { nextRuns, isValidCron } from "@/core/cron";
import { readWeek, runDays, weekdayOf, WeekSchema, type Week } from "@/core/week";
import { SEED_JOB_META } from "@/core/jobs";
import { refuseIfPrivate } from "@/core/push-rows";
import { isHttpsUrl } from "@/core/safe-url";
import { actorOwnsAssignee, leaseUntil } from "@/core/handoff";
import { answerExtras, planRun } from "@/core/run-log";
import { REPAIR_WINDOW_H, pickRepair } from "@/core/slot-repair";
import { canReadRunResult, nodeStatesFor, runMetricsFor, runTextFor } from "@/core/run-access";
import type { RoleKey } from "@/core/roles";
import { isTerminalRun, type RunView as CoreRunView } from "@/core/run-state";
import { needsLaptop } from "@/core/laptop-marker";
import { overlapMessage, overlapsOf } from "@/core/slot-overlap";
import { summaryBookOf, summaryPickRefusal } from "@/core/summary-source";
import { expectedOf } from "@/core/task-window";
import { DEFAULT_HAS, NEEDS, hasSettingOf, scheduleVerdict, type Need } from "@/core/needs";
import { getSetting } from "./settings";
import { stoppedForLaptop } from "@/core/stuck-rule";
import { APPROVAL_ENDS } from "@/core/approval-end";
import { AGENT_RUN_STATUSES, EXECUTORS, agentDoerRefusal, assigneeOfExecutor, GraphSchema, NODE_STATUSES, PERMISSIONS, SEED_WORKFLOWS, type NodeStates, type RunStatus, type WfGraph, type WfNode } from "@/core/workflow";
import { eventSlots, eventWords, validateEvent } from "@/core/triggers";
import { CardsInput, cardTexts, normalizeCards, type CardBuiltBy } from "@/core/result-cards";
import { resolveCardNames, writeCardRows, type CardNames } from "./result-cards";
import { diffText, ensureLayout, graphDiff, isChanged, templateOf } from "@/core/workflow-edit";
import { mergeOwnerEdited, ownerEditedFields } from "@/core/push-jobs";
import { SOURCES_PER_TASK, TYPES_PER_TASK, cleanKeyList } from "@/core/result-types";
import { recordMeasured, startingColumns, startingWindowFor } from "./task-window";
import { GRACE_MIN_RANGE, SILENCE_MIN_RANGE } from "@/core/task-window";
import { MAX_JOB_RULES, StepMinSchema, sheetChangedSteps, sheetMark, sheetOnlyChange, sheetRefusal } from "@/core/job-sheet";
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { rememberSlotValues } from "./lego";
import { emit } from "./events";
import { loadJob, nextJobNumber, withNumberLock } from "./job-map";
import { nameKey, topicRows } from "@/core/telegram-topics";
import { loadBook } from "./topics";
import { loadPlaces } from "./places";
import { MAX_PLACES_PER_TASK, checkPlaces, refusedField } from "@/core/places";

const json = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * Adds the seeded jobs that are missing. Never touches one that exists — what the owner edited stays his. It is for a database that is EMPTY
 * (`prisma/seed.ts` and the demo scripts call it): no read and no write of the site calls it any more — the map in the database is the one
 * map (docs/rebuild-v6/01-model.md §12).
 */
export async function ensureSeeded(client: Pick<typeof db, "workflow"> = db): Promise<number> {
  const r = await client.workflow.createMany({
    data: SEED_WORKFLOWS.map((s) => ({ key: s.key, name: s.name, description: s.description, schedule: s.schedule, executor: s.executor, assigneeKey: assigneeOfExecutor(s.executor), dataSource: "mcp", permission: s.permission, graph: json(s.graph), ...(SEED_JOB_META[s.key] ?? {}) })),
    skipDuplicates: true,
  });
  return r.count;
}

export interface RunView extends CoreRunView {
  id: string;
  ref: string;
  trigger: string;
  source: string;
  metrics: Record<string, unknown> | null;
  artifacts: { label: string; url?: string; text?: string }[] | null;
  summary: string | null;
  /** the full report, when the job sent one */
  report: string | null;
  doneBy: string | null;
  graphVersion: number | null;
}

export const runView = (r: WorkflowRun): RunView => ({
  id: r.id,
  ref: r.ref,
  status: r.status,
  trigger: r.trigger,
  source: r.source,
  startedAt: r.startedAt.toISOString(),
  finishedAt: r.finishedAt?.toISOString() ?? null,
  scheduledFor: r.scheduledFor?.toISOString() ?? null,
  heartbeatAt: r.heartbeatAt?.toISOString() ?? null,
  endReason: r.endReason,
  doneBy: r.doneBy,
  graphVersion: r.graphVersion,
  summary: r.summary,
  metrics: (r.metrics as RunView["metrics"]) ?? null,
  artifacts: (r.artifacts as RunView["artifacts"]) ?? null,
  nodeStates: (r.nodeStates as unknown as NodeStates) ?? {},
  report: r.report,
});

const NodeUpdate = z
  .object({
    id: z.string().trim().min(1).max(40),
    status: z.enum(NODE_STATUSES),
    note: z.string().trim().max(200).optional(),
    error: z.string().trim().max(300).optional().describe("ليش فشلت الخطوة (سطر، بلا بيانات زبائن)"),
    proof: z.string().trim().max(300).optional().describe("الدليل إنو الخطوة صارت فعلاً: رابط أو رقم أو جملة قصيرة (بلا بيانات زبائن). خطوة done بلا proof ولا note بتبقى رمادي «ما وصل تأكيد»"),
  })
  .strict();
const iso = z.string().trim().min(8).max(40);

export const LogRunInput = z
  .object({
    job: z.string().trim().min(1).max(60).describe("مفتاح الورك فلو، مثلاً daily-check أو night-round"),
    ref: z.string().trim().min(1).max(80).optional().describe("معرّف التشغيل من عندك — لازم، ونفس المعرّف بيحدّث نفس التشغيل (استعمله لتحديثات الخطوات). بلا ref التسجيل بينرفض"),
    status: z.enum(AGENT_RUN_STATUSES).optional().describe("running · ok · failed · waiting · skipped — الافتراضي running. تشغيل خلص (ok/failed/skipped) ما بينفتح من جديد بـ running"),
    trigger: z.enum(["schedule", "manual", "event"]).optional(),
    started_at: iso.optional(),
    finished_at: iso.optional(),
    scheduled_for: iso.optional().describe("الموعد اللي هالتشغيل جواب عليه (ISO) — بيربط التشغيل بموعده"),
    heartbeat: z.boolean().optional().describe("true: لسا شغّال — للتشغيل الطويل، كل 20 دقيقة"),
    summary: z.string().trim().max(300).optional().describe("سطر واحد: شو صار"),
    report: z.string().trim().max(6000).optional().describe("نص التقرير الكامل للتشغيل (لحد 6000 حرف) — بيظهر بصفحة التقرير"),
    metrics: z.record(z.string(), z.union([z.number().finite(), z.string().max(80)])).optional().describe("أرقام التشغيل {الاسم: القيمة} (حتى 30)"),
    artifacts: z.array(z.object({ label: z.string().trim().min(1).max(80), url: z.string().trim().max(300).regex(/^https:\/\//i, "الرابط لازم يبدأ بـ https://").optional(), text: z.string().trim().max(500).optional() }).strict()).max(10).optional(),
    cards: CardsInput.optional().describe("نتيجة التشغيل كبطاقات (حتى 10): كل بطاقة شي واحد بيقدر الشخص يتصرّف فيه — title (60 حرف) + type اختياري (نوع النتيجة باسمو من أنواع المهمة) + sources اختياري (حتى 3 أسماء مصادر: وين لقيت هالشي) + links اختياري (حتى 3 روابط https) + kind اختياري للقديم (supplier|competitor|product_idea|reference_links|influencer|watch_alert|ads_round|summary) + حتى 3 حقائق {label,value,source} + warn اختياري + details رابط https. بلا أرقام هاتف ولا بيانات زباين. تشغيل خلص ما بتتغيّر بطاقاته"),
    node: NodeUpdate.optional().describe("حالة خطوة وحدة: {id, status: running|done|failed|waiting|handoff|approval|skipped, note, error, proof}. " + PROOF_RULE),
    nodes: z.array(NodeUpdate).max(40).optional().describe("حالة عدّة خطوات مرة وحدة"),
    create_if_missing: z.boolean().optional().describe("أنشئ الورك فلو إذا المفتاح جديد (حروف صغيرة وشرطات)"),
    run_id: z.string().trim().min(1).max(40).optional().describe("معرّف التشغيل عند الموقع (id، مش ref) — بيحلّ محلّ ref لتشغيل قديم ما بتعرف الـref تبعه"),
    close: z.literal(true).optional().describe("true مع run_id (أو ref): سكّر التشغيل — بيصير «انتخطّت» بلا ما تكمّل الخطوات اللي بعده، والطلبات المفتوحة إله بتنسكّر. لتشغيل قديم عالق"),
    country: z.string().trim().min(1).max(8).optional().describe("T11: البلد اللي إنت شغّال عليه (SY · JO… أو all). التشغيل بينسجّل دايماً؛ الجواب بيقلك بلد المهمة وبيحذّرك لو غير"),
  })
  .strict();
export type LogRunInputT = z.infer<typeof LogRunInput>;

export class UnknownJob extends Error {
  constructor(public known: string[]) {
    super("unknown job");
  }
}
export class RunRefused extends Error {}

/** v7 · step 4-B: the saved time lands on another task's of the same doer — told BEFORE the save, the owner saves again with `overlapOk` (nothing is refused for good). */
export class SlotOverlap extends Error {
  constructor(message: string, readonly names: string[]) {
    super(message);
  }
}

/** Who to write as the one who logged: the token's agent when it has one; the owner when he did it from the site; the site for its own writes. */
export const doneByOf = (actor: Actor, actorKey?: string | null): string | null => actorKey ?? (actor.type === "system" ? "site" : actor.type === "user" ? "owner" : null);

export interface LogRunResult {
  run: RunView;
  workflow: { key: string; name: string; enabled: boolean };
  created: boolean;
  /** the steps the owner switched off: the agent skips them (W-15) */
  disabled_steps: string[];
  /** the owner cancelled this run: the agent stops */
  stop: boolean;
  /** when the owner last changed a standing order (the agent re-reads its orders when this is newer than what it knows) */
  orders_changed_at: string | null;
  /** D214: the steps of this call reported done with neither a proof nor a note — the record is kept, the agent is asked to send them again with a proof */
  missing_proof: string[];
  /** D216: the run ended `ok` and these steps of `get_jobs` were never sent (the site only guessed them done) — empty for any other status */
  missing_steps: string[];
  /** D239: the run had ended with cards and this call's `cards` were not applied — an ended run's cards are not rewritten */
  cards_locked: boolean;
}

/**
 * Records a run (or an update of one) and moves its workflow's steps. Idempotent by (job, ref), in ONE transaction that takes a lock on the
 * run, so two calls at the same moment are written one after the other and neither is lost. A call without `ref` is refused (every call used to
 * open a run of its own). What the run may become is `planRun`'s (src/core/run-log.ts); this writes it, and — when the run ended — closes
 * every request that was still open for it.
 */
export type LogRunCall = Omit<LogRunInputT, "status"> & { status?: RunStatus };

export async function logRun(input: LogRunCall, actor: Actor, source: "mcp" | "worker" | "ui" | "n8n", now = new Date(), opts: { actorKey?: string | null; site?: boolean; endReason?: string; /** v7 · step 6: set by the site's own card jobs only — the job and the sources of the numbers on the cards */ builtBy?: CardBuiltBy } = {}): Promise<LogRunResult> {
  // v7 · step 6: a card built by the site's own code always says where it came from (an agent's never does)
  if (opts.site && input.cards?.length && !opts.builtBy) throw new RunRefused("cards: بطاقة من كود الموقع لازم تسمّي مصدرها");
  if (!input.ref) throw new RunRefused("ref: لازم ref ثابت لكل تشغيل (نفس الـ ref بيحدّث نفس التشغيل). ابعته بأول نداء، وكرّره بكل تحديث.");
  const updates = [...(input.nodes ?? []), ...(input.node ? [input.node] : [])];
  const refusal = refuseIfPrivate(input.summary, input.report, ...Object.values(input.metrics ?? {}).map(String), ...(input.artifacts ?? []).flatMap((a) => [a.label, a.url, a.text]), ...cardTexts(input.cards ?? []), ...updates.flatMap((u) => [u.note, u.error, u.proof]));
  if (refusal) throw new RunRefused(refusal);
  if (input.metrics && Object.keys(input.metrics).length > 30) throw new RunRefused("metrics: حتى 30 رقم");
  for (const c of input.cards ?? []) for (const u of [c.details, c.image, ...(c.links ?? [])]) if (u && !isHttpsUrl(u)) throw new RunRefused("cards: الرابط لازم https:// صريح (بلا اسم مستخدم)");
  for (const a of input.artifacts ?? []) if (a.url && !isHttpsUrl(a.url)) throw new RunRefused("artifacts: الرابط لازم https:// صريح (بلا اسم مستخدم)");

  const ref = input.ref;
  // v7 · 9-A2 (D273): the type and the sources the cards name become keys BEFORE the run is written (a name nobody met is fenced, and created «new» for the owner's eyes only; a task that declares its types takes only those)
  let cardNames: CardNames | null = null;
  if (input.cards?.length) {
    const wfRow = await db.workflow.findUnique({ where: { key: input.job }, select: { id: true, resultTypes: true } });
    // the cards of a run that has ended are not rewritten: nothing is resolved (or created) for them either
    const prior = wfRow ? await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wfRow.id, ref } }, select: { status: true, cards: true } }) : null;
    if (!(prior && isTerminalRun(prior.status) && prior.cards)) {
      const resolved = await resolveCardNames(input.cards, { resultTypes: wfRow?.resultTypes ?? [] }, opts.site ? "site" : "agent");
      if (!resolved.ok) throw new RunRefused(resolved.sentence);
      cardNames = resolved.names;
    }
  }
  // LEGO · L13: an agent cut from the system of a piece does not log that piece as running or done — the piece is marked and goes to the fallback (Claude, then the owner), and the agent is told
  if ((source === "mcp" || source === "n8n") && opts.actorKey && updates.some((u) => u.status === "running" || u.status === "done")) {
    const wf0 = await loadJob(input.job);
    const parsed = wf0 ? GraphSchema.safeParse(wf0.graph) : null;
    if (wf0 && parsed?.success) {
      const { cutLinkFor } = await import("./reach-guard");
      for (const u of updates) {
        if (u.status !== "running" && u.status !== "done") continue;
        const cut = await cutLinkFor(opts.actorKey, parsed.data.nodes.find((n) => n.id === u.id));
        if (!cut) continue;
        const to = cut.fallback === "owner" ? "المالك" : "Claude";
        const { createHandoff } = await import("./handoffs");
        await createHandoff({ workflow: wf0.key, kind: "needs_input", node: u.id, assignee: cut.fallback, title: `${cut.say}`.slice(0, 160), need: cut.say.slice(0, 500), run_ref: ref }, { type: "system", id: "reach-guard" }, now).catch(() => undefined);
        await logRun({ job: wf0.key, ref, node: { id: u.id, status: "failed", note: `${cut.say} — راحت لـ${to}`.slice(0, 200) } }, { type: "system", id: "reach-guard" }, "ui", now, { site: true }).catch(() => undefined);
        throw new RunRefused(`${cut.say}. ما بتنفع تنفّذها — راحت لـ${to}.`);
      }
    }
  }
  const out = await db.$transaction(
    async (tx) => {
      // one run at a time: a second call for the same (job, ref) waits here until the first is written
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`run:${input.job}:${ref}`}))`;
      // a key that was merged into another job leads to it
      let wf: Workflow | null = await loadJob(input.job, tx);
      let createdWorkflow = false;
      if (!wf && input.create_if_missing) {
        if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(input.job)) throw new RunRefused("job: حروف إنجليزية صغيرة وأرقام وشرطات بس");
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"jobs:number"}))`;
        const graph: WfGraph = { nodes: [{ id: "start", type: "trigger", label: "بداية", executor: "system", permission: "green" }, { id: "work", type: "step", label: input.job, executor: "claude_mcp", dataSource: "mcp", permission: "green" }], edges: [{ from: "start", to: "work" }] };
        wf = await tx.workflow.create({ data: { key: input.job, name: input.job, executor: "claude_mcp", dataSource: "mcp", permission: "green", assigneeKey: "claude", graph: json(graph), number: await nextJobNumber(tx) } });
        createdWorkflow = true;
      }
      if (!wf) throw new UnknownJob((await tx.workflow.findMany({ where: { archivedAt: null }, select: { key: true }, orderBy: { key: "asc" } })).map((w) => w.key));

      const currentGraph = GraphSchema.parse(wf.graph);
      const existing = await tx.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref } } });
      // a run is drawn from the steps it began with: an older run keeps reading its own
      let runGraph = currentGraph;
      if (existing?.graphVersion != null && existing.graphVersion !== wf.version) {
        const v = await tx.workflowVersion.findUnique({ where: { workflowId_version: { workflowId: wf.id, version: existing.graphVersion } } });
        const parsed = v ? GraphSchema.safeParse(v.graph) : null;
        if (parsed?.success) runGraph = parsed.data;
      }

      // a «missed» row met by the doer under the slot's own reference is a slot still waiting for its answer (it moves like a queued one: «running» is allowed, not refused as «ended»)
      const plan = planRun({
        existing: existing
          ? { status: existing.status === "missed" && !opts.site ? "queued" : existing.status, startedAt: existing.startedAt, finishedAt: existing.finishedAt, trigger: existing.trigger, scheduledFor: existing.scheduledFor, heartbeatAt: existing.heartbeatAt, doneBy: existing.doneBy, endReason: existing.endReason, graphVersion: existing.graphVersion, nodeStates: (existing.nodeStates as unknown as NodeStates) ?? {} }
          : null,
        input: { status: input.status, trigger: input.trigger, started_at: input.started_at, finished_at: input.finished_at, scheduled_for: input.scheduled_for, heartbeat: input.heartbeat, updates },
        runGraph,
        currentGraph,
        version: wf.version,
        now,
        actorKey: doneByOf(actor, opts.actorKey),
        site: opts.site,
        endReason: opts.endReason,
        job: { kind: wf.kind, schedule: wf.schedule, runsAt: wf.runsAt, endsAt: wf.endsAt, graceMin: wf.graceMin, weekdays: runDays(wf.week) },
      });
      if (!plan.ok) throw new RunRefused(plan.error);

      // the slot's own reference (the routine is handed it): the late word lands on the «missed» row itself — it reads «تمّت · متأخرة» from the real start, and the notice goes the same way
      const lateOwn = !!existing && existing.status === "missed" && !opts.site;
      const cardsToWrite = input.cards && !(existing && isTerminalRun(existing.status) && existing.cards) ? normalizeCards(input.cards, opts.site ? (opts.builtBy ?? null) : null) : null;
      const data = {
        ...plan.data,
        ...(lateOwn ? { startedAt: input.started_at ? new Date(input.started_at) : now } : {}),
        nodeStates: json(plan.data.nodeStates),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.report !== undefined ? { report: input.report } : {}),
        ...(input.metrics ? { metrics: json(input.metrics) } : {}),
        ...(input.artifacts ? { artifacts: json(input.artifacts) } : {}),
        // D239 (08 §8): the cards of a run that has ended are not rewritten — a request a person made from a card keeps pointing at what that person saw
        ...(cardsToWrite ? { cards: json(cardsToWrite) } : {}),
      };
      // v7 · 1-A — ONE RECORD PER SLOT: a run that comes for a slot the site already wrote «فاتت» repairs THAT row (it takes the doer's reference, so its later words land on it too),
      // however it named the slot. The clock's own writes (`site`) never repair: they are the ones that write the «فاتت».
      let repaired: { id: string; was: { id: string; scheduledFor: Date | null; ref: string; startedAt: Date } } | null = null;
      if (!existing && !opts.site && plan.data.trigger === "schedule" && wf.kind !== "manual") {
        // narrow: a doer that names its slot needs only the rows near it; one that does not needs the latest missed rows before its start
        const named = input.scheduled_for ? plan.data.scheduledFor : null;
        const tolMs = wf.graceMin * 60_000;
        const near = named ? { gte: new Date(named.getTime() - tolMs), lte: new Date(named.getTime() + tolMs) } : { gte: new Date(now.getTime() - REPAIR_WINDOW_H * 3_600_000), lte: plan.data.startedAt };
        // «missed» rows, and the queued row the clock opened when it asked the doer to log (`ask_log`: its reference is the slot's own) — the doer that came under another reference answers that one too
        const missed = await tx.workflowRun.findMany({ where: { workflowId: wf.id, OR: [{ status: "missed" }, { status: "queued", ref: { startsWith: "slot-" } }], scheduledFor: near }, select: { id: true, scheduledFor: true, ref: true, startedAt: true }, orderBy: { scheduledFor: "desc" }, take: named ? 5 : 20 });
        if (missed.length) {
          const slotJob = { kind: wf.kind, schedule: wf.schedule, runsAt: wf.runsAt, endsAt: wf.endsAt, graceMin: wf.graceMin, weekdays: runDays(wf.week) };
          // a doer that names no slot may only repair the slot of a job that is its own (or its fallback's): a throwaway ref must not silence another agent's miss
          const mine = !!input.scheduled_for || !wf.assigneeKey || actorOwnsAssignee(opts.actorKey, wf.assigneeKey) || (!!wf.fallbackKey && actorOwnsAssignee(opts.actorKey, wf.fallbackKey)) || source === "ui";
          const hit = !mine ? null : pickRepair(slotJob, { trigger: plan.data.trigger, scheduledFor: input.scheduled_for ? plan.data.scheduledFor : null, startedAt: plan.data.startedAt }, missed.map((m) => ({ id: m.id, scheduledFor: m.scheduledFor! })));
          if (hit) repaired = { id: hit.id, was: missed.find((m) => m.id === hit.id)! };
        }
      }
      // two late runs under different references can read the same «missed» row: only the one whose write still finds it «missed» repairs it, the other is a row of its own
      if (repaired) {
        // the row keeps its slot (`scheduledFor`): a doer that named none must not wipe it, or the clock would write «فاتت» for the same slot again
        const won = await tx.workflowRun.updateMany({ where: { id: repaired.id, status: { in: ["missed", "queued"] } }, data: { ...data, scheduledFor: repaired.was.scheduledFor, ref, source, summary: input.summary ?? null, report: input.report ?? null } });
        if (!won.count) repaired = null;
      }
      const run = existing
        ? await tx.workflowRun.update({ where: { id: existing.id }, data })
        : repaired
          ? await tx.workflowRun.findUniqueOrThrow({ where: { id: repaired.id } })
          : await tx.workflowRun.create({ data: { workflowId: wf.id, ref, source, ...data } });
      // v7 · 9-A2 (D273): the cards become rows (and their sources, and the tally) in the run's own transaction; an ended run's cards are not rewritten, so no row is either
      // an empty list replaces the run's cards with none: its rows go with it (the two do not drift)
      if (cardsToWrite && !cardsToWrite.length) await tx.resultCard.deleteMany({ where: { workflowId: wf.id, runId: run.id } });
      if (cardsToWrite?.length && cardNames) await writeCardRows(tx, { workflowId: wf.id, runId: run.id, runFailed: run.status === "failed", at: now }, cardsToWrite, input.cards!, cardNames);
      // the notice raised for the miss goes with it, if the hour's digest has not carried it yet (nothing is sent twice, nothing stale is sent)
      const repairedId = repaired?.id ?? (lateOwn ? existing!.id : null);
      if (repairedId) await tx.notification.deleteMany({ where: { audience: "owner", key: `run.missed:${repairedId}`, sentAt: null } });

      // the match is by task and slot, not by the reference alone: a doer that logged under a reference of its own still closes the request for the slot it answered
      // only the clock's own «run it» request for that slot (`manual_run`: an owner's `needs_input` on the same slot is another matter), and only one nobody took (`open`): one another agent has claimed is theirs, and ends by its own reference or its lease
      if ((plan.closeRequests || repairedId) && run.scheduledFor) await tx.handoff.updateMany({ where: { workflowKey: wf.key, status: "open", kind: "manual_run", scheduledFor: run.scheduledFor }, data: { status: "done", doneBy: opts.actorKey ?? "auto", doneAt: now, resultNote: isTerminalRun(run.status) ? "انتهى التشغيل" : "اشتغلت" } });
      if (plan.closeRequests) {
        // the run ended: a request for it that is still open has nothing left to ask
        // D216: the request for a missing proof outlives the run — it closes when the proof arrives
        await tx.handoff.updateMany({ where: { workflowKey: wf.key, runRef: ref, status: { in: ["open", "claimed"] }, kind: { not: PROOF_KIND } }, data: { status: "done", doneBy: "auto", doneAt: now, resultNote: "انتهى التشغيل" } });
      } else if (!isTerminalRun(run.status)) {
        // the one who took it has spoken: its lease starts again
        await tx.handoff.updateMany({ where: { workflowKey: wf.key, runRef: ref, status: "claimed" }, data: { leaseUntil: leaseUntil(now, wf.maxRunMin) } });
      }
      const orders = await tx.standingOrder.aggregate({ _max: { updatedAt: true } });
      return { run, wf, created: plan.created && !repaired, repaired: repaired ? { ref: repaired.was.ref, scheduledFor: repaired.was.scheduledFor, startedAt: repaired.was.startedAt } : lateOwn ? { ref: existing!.ref, scheduledFor: existing!.scheduledFor, startedAt: existing!.startedAt } : null, stop: plan.stop, createdWorkflow, currentGraph, ordersAt: orders._max.updatedAt, was: existing?.status ?? (repaired ? "missed" : null), cardsLocked: !!input.cards && !!existing && isTerminalRun(existing.status) && !!existing.cards };
    },
    { timeout: 15_000 },
  );

  if (out.createdWorkflow) await audit(actor, "workflow.create", { type: "workflow", id: out.wf.id }, { after: { key: out.wf.key, via: "log_run" } });
  // the repair hides the miss from the screens, so the audit row is where it stays visible: what the row was, and when the doer really came
  if (out.repaired) await audit(actor, "workflow.late_repair", { type: "workflow_run", id: out.run.id }, { before: { status: "missed", ref: out.repaired.ref, scheduledFor: out.repaired.scheduledFor?.toISOString() ?? null, startedAt: out.repaired.startedAt.toISOString() }, after: { job: out.wf.key, status: out.run.status, ref, at: now.toISOString() } });
  await audit(actor, "workflow.log_run", { type: "workflow_run", id: out.run.id }, { after: { job: out.wf.key, status: out.run.status, summary: input.summary } });
  // the run ended by the agent's word (or the owner's button): the owner hears of a failure — and of a success, when the job asks to be told (§10). Once per run.
  if ((out.run.status === "failed" || out.run.status === "ok") && out.was !== out.run.status) {
    const failed = out.run.status === "failed";
    const bad = Object.values((out.run.nodeStates as unknown as NodeStates) ?? {}).find((n) => n.status === "failed" && n.error)?.error;
    // v7 · 1-B: a run that «failed» only because a step needs the owner's computer is not a failure: one quiet notice a day, in its own word
    const laptop = failed && needsLaptop(out.run.nodeStates as unknown as NodeStates);
    await emit({ kind: failed ? "run.failed" : "run.done", runId: out.run.id, jobKey: out.wf.key, jobName: out.wf.name, scheduledFor: out.run.scheduledFor ?? now, detail: failed ? (bad ?? out.run.summary) : out.run.summary, who: null, ...(laptop ? { laptop: true } : {}) }, out.wf.notifyOn);
  }
  // v7 · step 2: a run that ended well moves the task's measured length (stored on the task: the clock and the lists read it from there)
  if (out.run.status === "ok" && out.was !== "ok") {
    await recordMeasured(out.wf.id);
    // a task that ran well again ends its problems (a run the stuck rule itself asked for does not)
    await import("./stuck-rule").then((m) => m.closeProblems(out.wf.key, ref, now)).catch((e) => console.error("close problems failed:", e instanceof Error ? e.message : e));
  }
  // v7 · 3-B: a step an awake doer logged as failed is stuck: the site opens ONE request about it (the rule is off until the owner turns it on, then it only counts)
  if (out.run.status === "failed" && out.was !== "failed" && !opts.site && (source === "mcp" || source === "n8n")) {
    if (!stoppedForLaptop(out.run.nodeStates as never)) {
      await import("./stuck-rule").then((m) => {
        const failed = m.stoppedStepOf(out.run.nodeStates);
        return m.noteStuck({ jobKey: out.wf.key, nodeId: failed?.[0] ?? null, slot: out.run.scheduledFor?.toISOString() ?? ref, cause: "failed", doerKey: opts.actorKey ?? null, runRef: ref, report: { logged: out.run.summary, lastError: failed?.[1]?.error ?? null }, now });
      }).catch((e) => console.error("stuck rule failed:", e instanceof Error ? e.message : e));
    }
  }
  // D216: a run an agent ended `ok` that still owes a proof (or steps never sent) keeps ONE request open for the doer; the record itself was written as it came
  const states = (out.run.nodeStates as unknown as NodeStates) ?? {};
  if ((source === "mcp" || source === "n8n") && !opts.site) await syncProofRequest(out.run, out.wf, out.currentGraph, opts.actorKey ?? null, actor, now).catch((e) => console.error("proof request failed:", e instanceof Error ? e.message : e));
  return {
    run: runView(out.run),
    workflow: { key: out.wf.key, name: out.wf.name, enabled: out.wf.enabled },
    created: out.created,
    ...answerExtras(out.currentGraph, out.stop),
    orders_changed_at: out.ordersAt?.toISOString() ?? null,
    missing_proof: missingProofIds(updates, states),
    missing_steps: out.run.status === "ok" ? neverSentIds(out.currentGraph, states) : [],
    cards_locked: out.cardsLocked,
  };
}

// ───────────────────────────── what the screens read ─────────────────────────────

export interface WorkflowCard {
  id: string;
  key: string;
  name: string;
  description: string | null;
  schedule: string | null;
  executor: string;
  dataSource: string;
  permission: string;
  enabled: boolean;
  version: number;
  /** when it was last saved (ISO) — a page sends it back as `baseUpdatedAt` */
  updatedAt: string;
  graph: WfGraph;
  nextRun: string | null;
  /** «الأيام», when the task has them */
  week?: Week | null;
  lastRun: RunView | null;
  /** a run that is going on right now (started in the last 6 hours and not finished) */
  live: RunView | null;
  /** the place on the map (docs/rebuild/04-work.md §2) */
  number: number | null;
  domain: string;
  kind: string;
  scheduleText: string | null;
  runsAt: string | null;
  endsAt: string | null;
  finishedAt: string | null;
  runsFrom: string | null;
  origin: string | null;
  touches: string[];
  talksTo: string[];
  note: string | null;
  advice: string | null;
  adviceText: string | null;
  decision: string | null;
  decidedAt: string | null;
  source: string;
  /** who wakes it (self · site · site_run) and how long the site waits before it says «فاتت» / «انقطعت» (v6) */
  wake: string;
  graceMin: number;
  maxRunMin: number;
  /** v7 · step 2: the silence limit the owner typed (null = it follows the task's length), and the measured length with how many good runs it is the mean of */
  silenceMin: number | null;
  measuredMin: number | null;
  measuredRuns: number | null;
  assigneeKey: string | null;
  /** the fields the owner edited by hand: the agent's map does not write over them */
  ownerEdited: string[];
  /** what the owner wants to hear about: missed · stuck · failed · done */
  notifyOn: string[];
  /** the job the site itself carries out (docs/rebuild-v6/01-model.md §9), or null */
  recipe: string | null;
  /** T10 · D169 — the task sheet: the rules special to this task (full text) and the minutes it should take (by hand); null = not written */
  rules: string | null;
  expectedMin: number | null;
  /** v7 · 1-B: the owner's choice of how long a request of this task lives (null = the default) */
  approvalEnds: string | null;
  needs: string | null;
  /** v7 · step 4-C: the summary it publishes and where its numbers come from (both or neither) */
  summaryName: string | null;
  summarySource: string | null;
  /** T9: the key of the Telegram topic its results go to */
  resultTopic: string | null;
  /** v7 · 9-A (D269): the types its results come under, the sources it may use (keys), and who asked for it (schedule · owner) */
  resultTypes: string[];
  resultSources: string[];
  requestedBy: string;
  /** v7 · 9-C (D280): the keys of its business lines, or ["all"] = «عام»; empty = «بلا خط» */
  lines: string[];
  /** T10 · D174 — where the task works: its countries, its store and its pages */
  countries: string[];
  storeKey: string | null;
  pageKeys: string[];
  /** D222 — the file + tab of the sheet its result goes to, one entry per country */
  sheetTargets: SheetTarget[];
}

const LIVE_HOURS = 6;

/** The next moment of a schedule that falls on one of the task's days. */
function nextOnItsDays(schedule: string, days: number[] | null, now: Date): Date | undefined {
  return days ? nextRuns(schedule, now, 200, 15).find((d) => days.includes(weekdayOf(d))) : nextRuns(schedule, now, 1)[0];
}

/** Every sentence of «الأيام», for the privacy check. */
const weekTexts = (w: Week): string[] => [...Object.values(w.days).flatMap((d) => [d?.text ?? "", ...(d?.steps ?? [])]), ...(w.topics?.list ?? [])];

/**
 * Every workflow with its last run, the run that is moving now, and when it runs next (the Amman clock). A fixed number of queries whatever the number of
 * jobs (W-20): the jobs, the newest start of each, those runs, and the runs that are going now. `only` asks for one job (what a save answers with).
 */
export async function listWorkflows(now = new Date(), only?: { key: string }): Promise<WorkflowCard[]> {
  const rows = await db.workflow.findMany({ where: { archivedAt: null, ...(only ? { key: only.key } : {}) }, orderBy: [{ enabled: "desc" }, { name: "asc" }] });
  rows.sort((a, b) => Number(b.enabled) - Number(a.enabled) || (a.number ?? 9999) - (b.number ?? 9999) || a.name.localeCompare(b.name));
  if (!rows.length) return [];
  const ids = rows.map((w) => w.id);
  const since = new Date(now.getTime() - LIVE_HOURS * 3_600_000);
  const newest = await db.workflowRun.groupBy({ by: ["workflowId"], where: { workflowId: { in: ids } }, _max: { startedAt: true } });
  const [lasts, lives] = await Promise.all([
    newest.length ? db.workflowRun.findMany({ where: { OR: newest.filter((n) => n._max.startedAt).map((n) => ({ workflowId: n.workflowId, startedAt: n._max.startedAt as Date })) } }) : Promise.resolve([] as WorkflowRun[]),
    db.workflowRun.findMany({ where: { workflowId: { in: ids }, status: { in: ["running", "waiting"] }, startedAt: { gte: since } }, orderBy: { startedAt: "desc" } }),
  ]);
  const lastOf = new Map<string, WorkflowRun>();
  for (const r of lasts) if (!lastOf.has(r.workflowId) || r.createdAt > lastOf.get(r.workflowId)!.createdAt) lastOf.set(r.workflowId, r);
  const liveOf = new Map<string, WorkflowRun>();
  for (const r of lives) if (!liveOf.has(r.workflowId)) liveOf.set(r.workflowId, r);
  return rows.map((w) => {
    const last = lastOf.get(w.id);
    const live = liveOf.get(w.id);
    const graph = GraphSchema.safeParse(w.graph);
    return {
      id: w.id,
      key: w.key,
      name: w.name,
      description: w.description,
      schedule: w.schedule,
      executor: w.executor,
      dataSource: w.dataSource,
      permission: w.permission,
      enabled: w.enabled,
      version: w.version,
      updatedAt: w.updatedAt.toISOString(),
      graph: graph.success ? graph.data : { nodes: [], edges: [] },
      nextRun: w.enabled && w.schedule && isValidCron(w.schedule) ? (nextOnItsDays(w.schedule, runDays(w.week), now)?.toISOString() ?? null) : null,
      week: readWeek(w.week),
      lastRun: last ? runView(last) : null,
      live: live ? runView(live) : null,
      number: w.number,
      domain: w.domain,
      kind: w.kind,
      scheduleText: w.scheduleText,
      runsAt: w.runsAt?.toISOString() ?? null,
      endsAt: w.endsAt?.toISOString() ?? null,
      finishedAt: w.finishedAt?.toISOString() ?? null,
      runsFrom: w.runsFrom,
      origin: w.origin,
      touches: w.touches,
      talksTo: w.talksTo,
      note: w.note,
      advice: w.advice,
      adviceText: w.adviceText,
      decision: w.decision,
      decidedAt: w.decidedAt?.toISOString() ?? null,
      source: w.source,
      wake: w.wake,
      graceMin: w.graceMin,
      maxRunMin: w.maxRunMin,
      silenceMin: w.silenceMin,
      measuredMin: w.measuredMin,
      measuredRuns: w.measuredRuns,
      assigneeKey: w.assigneeKey,
      ownerEdited: w.ownerEdited,
      notifyOn: w.notifyOn,
      recipe: w.recipe,
      rules: w.rules,
      expectedMin: w.expectedMin,
      approvalEnds: w.approvalEnds,
      needs: w.needs,
      summaryName: w.summaryName ?? null,
      summarySource: w.summarySource ?? null,
      resultTopic: w.resultTopic,
      resultTypes: w.resultTypes ?? [],
      resultSources: w.resultSources ?? [],
      requestedBy: w.requestedBy ?? "schedule",
      lines: w.lines ?? [],
      countries: w.countries ?? [],
      storeKey: w.storeKey ?? null,
      pageKeys: w.pageKeys ?? [],
      sheetTargets: sheetTargetsOf(w.sheetTargets),
    };
  });
}

/** One run as the role looking may read it: the result needs the area of the job; the money text, the numbers and the steps' notes go without `money.view` (D268). Role null = a job or a door with no cookie: all of it. */
export function runViewFor(role: RoleKey | null, v: RunView, domain: string): RunView {
  if (!role) return v;
  if (!canReadRunResult(role, domain)) return { ...v, summary: null, report: null, metrics: null, artifacts: null, nodeStates: nodeStatesFor(role, v.nodeStates) as NodeStates };
  return { ...v, summary: runTextFor(role, v.summary), report: runTextFor(role, v.report), metrics: runMetricsFor(role, v.metrics) as RunView["metrics"], nodeStates: nodeStatesFor(role, v.nodeStates) as NodeStates, artifacts: v.artifacts?.map((a) => ({ ...a, label: runTextFor(role, a.label) ?? "—", ...(a.text ? { text: runTextFor(role, a.text) ?? "" } : {}) })) ?? null };
}

export async function runsOf(key: string, f: { status?: string; limit?: number; /** the role looking (a signed-in caller): the result of a run is read only in the areas it may look at, and its free text without the money sentences unless it holds `money.view`; null = a job or a token door: unchanged */ role?: RoleKey | null } = {}): Promise<RunView[]> {
  const rows = await db.workflowRun.findMany({ where: { workflow: { key }, ...(f.status ? { status: f.status } : {}) }, include: { workflow: { select: { domain: true } } }, orderBy: { startedAt: "desc" }, take: Math.min(f.limit ?? 30, 100) });
  const role = f.role ?? null;
  return rows.map((r) => {
    return runViewFor(role, runView(r), r.workflow.domain);
  });
}

export const WorkflowPatch = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    schedule: z.string().trim().max(60).nullable().optional(),
    /** the schedule in words («كل يوم 09:30»), written with a change of time from the task page */
    scheduleText: z.string().trim().max(120).nullable().optional(),
    /** recurring (it has a clock) · manual (the owner presses it): the two a change of time moves between */
    kind: z.enum(["recurring", "manual", "once"]).optional(),
    /** LEGO · L24: the moment of a one-time job («مرة وحدة»): an instant, changed from the task page; null when the job is not a one-time one */
    runsAt: z.string().datetime({ offset: true }).nullable().optional(),
    executor: z.enum(EXECUTORS).optional(),
    /** who carries it out (an Actor key). The executor `agent` needs one: an active agent of the directory */
    assigneeKey: z.string().trim().min(2).max(32).regex(/^[a-z][a-z0-9_-]*$/).optional(),
    permission: z.enum(PERMISSIONS).optional(),
    enabled: z.boolean().optional(),
    /** D130: it waits for a busy executor the same day (true), or must start within `lateMin`, else it goes to `fallbackKey` */
    flexible: z.boolean().optional(),
    lateMin: z.number().int().min(1).max(240).nullable().optional(),
    fallbackKey: z.enum(["claude", "muse", "hermes", "n8n"]).nullable().optional(),
    priority: z.enum(["high", "normal", "low"]).optional(),
    brain: z.enum(["server", "claude_api"]).optional(),
    /** T9 · D168: the Telegram topic this task's results go to (a topic of the register, by key or name); null takes it off */
    resultTopic: z.string().trim().min(1).max(60).nullable().optional(),
    /** v7 · 9-A (D269): the types its results come under (keys of `ResultType`, at most three) and the sources it may use (keys of `ResultSource`); only the owner's door writes them, no tool of the agents does */
    resultTypes: z.array(z.string().trim().min(1).max(40)).max(TYPES_PER_TASK).optional(),
    resultSources: z.array(z.string().trim().min(1).max(40)).max(SOURCES_PER_TASK).optional(),
    /** v7 · 9-A (D269): who asked for the task: the owner himself or a schedule (9-B's filter «طلباتي») */
    requestedBy: z.enum(["schedule", "owner"]).optional(),
    /** T10 · D169 — the task sheet: the rules special to this task, in full (≤8000); null takes them off */
    rules: z.string().trim().max(MAX_JOB_RULES).nullable().optional(),
    /** the minutes the whole task should take, by hand; null takes it off */
    expectedMin: StepMinSchema.nullable().optional(),
    /** v7 · step 2 (D244): minutes after its time before a slot with no run is «فاتت» — the task's own window (1–360) */
    graceMin: z.number().int().min(GRACE_MIN_RANGE.min).max(GRACE_MIN_RANGE.max).optional(),
    /** v7 · step 2 (D244): minutes of silence before a started run is «انقطعت», by hand (5–1440); null = it follows the task's length again */
    silenceMin: z.number().int().min(SILENCE_MIN_RANGE.min).max(SILENCE_MIN_RANGE.max).nullable().optional(),
    /** v7 · step 2 (D244): back to the starting window of the kind of doer (the settings): grace and silence start again, the typed silence is taken off */
    windowReset: z.literal(true).optional(),
    /** v7 · step 4-A (D247): what the task needs — the laptop's browser · Muse's browser · the server · nothing; null = it never said */
    needs: z.enum(NEEDS).nullable().optional(),
    /** v7 · step 4-C (D249): the summary it publishes and where its numbers come from — from the lists the site keeps, both or neither (null both takes them off). Only the owner's door writes them */
    summaryName: z.string().trim().min(1).max(60).nullable().optional(),
    summarySource: z.string().trim().min(1).max(60).nullable().optional(),
    /** v7 · step 4-B: «احفظ رغم هيك» — the owner saw that this time lands on another task of the same doer and saves it all the same (never stored) */
    overlapOk: z.boolean().optional(),
    /** v7 · 1-B: how long the request a slot of this task opens lives (src/core/approval-end.ts); null = the default */
    approvalEnds: z.enum(APPROVAL_ENDS).nullable().optional(),
    /** T10 · D174 — where the task works: its countries (codes), its store and its pages (Meta ids); an empty list / null takes it off */
    countries: z.array(z.string().trim().min(1).max(8)).max(MAX_PLACES_PER_TASK).optional(),
    storeKey: z.string().trim().min(1).max(40).nullable().optional(),
    pageKeys: z.array(z.string().trim().min(1).max(60)).max(MAX_PLACES_PER_TASK * 3).optional(),
    /** v7 · 9-C (D280): the business lines the task works for (keys of the owner's lines, or "all" = «عام»); an empty list = «بلا خط». Checked against the lines that exist; a hidden or merged line is never added */
    lines: z.array(z.string().trim().min(1).max(40)).optional(), // the cap (LINES_PER_TASK) is checked by checkTaskLines, in Arabic
    /** D222 — «ملف ونتيجة الشيت»: the file and tab the result goes to, one entry for each country of the task; an empty list takes them off */
    sheetTargets: SheetTargetsSchema.optional(),
    /** «الأيام»; null takes them off and the task runs as its schedule says */
    week: WeekSchema.nullable().optional(),
    graph: GraphSchema.optional(),
    /** LEGO · L14: the start piece is an event («لما …»): set it, or null to take it off (the job then has the clock `schedule`/`kind` this patch gives) */
    event: z.object({ on: z.string().trim().max(30), detail: z.string().trim().max(80).optional() }).strict().nullable().optional(),
    archived: z.boolean().optional(),
    /** the owner's words for the version a graph change makes (else the change is counted for him) */
    note: z.string().trim().max(200).optional(),
    /** the version of the drawing the page was loaded with: if it moved since, the save is refused (409) — nobody's change is written over (W-11) */
    baseVersion: z.number().int().min(1).optional(),
    /** when the workflow was last saved (ISO) as the page knew it: for a change that is not the drawing (the switch, the name, the schedule) */
    baseUpdatedAt: z.string().trim().min(8).max(40).optional(),
  })
  .strict();
export type WorkflowPatchT = z.infer<typeof WorkflowPatch>;

/** Somebody saved it after the page loaded it. The owner is told to refresh; nothing is written. */
export class WorkflowConflict extends Error {
  constructor() {
    super("حدا عدّلها قبلك — حدّث الصفحة");
  }
}

export const graphTexts = (g: WfGraph) => g.nodes.flatMap((n) => [n.label, n.assignee, n.prompt, n.inputs, n.outputs, n.destination, n.fallback, n.target, n.desc, n.rules, n.resultTo?.name, n.resultTo?.ref]);

/** The names a drawing's sheet uses for people must be in the directory (data): the refusal in Arabic, or null. Only what is written is checked, so an old drawing is never refused. */
async function sheetPeopleRefusal(graph: WfGraph, actors?: readonly { key: string }[]): Promise<string | null> {
  if (!graph.nodes.some((n) => n.startedBy?.startsWith("person:") || n.handoffTo)) return null;
  const rows = actors ?? (await db.actor.findMany({ select: { key: true } }));
  return sheetRefusal(graph, new Set(rows.map((a) => a.key)));
}

/**
 * Edits a workflow (or its kill switch). A change to the graph is a new version (a graph that says nothing new is not: saving
 * twice is saving once), and the version it replaces is kept; nothing is deleted — archive hides it. No text of the drawing may
 * carry a customer's number or a key: the drawing is read by Claude.
 */
export async function updateWorkflow(key: string, patchIn: WorkflowPatchT, actor: Actor, now = new Date(), opts: { /** v7 · 4-B: the owner's save from the page tells him first when the time lands on another task of the same doer (copies, splits and pushes do not ask) */ warnOverlap?: boolean } = {}): Promise<WorkflowCard | null> {
  let patch = patchIn;
  // LEGO · L14: an event start piece is written on the start node (its words, its `slots`) and the job has no clock; taking it off clears them
  if (patch.event !== undefined) {
    const found = await db.workflow.findUnique({ where: { key }, select: { graph: true } });
    const g = found ? GraphSchema.safeParse(found.graph) : null;
    if (!g?.success) return null;
    const trig = g.data.nodes.find((n) => n.type === "trigger");
    if (!trig) throw new RunRefused("ما في بداية بالمهمة");
    let nextTrig: WfNode;
    if (patch.event) {
      const bad = validateEvent(patch.event);
      if (bad) throw new RunRefused(bad);
      nextTrig = { ...trig, label: eventWords(patch.event), slots: eventSlots(patch.event) };
    } else {
      const { slots: _slots, ...rest } = trig;
      void _slots;
      nextTrig = { ...rest, label: (patch.scheduleText ?? trig.label).slice(0, 120) };
    }
    const { event, ...rest } = patch;
    patch = { ...rest, graph: { ...g.data, nodes: g.data.nodes.map((n) => (n === trig ? nextTrig : n)) }, ...(event ? { schedule: null, scheduleText: eventWords(event), kind: "manual" as const } : {}) };
  }
  // «مرة وحدة»: a one-time job needs a moment that has not passed yet, and has no clock
  if (patch.kind === "once") {
    if (!patch.runsAt) throw new RunRefused("اختار اليوم والساعة");
    if (Date.parse(patch.runsAt) <= now.getTime()) throw new RunRefused("هالموعد فات — اختار وقت جاي");
    if (patch.schedule) throw new RunRefused("المرة الوحدة ما إلها جدول");
  }
  if (patch.schedule && !isValidCron(patch.schedule)) throw new RunRefused("schedule: الجدولة لازم cron من 5 خانات (دقيقة ساعة يوم شهر يوم-بالأسبوع)");
  // T9 · D168: a result topic is one the register knows (kept by its key); the numbers of the topic are the owner's other screen
  if (patch.resultTopic) {
    const row = topicRows(await loadBook()).find((t) => t.key === patch.resultTopic || nameKey(t.name) === nameKey(patch.resultTopic!));
    if (!row) throw new RunRefused(`«${patch.resultTopic.slice(0, 40)}» مش توبيك معروف — شوف الإعدادات ← الإشعارات ← تيليجرام`);
    patch = { ...patch, resultTopic: row.key };
  }
  // v7 · 9-A (D269): a task names types and sources that exist, are accepted (a «new» one joins no list until the owner accepts it) and are not hidden or merged
  if ((patch.resultTypes !== undefined || patch.resultSources !== undefined || patch.requestedBy !== undefined) && actor.type !== "user") throw new RunRefused("نوع النتيجة ومصادرها ومين طلب المهمة بيكتبها شخص مسجّل بس، مش وكيل");
  if (patch.resultTypes !== undefined || patch.resultSources !== undefined) {
    const [types, sources] = await Promise.all([
      patch.resultTypes?.length ? db.resultType.findMany({ where: { key: { in: patch.resultTypes } }, select: { key: true, status: true, hidden: true, mergedInto: true } }) : [],
      patch.resultSources?.length ? db.resultSource.findMany({ where: { key: { in: patch.resultSources } }, select: { key: true, status: true, hidden: true, mergedInto: true } }) : [],
    ]);
    const bad = (want: readonly string[] | undefined, have: readonly { key: string; status: string; hidden: boolean; mergedInto: string | null }[]) => (want ?? []).find((k) => !have.some((r) => r.key === k && r.status === "accepted" && !r.hidden && !r.mergedInto));
    const t = bad(patch.resultTypes, types);
    if (t) throw new RunRefused(`resultTypes: «${t.slice(0, 40)}» مش نوع نتيجة مقبول (جديد أو مخفي أو مدموج أو مش موجود)`);
    const sr = bad(patch.resultSources, sources);
    if (sr) throw new RunRefused(`resultSources: «${sr.slice(0, 40)}» مش مصدر مقبول (جديد أو مخفي أو مدموج أو مش موجود)`);
    patch = { ...patch, ...(patch.resultTypes ? { resultTypes: cleanKeyList(patch.resultTypes, TYPES_PER_TASK) } : {}), ...(patch.resultSources ? { resultSources: cleanKeyList(patch.resultSources, SOURCES_PER_TASK) } : {}) };
  }
  // T10 · D174: the countries, the store and the pages are ones the site knows (cleaned: codes upper-cased, no duplicates); anything else is refused with the sentence that says where to add it
  if (patch.countries !== undefined || patch.storeKey !== undefined || patch.pageKeys !== undefined) {
    const [book, cur] = await Promise.all([loadPlaces(), db.workflow.findUnique({ where: { key }, select: { countries: true, storeKey: true, pageKeys: true } })]);
    const checked = checkPlaces({ countries: patch.countries ?? cur?.countries ?? [], storeKey: patch.storeKey === undefined ? (cur?.storeKey ?? null) : patch.storeKey, pageKeys: patch.pageKeys ?? cur?.pageKeys ?? [] }, book);
    const sent = { countries: patch.countries !== undefined, store: patch.storeKey !== undefined, pages: patch.pageKeys !== undefined };
    const mine = checked.issues.filter((i) => refusedField(i, sent) !== null);
    if (mine.length) throw new RunRefused(mine[0]!.text);
    patch = { ...patch, ...(patch.countries !== undefined ? { countries: checked.countries ?? [] } : {}), ...(patch.storeKey !== undefined ? { storeKey: checked.storeKey ?? null } : {}), ...(patch.pageKeys !== undefined ? { pageKeys: checked.pageKeys ?? [] } : {}) };
  }
  // v7 · 9-C: the lines are ones the owner made (a hidden or merged one may stay where it is, never be added); anything else is refused with the sentence that says where lines are added
  if (patch.lines !== undefined) {
    // a line is set by a person, never by an agent (every other road that calls this function is the site's own or an agent's)
    if (actor.type !== "user") throw new RunRefused("الخط بيكتبو شخص مسجّل بس، مش وكيل");
    const [cur, rows] = await Promise.all([db.workflow.findUnique({ where: { key }, select: { lines: true } }), loadLines()]);
    const checked = checkTaskLines(patch.lines, rows, cur?.lines ?? []);
    if (!checked.ok) throw new RunRefused(checked.sentence);
    patch = { ...patch, lines: checked.lines };
  }
  // D222: the sheet entries fit the countries of the task (an entry for a country it does not work in, or the same one twice, is refused)
  if (patch.sheetTargets !== undefined && patch.sheetTargets.length) {
    const cur = patch.countries === undefined ? await db.workflow.findUnique({ where: { key }, select: { countries: true } }) : null;
    const held = sheetTargetsOf((await db.workflow.findUnique({ where: { key }, select: { sheetTargets: true } }))?.sheetTargets);
    const bad = sheetTargetsRefusal(patch.countries ?? cur?.countries ?? [], patch.sheetTargets, await loadSheetFiles(), held);
    if (bad) throw new RunRefused(bad);
  }
  const refusal = refuseIfPrivate(patch.name, patch.description ?? undefined, patch.note, patch.rules ?? undefined, ...(patch.graph ? graphTexts(patch.graph) : []), ...(patch.week ? weekTexts(patch.week) : []));
  if (refusal) throw new RunRefused(refusal);
  if (patch.graph) {
    const bad = await sheetPeopleRefusal(patch.graph);
    if (bad) throw new RunRefused(bad);
  }
  // one of the five executors is in the team from the moment a task is given to it
  const exec = patch.assigneeKey ? executorOf(patch.assigneeKey) : undefined;
  if (exec) await db.actor.createMany({ data: [{ key: exec.key, name: exec.name, kind: "agent", concurrency: exec.concurrency, way: exec.receives === "push" ? "push" : "tools" }], skipDuplicates: true });
  // v7 · step 4-A: what each doer has (read only when this save can change the answer)
  const touchesReach = patch.needs !== undefined || patch.schedule !== undefined || patch.flexible !== undefined || patch.assigneeKey !== undefined || patch.executor !== undefined || patch.runsAt !== undefined || patch.kind !== undefined;
  const hasSaved = touchesReach ? hasSettingOf(await getSetting("agents.has")) : {};
  // v7 · step 4-C: the summary lists the task picks from (read only when this save names a summary)
  const summaryBook = patch.summaryName !== undefined || patch.summarySource !== undefined ? summaryBookOf(await getSetting("summaries.book")) : null;
  const actors = patch.executor || patch.assigneeKey || patch.graph ? await db.actor.findMany({ select: { key: true, kind: true, active: true } }) : [];

  // one write to a job at a time: the lock makes the check of the base, the version row and the write one step (two saves at once cannot both win)
  const done = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`wf:${key}`}))`;
      const before = await tx.workflow.findUnique({ where: { key } });
      if (!before) return null;
      // a page that loaded an older version (or an older save) does not write over what was saved since
      if (patch.baseVersion !== undefined && patch.baseVersion !== before.version) throw new WorkflowConflict();
      if (patch.baseUpdatedAt !== undefined && Date.parse(patch.baseUpdatedAt) !== before.updatedAt.getTime()) throw new WorkflowConflict();
      // who carries it out: the key the owner chose, else — when the executor changes — what the new executor gives (an executor `agent` gives none: the key must be chosen)
      const followsExecutor = !!patch.executor && (before.assigneeKey === null || before.assigneeKey === assigneeOfExecutor(before.executor));
      const nextAssignee = patch.assigneeKey ?? (followsExecutor ? assigneeOfExecutor(patch.executor!) : before.assigneeKey);
      const nextExecutor = patch.executor ?? before.executor;
      if (patch.executor || patch.assigneeKey || patch.graph) {
        const bad = agentDoerRefusal({ executor: patch.executor || patch.assigneeKey ? nextExecutor : undefined, assigneeKey: nextAssignee, graph: patch.graph }, actors);
        if (bad) throw new RunRefused(bad);
      }
      // v7 · step 4-C: the summary and its source are picked from the site's lists, both or neither
      if (summaryBook) {
        // a name or source the task already has stays valid even if the owner took it off the list since (only what is changed is checked)
        const name = patch.summaryName !== undefined ? patch.summaryName : (before.summaryName ?? null);
        const source = patch.summarySource !== undefined ? patch.summarySource : (before.summarySource ?? null);
        const kept = { names: name !== null && name === (before.summaryName ?? null) ? [...summaryBook.names, name] : summaryBook.names, sources: source !== null && source === (before.summarySource ?? null) ? [...summaryBook.sources, source] : summaryBook.sources };
        const bad = summaryPickRefusal(name, source, kept);
        if (bad) throw new RunRefused(bad);
      }
      // v7 · step 4-A: a to-the-minute schedule is not saved for a doer who cannot reach what the task needs — the three ways out are in the answer
      if (touchesReach) {
        const v = scheduleVerdict(
          { needs: (patch.needs === undefined ? before.needs : patch.needs) as Need | null, assigneeKey: nextAssignee, flexible: patch.flexible ?? before.flexible, timed: !!((patch.schedule !== undefined ? patch.schedule : before.schedule) || (patch.runsAt !== undefined ? patch.runsAt : before.runsAt)) },
          hasSaved,
          [...new Set([...Object.keys(DEFAULT_HAS), ...Object.keys(hasSaved)])],
        );
        if (!v.ok) throw new RunRefused(v.message);
      }
      // v7 · step 4-B: the owner saves a time that lands on another task of the SAME doer: told first (nothing is refused for good)
      if (opts.warnOverlap && actor.type === "user" && !patch.overlapOk && nextAssignee && nextAssignee !== "site" && (patch.schedule !== undefined || patch.runsAt !== undefined || patch.kind !== undefined || patch.enabled === true) && (patch.enabled ?? before.enabled)) {
        const schedule = patch.schedule !== undefined ? patch.schedule : before.schedule;
        const runsAt = patch.runsAt !== undefined ? patch.runsAt : before.runsAt?.toISOString() ?? null;
        if (schedule || runsAt) {
          const rows = await tx.workflow.findMany({
            where: { assigneeKey: nextAssignee, enabled: true, archivedAt: null, finishedAt: null, mergedInto: null, NOT: { key } },
            select: { key: true, name: true, schedule: true, runsAt: true, week: true, expectedMin: true, measuredMin: true, measuredRuns: true },
            orderBy: { key: "asc" },
            take: 200,
          });
          const hits = overlapsOf(
            { key, name: before.name, schedule, runsAt, days: runDays(patch.week !== undefined ? patch.week : before.week), lengthMin: expectedOf(before)?.min ?? null },
            rows.map((r) => ({ key: r.key, name: r.name, schedule: r.schedule, runsAt: r.runsAt?.toISOString() ?? null, days: runDays(r.week), lengthMin: expectedOf(r)?.min ?? null })),
            now,
          );
          // a doer who takes several at once has room for as many as he takes: only the ones past that wait
          const room = (await tx.actor.findUnique({ where: { key: nextAssignee }, select: { concurrency: true } }))?.concurrency ?? executorOf(nextAssignee)?.concurrency ?? 1;
          const flexible = patch.flexible ?? before.flexible;
          if (hits.length >= Math.max(1, room)) throw new SlotOverlap(overlapMessage(hits, { flexible }), hits.map((h) => h.name));
        }
      }
      const prev = GraphSchema.safeParse(before.graph);
      // D221: an ACTIVE task keeps its sheet — a save that takes a written thing away from it, or switches it on without one, is refused and says what is missing; an old task that already lacked something can still be edited (that is how it gets completed)
      {
        const wasActive = isActiveJob({ enabled: before.enabled, finishedAt: before.finishedAt, archivedAt: before.archivedAt, recipe: before.recipe });
        const willBeActive = isActiveJob({ enabled: patch.enabled ?? before.enabled, finishedAt: patch.runsAt !== undefined ? null : before.finishedAt, archivedAt: patch.archived === undefined ? before.archivedAt : patch.archived ? new Date() : null, recipe: before.recipe });
        const pick = <T,>(sent: T | undefined, had: T): T => (sent !== undefined ? sent : had);
        const beforeFacts: SheetFacts = { description: before.description, rules: before.rules, resultTopic: before.resultTopic, expectedMin: before.expectedMin, countries: before.countries, sheetTargets: before.sheetTargets, graph: prev.success ? prev.data : null };
        const afterFacts: SheetFacts = { description: pick(patch.description, before.description), rules: pick(patch.rules, before.rules), resultTopic: pick(patch.resultTopic, before.resultTopic), expectedMin: pick(patch.expectedMin, before.expectedMin), countries: pick(patch.countries, before.countries), sheetTargets: pick(patch.sheetTargets, before.sheetTargets), graph: patch.graph ?? beforeFacts.graph };
        const verdict = sheetVerdict(beforeFacts, wasActive, afterFacts, willBeActive);
        if (sheetGuardOn() && !verdict.ok) throw new RunRefused(`ورقة المهمة ناقصة، فما بتنحفظ وهي شغّالة — ${missingWords(verdict.worse)}`);
      }
      const diff = patch.graph && prev.success ? graphDiff(prev.data, patch.graph) : null;
      const newVersion = !!patch.graph && (!diff || isChanged(diff));
      // T10: a change only to the task sheet (notes of the steps) is written in place: the version stays, so a passed «جرّب» still counts
      const sheetOnly = !!patch.graph && !newVersion && prev.success && sheetOnlyChange(prev.data, patch.graph);
      if (newVersion) {
        // the version being replaced is kept, once (a workflow made before versions existed has none)
        await tx.workflowVersion.upsert({
          where: { workflowId_version: { workflowId: before.id, version: before.version } },
          create: { workflowId: before.id, version: before.version, graph: json(before.graph), note: before.version === 1 ? "النسخة الأولى" : null },
          update: {},
        });
      }
      // what the owner changes by hand is his: a push of the agent's map does not write over it (W-13)
      const edited: string[] = actor.type === "user" ? ownerEditedFields(patch, before) : [];
      // T10: the steps whose sheet the owner changed by hand are his (a push of the agent's map does not write over them)
      if (actor.type === "user" && patch.graph && prev.success) edited.push(...sheetChangedSteps(prev.data, patch.graph).map(sheetMark));
      // v7 · step 2: the starting window of this task's kind of doer (read only when a reset is asked)
      const windowStart = patch.windowReset ? await startingWindowFor(before) : { graceMin: before.graceMin, silenceMin: before.maxRunMin };
      const after = await tx.workflow.update({
        where: { key },
        data: {
          ...(edited.length ? { ownerEdited: mergeOwnerEdited(before.ownerEdited ?? [], edited) } : {}),
          ...(patch.name ? { name: patch.name } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.schedule !== undefined ? { schedule: patch.schedule } : {}),
          ...(patch.schedule !== undefined && patch.schedule !== before.schedule ? { scheduleChangedAt: now } : {}),
          ...(patch.scheduleText !== undefined ? { scheduleText: patch.scheduleText } : {}),
          ...(patch.kind ? { kind: patch.kind } : {}),
          // a new moment (or taking it off) is a new start: what had finished starts again, and the change of time is remembered
          ...(patch.runsAt !== undefined ? { runsAt: patch.runsAt ? new Date(patch.runsAt) : null, finishedAt: null, scheduleChangedAt: now } : {}),
          ...(patch.executor ? { executor: patch.executor } : {}),
          // who carries it out follows the executor — unless somebody chose a key by hand (it no longer matches what the old executor gave); the executor `agent` keeps the key it was given
          ...(patch.assigneeKey || followsExecutor ? { assigneeKey: nextAssignee } : {}),
          ...(patch.permission ? { permission: patch.permission } : {}),
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          ...(patch.flexible !== undefined ? { flexible: patch.flexible } : {}),
          ...(patch.lateMin !== undefined ? { lateMin: patch.lateMin } : {}),
          ...(patch.fallbackKey !== undefined ? { fallbackKey: patch.fallbackKey } : {}),
          ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
          ...(patch.brain !== undefined ? { brain: patch.brain } : {}),
          ...(patch.resultTopic !== undefined ? { resultTopic: patch.resultTopic } : {}),
          ...(patch.resultTypes !== undefined ? { resultTypes: patch.resultTypes } : {}),
          ...(patch.resultSources !== undefined ? { resultSources: patch.resultSources } : {}),
          ...(patch.requestedBy !== undefined ? { requestedBy: patch.requestedBy } : {}),
          ...(patch.rules !== undefined ? { rules: patch.rules || null } : {}),
          ...(patch.expectedMin !== undefined ? { expectedMin: patch.expectedMin } : {}),
          ...(patch.approvalEnds !== undefined ? { approvalEnds: patch.approvalEnds } : {}),
          ...(patch.needs !== undefined ? { needs: patch.needs } : {}),
          ...(patch.summaryName !== undefined ? { summaryName: patch.summaryName } : {}),
          ...(patch.summarySource !== undefined ? { summarySource: patch.summarySource } : {}),
          // v7 · step 2: the task's own window. A reset takes the starting numbers of its kind of doer (the settings) and the typed silence off; a number typed after it (in the same save) wins
          ...(patch.windowReset ? { graceMin: windowStart.graceMin, maxRunMin: windowStart.silenceMin, silenceMin: null } : {}),
          ...(patch.graceMin !== undefined ? { graceMin: patch.graceMin } : {}),
          ...(patch.silenceMin !== undefined ? { silenceMin: patch.silenceMin } : {}),
          ...(patch.countries !== undefined ? { countries: patch.countries } : {}),
          ...(patch.storeKey !== undefined ? { storeKey: patch.storeKey } : {}),
          ...(patch.pageKeys !== undefined ? { pageKeys: patch.pageKeys } : {}),
          ...(patch.lines !== undefined ? { lines: patch.lines } : {}),
          ...(patch.sheetTargets !== undefined ? { sheetTargets: patch.sheetTargets.length ? json(normalizeTargets(patch.sheetTargets)) : Prisma.DbNull } : {}),
          // a change of days is a change of time: nothing before it reads «فاتت»
          ...(patch.week !== undefined ? { week: patch.week === null ? Prisma.DbNull : json(patch.week), ...(JSON.stringify(runDays(patch.week)) !== JSON.stringify(runDays(before.week)) ? { scheduleChangedAt: now } : {}) } : {}),
          ...(newVersion ? { graph: json(patch.graph), version: { increment: 1 } } : sheetOnly ? { graph: json(patch.graph) } : {}),
          ...(patch.archived === undefined ? {} : { archivedAt: patch.archived ? new Date() : null }),
        },
      });
      if (sheetOnly) await tx.workflowVersion.updateMany({ where: { workflowId: after.id, version: after.version }, data: { graph: json(patch.graph) } });
      if (newVersion) await tx.workflowVersion.create({ data: { workflowId: after.id, version: after.version, graph: json(patch.graph), note: patch.note ?? (diff ? diffText(diff) : null), createdBy: actor.id ?? actor.type } });
      return { before, after };
    },
    { timeout: 15_000 },
  );
  if (!done) return null;
  const { before, after } = done;
  if (patch.graph && actor.type === "user") await rememberSlotValues(patch.graph);
  await audit(actor, "workflow.update", { type: "workflow", id: after.id }, { before: { enabled: before.enabled, schedule: before.schedule, permission: before.permission, version: before.version, graceMin: before.graceMin, maxRunMin: before.maxRunMin, silenceMin: before.silenceMin, resultTypes: before.resultTypes, resultSources: before.resultSources, requestedBy: before.requestedBy, lines: before.lines }, after: { enabled: after.enabled, schedule: after.schedule, permission: after.permission, version: after.version, graceMin: after.graceMin, maxRunMin: after.maxRunMin, silenceMin: after.silenceMin, resultTypes: after.resultTypes, resultSources: after.resultSources, requestedBy: after.requestedBy, lines: after.lines } });
  return (await listWorkflows(now, { key }))[0] ?? null;
}

/**
 * Switches ONE step of a job on or off, on the drawing as it is now (docs/rebuild-v6/01-model.md §14): the page sends «this step, on/off», not the
 * whole drawing, so two quick switches (or a switch from a stale tab) cannot undo each other. It is a new version of the drawing like any change
 * to it; the agent is told by every `log_run` answer (`disabled_steps`). Null: no such job. A step the job does not have is refused.
 */
export async function setStepEnabled(key: string, stepId: string, enabled: boolean, actor: Actor): Promise<{ card: WorkflowCard; changed: boolean } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wf = await db.workflow.findUnique({ where: { key } });
    if (!wf) return null;
    const graph = GraphSchema.parse(wf.graph);
    const node = graph.nodes.find((n) => n.id === stepId);
    if (!node || node.type === "trigger") throw new RunRefused(`الخطوة «${stepId}» مش بخطوات هالمهمة`);
    if (!!node.disabled === !enabled) return { card: (await listWorkflows(new Date(), { key }))[0]!, changed: false };
    const next: WfGraph = { ...graph, nodes: graph.nodes.map((n) => (n.id === stepId ? { ...n, disabled: !enabled } : n)) };
    try {
      const card = await updateWorkflow(key, { graph: next, baseVersion: wf.version, note: enabled ? `شغّلت خطوة ${node.label}` : `طفّيت خطوة ${node.label}` }, actor);
      return card ? { card, changed: true } : null;
    } catch (e) {
      if (!(e instanceof WorkflowConflict)) throw e;
    }
  }
  throw new WorkflowConflict();
}

// ───────────────────────────── making one, and its versions (v3 · F) ─────────────────────────────

export const WorkflowCreate = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional(),
    template: z.string().trim().max(30).optional().describe("blank · daily · approval · person"),
    copy_of: z.string().trim().max(60).optional().describe("مفتاح ورك فلو بدك تنسخه"),
    /** a drawing that is ready (the assistant's draft) instead of a template or a copy */
    graph: GraphSchema.optional(),
    /** false: made switched off — a draft stays asleep until the owner turns it on */
    enabled: z.boolean().optional(),
    note: z.string().trim().max(200).optional(),
  })
  .strict();
export type WorkflowCreateT = z.infer<typeof WorkflowCreate>;

/** A new workflow from a template (or a copy of another), laid out, with its first version. Claude can log runs against its key at once. */
/** the keys of a copied task that are still accepted, in use (not hidden, not merged): a copy never carries a type or a source the owner has retired since */
async function stillAccepted(table: "resultType" | "resultSource", keys: string[]): Promise<string[]> {
  if (!keys.length) return [];
  const where = { key: { in: keys }, status: "accepted", hidden: false, mergedInto: null };
  const rows = table === "resultType" ? await db.resultType.findMany({ where, select: { key: true } }) : await db.resultSource.findMany({ where, select: { key: true } });
  const ok = new Set(rows.map((r) => r.key));
  return keys.filter((k) => ok.has(k));
}

export async function createWorkflow(input: WorkflowCreateT, actor: Actor, opts: { guard?: boolean } = {}): Promise<WorkflowCard> {
  const refusal = refuseIfPrivate(input.name, input.description);
  if (refusal) throw new RunRefused(refusal);
  let graph: WfGraph;
  let executor = "claude_mcp";
  let copiedAssignee: string | null = null;
  /** D221: a copy carries the sheet of its source (rules, result topic, minutes, description), so a copy of a complete task is complete */
  let copiedSheet: { description: string | null; rules: string | null; resultTopic: string | null; expectedMin: number | null; resultTypes: string[]; resultSources: string[]; requestedBy: string } = { description: null, rules: null, resultTopic: null, expectedMin: null, resultTypes: [], resultSources: [], requestedBy: "schedule" };
  let permission = "green";
  let note: string;
  if (input.graph) {
    if (input.copy_of || input.template) throw new RunRefused("رسم جاهز أو قالب أو نسخة — واحد منهم بس");
    const bad = refuseIfPrivate(...graphTexts(input.graph), input.note);
    if (bad) throw new RunRefused(bad);
    const unknown = await sheetPeopleRefusal(input.graph);
    if (unknown) throw new RunRefused(unknown);
    graph = input.graph;
    note = input.note ?? "مسودة من المساعد";
  } else if (input.copy_of) {
    const src = await db.workflow.findUnique({ where: { key: input.copy_of } });
    if (!src) throw new RunRefused("الورك فلو اللي بدك تنسخه مش موجود");
    graph = GraphSchema.parse(src.graph);
    executor = src.executor;
    copiedAssignee = src.assigneeKey;
    copiedSheet = { description: src.description, rules: src.rules, resultTopic: src.resultTopic, expectedMin: src.expectedMin, resultTypes: await stillAccepted("resultType", src.resultTypes ?? []), resultSources: await stillAccepted("resultSource", src.resultSources ?? []), requestedBy: src.requestedBy ?? "schedule" };
    permission = src.permission;
    note = `نسخة من «${src.name}»`;
  } else {
    const t = templateOf(input.template ?? "blank");
    if (!t) throw new RunRefused(`القالب «${input.template}» مش معروف`);
    graph = t.graph;
    note = `من قالب «${t.name}»`;
  }
  graph = ensureLayout(graph);
  // a copy of a job that an agent carries out keeps that agent (the key comes from the source); the agent must still be there and switched on
  const assigneeKey = executor === "agent" ? copiedAssignee : assigneeOfExecutor(executor);
  const unfit = agentDoerRefusal({ executor, assigneeKey, graph }, executor === "agent" || graph.nodes.some((n) => n.executor === "agent") ? await db.actor.findMany({ select: { key: true, kind: true, active: true } }) : []);
  if (unfit) throw new RunRefused(unfit);
  // D221: made from the site, an active task needs its sheet; a draft (switched off) does not
  if (opts.guard && sheetGuardOn() && input.enabled !== false) {
    const missing = sheetMissing({ description: input.description ?? copiedSheet.description, rules: copiedSheet.rules, resultTopic: copiedSheet.resultTopic, expectedMin: copiedSheet.expectedMin, graph });
    if (missing.length) throw new RunRefused(`ما انحفظت شغّالة — ورقتها ${missingWords(missing)}. احفظها مسودة (مطفية) وكمّلها، أو عبّي الورقة أول`);
  }
  let key = "";
  for (let i = 0; i < 10; i++) {
    key = `wf-${randomBytes(4).toString("hex").slice(0, 6)}`;
    if (!(await db.workflow.findUnique({ where: { key } }))) break;
  }
  // v7 · step 2: it starts with the window of its kind of doer (the settings)
  const startWindow = await startingColumns({ assigneeKey });
  // the site gives the number: the next free one, taken under the numbering lock so two jobs made together never share it
  const row = await withNumberLock(async (tx) =>
    tx.workflow.create({ data: { ...startWindow, key, name: input.name, description: input.description ?? copiedSheet.description, rules: copiedSheet.rules, resultTopic: copiedSheet.resultTopic, expectedMin: copiedSheet.expectedMin, resultTypes: copiedSheet.resultTypes, resultSources: copiedSheet.resultSources, requestedBy: copiedSheet.requestedBy, executor, assigneeKey, dataSource: "mcp", permission, graph: json(graph), number: await nextJobNumber(tx), ...(input.enabled === undefined ? {} : { enabled: input.enabled }) } }),
  );
  await db.workflowVersion.create({ data: { workflowId: row.id, version: 1, graph: json(graph), note, createdBy: actor.id ?? actor.type } });
  await audit(actor, "workflow.create", { type: "workflow", id: row.id }, { after: { key, name: input.name, from: input.copy_of ?? input.template ?? "blank" } });
  return (await listWorkflows(new Date(), { key }))[0]!;
}

export interface VersionView {
  version: number;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
  graph: WfGraph;
  /** the one the workflow is on now */
  current: boolean;
}

/** The versions of a workflow's drawing, newest first, with each graph (so the editor can open one as a draft). Null: no such workflow. */
export async function listVersions(key: string, limit = 30): Promise<VersionView[] | null> {
  const w = await db.workflow.findUnique({ where: { key }, select: { id: true, version: true, graph: true, updatedAt: true } });
  if (!w) return null;
  const rows = await db.workflowVersion.findMany({ where: { workflowId: w.id }, orderBy: { version: "desc" }, take: Math.min(limit, 100) });
  const empty: WfGraph = { nodes: [], edges: [] };
  const out: VersionView[] = rows.map((r) => ({ version: r.version, note: r.note, createdBy: r.createdBy, createdAt: r.createdAt.toISOString(), graph: GraphSchema.safeParse(r.graph).data ?? empty, current: r.version === w.version }));
  // a workflow never saved through the editor has no row for the version it is on: the list still starts with «now»
  if (!out.some((v) => v.version === w.version)) out.unshift({ version: w.version, note: w.version === 1 ? "النسخة الأولى" : null, createdBy: null, createdAt: w.updatedAt.toISOString(), graph: GraphSchema.safeParse(w.graph).data ?? empty, current: true });
  return out;
}
