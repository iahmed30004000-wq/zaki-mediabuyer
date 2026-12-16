/**
 * THE ASSISTANT'S TOOLS (v3 · H). Names stay English, descriptions are Arabic (what the model reads). None of them can spend,
 * delete, approve or reach Meta:
 *
 *   read    get_numbers · get_summary · get_ads · get_videos · get_tasks · get_day · get_changes · get_workflows · get_overview ·
 *           explain · calculate        — the screens' own loaders, so an answer is the dashboard's number
 *   write   create_task · update_task  — the team's task board (archived, never deleted)
 *           propose_change             — a ChangeSet from source «agent»: it ALWAYS waits for the owner's yes on the site
 *   draft   draft_workflow · draft_node · edit_node · draft_prompt — nothing is saved: the panel shows a card and the owner opens it
 *
 * A tool never throws at the model: what is wrong with a call comes back in words (`isError`) so it can fix the call.
 * The loaders are injected (`ToolDeps`) so a test can stand in for the database.
 */
import { z } from "zod";
import { consultFacts } from "@/agents/consultant";
import { checkItems, findObject, kindOf } from "@/agents/preparer";
import {
  ASSISTANT_AGENT, RANGE_CHOICES, calculate, rangeQuery, resolveProduct, toolData, toolError,
  type Artifact, type AssistantTool, type RangeQuery, type Resolved, type ToolOutput,
} from "@/core/assistant";
import { effectiveBoards } from "@/core/customize";
import { addDays, ammanKey, isKey } from "@/core/dates";
import type { DirEntry } from "@/core/directory";
import { PATHS, PATH_KEYS, buildCard, checkPlan, type PathKey, type PlanInput } from "@/core/job-card";
import { LINE_GENERAL, checkTaskLines, type LineRow } from "@/core/business-lines";
import { loadLines } from "@/server/business-lines";
import { PERSON_REPEAT_REFUSAL, JobDraftFormSchema, VERBS, draftSentence, isPersonRepeat, normalizeDraft, suggestName, validateDraft, validateSteps, verbOfPiece, type JobDraft } from "@/core/job-draft";
import { pieceCatalogForModel, pieceDef, renderSentence, systemsFor } from "@/core/pieces";
import { agentDoerRefusal } from "@/core/workflow";
import { contextOf, loadPieceCatalog } from "@/server/lego";
import { loadSelfRunCap } from "@/server/self-run-cap";
import { SET_KEYS } from "@/core/numbers";
import { refuseIfPrivate } from "@/core/push-rows";
import { RECIPE_TITLE, RECIPES, WATCH_METRICS, checkRecipeTargets, suggestRecipeName } from "@/core/recipes";
import { can } from "@/core/roles";
import { TASK_COLUMNS } from "@/core/tasks";
import { EdgeSchema, GraphSchema, NodeSchema, stepOrder } from "@/core/workflow";
import { addAfter, addNode, autoLayout, checkGraph, diffText, ensureLayout, graphDiff, setNode } from "@/core/workflow-edit";
import { ADS_SORTS, STATS_GUIDE, adsOutput, dayOutput, explainOutput, numbersOutput, summaryOutput, tasksOutput, videosOutput, workflowsOutput, type NumbersLike } from "@/lib/assistant-views";
import { loadAdsTable, type AdsTableData } from "@/lib/ads-table";
import type { RoleKey } from "@/core/roles";
import { loadDay, type DayData } from "@/lib/day-view";
import { fmt } from "@/lib/format";
import { loadNumbers } from "@/lib/numbers-view";
import { loadBoard, type BoardData } from "@/lib/videos-board";
import type { Actor } from "../audit";
import { HttpError, type Caller } from "../auth";
import { getUiConfig } from "../ui-config";
import { db } from "../db";
import { propose } from "../changes";
import { loadDirectory, taskKeysFor } from "../directory";
import { assertTasksInScope } from "../task-scope";
import { TASK_STATUSES, TaskCreateInput, TaskRefused, TaskUpdateInput, createTask, listTasks, updateTask, type TaskView } from "../tasks";
import { graphTexts, listWorkflows, type WorkflowCard } from "../workflows";

export interface ToolCtx {
  caller: Caller;
  now: Date;
  place: { key: string; label: string } | null;
}

export type Tool = AssistantTool<ToolCtx>;

export interface ChangeRow {
  id: string;
  sentence: string;
  kind: string;
  state: string;
  source: string;
  spendDeltaDaily: number;
  at: string;
}

export interface ProposeIn {
  sentence: string;
  items: { op: "pause" | "resume" | "set_budget"; object_type: "campaign" | "adset" | "ad"; object_id: string; daily_budget?: number }[];
}

export type Proposed = { ok: true; id: string; state: string; items: number; spendDeltaDaily: number; refused: string[] } | { ok: false; error: string };

export interface ToolDeps {
  products: () => Promise<{ code: string; name: string }[]>;
  numbers: (q: RangeQuery, now: Date) => Promise<NumbersLike>;
  ads: (q: RangeQuery, now: Date) => Promise<AdsTableData>;
  board: (now: Date) => Promise<BoardData>;
  day: (day: string, now: Date, role?: RoleKey | null) => Promise<DayData>;
  tasks: (f: Parameters<typeof listTasks>[0], now: Date) => Promise<TaskView[]>;
  /** the boards of tasks (the owner's own too): key and name */
  boards: () => Promise<{ key: string; label: string }[]>;
  workflows: (now: Date) => Promise<WorkflowCard[]>;
  overview: (now: Date) => Promise<string[]>;
  changes: (state: "pending" | "recent", limit: number) => Promise<ChangeRow[]>;
  createTask: typeof createTask;
  updateTask: typeof updateTask;
  propose: (p: ProposeIn, caller: Caller) => Promise<Proposed>;
  /** the team directory (who a job can be given to) and the codes of the products the site knows: what `draft_job` checks a draft against */
  directory: () => Promise<DirEntry[]>;
  productCodes: () => Promise<string[]>;
  /** the owner's business lines (v7 · 9-C): the assistant only offers them */
  lines: () => Promise<LineRow[]>;
  /** whose tasks this caller may see (null: everybody's) and a check that tasks are theirs to change — the same scope the team board uses */
  taskKeys: (caller: Caller) => Promise<string[] | null>;
  tasksInScope: (caller: Caller, ids: string[]) => Promise<void>;
}

// ───────────────────────────── the real loaders ─────────────────────────────

