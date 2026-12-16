/**
 * THE TOOLS CLAUDE HAS HERE (v4 · A). Names stay English, descriptions are Arabic (that is what the model reads).
 * Thirty-four tools (the last three, tg_*, are the Telegram door of D237; get_bank_table is the bank table of D270, read only), none of which can spend, delete, or approve anything:
 *
 *   push_metrics · push_stock · push_videos   the numbers Claude read from Ads Manager, the OMS, the stock sheet, Drive
 *   log_run                                   a job run — it moves the matching workflow on الورك فلو
 *   get_jobs · push_jobs                      the schedule the site keeps for the agent (the site is the clock) · the agent's map of its jobs
 *   request_approval · get_approvals          ask the owner, read his answer
 *   notify                                    a non-blocking alert (🔴 🟠 🟡)
 *   get_mode · get_rules                      is he awake · the rules to work by
 *   list_tasks · update_task · create_task    what waits for whom
 *   push_systems · push_directory             LEGO · the owner's systems (and what is inside them) · his team, its presets and who reaches what
 *   push_sentence_rules · push_goals · push_counters   his rules as sentences · his goals · the numbers a goal counts
 *   report_reach                              an agent says what it can and cannot reach
 *
 * A tool never throws at the model: what is wrong with a call comes back in words (`isError`) so it can fix the call.
 */
import { knownTopic, missingTopicSentence, nameKey, topicName, topicRows } from "@/core/telegram-topics";
import { loadRejectionView } from "../rejection-read";
import { loadPlaces } from "../places";
import { loadBook } from "../topics";
import { loadSummaryView } from "../summary-source";
import { readBankSnapshot } from "../bank-table";
import { HUNTS } from "@/core/hunt-seen";
import { HuntSeenRefused, huntSeen } from "../hunt-seen";
import { tableForReader } from "@/core/bank-table";
import { dayBlock, dayText } from "@/core/week";
import { z } from "zod";
import { MetricRow, StockRow, VideoRow, refuseIfPrivate } from "@/core/push-rows";
import type { ToolDef, ToolResult } from "@/core/mcp-rpc";
import type { Actor } from "../audit";
import { db } from "../db";
import { ApprovalInput, APPROVAL_STATUSES, Refused, ackApproval, listApprovals, requestApproval } from "../approvals";
import { currentMode } from "../mode";
import { createNotification, dispatchNotification } from "../notify";
import { applyMetrics, applyStock, applyVideos } from "../push";
import { getRules } from "../rules";
import { TASK_STATUSES, TaskCreateInput, TaskRefused, TaskUpdateInput, createTask, listTasks, updateTask } from "../tasks";
import { LogRunInput, RunRefused, UnknownJob, listWorkflows, logRun } from "../workflows";
import { lineNamesOf } from "@/core/business-lines";
import { loadLines } from "../business-lines";
import { PushJobsInput, upsertJobs, type PushJobsInputT } from "../jobs";
import { OrderInput, OrderRefused, createOrder, endOrder, standingOrdersForClaude, type OrderInputT } from "../orders";
import { HANDOFF_STATUSES, actorOwnsAssignee } from "@/core/handoff";
import { REQUEST_STATUSES } from "@/core/video-board";
import { VideoRequestComplete, claimVideoRequest, completeVideoRequest, listVideoRequests } from "../video-requests";
import { PushCountersInput, PushDirectoryInput, PushGoalsInput, PushSentenceRulesInput, PushSystemsInput, ReportReachInput } from "@/core/lego-push";
import { systemOf } from "@/core/doer";
import { instructionFor, pieceContext, renderSentence, isPieceKey } from "@/core/pieces";
import { loadPieceCatalog } from "../lego";
import { sentencesForAgents } from "../sentence-rules";
import { COUNTRY_ARG_HINT, askedCountry, placementWord, splitByJob, splitOwn, splitSentences, whyUnset } from "./country";
import { placementOf } from "@/core/country-scope";
import { LegoRefused, pushCounters, pushDirectory, pushGoals, pushSentenceRules, pushSystems, reportReach, reportText as legoReportText } from "../lego-push";
import { closeRun } from "../run-actions";
import { taskIsMine } from "@/core/hub-agents";
import { hubAgentsOn, isForeignQueue, ownApprovals } from "../hub-agents";
import { PROOF_RULE, RUN_PROOF_REMINDER, STEP_PROOF_LINE, missingProofSentence } from "@/server/proof-rule";
import { missingStepsSentence } from "@/server/log-rule";
import { TG_TOOLS } from "./tg-tools";
import { HandoffComplete, HandoffCreate, HandoffRefused, claimHandoff, completeHandoff, createHandoff, listHandoffs } from "../handoffs";

export interface McpCtx {
  tokenId: string;
  tokenName: string;
  actor: Actor;
  /** which agent of the team directory the token is (Actor.key); null for an older token that is tied to nobody */
  actorKey?: string | null;
}

/** One of the LEGO doors: the answer in a line and the items, or what is wrong in words (never a throw). */
async function legoRun(what: string, f: () => Promise<import("../lego-push").Report>): Promise<ToolResult> {
  try {
    const r = await f();
    return ok(legoReportText(what, r), { ...r });
  } catch (e) {
    if (e instanceof LegoRefused) return fail(e.message);
    throw e;
  }
}

const ok = (text: string, data?: Record<string, unknown>): ToolResult => ({ text: data ? `${text}\n${JSON.stringify(data)}` : text, data });
const fail = (text: string): ToolResult => ({ text, isError: true });

/** T11 · D183: what log_run says back about the country: where the task is, and a warning when the caller says another — the run itself is already recorded. */
async function runCountry(job: string, asked: string | undefined): Promise<{ say: string; data: { task: string | null; unset: boolean; asked?: string | null; mismatch?: true } }> {
  const row = await db.workflow.findUnique({ where: { key: job }, select: { countries: true } });
  const p = placementOf(row?.countries);
  const task = placementWord(p);
  const want = askedCountry(asked);
  const given = want.ok ? want.choice : null;
  if (p.kind === "unset") return { say: `⚠️ المهمة بدها تحديد بلد (${p.why === "many" ? "مكتوب إلها أكتر من بلد" : "ما انكتب إلها بلد"}) — المالك بيحدّده من «بدها تحديد بلد».`, data: { task, unset: true, ...(asked ? { asked: given } : {}) } };
  const same = given === null || (p.kind === "countries" ? p.keys.includes(given) : given === task);
  if (!want.ok || !same) return { say: !want.ok ? `⚠️ country مش مفهوم — التشغيل انسجّل، والمهمة تحت «${task}».` : `⚠️ سجّلت التشغيل تحت «${given}» والمهمة تحت «${task}» — راجع إنك شغّال على البلد الصح.`, data: { task, unset: false, asked: given, mismatch: true } };
  return { say: "", data: { task, unset: false, ...(given ? { asked: given } : {}) } };
}

/** T11 · D183: the optional country every read tool takes (additive) */
const countryArg = z.string().trim().min(1).max(8).optional().describe(COUNTRY_ARG_HINT);

const rowsOf = <T extends z.ZodTypeAny>(row: T, max: number, what: string) => z.object({ rows: z.array(row).min(1).max(max).describe(what) }).strict();
const looseRows = (max: number) => z.object({ rows: z.array(z.unknown()).min(1).max(max) }).strict();

const reportText = (what: string, applied: number, rejected: { index: number; error: string }[]) =>
  `${what}: انحفظ ${applied}${rejected.length ? ` · انرفض ${rejected.length} (${rejected.slice(0, 5).map((r) => `#${r.index}: ${r.error}`).join(" | ")})` : ""}`;

const PushMetricsLoose = z.object({ rows: z.array(z.unknown()).min(1).max(500), account_id: z.string().trim().min(1).max(64).optional() }).strict();
const PushMetricsAdvert = z
  .object({
    rows: z.array(MetricRow).min(1).max(500).describe("صفوف الأرقام. كل صف: التاريخ + المستوى + الرقم + أي أرقام عندك. الصف اللي فيه غلط بينرفض لحاله وباقي الصفوف بتنحفظ."),
    account_id: z.string().trim().min(1).max(64).optional().describe("الحساب الإعلاني act_… إذا الصفوف ما فيها account_id"),
  })
  .strict();

export const TOOLS: ToolDef<McpCtx>[] = [
  {
    name: "push_metrics",
    title: "ابعت أرقام الإعلانات",
    description:
      "ابعت أرقام الإعلانات والطلبات الحقيقية اللي قريتها من مدير الإعلانات والـ OMS. كل صف = عنصر (حساب/حملة/مجموعة/إعلان/منتج) بيوم عمل عمّان. أي رقم ما ببعته بيضل متل ما هو، وإعادة البعت لنفس العنصر واليوم بتحدّث ما بتكرر. صف الإعلان: عدّاد طلباته الحقيقية (real_orders, confirmed, delivered…). صف المنتج (level=product): يوم المنتج الكامل لشاشة «الأرقام» — orders_in · unique_customers · confirmed · rejected · cancelled · waiting · reject_reasons · shipped_orders · shipped_pieces · out_for_delivery · delivered · returned · stuck · revenue_shipped · offer_breakdown · aov · stock_units (+ الصرف والـ pixel_purchases إذا عندك). الموقع بيحسب كل النسب لحاله — لا تبعت نسب. ممنوع أي بيانات زبون (اسم/هاتف/عنوان) — الصف بينرفض.",
    input: PushMetricsLoose,
    listSchema: PushMetricsAdvert,
    readOnly: false,
    run: async (a, ctx) => {
      const { rows, account_id } = a as z.infer<typeof PushMetricsLoose>;
      const r = await applyMetrics(rows, { actor: ctx.actor, source: "mcp", accountId: account_id });
      return ok(reportText("الأرقام", r.applied, r.rejected) + (r.warnings.length ? ` · تنبيه: ${r.warnings.join(" | ")}` : ""), { ...r });
    },
  },
  {
    name: "push_stock",
    title: "ابعت المخزون",
    description: "ابعت مخزون كل منتج وأيام التغطية. لما التغطية تنزل تحت حدود المخزون (🔴🟠🟡 بالقواعد) بيطلع تنبيه تلقائي للمالك وعبدالله ومحمد.",
    input: looseRows(100),
    listSchema: rowsOf(StockRow, 100, "صف لكل منتج"),
    readOnly: false,
    run: async (a, ctx) => {
      const r = await applyStock((a as { rows: unknown[] }).rows, { actor: ctx.actor, source: "mcp" });
      return ok(reportText("المخزون", r.applied, r.rejected) + (r.alerts ? ` · طلع ${r.alerts} تنبيه` : ""), { ...r });
    },
  },
  {
    name: "push_videos",
    title: "ابعت بنك الفيديوهات",
    description: "ابعت صفوف بنك الفيديوهات: رقم الـ JOB، اسم الفيديو (V…)، المنتج، رقم ملف Drive، رقم ملف السيناريو (scenario_file_id)، رقم فيديو ميتا، والحالة. بتتحدّث بنفس (JOB + الاسم). ممنوع تعديل الفيديوهات نفسها.",
    input: looseRows(300),
    listSchema: rowsOf(VideoRow, 300, "صف لكل فيديو"),
    readOnly: false,
    run: async (a, ctx) => {
      const r = await applyVideos((a as { rows: unknown[] }).rows, { actor: ctx.actor, source: "mcp" });
      return ok(reportText("الفيديوهات", r.applied, r.rejected), { ...r });
    },
  },
  {
    name: "log_run",
    title: "سجّل تشغيل",
    description:
      "سجّل تشغيل مهمة (مفتاح الورك فلو). ref ثابت لكل تشغيل لازم (بلاه بينرفض). بأول البدء ابعت status=running مع ref وscheduled_for (موعد التشغيل)، وبعدين حدّث الخطوات (node/nodes: بأول كل خطوة running وبآخرها done مع proof أو failed مع error) وبالآخر ok أو failed مع summary سطر وحد وأرقام. تشغيل طويل: heartbeat=true كل 20 دقيقة. تشغيل خلص ما بينفتح من جديد. تشغيل قديم عالق (بانتظار حدا · انقطع · فاتت): ابعت close=true مع run_id (الـid من الموقع، بدل ref) فبيصير «انتخطّت» بلا ما تكمّل الخطوات. الجواب بيقلك: enabled=false (المالك طفّا المهمة) · disabled_steps (خطوات طفّاها المالك: تخطّاها) · stop=true (المالك لغى التشغيل) — وقتها وقّف. " + PROOF_RULE + " الجواب فيه missing_proof (الخطوات اللي إجت done بلا proof ولا note): ابعتها مرة تانية مع proof — التسجيل نفسه ما بينرفض. وإذا سجّلت ok وفي خطوات من get_jobs ما انبعتت أبداً: الجواب فيه missing_steps. وإذا فات موعد بلا تسجيل: الموقع بيفتحلك طلب «سجّل تشغيلة» بـ get_handoffs، وخطوة done بلا دليل بيبقى إلها طلب «ابعت الدليل» لحد ما يوصل.",
    input: LogRunInput,
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const { country: asked, run_id: runId, close, ...call } = a as z.infer<typeof LogRunInput>;
        // a run named by its id (not its ref): the site finds its job and ref; «close» ends it without the steps after it (the owner's «سكّر التشغيل»)
        if (runId || close) {
          const found = runId
            ? await db.workflowRun.findUnique({ where: { id: runId }, include: { workflow: { select: { key: true } } } })
            : call.ref
              ? await db.workflowRun.findFirst({ where: { ref: call.ref, workflow: { key: call.job } }, include: { workflow: { select: { key: true } } } })
              : null;
          if (!found) return fail("التشغيل مش موجود — ابعت run_id (أو job مع ref) صحيح");
          if (found.workflow.key !== call.job) return fail(`هالتشغيل تابع للمهمة «${found.workflow.key}» مش «${call.job}»`);
          if (close) {
            try {
              const done = await closeRun(found.workflow.key, found.id, ctx.actor);
              return ok(`سكّرت التشغيل (${found.ref}) — صار «انتخطّت» والخطوات اللي بعده ما اشتغلت.`, { run: done.run });
            } catch (e) {
              if (e instanceof HandoffRefused) return fail(e.message);
              throw e;
            }
          }
          call.ref = found.ref;
        }
        const r = await logRun(call, ctx.actor, "mcp", new Date(), { actorKey: ctx.actorKey });
        // T11 · D183: the run is recorded first, always; the country is only said back (where the task is, and a warning when it is not where the caller says)
        const country = await runCountry(r.workflow.key, asked);
        const note =
          (r.workflow.enabled ? "" : " ⚠️ المالك طفّا هالورك فلو (enabled=false) — لا تكمّل.") +
          (r.stop ? " ⛔ المالك لغى هالتشغيل (stop=true) — وقّف." : "") +
          (r.disabled_steps.length ? ` الخطوات المطفية: ${r.disabled_steps.join("، ")} — تخطّاها.` : "");
        // D214: a step reported done with no proof (and no note) is recorded, grey; the agent is asked to send it again with a proof. A run that has just begun is reminded of the rule.
        // D216: a run that ended `ok` while steps of get_jobs were never sent: they are named, with the same line
        const steps = r.missing_steps.length ? ` ${missingStepsSentence(r.missing_steps)} ${PROOF_RULE}` : "";
        const proof = (r.missing_proof.length ? ` ${missingProofSentence(r.missing_proof)}` : r.created && r.run.status === "running" ? ` ${RUN_PROOF_REMINDER}` : "") + steps;
        return ok(`${r.created ? "سُجّل" : "تحدّث"} تشغيل «${r.workflow.name}» — ${r.run.status}.${note}${proof}${country.say ? ` ${country.say}` : ""}`, { run: r.run, workflow: r.workflow, disabled_steps: r.disabled_steps, stop: r.stop, orders_changed_at: r.orders_changed_at, missing_proof: r.missing_proof, missing_steps: r.missing_steps, ...(r.missing_proof.length || r.missing_steps.length || (r.created && r.run.status === "running") ? { proof_rule: PROOF_RULE } : {}), country: country.data });
      } catch (e) {
        if (e instanceof UnknownJob) return fail(`المفتاح مش معروف. المفاتيح: ${e.known.join("، ")}. أو ابعت create_if_missing=true لورك فلو جديد.`);
        if (e instanceof RunRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "push_jobs",
    title: "ابعت خريطة مهامك",
    description:
      "ابعت جدولتك كلها (من 1 لـ 40 مهمة): لكل مهمة مفتاحها (نفس مفتاح log_run)، رقمها، اسمها، المجال (ads/ops)، نوعها، موعدها (cron أو كلام)، وفروعها. مفتاح المالك بيغلب: مهمة أو فرع طفّاه ما بيرجع يشتغل، وقراره عليها ما بينمسح. الجواب بيقلك لكل مهمة: enabled (إذا false وقّف) وحالة فروعها وقرار المالك. replace=true بيعلّم اللي غاب عن القائمة «خلصت» (ولا شي بينحذف) وfinished=false بيرجّع يفتحها، وfinished=true جوّا المهمة نفسها بيقفلها («خلصت») والجواب بيقلك finished وبيكتب «finished» بـwrote. الأرشفة (شيلها من المكتب) زر المالك. الرقم من الموقع: رقمك بيتاخد بس لو فاضي، وإلا بيتبدّل (الجواب فيه الرقم الصحيح). اسم بيطابق مهمة موجودة بينرفض ومعه مفتاحها. اللي عدّله المالك بإيده (الاسم، الموعد…) ما بينكتب فوقه — الجواب بيقلك kept_yours. الفرع اللي غاب عن قائمتك بيتطفّى وبيتعلّم (gone_steps) وما بيضل بصمت. ورقة المهمة (كلها اختيارية، ما ببعته ما بينلمس، وnull بيشيله): على المهمة rules (قواعدها بنصها الكامل) · expected_min (دقايق) · result_topic (اسم التوبيك من سجل إعدادات تيليجرام؛ اسم مش بالسجل بينرفض هو بس بجملة «ناقص: توبيك …» والباقي بينكتب)، وعلى كل فرع started_by (claude · muse · site · person:<مفتاح>) · handoff_to (مفتاح من الفريق أو site أو owner) · result_to {kind: telegram_topic|ws_card|sheet|site, name, ref?} · expected_min · rules. مفتاح موظف مش بالفريق بينرفض المهمة كلها. dry_run=true بيقلك لكل مهمة شو رح يتكتب (wrote) وشو انرفض وليش (rejected · gaps) وحالة الخطوات (steps) وما بيكتب شي. اللي عدّله المالك بإيده من الورقة (القواعد، المدة، التوبيك، ورقة خطوة) ما بينكتب فوقه (kept_yours · sheet_kept_yours). الشكل الكامل بـ docs/lego/parity/T10/FILL_FORMAT.md.",
    input: PushJobsInput,
    readOnly: false,
    run: async (a, ctx) => {
      const dry = !!(a as PushJobsInputT).dry_run;
      const r = await upsertJobs(a as PushJobsInputT, ctx.actor, new Date(), { actorKey: ctx.actorKey });
      const bad = r.jobs.filter((j) => !j.ok);
      const part = r.jobs.filter((j) => j.ok && j.rejected?.length);
      return ok(`${dry ? "تجربة (ما انكتب شي) — " : ""}خريطة المهام: ${r.jobs.filter((j) => j.ok).length} ${dry ? "رح تنسجّل" : "انسجّلت"}${part.length ? `، ${part.length} فيها حقل انرفض (${part.map((p) => `${p.key}: ${p.rejected!.map((x) => x.error).join(" · ")}`).join(" | ")})` : ""}${bad.length ? `، ${bad.length} انرفضت (${bad.map((b) => `${b.key}: ${b.error}`).join(" · ")})` : ""}${r.finished.length ? `، وانعلّم «خلصت»: ${r.finished.join("، ")}` : ""}.`, { jobs: r.jobs, finished: r.finished });
    },
  },
  {
    name: "push_systems",
    title: "ابعت أنظمة المالك",
    description:
      "ابعت الأنظمة اللي بتوصلها القطع (الطلبات · شيت · درايف · تيليجرام …) وشو جواتها: لكل نظام key (حروف صغيرة) · name · icon (اسم lucide) · capabilities (قائمة من: read search watch post msg card act upload save rows publish image voice video) · active · order · objects: [{capability, label (اسم الغرض بكلام المالك: شيت/مجلد/صفحة/لوح), permission (green yellow red black), active}]. الغرض لازم يكون لقدرة النظام بيعملها. بنفس key بيتحدّث، وما بيتكرر. replace_objects=true بيطفّي الغرض اللي غاب عن قائمة نظامه (ولا شي بينحذف). dry_run=true بيقلك شو رح يصير وما بيكتب. ممنوع أي بيانات زبون أو مفاتيح أو توكنات — البعتة كلها بتنرفض.",
    input: PushSystemsInput,
    readOnly: false,
    run: async (a, ctx) => legoRun("الأنظمة", () => pushSystems(a as z.infer<typeof PushSystemsInput>, ctx.actor)),
  },
  {
    name: "push_directory",
    title: "ابعت فريق المكتب ووصلاته",
    description:
      "ابعت فريق المالك (وكلاء وناس) ومين بيوصل لأي نظام. actors: [{key, name, kind: agent|person, team?, preset? (claude chatgpt gemini grok deepseek glm kimi muse hermes server_agent custom_agent site n8n telegram_bot workspace_bot staff), thinks? (بيفهم ويكتب)، active?, look?}] · reach: [{actor, system, state: ok|limited|cut, way?: tools|push|browser, note?}] (النظام لازم يكون مبعوت قبل بـ push_systems). نوع الشخص ما بيتغيّر. الشخص ما بيتربط بحسابه من هون (الحساب والتيليجرام من الإعدادات ← الفريق). بنفس key بيتحدّث، وما بيتكرر. dry_run=true للتجربة. ممنوع أي بيانات زبون — اسم زبون أو هاتفه أو عنوانه أو إيميل: البعتة بتنرفض كلها.",
    input: PushDirectoryInput,
    readOnly: false,
    run: async (a, ctx) => {
      const d = a as z.infer<typeof PushDirectoryInput>;
      if (!d.actors?.length && !d.reach?.length) return fail("ابعت actors أو reach");
      return legoRun("الفريق", () => pushDirectory(d, ctx.actor, { by: ctx.actorKey ?? "planner" }));
    },
  },
  {
    name: "push_sentence_rules",
    title: "ابعت قواعد المالك كجمل",
    description:
      "ابعت قواعد المالك كجمل: rules: [{key, kind (ban banact once halt must mix time appr limit), segs: [{slot, value}] بخانات الشكل، then? («وإذا انكسرت»: ارفضه وكمّل · وقّف وارجع لـClaude · اسألني · نبّهني بس · صلّحه لحالك · أجّله للوقت المسموح · بدّل الصياغة · كمّل من غيره)، scope? (all أو مفتاح مهمة)، enabled?, order?}]. بنفس key بتتحدّث نفس القاعدة وما بتتكرر. قاعدة بخانة مش من شكلها بتنرفض وبيقلك الخانات الصح. ما بتغيّر محرّك أرقام الحملات. dry_run=true للتجربة. ممنوع بيانات زبون أو مفاتيح.",
    input: PushSentenceRulesInput,
    readOnly: false,
    run: async (a, ctx) => legoRun("القواعد", () => pushSentenceRules(a as z.infer<typeof PushSentenceRulesInput>, ctx.actor)),
  },
  {
    name: "push_goals",
    title: "ابعت أهداف المالك",
    description:
      "ابعت أهداف المالك: goals: [{key, name, counts (مفتاح رقم من أرقام الموقع، أو مفتاح عدّاد من push_counters)، unit?, target (رقم موجب)، period: day|week|month, scope?, if_behind?: notify|plan|task («وإذا تأخرنا»)، if_behind_task? (مفتاح مهمة لما task)، enabled?, order?}]. بنفس key بيتحدّث، وما بيتكرر. الموقع هو اللي بيحسب المسار والتأخر من الأرقام، مش إنت. dry_run=true للتجربة. ممنوع بيانات زبون.",
    input: PushGoalsInput,
    readOnly: false,
    run: async (a, ctx) => legoRun("الأهداف", () => pushGoals(a as z.infer<typeof PushGoalsInput>, ctx.actor)),
  },
  {
    name: "push_counters",
    title: "ابعت أرقام العدّادات",
    description:
      "ابعت رقم يوم لعدّاد الموقع ما بيعرفه بنفسه (لايكات · متابعين · أي شي): counters: [{key (حروف صغيرة), day (YYYY-MM-DD بتوقيت عمّان)، value (رقم)، source?}]. إعادة البعت لنفس (key, day) بتحدّث الرقم ما بتكرر. يوم لسا ما إجا بينرفض. الهدف بيعدّ هالـ key. dry_run=true للتجربة. ممنوع بيانات زبون.",
    input: PushCountersInput,
    readOnly: false,
    run: async (a, ctx) => legoRun("العدّادات", () => pushCounters(a as z.infer<typeof PushCountersInput>, ctx.actor, { source: ctx.actorKey ?? "manual" })),
  },
  {
    name: "report_reach",
    title: "قول وين بتوصل",
    description:
      "قول للموقع وين بتوصل ووين لأ: reach: [{system, state: ok (بتوصل) · limited (بتوصل بحدود) · cut (مقطوع), way?: tools|push|browser, note? (سطر: ليش)}]. هاد صفّك إنت بس (من توكنك). الموقع بيعرضه على مكتبك وبيحوّل القطعة اللي بدها نظام مقطوع لحدا تاني. ابعته لما تتغيّر وصلة، وبآخر كل تشغيل لو شفت قطع. dry_run=true للتجربة. ممنوع بيانات زبون.",
    input: ReportReachInput,
    readOnly: false,
    run: async (a, ctx) => legoRun("الوصلات", () => reportReach(a as z.infer<typeof ReportReachInput>, ctx.actor, ctx.actorKey)),
  },
  {
    name: "get_jobs",
    title: "شو جدولتي؟",
    description:
      "اقرا مهامك من الموقع: الموقع هو الساعة والسجل، وجدولتك بتنقرا من هون مش بالعكس. لكل مهمة: المفتاح (نفس مفتاح log_run) · الرقم · الاسم · النوع · الموعد (cron أو كلام أو runs_at) · wake (self: بتصحى لحالك · site: الموقع بيطلبها منك بالطابور فاقرا get_handoffs) · الخطوات (id · title · enabled: اللي enabled=false تخطّاها) · الموعد الجاي · آخر تشغيل. الافتراضي: المهام المكلّف فيها وكيل توكنك؛ all=true بيجيبها كلها. اقراها بأول كل جولة، وبعد أي تغيير ابعث push_jobs. ورقة المهمة (T10): rules (قواعدها بنصها) · expected_min (دقايق) · result_topic · countries (رموز البلدان) · store · pages، ولكل خطوة started_by · handoff_to · result_to · expected_min · rules (null = ما انكتب). الملخصات المنشورة: لكل مهمة summary {name, source, flag, approved_source} (flag = conflict: نفس الملخص من مصدرين · not_approved: مصدرها مش المعتمد)، وبالجواب summary_conflicts وsummary_undeclared (مهام شغّالة بتنشر لنفس توبيك ملخص مكتوب وما حكت عن ملخصها)، ولو summary_unavailable=true ما انقرت الملخصات (مش معناها ما في تضارب): بلّغ المنسّق، وما بتغيّر شي منهم. كل مهمة فيها lines: أسماء خطوط عملها (عام = بتخدمهم كلهم، [] = بلا خط؛ null = ما انقرت) — اسم بس، والمالك هو اللي بيحدّدها.",
    input: z
      .object({
        all: z.boolean().optional().describe("true: كل مهام الموقع مش بس مهامك"),
        key: z.string().trim().min(1).max(60).optional().describe("مهمة وحدة بمفتاحها"),
        country: countryArg,
      })
      .strict(),
    readOnly: true,
    run: async (a, ctx) => {
      const q = a as { all?: boolean; key?: string; country?: string };
      const want = askedCountry(q.country);
      if (!want.ok) return fail(want.text);
      const now = new Date();
      const cards = await listWorkflows(now);
      const owned = cards.filter((c) => (q.key ? c.key === q.key : q.all || actorOwnsAssignee(ctx.actorKey, c.assigneeKey ?? "claude")));
      // T11 · D183: with a country, only the jobs placed under it; the ones with no single country are listed apart (country_unset), never dropped
      const split = splitOwn(owned, want.choice);
      const mine = split.shown;
      // the words of each step: its piece, its chips, the sentence it reads as, and what the one who carries it out reads (LEGO · L4)
      const pctx = pieceContext(await loadPieceCatalog());
      const topicBook = mine.some((c) => c.resultTopic) ? await loadBook().catch(() => null) : null;
      const places = mine.some((c) => c.countries.length || c.storeKey || c.pageKeys.length) ? await loadPlaces().catch(() => null) : null;
      // v7 · 9-C (D281): the lines are read ONCE per call, and only when some task here carries one (the same guard as the places); the names resolve in memory, never a query per task, and never the owner's note
      const lineRows = mine.some((c) => c.lines.length) ? await loadLines().catch(() => null) : [];
      const cutSystems = new Set(ctx.actorKey ? (await db.actorReach.findMany({ where: { actorKey: ctx.actorKey, state: "cut" }, select: { system: true } })).map((r) => r.system) : []);
      // v7 · step 4-C: the summary each task publishes, its source and the one flag; and the tasks that post to the same topic and say nothing about their summary (the daily check reads them)
      // the same read the site's screens use (merged, archived and switched-off tasks count for nothing), so an agent never sees a flag the owner does not
      // when it cannot be read the answer says so (`summary_unavailable`): «no flag» is never guessed
      const view = await loadSummaryView().catch(() => null);
      const sums = view ?? { conflicts: [], flags: {} as Record<string, string>, approved: {} as Record<string, string>, undeclared: [] };
      const jobs = mine.map((c) => ({
        key: c.key,
        number: c.number,
        name: c.name,
        kind: c.kind,
        enabled: c.enabled && !c.finishedAt,
        finished: !!c.finishedAt,
        wake: c.wake,
        assignee: c.assigneeKey ?? "claude",
        // what the owner wrote about the task: read it with the steps
        description: c.description ?? null,
        // T10 · ورقة المهمة: قواعدها بنصها الكامل، مدتها المتوقعة (دقايق)، والتوبيك اللي نتيجتها بتروح له (باسمه من إعدادات تيليجرام) — null = ما انكتب
        rules: c.rules ?? null,
        expected_min: c.expectedMin ?? null,
        // v7 · 4-C: الملخص اللي بتنشره المهمة ومصدره (null = ما انكتب) والعلامة: conflict = نفس الملخص من مصدرين · not_approved = مصدرها مش المعتمد
        summary: c.summaryName && c.summarySource ? { name: c.summaryName, source: c.summarySource, flag: Object.hasOwn(sums.flags, c.key) ? sums.flags[c.key]! : null, approved_source: Object.hasOwn(sums.approved, c.summaryName) ? sums.approved[c.summaryName]! : null } : null,
        result_topic: c.resultTopic ? { key: c.resultTopic, name: topicBook ? topicName(topicBook, c.resultTopic) : c.resultTopic } : null,
        // T10 · D174: وين المهمة بتشتغل: بلدانها (رموز)، متجرها، وصفحاتها (رقم ميتا + اسمها) — فاضي/null = ما انكتب
        countries: c.countries,
        // T11 · D183: بلد المهمة (رمز واحد أو all = عام)؛ null = بدها تحديد بلد (ما انكتب أو «عام» مخلوط ببلد)
        country: placementWord(placementOf(c.countries)),
        // D222: ملف ونتيجة الشيت — وين بتكتب نتيجتها: لكل بلد {country, file: SY|JO|general, tab}
        sheet_targets: c.sheetTargets,
        store: c.storeKey ? { key: c.storeKey, name: places?.stores.find((x) => x.key === c.storeKey)?.name ?? c.storeKey } : null,
        pages: c.pageKeys.map((k) => ({ key: k, name: places?.pages.find((x) => x.metaId === k)?.name ?? k })),
        // v7 · 9-C: خطوط العمل اللي المهمة بتشتغل إلها (أسماء بس؛ «عام» = بتخدمهم كلهم؛ [] = بلا خط)؛ null = ما قدرت أقرا الخطوط. المالك هو اللي بيحدّدها، وما بتتغيّر بـ push على مهمة موجودة
        lines: !c.lines.length ? [] : lineRows === null ? null : (lineNamesOf(c.lines, lineRows).length ? lineNamesOf(c.lines, lineRows) : null), // null = not read, or its line row is gone
        // «الأيام»: today's part of a task that differs by day (and whether it runs today at all)
        ...(c.week ? (() => { const d = dayBlock(c.week, now)!; return { runs_today: d.runs, today: dayText(d) }; })() : {}),
        schedule: c.schedule,
        schedule_text: c.scheduleText,
        runs_at: c.runsAt,
        ends_at: c.endsAt,
        grace_min: c.graceMin,
        max_run_min: c.maxRunMin,
        steps: c.graph.nodes
          .filter((n) => n.type !== "trigger")
          .map((n) => {
            const piece = n.piece && isPieceKey(n.piece) ? n.piece : null;
            const input = { key: piece ?? "free", slots: piece ? n.slots : { text: n.label }, otherwise: n.otherwise };
            return {
              id: n.id,
              title: n.label,
              enabled: !n.disabled,
              piece,
              slots: piece ? (n.slots ?? {}) : null,
              otherwise: n.otherwise ?? null,
              doer: n.assignee ?? null,
              // T10 · ورقة الخطوة (null = ما انكتب)
              started_by: n.startedBy ?? null,
              handoff_to: n.handoffTo ?? null,
              result_to: n.resultTo ?? null,
              expected_min: n.expectedMin ?? null,
              rules: n.rules ?? null,
              sentence: piece ? renderSentence(input, pctx) : n.label,
              instruction: `${piece ? instructionFor(input, pctx) : (n.prompt?.trim() || n.label)}\n${STEP_PROOF_LINE}`,
              // LEGO · L13: this piece's system is one the caller reported cut from — it will not be able to take it
              ...(cutSystems.has(systemOf(n.slots) ?? "") && piece ? { blocked: `إنت مقطوع عن «${systemOf(n.slots)}» — ما بتقدر تاخدها، بتروح للبديل` } : {}),
            };
          }),
        next_run: c.nextRun,
        last_run: c.lastRun ? { ref: c.lastRun.ref, status: c.lastRun.status, started_at: c.lastRun.startedAt, scheduled_for: c.lastRun.scheduledFor ?? null } : null,
      }));
      const country_unset = split.unset.map((c) => ({ key: c.key, name: c.name, why: whyUnset(placementOf(c.countries)), countries: c.countries }));
      const unsetNote = country_unset.length ? ` — ${country_unset.length} مهمة بدها تحديد بلد (country_unset)` : "";
      return ok((jobs.length ? `${jobs.length} مهمة: ${jobs.slice(0, 8).map((j) => `${j.number ?? "—"} ${j.name}${j.enabled ? "" : " (مطفية)"}`).join("، ")}${jobs.length > 8 ? "…" : ""}` : want.choice ? `ما في مهام تحت «${want.choice}».` : "ما في مهام مكلّف فيها وكيلك — جرّب all=true.") + unsetNote, { jobs, country_unset, summary_conflicts: sums.conflicts, summary_undeclared: sums.undeclared, ...(view ? {} : { summary_unavailable: true }) });
    },
  },
  {
    name: "record_order",
    title: "سجّل أمر ساري",
    description:
      "المالك أعطاك تعليمة مؤقتة بالمحادثة («ما في فيديو جديد لحد ما أقلك ارجع»)؟ سجّلها هون بدل ما تعمل مهمة تذكير: text بكلامه، effect=restrict (بيشدّد: وقّف، لا تعمل، خفّض) فعّال فوراً، أو allow (بيرخّي: زيد، اسمح، ارجع) فبينزل قرار للمالك قبل ما يفعّل. domain وjob_keys وproducts تحدد شو بيأثّر عليه، وuntil لحد إيمتى (فاضي = لحد ما يقول ارجع). الجواب بيقلك أي واحد صار: active أو pending.",
    input: OrderInput,
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const o = await createOrder(a as OrderInputT, { actor: ctx.actor, source: "mcp", isOwner: false });
        return ok(o.status === "active" ? "الأمر فعّال هلأ — اقراه بأول كل تشغيل." : "الأمر بيرخّي: نزل قرار للمالك، وما بيصير فعّال إلا بموافقته.", { order: o });
      } catch (e) {
        if (e instanceof OrderRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "end_order",
    title: "أنهِ أمر ساري",
    description: "المالك قال «ارجع» بالمحادثة؟ ابعت id الأمر. إنهاء أمر بيشدّد ترخية: بينزل قرار للمالك وبيضل الأمر فعّال لحد ما يوافق (الجواب بيقلك ended=false). ولا شي بينحذف.",
    input: z.object({ id: z.string().trim().min(1).max(40) }).strict(),
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const r = await endOrder((a as { id: string }).id, { actor: ctx.actor, source: "mcp", isOwner: false });
        return ok(r.ended ? "انتهى الأمر." : "انبعت طلب الإنهاء للمالك — الأمر بيضل فعّال لحد ما يوافق.", { order: r.order, ended: r.ended });
      } catch (e) {
        if (e instanceof OrderRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "request_approval",
    title: "اطلب موافقة المالك",
    description:
      "اطلب قرار من المالك: عنوان، سطر ليش، الأرقام الأساسية، المبلغ، الخيارات، والاستعجال (red بيرنّ التلفون وهو صاحي · orange إشعار بصوت · yellow صامت بـ «اليوم»). ابعت ref ثابت حتى ما يتكرر الطلب لو أعدت المحاولة. الجواب فيه رقم الطلب؛ اقرأ القرار بعدين بـ get_approvals ونفّذ بالتشغيل الجاي. ما بتنفّذ أي صرف قبل ما يوافق.",
    input: ApprovalInput,
    readOnly: false,
    run: async (a, ctx) => {
      try {
        // v7 · H1 (D261): a ref that is another agent's is not served back (its content is not this token's)
        const ref = (a as { ref?: string }).ref;
        if (ref && (await hubAgentsOn())) {
          const found = await db.approval.findUnique({ where: { ref } });
          if (found && !(await ownApprovals(ctx.actorKey, [found])).length) return fail("الـ ref مستخدم، جرّب ref تاني");
        }
        const r = await requestApproval(a as z.infer<typeof ApprovalInput>, ctx.actor, new Date(), { requestedBy: ctx.actorKey ?? "claude" });
        // what is true now — never «رنّ التلفون»: the notice is queued for his phone, held while he sleeps, or only in the bell (the sender may still fail; the bell has it either way)
        const how = { queued: "انبعت للإشعارات (بيوصل لجواله خلال دقيقة)", held_asleep: "المالك نايم — بيطلع بإشعار «وإنت نايم» لما يصحى", site_only: "بالجرس بالموقع بس (ما في جهاز مربوط أو هيك اختار)", already: "موجود من قبل (نفس الـ ref)" }[r.delivery];
        return ok(`${r.created ? "انبعت" : "الطلب موجود"}: «${r.approval.title}» — ${how}. رقمه ${r.approval.id}`, { approval: r.approval, delivery: r.delivery });
      } catch (e) {
        if (e instanceof Refused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "get_approvals",
    title: "اقرا قرارات المالك",
    description: "اقرا الطلبات المفتوحة وقرارات آخر 48 ساعة اللي ما نفّذتها لسا: approved (موافق) · rejected (رفض) · postponed (مأجّل لـ postponed_until) · cancelled (ألغاه) · expired (انتهى بلا جواب) · ended_day · ended_time · superseded (انتهى بلا قرار أو إجا طلب أجدد: اعتبره رفض وما تنفّذ شي) · pending (لسا). نفّذ جوّا القواعد بس على اللي انوافق عليه، ولا تعيد طلب انرفض. بعد ما تنفّذ قرار ابعت ack_approval عشان ما يرجع يتعرض عليك.",
    input: z
      .object({
        status: z.array(z.enum(APPROVAL_STATUSES)).max(APPROVAL_STATUSES.length).optional(),
        ids: z.array(z.string().trim().min(1).max(40)).max(50).optional(),
        since: z.string().trim().min(8).max(40).optional().describe("وقت ISO — بس اللي تغيّر بعده"),
        limit: z.number().int().min(1).max(200).optional(),
        country: countryArg,
      })
      .strict(),
    readOnly: true,
    run: async (a, ctx) => {
      const i = a as { status?: string[]; ids?: string[]; since?: string; limit?: number; country?: string };
      const want = askedCountry(i.country);
      if (!want.ok) return fail(want.text);
      const since = i.since ? new Date(i.since) : undefined;
      if (since && Number.isNaN(since.getTime())) return fail("since: وقت مش صحيح");
      // v7 · H1 (D261): with the owner's hub switch on, a token reads only the decisions that are its own — asked in the query, so the limit applies to its own rows
      const all = await listApprovals({ status: i.status, ids: i.ids, since, limit: i.limit, ...((await hubAgentsOn()) ? { ownedBy: ctx.actorKey ?? null } : {}) });
      // T11 · D183: an approval takes its country from its task; one with no task is not a task's and is never hidden
      const split = await splitByJob(all, (x) => x.workflowKey, want.choice);
      const country_unset = split.unset.map((x) => ({ id: x.id, title: x.title, job: x.workflowKey }));
      return ok(`${split.shown.length} طلب${country_unset.length ? ` — ${country_unset.length} على مهمة بدها تحديد بلد (country_unset)` : ""}`, { approvals: split.shown, country_unset });
    },
  },
  {
    name: "ack_approval",
    title: "نفّذت هالقرار",
    description: "بعد ما تنفّذ قرار المالك (موافق أو رفض أو أي قرار انحسم) ابعت id الطلب: بيتعلّم «انعمل عليه» وما بيرجع يطلع بـ get_approvals. ما بتقدر تعمل ack لطلب لسا ما انقرر.",
    input: z.object({ id: z.string().trim().min(1).max(40) }).strict(),
    readOnly: false,
    run: async (a, ctx) => {
      try {
        if (await hubAgentsOn()) {
          const row = await db.approval.findUnique({ where: { id: (a as { id: string }).id } });
          if (row && !(await ownApprovals(ctx.actorKey, [row])).length) return fail("الطلب مش موجود");
        }
        const r = await ackApproval((a as { id: string }).id, ctx.actor);
        return ok(`تعلّم «${r.title}» — انعمل عليه.`, { approval: r });
      } catch (e) {
        if (e instanceof Refused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "notify",
    title: "نبّه",
    description: "تنبيه ما بيوقف شغلك: 🔴 red · 🟠 orange · 🟡 yellow، ولمين (owner أو abdullah أو mohammad…). الأحمر والبرتقالي بيطلعوا على تيليجرام لما المالك صاحي؛ الأصفر بيظهر بـ «اليوم» بس. ابعت key ثابت حتى ما يتكرر نفس التنبيه.",
    input: z
      .object({
        title: z.string().trim().min(1).max(200),
        body: z.string().trim().min(1).max(600).optional(),
        urgency: z.enum(["red", "orange", "yellow"]),
        audience: z.string().trim().min(1).max(30).optional().describe("الافتراضي owner"),
        href: z.string().trim().max(200).optional().describe("مسار بالموقع، مثلاً /ads"),
        key: z.string().trim().min(1).max(100).optional().describe("نفس المفتاح = نفس التنبيه"),
        topic: z.string().trim().min(1).max(60).optional().describe("اسم توبيك تيليجرام من سجل المالك (مثلاً «ملخصات ميوز»، «تقارير وأداء»): التنبيه بيروح له، حتى لو أصفر. توبيك مش مكتوب بسجل المالك بينرفض بجملة «ناقص»"),
      })
      .strict(),
    readOnly: false,
    run: async (a) => {
      const i = a as { title: string; body?: string; urgency: "red" | "orange" | "yellow"; audience?: string; href?: string; key?: string; topic?: string };
      const refusal = refuseIfPrivate(i.title, i.body);
      if (refusal) return fail(refusal);
      if (i.href && !i.href.startsWith("/")) return fail("href: مسار داخلي بيبدأ بـ /");
      // a topic is kept by its key; a name nobody wrote is «ناقص» — refused, never guessed
      let topic: string | undefined;
      if (i.topic) {
        const book = await loadBook().catch(() => null);
        if (!book || !knownTopic(book, i.topic)) return fail(missingTopicSentence(i.topic));
        topic = topicRows(book).find((r) => r.key === i.topic || nameKey(r.name) === nameKey(i.topic!))?.key ?? i.topic;
      }
      const n = await createNotification({ ...i, topic, source: "mcp" });
      const d = n.created ? await dispatchNotification(n.id) : { delivered: true, delivery: "queued" as const, reason: "موجود من قبل" };
      // `delivery` is what is true now (queued · held_asleep · site_only); `delivered` is true only when a channel really took it
      return ok(`${n.created ? "انحفظ" : "موجود"} التنبيه — ${d.delivered ? "انبعت" : (d.reason ?? "ما انبعت")}`, { id: n.id, created: n.created, delivered: d.delivered, delivery: d.delivery, reason: "reason" in d ? d.reason : undefined });
    },
  },
  {
    name: "get_mode",
    title: "المالك صاحي ولا نايم؟",
    description: "اقراها قبل أي شي بدو المالك: صاحي (awake) أو نايم (asleep)، وقائمة «صلاحيات الليل» (المهام المسموحة وهو نايم مع سقف كل وحدة). وهو نايم: لا ترنّ، وأي شي بدو موافقته بيستنى للصبح إلا لو نوعه (kind) من اللي بيصحّوه.",
    input: z.object({}).strict(),
    readOnly: true,
    run: async () => {
      const m = await currentMode();
      const queued = await db.approval.count({ where: { status: "pending" } });
      return ok(m.mode === "awake" ? "المالك صاحي" : "المالك نايم — لا ترنّ", { mode: m.mode, switch: m.switch, since: m.since, schedule: m.schedule, night_permissions: m.nightPermissions, wake_kinds: m.wakeKinds, pending_approvals: queued });
    },
  },
  {
    name: "get_rules",
    title: "قواعد الحملات",
    description: "القواعد الحالية (الإصدار الأخير دايماً): الأرقام والنصوص الـ 14، و standing_orders = الأوامر السارية (تعليمات المالك المؤقتة اللي بتأثّر على مهام)، و sentences = قواعد المالك كجمل (ممنوع · لازم · وقّف · موافقتي · وقت · حد) مع «وإذا انكسرت» لكل وحدة: اشتغل عليها وإذا انكسرت وحدة اعمل اللي بتقوله. اقراها بأول كل تشغيل: الأمر اللي بيشدّد (restrict) بيغلب أي قاعدة. إذا في أرقام ناقصة (missing) قول للمالك بدل ما تخمّن — وما تنفّذ قاعدة رقمها ناقص. rejection = ليش انرفضت الطلبات: جدول المالك (رمز السبب ← مصدره: الإعلان · العرض والتأكيد · الشحن · غير محدد) وآخر 7 أيام مقسومة على المصادر ولكل منتج (من نظام الطلبات، بلا بيانات زبون).",
    input: z.object({ country: countryArg }).strict(),
    readOnly: true,
    run: async (a) => {
      const want = askedCountry((a as { country?: string }).country);
      if (!want.ok) return fail(want.text);
      const r = await getRules();
      // D218: why orders were refused (the owner's table and the last 7 days by source) — a failure to read it never stops the rules
      const rejection = await loadRejectionView().catch(() => null);
      const standing_orders = await standingOrdersForClaude();
      // LEGO · L7: the owner's rules as sentences (the ones that are on), with what to do when one is broken
      // T11 · D183: with a country, the sentences that APPLY to work there (every `all` one, the country's own, its tasks'); a rule of a task with no country is in country_unset (it still applies to that task)
      const split = await splitSentences(await sentencesForAgents(), want.choice);
      const sentences = split.shown;
      const country_unset = split.unset;
      return ok(`القواعد v${r.version}${r.missing.length ? ` — ناقص ${r.missing.length} رقم` : ""}${standing_orders.length ? ` — ${standing_orders.length} أمر ساري` : ""}${sentences.length ? ` — ${sentences.length} قاعدة جمل` : ""}${country_unset.length ? ` — ${country_unset.length} قاعدة على مهمة بدها تحديد بلد (country_unset)` : ""}`, { version: r.version, updated_at: r.updatedAt, rules: r.rules, text: r.text, missing: r.missing, standing_orders, sentences, country_unset, rejection });
    },
  },
  {
    name: "list_tasks",
    title: "المهام",
    description: "اقرا المهام: بالحالة (new · doing · waiting_approval · stalled · done)، المسؤول، اللوحة. المهام المؤرشفة ما بتطلع. country (T11): بلد واحد أو all = عام: بس اللي تحته، واللي بلا بلد بـ country_unset.",
    input: z.object({ status: z.array(z.enum(TASK_STATUSES)).max(5).optional(), assignee: z.string().trim().min(1).max(40).optional(), board: z.string().trim().min(1).max(40).optional(), limit: z.number().int().min(1).max(300).optional(), country: countryArg }).strict(),
    readOnly: true,
    run: async (a, ctx) => {
      const { country, ...f } = a as Parameters<typeof listTasks>[0] & { country?: string };
      const want = askedCountry(country);
      if (!want.ok) return fail(want.text);
      // v7 · H1 (D261): with the owner's hub switch on, a token reads only the tasks assigned to it (the same rule the handoff queue uses)
      const listed = (await hubAgentsOn()) ? (await listTasks({ ...f, assignee: undefined, assigneeIn: undefined, ownedBy: ctx.actorKey ?? null })).filter((t) => taskIsMine(ctx.actorKey, t)) : await listTasks(f);
      // T11 · D183: a task is under one country or «عام»; the ones with none are counted apart, not dropped
      const split = splitOwn(listed, want.choice);
      const country_unset = split.unset.map((t) => ({ id: t.id, title: t.title, why: whyUnset(placementOf(t.countries)), countries: t.countries ?? [] }));
      return ok(`${split.shown.length} مهمة${country_unset.length ? ` — ${country_unset.length} بدها تحديد بلد (country_unset)` : ""}`, { tasks: split.shown, country_unset });
    },
  },
  {
    name: "update_task",
    title: "حرّك مهمة",
    description: "غيّر حالة مهمة أو مسؤولها أو موعدها، أو أرشفها (archived=true — ما بتنحذف أبداً).",
    input: TaskUpdateInput,
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const i = a as z.infer<typeof TaskUpdateInput>;
        const hub = await hubAgentsOn();
        if (hub) {
          // v7 · H1 (D261): a token moves only its own tasks, and never hands one to somebody else (that is the owner's)
          const row = await db.task.findUnique({ where: { id: i.id }, select: { assignee: true } });
          if (!row || !taskIsMine(ctx.actorKey, row)) return fail("المهمة مش موجودة");
          if (i.assignee !== undefined || i.executor !== undefined) return fail("تغيير مسؤول المهمة للمالك بس");
        }
        const t = await updateTask(i, ctx.actor, hub ? { actorKey: ctx.actorKey ?? null } : undefined);
        return t ? ok(`تحدّثت «${t.title}» — ${t.status}`, { task: t }) : fail("المهمة مش موجودة");
      } catch (e) {
        if (e instanceof TaskRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "create_task",
    title: "مهمة جديدة",
    description: "أنشئ مهمة (مثلاً طلب هوكات من هيرمز أو دفعة فيديوهات من ليث) مع مسؤول وموعد وربط (link_type/link_id). تتبّع الطلب بعدها بـ update_task.",
    input: TaskCreateInput,
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const i = a as z.infer<typeof TaskCreateInput>;
        // v7 · H1 (D261): with the hub switch on a token makes tasks for itself only, and never one that is already «done» (that needs update_task with a proof); handing work to somebody else is the handoff queue or the owner
        if (await hubAgentsOn()) {
          if (i.assignee && !taskIsMine(ctx.actorKey, { assignee: i.assignee })) return fail("المهمة بتنعمل لإلك بس — تكليف غيرك بيمرّ بطابور التسليم أو بالمالك");
          if (i.status === "done" || i.status === "doing") return fail("المهمة بتنعمل جديدة: بعدين حرّكها بـupdate_task (بلّشت، وخلصت مع proof)");
          i.assignee = i.assignee ?? ctx.actorKey ?? "claude";
        }
        const t = await createTask(i, ctx.actor, "mcp");
        return ok(`انعملت مهمة «${t.title}»`, { task: t });
      } catch (e) {
        if (e instanceof TaskRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "get_handoffs",
    title: "شو مسلَّم إلك؟",
    description:
      "اقرا طابور التسليم: شغل المالك ضغط عليه «شغّل هلق»، أو خطوة وقفت وبدها حدا يكمّلها. كل بند فيه شو المطلوب والخطوات والمدخلات وآخر خطأ ومعرّف التشغيل (run_ref). الافتراضي: المفتوح والمأخود المسلَّم لتوكنك (اللي مكلّف فيه وكيلك). اقراها بأول كل تشغيل وكل 10 دقايق.",
    input: z
      .object({
        assignee: z.string().trim().min(1).max(40).optional().describe("الافتراضي: وكيل توكنك (Claude = كل أنواع Claude). أو hermes · muse · مفتاح شخص"),
        status: z.array(z.enum(HANDOFF_STATUSES)).max(4).optional().describe("الافتراضي open + claimed"),
        workflow: z.string().trim().min(1).max(60).optional(),
        country: countryArg,
      })
      .strict(),
    readOnly: true,
    run: async (a, ctx) => {
      const q = a as { assignee?: string; status?: (typeof HANDOFF_STATUSES)[number][]; workflow?: string; country?: string };
      const want = askedCountry(q.country);
      if (!want.ok) return fail(want.text);
      // v7 · H1 (D261): with the hub switch on a token reads only the handoffs given to it
      if (await isForeignQueue(ctx.actorKey, q.assignee)) return fail("هالطلبات مش إلك");
      const all = await listHandoffs({ assignee: q.assignee ?? ctx.actorKey ?? "claude", status: q.status, workflow: q.workflow });
      // T11 · D183: a handoff takes its country from its task; one on a task with no country is in country_unset (still yours to see, never lost)
      const split = await splitByJob(all, (h) => h.workflowKey, want.choice);
      const list = split.shown;
      const country_unset = split.unset.map((h) => ({ id: h.id, title: h.title, job: h.workflowKey }));
      const unsetNote = country_unset.length ? ` — ${country_unset.length} على مهمة بدها تحديد بلد (country_unset)` : "";
      return ok((list.length ? `في ${list.length} مسلَّم: ${list.slice(0, 5).map((h) => `«${h.title}» (${h.workflowKey})`).join("، ")}` : "ما في شي مسلَّم هلأ.") + unsetNote, { handoffs: list, country_unset });
    },
  },
  {
    name: "claim_handoff",
    title: "خذ تسليم",
    description: "خذ تسليم قبل ما تبلّش فيه — الورك فلو بيصير «عم يشتغل» والمالك بيشوف إنه عندك. بس المكلّف فيه بياخده، واللي أخدها قبلك بيجيك خطأ. الجواب فيه claim: رمز الاستلام، ابعته مع complete_handoff. إذا سكتّ (ما سجّلت log_run) أكتر من مدة التشغيل بيرجع للطابور.",
    input: z.object({ id: z.string().trim().min(1).max(40) }).strict(),
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const r = await claimHandoff((a as { id: string }).id, ctx.tokenName, ctx.actor, new Date(), { actorKey: ctx.actorKey });
        const h = r.handoff;
        return ok(`أخدت «${h.title}». نفّذ الخطوات وسجّلها بـ log_run (job=${h.workflowKey}, ref=${h.runRef}) وبعدين complete_handoff مع claim=${r.claim}`, { handoff: h, claim: r.claim });
      } catch (e) {
        if (e instanceof HandoffRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "complete_handoff",
    title: "جاوب تسليم",
    description:
      "جاوب تسليم: سطر شو انعمل (note) وأرقام النتيجة (result) ورمز الاستلام (claim). بلا run_status حالة التشغيل ما بتنقلب: تشغيل خلص بيضل متل ما خلص، وتشغيل طلبه المالك وما فشلت خطوة منه بيصير ok، وخطوة واقفة بتتفكّ وتكمّل إنت (أو قول run_status=ok/failed). ما في صرف ولا موافقة هون — اللي بدو موافقة المالك بيروح request_approval.",
    input: HandoffComplete.extend({ id: z.string().trim().min(1).max(40) }).strict(),
    readOnly: false,
    run: async (a, ctx) => {
      const { id, ...rest } = a as { id: string } & z.infer<typeof HandoffComplete>;
      try {
        const r = await completeHandoff(id, rest, ctx.tokenName, ctx.actor, new Date(), { actorKey: ctx.actorKey });
        return ok(`انجاوب «${r.handoff.title}» — التشغيل ${r.run?.status ?? "—"}.`, { handoff: r.handoff, run: r.run });
      } catch (e) {
        if (e instanceof HandoffRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "create_handoff",
    title: "سلّم شغلة",
    description:
      "إذا خطوة وقفت (فشلت، انتهت مهلتها، ناقصها ربط، بدها جواب) ولا تقدر تكمّلها: سلّمها بدل ما تخليها تضيع — مع شو المطلوب بالضبط، آخر خطأ، والمدخلات (بلا بيانات زبائن). بتظهر عند المالك «متوقف — Claude بيكمّلها» وبيقدر يعطيها لحدا تاني.",
    input: HandoffCreate,
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const r = await createHandoff(a as z.infer<typeof HandoffCreate>, ctx.actor);
        return ok(`${r.created ? "انسلّمت" : "موجودة من قبل"}: «${r.handoff.title}» لـ ${r.handoff.assigneeLabel}. رقمها ${r.handoff.id}`, { handoff: r.handoff });
      } catch (e) {
        if (e instanceof UnknownJob) return fail(`المفتاح مش معروف. المفاتيح: ${e.known.join("، ")}`);
        if (e instanceof HandoffRefused || e instanceof RunRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "get_bank_table",
    title: "جدول البنك",
    description:
      "اقرا جدول البنك: لكل منتج ولكل بلد (سوريا/الأردن) كم فيديو ينفع يطلع (جديد + انظلم مرة)، وكم شغّال هلأ، وكم خلصت (نجحت، فشلت، انظلمت مرتين)، وكم فيديو ما انصنّف. مرجعك لكل فحص بنك. للعرض والمرجع بس: ما تبني عليه قرار إعلان ولا تغيير؛ القرار على طلبات الـOMS المؤكدة. الأرقام من نسخة مخزّنة بنتها الموقع (فيها وقت البناء وإذا كانت قديمة)، وما فيها رابط شيت ولا توكن. رقم ما انحسب = غايب مش صفر؛ و«missing» بتقول أي إعداد فاضي عند المالك.",
    input: z.object({}).strict(),
    readOnly: true,
    run: async () => {
      const t = tableForReader(await readBankSnapshot());
      const bad = refuseIfPrivate(JSON.stringify(t));
      if (bad) return fail(bad);
      return ok(t.built_at ? `جدول البنك: ${t.rows.length} صف${t.old ? " (قديم: آخر محاولة فشلت)" : ""}` : "جدول البنك ما انبنى لسا.", t);
    },
  },
  {
    name: "hunt_seen",
    title: "شفناه (الصيد)",
    description:
      "سجل «شفناه» لصيد المنتجات (الرقمي أو التصنيعي): ابعت روابط المنتجات اللي لقيتها (اسأل بـmark=false أول، وسجّل بعد ما تستعمل المنتجات: لو انقطع الرد وسجّلنا ما بيرجع الجواب نفسو)، وبيرجّع لكل رابط إذا الصيد شافو قبل (true) ولا جديد (false)، وبيسجّل الجداد (mark الافتراضي true) عشان ما يرجعوا. بيخزّن بصمة الرابط بس (مش الرابط ولا اسم ولا سعر)، وكل صيد إلو سجل لحالو. رابط فيه هاتف أو إيميل أو مفتاح أو اسم دخول بينرجع null وما بينخزّن. حتى 50 رابط بالمرة.",
    input: z
      .object({
        hunt: z.enum(HUNTS).describe("digital = صيد المنتجات الرقمية · manufacturing = صيد المنتجات التصنيعية"),
        links: z.array(z.string().trim().min(1).max(2000)).min(1).max(50).describe("روابط المنتجات"),
        source: z.string().trim().min(1).max(40).optional().describe("اسم المنصة اللي إجت منها الفكرة (حروف إنجليزي وأرقام)"),
        mark: z.boolean().optional().describe("الافتراضي true: سجّل الجداد. false = اسأل بس"),
      })
      .strict(),
    readOnly: false,
    run: async (input) => {
      const a = input as { hunt: (typeof HUNTS)[number]; links: string[]; source?: string; mark?: boolean };
      try {
        const r = await huntSeen(a.hunt, a.links, { mark: a.mark !== false, source: a.source ?? null });
        const fresh = r.results.filter((x) => x === false).length;
        return ok(`${a.links.length} رابط: ${fresh} جديد، ${r.results.filter((x) => x === true).length} شفناه قبل${r.results.some((x) => x === null) ? `، ${r.results.filter((x) => x === null).length} رابط مش مقبول` : ""}${r.added ? ` (سجّلنا ${r.added})` : ""}`, { ...r });
      } catch (e) {
        return fail(e instanceof HuntSeenRefused ? e.message : "ما قدرنا نفحص السجل");
      }
    },
  },
  {
    name: "get_video_requests",
    title: "شو مطلوب من الفيديوهات؟",
    description:
      "اقرا طلبات الفيديوهات (هوكات جديدة، سيناريو جديد، فيديو للتيست، فيديو تعبان) اللي المالك أو الكود طلبها وبانتظار هيرمز. كل طلب فيه JOB الفيديو وملف السيناريو وأرقامه. الافتراضي: المطلوبة والعند هيرمز. بدل REST: نفس الطابور.",
    input: z
      .object({
        status: z.array(z.enum(REQUEST_STATUSES)).max(6).optional().describe("الافتراضي asked + with_hermes"),
        product: z.string().trim().min(1).max(40).optional().describe("رمز المنتج"),
      })
      .strict(),
    readOnly: true,
    run: async (a) => {
      const q = a as { status?: (typeof REQUEST_STATUSES)[number][]; product?: string };
      const list = await listVideoRequests({ status: q.status ?? ["asked", "with_hermes"], product: q.product });
      return ok(list.length ? `في ${list.length} طلب فيديو: ${list.slice(0, 5).map((r) => `«${r.kindLabel}: ${r.label}»`).join("، ")}` : "ما في طلبات فيديو هلأ.", { requests: list });
    },
  },
  {
    name: "claim_video_request",
    title: "خذ طلب فيديو",
    description: "خذ طلب فيديو قبل ما تبلّش — بيصير «عند هيرمز» باسمك. اللي أخده قبلك بيجيه خطأ.",
    input: z.object({ id: z.string().trim().min(1).max(40) }).strict(),
    readOnly: false,
    run: async (a, ctx) => {
      try {
        const r = await claimVideoRequest((a as { id: string }).id, ctx.tokenName, ctx.actor);
        return ok(`أخدت «${r.kindLabel}: ${r.label}». لما تخلص: complete_video_request.`, { request: r });
      } catch (e) {
        if (e instanceof HandoffRefused) return fail(e.message);
        throw e;
      }
    },
  },
  {
    name: "complete_video_request",
    title: "جاوب طلب فيديو",
    description: "جاوب طلب فيديو: سطر شو انعمل (note)، أرقام النتيجة (result)، والفيديوهات اللي طلعت (new_videos: job · v_name · ملف الفيديو والسيناريو) — بتنضاف للبنك «جاهز». ما في صرف ولا ميتا هون.",
    input: VideoRequestComplete.extend({ id: z.string().trim().min(1).max(40) }).strict(),
    readOnly: false,
    run: async (a, ctx) => {
      const { id, ...rest } = a as { id: string } & z.infer<typeof VideoRequestComplete>;
      try {
        const r = await completeVideoRequest(id, rest, ctx.tokenName, ctx.actor);
        return ok(`انجاوب «${r.kindLabel}: ${r.label}» — ${r.statusLabel}.`, { request: r });
      } catch (e) {
        if (e instanceof HandoffRefused) return fail(e.message);
        throw e;
      }
    },
  },
  // D237: the Telegram tools (also served alone by /mcp/telegram)
  ...TG_TOOLS,
];

/** What every client is told on connecting: how to work with this server. */
export const SERVER_INSTRUCTIONS = [
  "هاد سيرفر الميديا باير. ابعتله الأرقام اللي قريتها (push_metrics · push_stock · push_videos)، وسجّل كل تشغيل (log_run)، واسأل المالك (request_approval) واقرا جوابه (get_approvals).",
  "قبل أي شي بدو المالك: get_mode (صاحي/نايم). وبأول كل تشغيل: get_rules — اشتغل على آخر نسخة، وإذا رقم ناقص قول للمالك ولا تخمّن.",
  "لا بتبعت أبداً اسم زبون أو هاتفه أو عنوانه (بينرفض). الصرف والتصنيع ورفع السقف وأي شي برّا القواعد: قرار المالك — اطلبه بـ request_approval ولا تنفّذه قبل ما يوافق.",
  "المالك بيضغط «شغّل هلق» على ورك فلو، وأي خطوة بتوقف: بتنزل بطابور التسليم. اقرا get_handoffs بأول كل تشغيل، خذ البند (claim_handoff) فبيرجّعلك رمز claim، نفّذه وسجّله بـ log_run (ref ثابت لازم)، وجاوب بـ complete_handoff مع الرمز. خطوة وقفت عندك: create_handoff بدل ما تخليها. بعد ما تنفّذ قرار للمالك: ack_approval.",
  "طلبات الفيديوهات (هوكات · سيناريو · تيست · فيديو تعبان): get_video_requests ← claim_video_request ← complete_video_request (مع new_videos لما يطلع فيديو جاهز).",
  "خريطة مهامك: الموقع هو الساعة والسجل — اقرا جدولتك بـ get_jobs (فيها wake: self بتصحى لحالك، site الموقع بيطلبها منك بالطابور فاقرا get_handoffs كل 10 دقايق)، وابعت push_jobs (replace=true) بعد أي تغيير بجدولتك؛ الجواب بيقلك أي مهمة طفّاها المالك. اقرا enabled بجواب log_run كمان. بأول كل تشغيل ابعت scheduled_for (موعده) ليتربط بموعده — وإلا الموقع بيكتب «فاتت» لو ما وصل تسجيل خلال المهلة.",
  "ليغو (المكتب والقطع): مهامك بتجي خطواتها كقطع — get_jobs بيعطيك لكل خطوة piece وslots وsentence وinstruction (اللي بتنفّذه). وصلاتك: report_reach (وين بتوصل وين لأ) بصفّك إنت بس. المخطّط بيحمّل بيانات المالك بـ push_systems (أنظمته وأغراضها) وpush_directory (فريقه ووصلاته) وpush_sentence_rules (قواعده جمل) وpush_goals (أهدافه) وpush_counters (أرقام العدّادات). كلهم: dry_run=true للتجربة، وبنفس key ما بيتكرر شي، وأي بيانات زبون بترفض البعتة كلها. push_jobs بيقبل القطع بالفروع: {piece, slots, otherwise?, doer?}. ورقة المهمة (كلها اختيارية): على المهمة rules · expected_min · result_topic (اسم توبيك من سجل تيليجرام) · countries (رموز مثل SY JO) · store (مفتاح المتجر) · pages (أرقام صفحات ميتا) — كلها من إعدادات «البلدان والمتاجر»، ومجهول بينرفض هالحقل بس، وعلى الفرع started_by · handoff_to · result_to · expected_min · rules؛ dry_run=true بيقلك شو رح يتكتب وشو رح ينرفض وليش. الشكل الكامل بـ docs/lego/parity/T10/FILL_FORMAT.md.",
  "ربط الوكلاء (H1): لما المالك يشغّله، list_tasks وget_approvals وack_approval وupdate_task بتخص مهامك وقراراتك بس (مهمة غيرك أو تغيير مسؤول المهمة بيتّرفض)، وupdate_task مع status=doing بيكتب «بلّشت»، ومع status=done لازم proof: جملة بسيطة شو انعمل وين، بلا رقم زبون ولا مفتاح.",
  "البلدان (T11): كل مهمة وقاعدة تحت بلد أو بلدين (SY+JO للمهمة اللي بتشتغل مرة وحدة للبلدين) أو «عام» (all). get_jobs · get_rules · get_handoffs · get_approvals · list_tasks بياخدوا country (SY · JO… أو all): بترجع بس اللي تحته، واللي بلا بلد (ما انكتب أو «عام» مخلوط ببلد) بيجي بـ country_unset ولا بينشطب ولا بيتخمّن؛ قاعدة all بتنطبق دايماً. بدون country كل شي متل قبل. log_run بياخد country كمان: بينسجّل دايماً، وجوابه فيه country (بلد المهمة وتحذير لو غير). المهمة اللي بلدين (SY+JO) بيرجع country فيها SY+JO، والتشغيل تحت أي واحد منهم مقبول.",
  `الدليل (D214): ${PROOF_RULE} جواب log_run بيقلك missing_proof (الخطوات اللي إجت بلا دليل) — ابعتها مرة تانية مع proof؛ التسجيل بينحفظ ولا بينرفض.`,
  "التسجيل إلزامي (D216): كل تشغيل لازم log_run بـref وscheduled_for. موعد فات بلا تسجيل: الموقع بيفتحلك طلب «سجّل تشغيلة» (get_handoffs) وبيبعتلك إشعار. تشغيل ok وفيه خطوات ما انبعتت: الجواب فيه missing_steps. خطوة done بلا دليل: بتنعلّم «بلا دليل» وبيبقى طلب «ابعت الدليل» مفتوح لحد ما يوصل.",
  "كل نداء مسجّل. استعمل ref/key ثابت حتى لو أعدت المحاولة ما يتكرر شي. جواب log_run فيه disabled_steps (خطوات طفّاها المالك) وstop (لغى التشغيل).",
].join("\n");