const STATE_LABEL: Record<string, string> = {
  pending_approval: "بانتظار موافقتك",
  simulated: "مسجّل بس — الحساب بوضع مستشار",
  executed: "تنفّذ",
  rolled_back: "انرجع",
  rejected: "انرفض",
  failed: "فشل",
};

async function accountOf(type: string, id: string): Promise<string | null> {
  if (type === "campaign") return (await db.campaign.findUnique({ where: { metaId: id }, select: { account: { select: { metaId: true } } } }))?.account.metaId ?? null;
  if (type === "adset") return (await db.adSet.findUnique({ where: { metaId: id }, select: { campaign: { select: { account: { select: { metaId: true } } } } } }))?.campaign.account.metaId ?? null;
  if (type === "ad") return (await db.ad.findUnique({ where: { metaId: id }, select: { adSet: { select: { campaign: { select: { account: { select: { metaId: true } } } } } } } }))?.adSet.campaign.account.metaId ?? null;
  return null;
}

/** The code's check of what the model proposed, then the change service: source «agent», so it waits for a person whatever the level. */
async function proposeReal(p: ProposeIn, caller: Caller): Promise<Proposed> {
  const checked = await checkItems(
    p.items.map((i) => ({ op: i.op, object_type: i.object_type, object_id: i.object_id, ...(i.daily_budget === undefined ? {} : { after: { daily_budget: i.daily_budget } }) })),
    findObject,
  );
  if (!checked.items.length) return { ok: false, error: ["ما طلع ولا تغيير صالح", ...checked.refused].join(" · ") };
  const accounts = new Set<string>();
  for (const i of checked.items) {
    const a = await accountOf(i.objectType, i.objectId);
    if (a) accounts.add(a);
  }
  if (accounts.size > 1) return { ok: false, error: "التغييرات لأكتر من حساب إعلاني — اقترح كل حساب لحاله" };
  const cs = await propose(
    { source: "agent", sourceRef: `assistant:${caller.id}`, reasonCode: "S11", sentence: `من المساعد: ${p.sentence}`.slice(0, 300), kind: kindOf(checked.items), accountMetaId: [...accounts][0] ?? null, items: checked.items },
    { type: "agent", id: ASSISTANT_AGENT },
  );
  return { ok: true, id: cs.id, state: cs.state, items: checked.items.length, spendDeltaDaily: Number(cs.spendDeltaDaily), refused: checked.refused };
}

export const defaultDeps: ToolDeps = {
  products: async () => (await db.productEconomics.findMany({ select: { productCode: true, name: true }, orderBy: { productCode: "asc" } })).map((p) => ({ code: p.productCode, name: p.name })),
  numbers: (q, now) => loadNumbers(q, now),
  ads: (q, now) => loadAdsTable(q, now),
  board: (now) => loadBoard(now),
  day: (day, now, role) => loadDay(day, now, { role }),
  tasks: (f, now) => listTasks(f, now),
  boards: async () => effectiveBoards(await getUiConfig()).filter((b) => !b.archived).map((b) => ({ key: b.key, label: b.label })),
  workflows: (now) => listWorkflows(now),
  overview: (now) => consultFacts(now),
  changes: async (state, limit) => {
    const rows = await db.changeSet.findMany({
      where: state === "pending" ? { state: { in: ["pending_approval", "simulated"] } } : { state: { in: ["executed", "rolled_back", "rejected", "failed"] }, createdAt: { gte: new Date(Date.now() - 3 * 86_400_000) } },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, sentence: true, kind: true, state: true, source: true, spendDeltaDaily: true, createdAt: true },
    });
    return rows.map((r) => ({ id: r.id, sentence: r.sentence, kind: r.kind, state: r.state, source: r.source, spendDeltaDaily: Number(r.spendDeltaDaily), at: r.createdAt.toISOString() }));
  },
  createTask,
  updateTask,
  propose: proposeReal,
  directory: () => loadDirectory(),
  lines: () => loadLines(),
  productCodes: async () => (await db.productEconomics.findMany({ select: { productCode: true } })).map((p) => p.productCode),
  taskKeys: (caller) => taskKeysFor(caller),
  tasksInScope: (caller, ids) => assertTasksInScope(caller, ids),
};

// ───────────────────────────── helpers ─────────────────────────────

const rangeShape = {
  range: z.enum(RANGE_CHOICES).optional().describe("today · yesterday · last7 · last30 · custom (الافتراضي today). «امبارح» = yesterday، «هالأسبوع» = last7."),
  from: z.string().trim().max(10).optional().describe("لـ custom: YYYY-MM-DD"),
  to: z.string().trim().max(10).optional().describe("لـ custom: YYYY-MM-DD (فاضي = نفس from: يوم واحد)"),
};

const label = (p: { code: string; name: string }) => `${p.name} (${p.code})`;

function productError(q: string, r: Extract<Resolved<{ code: string; name: string }>, { ok: false }>): ToolOutput {
  return r.reason === "many"
    ? toolError(`«${q}» بيطابق أكتر من منتج: ${r.candidates.map(label).join("، ")}. اسأل المالك أي واحد.`)
    : toolError(`ما لقيت منتج «${q}». المنتجات: ${r.candidates.map(label).join("، ")}.`);
}

/** A product named by the model → the product, or a tool error that says what the names are. */
async function pickProduct(deps: ToolDeps, q: string | undefined): Promise<{ ok: true; product: { code: string; name: string } | null } | { ok: false; out: ToolOutput }> {
  if (!q?.trim()) return { ok: true, product: null };
  const r = resolveProduct(q, await deps.products());
  return r.ok ? { ok: true, product: r.item } : { ok: false, out: productError(q, r) };
}

function dayOf(v: string | undefined, now: Date): string | null {
  const today = ammanKey(now);
  if (!v || v === "today") return today;
  if (v === "yesterday") return addDays(today, -1);
  return isKey(v) ? v : null;
}

const COLUMN_LABEL: Record<string, string> = Object.fromEntries(TASK_COLUMNS.map((c) => [c.key, c.label]));
const money = (v: number) => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), "$")}`;

/** A refusal of the privacy filter or a validator is a sentence for the model, not an exception. */
async function guarded(fn: () => Promise<ToolOutput>): Promise<ToolOutput> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof TaskRefused) return toolError(e.message);
    if (e instanceof HttpError && e.status < 500) return toolError(e.message);
    console.error("[assistant] tool failed", e);
    return toolError("صار خطأ بالأداة — جرّب كمان مرة أو بصيغة تانية");
  }
}

const DraftNode = NodeSchema.omit({ x: true, y: true, disabled: true, dataSource: true });
const issueTexts = (g: Parameters<typeof checkGraph>[0]) => checkGraph(g).map((i) => i.text);

const VAR = /\{\{\s*([^{}]+?)\s*\}\}/g;

// ───────────────────────────── the tools ─────────────────────────────

export function makeTools(over: Partial<ToolDeps> = {}): Tool[] {
  const deps: ToolDeps = { ...defaultDeps, ...over };

  return [
    {
      name: "get_numbers",
      access: "read",
      status: "عم أجيب الأرقام…",
      description: `أرقام شاشة «الأرقام» بالضبط (نفس اللي بيشوفها المالك): الصرف، الطلبات الحقيقية، تكلفة الطلب الحقيقي، المؤكد، الشحن، الأموال المتوقعة، المخزون… للمجموع ولكل منتج ولأي فترة. استعملها لأي سؤال عن رقم، وانسخ حقل display متل ما هو. المفاتيح: ${STATS_GUIDE}`,
      input: z
        .object({
          ...rangeShape,
          product: z.string().trim().max(60).optional().describe("كود المنتج أو اسمه (مثلاً TIN01 أو «الطنين»). فاضي = المجموع وكل المنتجات"),
          stats: z.array(z.enum(SET_KEYS)).max(12).optional().describe("أي أرقام بالمفاتيح. فاضي = الأساسية (الصرف، الطلبات، التكلفة، المؤكد، الشحن، الربح المتوقع)"),
          compare: z.boolean().optional().describe("true = ضيف مقارنة كل رقم بالفترة اللي قبلها وبمعدّل آخر 7 أيام"),
        })
        .strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const args = a as { range?: (typeof RANGE_CHOICES)[number]; from?: string; to?: string; product?: string; stats?: (typeof SET_KEYS)[number][]; compare?: boolean };
          const r = rangeQuery(args, ctx.now);
          if (!r.ok) return toolError(r.error);
          const p = await pickProduct(deps, args.product);
          if (!p.ok) return p.out;
          return numbersOutput(await deps.numbers(r.q, ctx.now), { q: r.q, product: p.product, stats: args.stats, compare: args.compare });
        }),
    },
    {
      name: "get_summary",
      access: "read",
      status: "عم ألخّص…",
      description: "ملخّص أسبوع أو شهر بجواب واحد: مجموع الصرف والطلبات الحقيقية وتكلفة الطلب والمؤكد والتسليم والربح المتوقع مقابل الفترة اللي قبلها، وأرخص ثلاث منتجات وأغلى ثلاث بتكلفة الطلب الحقيقي (اللي لهم طلبات كافية بس). استعملها لـ «لخّصلي الأسبوع» و«كيف كان الشهر»، وانسخ حقل display متل ما هو.",
      input: z.object({ period: z.enum(["week", "month"]).describe("week = آخر 7 أيام · month = آخر 30 يوم") }).strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const period = (a as { period: "week" | "month" }).period;
          const r = rangeQuery({ range: period === "week" ? "last7" : "last30" }, ctx.now);
          if (!r.ok) return toolError(r.error);
          return summaryOutput(await deps.numbers(r.q, ctx.now), { q: r.q, period });
        }),
    },
    {
      name: "get_ads",
      access: "read",
      status: "عم أقرا الإعلانات…",
      description: "جدول الإعلانات: حملات · مجموعات · إعلانات، كل سطر بصرفه وطلباته الحقيقية وتكلفة الطلب الحقيقي والتأكيد والربح التقديري وميزانيته اليومية ورقمه (id) — الرقم هو اللي بتحتاجه propose_change. الافتراضي: الشغّال بس، مرتّب بالصرف، 8 أسطر.",
      input: z
        .object({
          ...rangeShape,
          product: z.string().trim().max(60).optional().describe("كود المنتج أو اسمه"),
          level: z.enum(["campaign", "adset", "ad"]).optional().describe("حملات · مجموعات · إعلانات (فاضي = الكل)"),
          status: z.enum(["active", "all"]).optional().describe("active (الافتراضي) أو all مع الموقوف"),
          sort: z.enum(ADS_SORTS).optional().describe("spend (الافتراضي) · costPerOrder (الأرخص أول) · orders · profit"),
          limit: z.number().int().min(1).max(15).optional(),
        })
        .strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const args = a as { range?: (typeof RANGE_CHOICES)[number]; from?: string; to?: string; product?: string; level?: "campaign" | "adset" | "ad"; status?: "active" | "all"; sort?: (typeof ADS_SORTS)[number]; limit?: number };
          const r = rangeQuery(args, ctx.now);
          if (!r.ok) return toolError(r.error);
          const p = await pickProduct(deps, args.product);
          if (!p.ok) return p.out;
          return adsOutput(await deps.ads(r.q, ctx.now), { q: r.q, product: p.product, level: args.level, status: args.status, sort: args.sort, limit: args.limit });
        }),
    },
    {
      name: "get_videos",
      access: "read",
      status: "عم أقرا لوحة الفيديوهات…",
      description: "لوحة الفيديوهات لكل منتج: كم فيديو بالبنك من 50، الرابحين (الأرخص طلب حقيقي فوق حد الصرف الأدنى)، كم تعبان، وكم طلب مفتوح عند هيرمز.",
      input: z.object({ product: z.string().trim().max(60).optional().describe("كود المنتج أو اسمه (فاضي = كل المنتجات)") }).strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const board = await deps.board(ctx.now);
          const q = (a as { product?: string }).product;
          if (!q?.trim()) return videosOutput(board, { product: null });
          const r = resolveProduct(q, board.products);
          return r.ok ? videosOutput(board, { product: r.item }) : productError(q, r);
        }),
    },
    {
      name: "get_tasks",
      access: "read",
      status: "عم أقرا المهام…",
      description: "مهام الفريق (آخر 14 يوم للمنتهية): العنوان والحالة والمسؤول والموعد والأولوية — ورقم كل مهمة (id) لتعدّلها بـ update_task. الافتراضي: كل المفتوحة.",
      input: z
        .object({
          status: z.array(z.enum(TASK_STATUSES)).max(5).optional().describe("new · doing · waiting_approval · stalled · done"),
          assignee: z.string().trim().max(40).optional().describe("abdullah · hassan · laith · mohammad · hermes · muse · claude"),
          board: z.string().trim().max(40).optional().describe("مفتاح اللوحة (main · confirmation · leak · basha · stock، أو لوحة المالك — المفاتيح بنتيجة هالأداة)"),
          limit: z.number().int().min(1).max(30).optional(),
        })
        .strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const f = a as { status?: string[]; assignee?: string; board?: string; limit?: number };
          const rows = await deps.tasks({ status: f.status, assignee: f.assignee, board: f.board, limit: f.limit ?? 30, doneWithinDays: 14 }, ctx.now);
          // the same scope the team board has: a person who looks after their own tasks (or their team's) is not told about everybody else's
          const keys = await deps.taskKeys(ctx.caller);
          return tasksOutput(keys === null ? rows : rows.filter((t) => !!t.assignee && keys.includes(t.assignee)), await deps.boards());
        }),
    },
    {
      name: "get_day",
      access: "read",
      status: "عم أجيب إنجاز اليوم…",
      description: "إنجاز يوم واحد (توقيت عمّان): شو انعمل (تشغيلات، قرارات، مهام خلصت، فيديوهات تحرّكت) وشو مخطّط — مكتوب أسطر من الكود. استعملها لـ «لخّصلي يوم كذا» و«شو خلّصنا».",
      input: z.object({ day: z.string().trim().max(10).optional().describe("today (الافتراضي) · yesterday · أو YYYY-MM-DD") }).strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const day = dayOf((a as { day?: string }).day, ctx.now);
          if (!day) return toolError("اليوم لازم today أو yesterday أو YYYY-MM-DD");
          return dayOutput(await deps.day(day, ctx.now, ctx.caller.role));
        }),
    },
    {
      name: "get_changes",
      access: "read",
      status: "عم أقرا التغييرات…",
      description: "تغييرات الحملات: «pending» = اللي بانتظار موافقة المالك أو اقتراح مسجّل · «recent» = اللي صار آخر 3 أيام (تنفّذ/انرجع/انرفض/فشل) مع سبب كل واحد. استعملها لـ «ليش وقف…» و«شو بانتظاري».",
      input: z.object({ state: z.enum(["pending", "recent"]).optional().describe("الافتراضي pending"), limit: z.number().int().min(1).max(20).optional() }).strict(),
      run: (a) =>
        guarded(async () => {
          const q = a as { state?: "pending" | "recent"; limit?: number };
          const rows = await deps.changes(q.state ?? "pending", q.limit ?? 10);
          return toolData(
            {
              count: rows.length,
              changes: rows.map((r) => ({ id: r.id, sentence: r.sentence, kind: r.kind, state: STATE_LABEL[r.state] ?? r.state, from: r.source, daily_spend_effect: { value: r.spendDeltaDaily, display: money(r.spendDeltaDaily) }, at: r.at })),
            },
            { sources: [{ id: "changes", label: "بانتظارك", href: "/inbox" }], facts: [{ label: q.state === "recent" ? "تغييرات آخر 3 أيام" : "تغييرات بانتظارك", value: String(rows.length), raw: rows.length, source: "changes" }] },
          );
        }),
    },
    {
      name: "get_workflows",
      access: "read",
      status: "عم أقرا الورك فلو…",
      description: "الورك فلو: بدون key = القائمة (المفتاح، شغّال؟، جدولته، آخر حالة). مع key = رسم واحد: خطواته (id · type · label · executor) ووصلاته — اللي بتحتاجه لتقترح خطوة بـ draft_node.",
      input: z.object({ key: z.string().trim().max(60).optional() }).strict(),
      run: (a, ctx) => guarded(async () => workflowsOutput(await deps.workflows(ctx.now), (a as { key?: string }).key || undefined, ctx.caller.role)),
    },
    {
      name: "get_business_lines",
      access: "read",
      status: "عم أقرا خطوط الشغل…",
      description: "خطوط شغل المالك (اللي هو كتبها بالإعدادات): المفتاح والاسم والبلدان. كل مهمة جديدة بدها خط (أو «عام» = المفتاح all). بتعرضها عليه وبتسأله أي خط، وما بتخترع خط ولا بتضيف خط: الخطوط بيعملها المالك لحالو.",
      input: z.object({}).strict(),
      run: () =>
        guarded(async () => {
          const rows = (await deps.lines()).filter((r) => !r.hidden && !r.mergedInto);
          const lines = rows.map((r) => ({ key: r.key, name: r.nameAr, countries: r.countries }));
          return toolData({ lines, general: { key: LINE_GENERAL, name: "عام" }, note: rows.length ? "اعرض عليه هالخطوط واسأله أي واحد (أو «عام»). ما تخترع خط." : "ما في خطوط لسا: المالك بيكتبها من الإعدادات ← متقدّم ← خطوط العمل. بتقدر تسأله عن «عام» أو تترك الخط له." }, { sources: [{ id: "business-lines", label: "خطوط الشغل", href: "/settings" }] });
        }),
    },
    {
      name: "get_overview",
      access: "read",
      status: "عم أجمع الصورة الكاملة…",
      description: "صورة عامة من الكود: مستوى كل حساب وسقفه، آخر 7 أيام لكل منتج (صرف، مؤكد، تكلفة المؤكد، سقف التكبير، ربح)، التغييرات بانتظار المالك، قرارات الأمان آخر 24 ساعة، التنبيهات، وخطة الأسبوع. للأسئلة العامة («كيف الوضع؟»).",
      input: z.object({}).strict(),
      run: (_a, ctx) =>
        guarded(async () => {
          const lines = await deps.overview(ctx.now);
          return toolData({ lines }, { sources: [{ id: "overview", label: "نظرة عامة (من الكود)", href: "/" }], facts: lines.slice(0, 12).map((l) => ({ label: l, value: "", raw: null, source: "overview" })) });
        }),
    },
    {
      name: "explain",
      access: "read",
      status: "عم أقرا الدليل…",
      description: "شرح شاشة (شو هاي الصفحة، الخطوة الجاية، أجزاءها) و/أو معادلة رقم («قاعدة الاحتساب»: معادلته ومصدره ومعناه). بدون أي وسيط: شرح الصفحة اللي المالك فيها هلأ.",
      input: z
        .object({
          place: z.enum(["today", "ads", "videos", "tasks", "workflow", "done", "settings"]).optional().describe("مفتاح الصفحة"),
          term: z.string().trim().max(60).optional().describe("اسم الرقم أو مفتاحه، مثلاً «تكلفة الطلب الحقيقي» أو costPerOrder"),
        })
        .strict(),
      run: (a, ctx) => guarded(async () => explainOutput(a as { place?: string; term?: string }, ctx.place?.key ?? null)),
    },
    {
      name: "calculate",
      access: "read",
      status: "عم أحسب…",
      description: "حسبة بالكود: + − × ÷ وأقواس على أرقام (من نتائج الأدوات: حقل value). لأي فرق أو نسبة أو مجموع. ما تحسب بعقلك أبداً.",
      input: z.object({ expression: z.string().trim().min(1).max(200).describe("مثلاً: (4.15 - 3.8) / 3.8 * 100") }).strict(),
      run: (a) =>
        guarded(async () => {
          const expression = (a as { expression: string }).expression;
          const r = calculate(expression);
          if (!r.ok) return toolError(r.error);
          return toolData({ expression, result: r.value, display: r.text }, { sources: [{ id: "calc", label: "حسبة الكود" }], facts: [{ label: `حسبة: ${expression}`, value: r.text, raw: r.value, source: "calc" }] });
        }),
    },
    {
      name: "create_task",
      access: "write",
      status: "عم أعمل المهمة…",
      description: "أنشئ مهمة على لوحة المهام (مثلاً «بكرا لميوز: اعمل 4 هوكات»): عنوان، ومسؤول، وموعد. بتنفّذ فوراً لما المالك يطلب. ما تحط أي رقم هاتف أو بيانات زبون.",
      input: TaskCreateInput,
      run: (a, ctx) =>
        guarded(async () => {
          if (ctx.caller.demo) return toolError("المساعد ما بيكتب بالوضع التجريبي (بدون تسجيل دخول).");
          const t = await deps.createTask(a as z.infer<typeof TaskCreateInput>, { type: "user", id: ctx.caller.id } satisfies Actor, "assistant");
          const art: Artifact = { kind: "task_created", id: t.id, title: t.title, assignee: t.assignee, dueAt: t.dueAt, href: "/tasks/team" };
          return toolData({ ok: true, id: t.id, title: t.title, assignee: t.assignee, due: t.dueAt?.slice(0, 10) ?? null, status: t.status }, { artifacts: [art], sources: [{ id: "tasks:board", label: "المهام", href: "/tasks/team" }] });
        }),
    },
    {
      name: "update_task",
      access: "write",
      status: "عم أحدّث المهمة…",
      description: "غيّر حالة مهمة أو مسؤولها أو موعدها أو أولويتها، أو أرشفها (archived=true — ما بتنحذف). الرقم (id) من get_tasks أو create_task.",
      input: TaskUpdateInput,
      run: (a, ctx) =>
        guarded(async () => {
          if (ctx.caller.demo) return toolError("المساعد ما بيكتب بالوضع التجريبي (بدون تسجيل دخول).");
          const i = a as z.infer<typeof TaskUpdateInput>;
          await deps.tasksInScope(ctx.caller, [i.id]);
          const t = await deps.updateTask(i,{ type: "user", id: ctx.caller.id } satisfies Actor);
          if (!t) return toolError("المهمة مش موجودة — جيب الرقم من get_tasks");
          const parts = [i.status ? `الحالة ← ${COLUMN_LABEL[i.status] ?? i.status}` : "", i.assignee ? `المسؤول ← ${i.assignee}` : "", i.due_at === null ? "بلا موعد" : i.due_at ? `الموعد ← ${i.due_at.slice(0, 10)}` : "", i.priority ? `الأولوية ← ${i.priority}` : "", i.archived ? "انأرشفت" : "", i.note !== undefined ? "الملاحظة تغيّرت" : ""].filter(Boolean);
          const art: Artifact = { kind: "task_updated", id: t.id, title: t.title, change: parts.join(" · ") || "تحدّثت", href: "/tasks/team" };
          return toolData({ ok: true, id: t.id, title: t.title, status: t.status }, { artifacts: [art], sources: [{ id: "tasks:board", label: "المهام", href: "/tasks/team" }] });
        }),
    },
    {
      name: "propose_change",
      access: "write",
      status: "عم أجهّز الاقتراح…",
      description:
        "اقترح تغيير على حملة/مجموعة/إعلان: pause (إيقاف) · resume (تشغيل) · set_budget (ميزانية يومية جديدة، ±50% من الحالية كحد أقصى، للحملة أو المجموعة). الأرقام (object_id) من get_ads. هاد اقتراح بس: بيروح «المهام ← بانتظار موافقتك» وما بيتنفّذ إلا بموافقة المالك على الموقع — ما تقول «تم» أبداً. اشرح بالجملة (sentence) السبب بالأرقام.",
      input: z
        .object({
          sentence: z.string().trim().min(5).max(280).describe("سطر واحد: شو بدك ولماذا (بالأرقام اللي رجعت من الأدوات)"),
          items: z
            .array(
              z
                .object({
                  op: z.enum(["pause", "resume", "set_budget"]),
                  object_type: z.enum(["campaign", "adset", "ad"]),
                  object_id: z.string().trim().min(1).max(64).describe("الرقم (id) من get_ads"),
                  daily_budget: z.number().positive().max(10000).optional().describe("للـ set_budget بس: الميزانية اليومية الجديدة بالدولار"),
                })
                .strict(),
            )
            .min(1)
            .max(5),
        })
        .strict(),
      run: (a, ctx) =>
        guarded(async () => {
          if (ctx.caller.demo) return toolError("المساعد ما بيكتب بالوضع التجريبي (بدون تسجيل دخول).");
          const p = a as ProposeIn;
          const r = await deps.propose(p, ctx.caller);
          if (!r.ok) return toolError(r.error);
          const stateLabel = STATE_LABEL[r.state] ?? r.state;
          const art: Artifact = { kind: "change_proposed", id: r.id, state: r.state, stateLabel, sentence: p.sentence, items: r.items, spendDeltaDaily: r.spendDeltaDaily, href: "/inbox" };
          return toolData(
            { ok: true, id: r.id, state: stateLabel, items: r.items, daily_spend_effect: { value: r.spendDeltaDaily, display: money(r.spendDeltaDaily) }, dropped: r.refused, executed: false, note: "هاد اقتراح — ما انتنفّذ شي. المالك بيوافق من الموقع." },
            { artifacts: [art], sources: [{ id: "changes", label: "بانتظارك", href: "/inbox" }] },
          );
        }),
    },
    {
      name: "draft_workflow",
      access: "read",
      status: "عم أرسم المسودة…",
      description:
        "ارسم مسودة ورك فلو جديد: خطوات (id إنجليزي قصير، type، label، executor، permission، prompt…) ووصلات من ← إلى. ما بيتحفظ شي — بتظهر للمالك بطاقة ويفتحها بالمحرر ويراجعها ويحفظها. بداية واحدة (trigger)، وبوّابة موافقة (approval) أحمر قبل أي خطوة بتصرف أو بتغيّر شي على الحملات. ما تحط أي مبلغ أو بيانات زبون.",
      input: z
        .object({
          name: z.string().trim().min(1).max(120),
          description: z.string().trim().max(500).optional(),
          nodes: z.array(DraftNode).min(1).max(30),
          edges: z.array(EdgeSchema).max(60),
        })
        .strict(),
      run: (a) =>
        guarded(async () => {
          const i = a as { name: string; description?: string; nodes: z.infer<typeof DraftNode>[]; edges: z.infer<typeof EdgeSchema>[] };
          const parsed = GraphSchema.safeParse({ nodes: i.nodes, edges: i.edges });
          if (!parsed.success) return toolError(`الرسم مش صحيح: ${parsed.error.issues.slice(0, 3).map((x) => x.message).join(" · ")}`);
          const refusal = refuseIfPrivate(i.name, i.description, ...graphTexts(parsed.data));
          if (refusal) return toolError(refusal);
          const graph = autoLayout(parsed.data);
          const issues = issueTexts(graph);
          const summary = `${graph.nodes.length} خطوة · ${graph.edges.length} وصلة`;
          const art: Artifact = { kind: "workflow_draft", name: i.name, description: i.description ?? "", graph, summary, issues };
          return toolData({ ok: true, saved: false, summary, warnings: issues, note: "المسودة ظهرت للمالك بطاقة — هو بيفتحها بالمحرر ويحفظها." }, { artifacts: [art] });
        }),
    },
    {
      name: "draft_node",
      access: "read",
      status: "عم أجهّز الخطوة…",
      description: "اقترح خطوة جديدة على ورك فلو موجود (المفتاح من get_workflows). بتنحط بعد الخطوة after_node_id وبتنوصل فيها، وإذا ما حطيته بتنحط بآخر الرسم وبتنوصل بآخر خطوة. ما بيتحفظ شي: المالك بيفتح الرسم وفيه الخطوة كمسودة ويراجع ويحفظ.",
      input: z
        .object({
          workflow_key: z.string().trim().min(1).max(60),
          after_node_id: z.string().trim().max(40).optional().describe("id الخطوة اللي بتجي بعدها (من get_workflows)"),
          node: DraftNode.omit({ id: true }),
        })
        .strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const i = a as { workflow_key: string; after_node_id?: string; node: Omit<z.infer<typeof DraftNode>, "id"> };
          const cards = await deps.workflows(ctx.now);
          const card = cards.find((c) => c.key === i.workflow_key);
          if (!card) return toolError(`ما في ورك فلو بالمفتاح «${i.workflow_key}». المفاتيح: ${cards.map((c) => c.key).join("، ")}`);
          const base = ensureLayout(card.graph);
          const anchor = i.after_node_id ?? (i.node.type === "trigger" ? undefined : stepOrder(base).at(-1)?.id);
          const added = anchor ? addAfter(base, anchor, i.node.type) : addNode(base, i.node.type);
          if (!added.ok) return toolError(added.error);
          const { type: _type, ...fields } = i.node;
          void _type;
          const set = setNode(added.graph, added.id!, fields);
          if (!set.ok) return toolError(set.error);
          const refusal = refuseIfPrivate(...graphTexts(set.graph));
          if (refusal) return toolError(refusal);
          const issues = issueTexts(set.graph);
          const afterLabel = anchor ? base.nodes.find((n) => n.id === anchor)?.label : undefined;
          const summary = `خطوة «${i.node.label}»${afterLabel ? ` بعد «${afterLabel}»` : ""} — ${diffText(graphDiff(base, set.graph))}`;
          const art: Artifact = { kind: "node_draft", workflowKey: card.key, workflowName: card.name, graph: set.graph, summary, issues };
          return toolData({ ok: true, saved: false, new_node_id: added.id, summary, warnings: issues, note: "الخطوة ظهرت للمالك بطاقة — هو بيضيفها بخطوات المهمة ويحفظ." }, { artifacts: [art], sources: [{ id: `workflow:${card.key}`, label: `المهمة · ${card.name}`, href: `/tasks/${encodeURIComponent(card.key)}` }] });
        }),
    },
    {
      name: "edit_node",
      access: "read",
      status: "عم أجهّز التعديل…",
      description: "عدّل خطوة موجودة بورك فلو (المفتاح وid الخطوة من get_workflows): ابعت بس الحقول اللي بدها تتغيّر (label · executor · permission · prompt · target · …). ما بتغيّر نوع الخطوة ولا بتشيلها. ما بيتحفظ شي: المالك بيفتح الرسم والتعديل مسودة ويراجع ويحفظ.",
      input: z
        .object({
          workflow_key: z.string().trim().min(1).max(60),
          node_id: z.string().trim().min(1).max(40).describe("id الخطوة (من get_workflows)"),
          changes: DraftNode.omit({ id: true, type: true }).partial().strict(),
        })
        .strict(),
      run: (a, ctx) =>
        guarded(async () => {
          const i = a as { workflow_key: string; node_id: string; changes: Record<string, unknown> };
          if (!Object.keys(i.changes).length) return toolError("ما حدّدت أي تغيير — ابعت الحقول اللي بدها تتغيّر");
          const cards = await deps.workflows(ctx.now);
          const card = cards.find((c) => c.key === i.workflow_key);
          if (!card) return toolError(`ما في ورك فلو بالمفتاح «${i.workflow_key}». المفاتيح: ${cards.map((c) => c.key).join("، ")}`);
          const base = ensureLayout(card.graph);
          const node = base.nodes.find((n) => n.id === i.node_id);
          if (!node) return toolError(`ما في خطوة «${i.node_id}» بهالورك فلو. الخطوات: ${base.nodes.map((n) => `${n.id} (${n.label})`).join("، ")}`);
          const set = setNode(base, node.id, i.changes);
          if (!set.ok) return toolError(set.error);
          if (JSON.stringify(set.graph) === JSON.stringify(base)) return toolError("هالقيم هي نفسها اللي بالخطوة — ما في شي يتغيّر");
          const refusal = refuseIfPrivate(...graphTexts(set.graph));
          if (refusal) return toolError(refusal);
          const issues = issueTexts(set.graph);
          const summary = `تعديل خطوة «${node.label}» (${Object.keys(i.changes).join("، ")}) — ${diffText(graphDiff(base, set.graph))}`;
          const art: Artifact = { kind: "node_draft", workflowKey: card.key, workflowName: card.name, graph: set.graph, summary, issues };
          return toolData({ ok: true, saved: false, summary, warnings: issues, note: "التعديل ظهر للمالك بطاقة — هو بيعدّل الخطوة بخطوات المهمة ويحفظ." }, { artifacts: [art], sources: [{ id: `workflow:${card.key}`, label: `المهمة · ${card.name}`, href: `/tasks/${encodeURIComponent(card.key)}` }] });
        }),
    },
    {
      name: "draft_prompt",
      access: "read",
      status: "عم أكتب البرومبت…",
      description: "اكتب برومبت (لخطوة ورك فلو، أو طلب لهيرمز/ميوز، أو وكيل) كبطاقة قابلة للنسخ. المتغيرات بين {{ }} مثل {{product}} و{{date}}. ما بيتحفظ شي. ما تحط أي مبلغ أو بيانات زبون أو مفتاح.",
      input: z.object({ title: z.string().trim().min(1).max(80), text: z.string().trim().min(10).max(6000) }).strict(),
      run: (a) =>
        guarded(async () => {
          const i = a as { title: string; text: string };
          const refusal = refuseIfPrivate(i.title, i.text);
          if (refusal) return toolError(refusal);
          const variables = [...new Set([...i.text.matchAll(VAR)].map((m) => m[1]!))];
          const bad = variables.filter((v) => !/^[A-Za-z_][A-Za-z0-9_.]*$/.test(v));
          if (bad.length) return toolError(`أسماء المتغيرات لازم حروف إنجليزية وأرقام و _ و . بس: ${bad.join("، ")}`);
          const art: Artifact = { kind: "prompt_draft", title: i.title, text: i.text, variables };
          return toolData({ ok: true, saved: false, variables, note: "البرومبت ظهر للمالك بطاقة قابلة للنسخ." }, { artifacts: [art] });
        }),
    },
    {
      name: "plan_job",
      access: "read",
      status: "عم بجهّز بطاقة الشغلة…",
      description: PLAN_JOB_HELP,
      input: PlanJobSchema,
      run: (a, ctx) =>
        guarded(async () => {
          if (ctx.caller.demo) return toolError("المساعد ما بيجهّز شغلات بالوضع التجريبي (بدون تسجيل دخول).");
          const p = a as z.infer<typeof PlanJobSchema>;
          const refusal = refuseIfPrivate(p.asked, p.understood, ...p.options.map((o) => o.why));
          if (refusal) return toolError(refusal);
          const plan: PlanInput = { asked: p.asked, understood: p.understood, effect: p.effect, options: p.options, chosen: p.chosen, repeat: p.repeat };
          const check = checkPlan(plan, ctx.caller.role);
          if (!check.ok) return toolError(check.message);
          const card = buildCard(plan, p.repeat === "none" ? undefined : await loadSelfRunCap());
          const art: Artifact = { kind: "job_card", card };
          return toolData(
            {
              ok: true,
              chosen: card.chosenLabel,
              effect: card.effect === "shows" ? "بيعرض بس" : "بيغيّر شي",
              next: card.tool ? `نفّذها هلق بأداة ${card.tool} (بتنفحص هناك: ${card.gates})` : "جاوب من أدوات القراءة",
              asks_first: card.asksFirst ? "بدّو موافقة المالك قبل ما يشتغل لحاله" : undefined,
              executed: false,
            },
            { artifacts: [art] },
          );
        }),
    },
    {
      name: "draft_job",
      access: "read",
      status: "عم أجهّز المهمة…",
      description: DRAFT_JOB_HELP,
      input: JobDraftFormSchema,
      run: (a, ctx) =>
        guarded(async () => {
          const catalog = await loadPieceCatalog();
          const pctx = contextOf(catalog);
          // a step that names a piece is read as the piece: its kind and its sentence are the site's, not the model's
          const draft0 = a as JobDraft;
          const d0 = normalizeDraft({ ...draft0, steps: draft0.steps.map((st) => (st.piece && pieceDef(st.piece) ? { ...st, verb: verbOfPiece(st.piece), text: renderSentence({ key: st.piece, slots: st.slots, otherwise: st.otherwise }, pctx) } : st)) });
          const texts = [d0.name, ...d0.steps.map((s) => s.text), ...(d0.recipe ? Object.values(d0.recipe.params).filter((v): v is string => typeof v === "string") : [])];
          const refusal = refuseIfPrivate(...texts);
          if (refusal) return toolError(refusal);

          const directory = await deps.directory();
          const active = directory.filter((e) => e.active);
          const who = active.find((e) => e.key === d0.assigneeKey);
          if (!who) return toolError(`ما في حدا بهالمفتاح «${d0.assigneeKey}» بدليل الفريق. المفاتيح: ${active.map((e) => `${e.key} (${e.name}${e.kind === "person" ? " — شخص" : ""})`).join("، ")}`);
          // a name is suggested the way the screen suggests it, when the model left it out
          const named = d0.name ? d0 : { ...d0, name: d0.recipe ? suggestRecipeName(d0.recipe.name, d0.recipe.params) : suggestName(d0.steps) };
          const d = normalizeDraft(named);

          const check = validateDraft(d, ctx.now);
          if (!check.ok) return toolError(`${check.field}: ${check.message}`);
          // the pieces, with the owner's own systems and team: what is wrong is said with what to use instead
          const pieces = validateSteps(d.steps, pctx);
          if (!pieces.ok) {
            const at = /steps\[(\d+)\]/.exec(pieces.field);
            const def = at ? pieceDef(d.steps[Number(at[1])]?.piece ?? "") : undefined;
            return toolError(`${pieces.field}: ${pieces.message}${def?.cap ? ` — الأنظمة اللي بتعمل «${def.cap}»: ${systemsFor(def.cap, pctx.systems ?? [])}` : ""}`);
          }
          const unfit = agentDoerRefusal({ graph: { nodes: d.steps.flatMap((st) => (st.doer?.kind === "agent" ? [{ id: "x", type: "step" as const, label: st.text.slice(0, 40) || "x", executor: "agent" as const, assignee: st.doer.key }] : [])), edges: [] } }, active);
          if (unfit) return toolError(unfit);
          if (isPersonRepeat(d, who.kind)) return toolError(PERSON_REPEAT_REFUSAL);
          if (d.recipe) {
            const target = checkRecipeTargets(d.recipe, { productCodes: await deps.productCodes(), directory: active });
            if (target) return toolError(`${target.field}: ${target.message}`);
          }
          // the business line (v7 · 9-C): only one of the owner's own lines or «عام» — the assistant never makes one; none given = he picks it on the form
          const asked = d.lines ?? [];
          const rows = asked.length ? await deps.lines() : [];
          const lineCheck = asked.length ? checkTaskLines(asked, rows) : null;
          if (lineCheck && !lineCheck.ok) {
            const mine = (await deps.lines()).filter((r) => !r.hidden && !r.mergedInto).map((r) => `${r.key} (${r.nameAr})`);
            return toolError(`${lineCheck.sentence}. خطوط المالك: ${mine.length ? mine.join("، ") : "ما في لسا"}، أو «${LINE_GENERAL}» (عام)`);
          }
          // the lines as the check read them (trimmed, no repeats)
          if (lineCheck && lineCheck.ok) d.lines = lineCheck.lines;
          const sentence = draftSentence(d, Object.fromEntries(directory.map((e) => [e.key, e.name])));
          const art: Artifact = { kind: "job_draft", draft: d, sentence };
          return toolData(
            { ok: true, saved: false, sentence, ...(d.lines?.length ? { lines: d.lines } : { line_missing: true }), note: `المسودة ظهرت للمالك بطاقة — هو بيراجعها ويعتمدها من «مهمة جديدة». لسا ما انحفظ شي.${d.lines?.length ? "" : " لسا ما انحدد خط الشغل: اسأله أي خط من خطوطو (get_business_lines) أو «عام»، وهو بيختارو بالنموذج. ما تخترع خط."}` },
            { artifacts: [art], sources: [{ id: "jobs:new", label: "مهمة جديدة", href: "/tasks/new" }] },
          );
        }),
    },
  ];
}

const PlanJobSchema = z
  .object({
    asked: z.string().trim().min(3).max(200),
    understood: z.string().trim().min(3).max(240),
    effect: z.enum(["shows", "changes"]),
    options: z
      .array(z.object({ path: z.enum(PATH_KEYS as [PathKey, ...PathKey[]]), why: z.string().trim().min(3).max(160).describe("ليش هالطريق، بكلمات بلا أرقام") }).strict())
      .min(1)
      .max(3),
    chosen: z.enum(PATH_KEYS as [PathKey, ...PathKey[]]),
    repeat: z.enum(["none", "later", "repeat"]).default("none").describe("none · later (مرة بموعد) · repeat (بتتكرر)"),
  })
  .strict();

const PLAN_JOB_HELP = [
  "بطاقة شغلة قبل create_task / update_task / propose_change: شو فهمت، وبيعرض بس ولا بيغيّر، وطريق من لحد 3 من القايمة الثابتة. ما بتنفّذ شي. الجمل بلا أرقام.",
  `الطرق: ${PATH_KEYS.map((k) => `${k} = ${PATHS[k].label}`).join(" · ")}. اختار الأقل أثراً وقول ليش.`,
].join("\n");

const DRAFT_JOB_HELP = [
  "جهّز مسودة مهمة من جملة المالك (مثلاً «كل يوم الساعة 9:30 اقرا المخزون وبلّغني لو في شي ناقص»). ما بيتحفظ شي: بتظهر للمالك بطاقة «هيك فهمتها — صح؟» وهو بيعتمدها أو بيعدّلها. إذا ناقصك شي ما بتعرفه (مين بينفّذها، أو إيمتى) اسأله بدل ما تخمّن.",
  "lines (اختياري): مفاتيح من خطوط شغل المالك (get_business_lines) أو all = عام. اتركه فاضي إلا إذا المالك سمّى خط بنفسو، وما تخمّن مفتاح ولا تخترع خط.",
  "الحقول: name اسم قصير · domain: ads (إعلانات) أو ops (فريق وتشغيل) · assigneeKey: مفتاح الوكيل أو الشخص من دليل الفريق، أو site إذا الموقع بينفّذها لحاله بوصفة.",
  "when: now (هلق) · once {date:YYYY-MM-DD,time:HH:MM} · daily {time} · hourly {from,to,everyHours:1|2|3|4|6} · weekly {days:[0..6] (0 الأحد),time} · window {everyHours,until:ISO}. الأوقات كلها بتوقيت عمّان بصيغة 24 ساعة. مرة وحدة بالماضي مرفوضة.",
  `steps (للوكلاء والأشخاص): كل خطوة {verb,text}: verb واحد من ${VERBS.join(" · ")} (قراءة · مقارنة · قرّر (إذا) · نفّذ · استنى موافقة المالك · بلّغ · اطلب من حدا). decide ممكن معها elseGoto: رقم خطوة بعد اللي بعدها (من 0)، أو "end". لحد 20 خطوة، والنص لحد 100 حرف. ما تحط أرقام هواتف ولا إيميلات ولا مفاتيح.`,
  "الأفضل تركّب الخطوات كقطع: بدل text حر اكتب {piece, slots, otherwise?} من القطع تحت (verb بيتحدد لحاله والنص بيطلع جملة القطعة). كل كلمة بالأقواس = خانة بـ slots. إذا نظام أو شخص مش معروف الموقع بيرجّعلك المفاتيح الصح. ما تخمّن نظام ما ذكره المالك: اسأله.",
  pieceCatalogForModel(),
  "notifyOn: done (لما تخلص) · stuck (لما توقف) · missed (لما تفوت) · failed (لما تفشل). الافتراضي المعتاد: stuck و missed و failed.",
  `الوصفات (لما الموقع هو المنفّذ، assigneeKey = "site" وsteps فاضية): recipe {name, params}: ${RECIPES.map((r) => `${r} = ${RECIPE_TITLE[r]}`).join(" · ")}. params: stock_alert {product: "all" أو كود المنتج} · daily_summary {period: today|yesterday} · remind {person: مفتاح شخص (مش وكيل), text: نص التذكير} · metric_watch {metric: ${WATCH_METRICS.map((m) => m.key).join("|")} (${WATCH_METRICS.filter((m) => m.perProduct).map((m) => m.key).join("، ")} بس مع كود منتج، مش مع "all"), product: "all" أو كود, op: above|below, limit: رقم, period: today|yesterday|7d}.`,
  "مهمة متكررة لشخص ما بتنفع (الشخص ما بيسجّل تشغيل): مرة وحدة بس، أو اعطها لوكيل. أي تغيير على الإعلانات بيضل بموافقة المالك: المهمة مسودة وصف شغل بس.",
].join("\n");

/** Used by the loop to check «may this person run a write tool». */
export const canWrite = (caller: Caller) => can(caller.role, "ads.propose");

