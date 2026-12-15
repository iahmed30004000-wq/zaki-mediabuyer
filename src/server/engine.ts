/**
 * THE SITE RUNS A TASK ITSELF (audit A16 FINAL, D128). A task whose doer is «الموقع» (and is not one of the fixed recipes or a chain of pieces) is put as a
 * `queued` run by the clock or by a press; this takes one at a time, carries its steps out with the owner's model and writes each step on the run — so the
 * task table says what happened. The model gets the assistant's read tools, the replies counts, the task table and `ask_owner`; nothing that writes outside.
 */
import { dayBlock } from "@/core/week";
import { withDay } from "@/core/engine";
import { z } from "zod";
import { ASK_PER_RUN, brainOf } from "@/core/brain";
import { askClaude } from "./brain";
import { createHandoff } from "./handoffs";
import { getSetting } from "./settings";
import { queueOrder } from "@/core/executors";
import { engineError, engineSteps, engineSystem, NO_STEPS, oneLine, pickModel, REPORT_MAX, stepQuestion } from "@/core/engine";
import { toolData, toolError } from "@/core/assistant";
import { ammanKey } from "@/core/dates";
import { countRows, stampOf } from "@/core/run-table";
import { GraphSchema } from "@/core/workflow";
import { loadRunTable } from "@/lib/run-table";
import { requestApproval } from "./approvals";
import { makeCompatLlm } from "./assistant/openai-compat";
import { externalModelsOff } from "./assistant/config";
import { AssistantError, runLoop, type Llm } from "./assistant/loop";
import { makeTools, type Tool, type ToolCtx } from "./assistant/tools";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { emit } from "./events";
import { getRules } from "./rules";
import { listSentenceRules } from "./sentence-rules";
import { scopeApplies } from "@/core/sentence-rules";
import { logRun } from "./workflows";
import { staffMask } from "./ai-staff";
import { renderRule } from "@/core/sentence-rules";
import { pieceContext } from "@/core/pieces";
import { loadPieceCatalog } from "./lego";

export const ENGINE_ACTOR: Actor = { type: "system", id: "engine" };
const SITE_DOER = "site";
/** a queued run nobody could carry out for this long is broken, with the reason */
const WAIT_MAX_H = 6;

export interface EngineConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export function engineConfig(): EngineConfig | null {
  const baseUrl = process.env.ENGINE_BASE_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.ENGINE_API_KEY?.trim();
  const model = process.env.ENGINE_MODEL?.trim() ?? "";
  return baseUrl && apiKey ? { baseUrl, apiKey, model } : null;
}

/** Why the engine cannot work now, or null. */
export function engineOff(): string | null {
  if (externalModelsOff()) return "وضع الخصوصية (الداخلي بس) شغّال بالخادم — المحرّك مقفول";
  return engineConfig() ? null : "المحرّك مش مربوط (العنوان والمفتاح بينحطّوا بإعدادات الخادم)";
}

/** The names of the models the server offers. */
export async function serverModels(cfg: Pick<EngineConfig, "baseUrl" | "apiKey">, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const res = await fetchImpl(`${cfg.baseUrl}/models`, { headers: { authorization: `Bearer ${cfg.apiKey}`, accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`engine /models answered ${res.status}`);
  const list = ((await res.json()) as { data?: { id?: unknown }[] } | null)?.data;
  return Array.isArray(list) ? list.map((m) => m.id).filter((x): x is string => typeof x === "string") : [];
}

/** Is this a task the engine carries out? Not a fixed recipe, not a chain of pieces, and not the older «the site runs these steps» wiring (`site_run`). */
export const isEngineJob = (wf: { assigneeKey: string | null; recipe: string | null; graph: unknown; wake: string }): boolean =>
  wf.assigneeKey === SITE_DOER && !wf.recipe && wf.wake !== "site_run" && !GraphSchema.safeParse(wf.graph).data?.nodes.some((n) => !!n.piece);

/** What a run may ask Claude (D131): its own row, so the cost lands on it. */
export interface ClaudeAsk {
  id: string;
  jobName: string;
  llm?: Llm;
}

/** The two ways up from the server: a short paid judgement (when the task's brain allows it), and a decision handed to Claude on the owner's subscription. */
function brainTools(runRef: string, jobKey: string, now: Date, claude: ClaudeAsk | null): Tool[] {
  let asked = 0;
  let handed = false;
  const tools: Tool[] = [];
  if (claude) {
    tools.push({
      name: "ask_claude",
      description: `اسأل Claude حكم قصير لما الخطوة بدها تقدير ما بتحسمه القاعدة. ابعت السؤال والأرقام اللي طلعت من الأدوات بس (بلا أسماء ولا أرقام زبائن). مدفوعة: حتى ${ASK_PER_RUN} مرات بالتشغيل.`,
      input: z.object({ question: z.string().trim().min(1).max(600), facts: z.string().trim().min(1).max(2000) }).strict(),
      access: "write",
      status: "عم بسأل Claude",
      opinion: true,
      run: async (a) => {
        if (asked >= ASK_PER_RUN) return toolError("خلصت أسئلة Claude لهالتشغيل");
        asked++;
        const r = await askClaude(a as { question: string; facts: string }, { id: claude.id, jobKey, jobName: claude.jobName }, now, { llm: claude.llm });
        return r.ok ? toolData({ judgement: r.text }) : toolError(r.why);
      },
    });
  }
  tools.push({
    name: "hand_to_claude",
    description: "لما القاعدة بتقول «قرار» (تحليل أو قرار أكبر من حكم قصير): سلّمه لـClaude باشتراك المالك. ما بيستنى الرد، وهالتشغيل بيكمّل.",
    input: z.object({ title: z.string().trim().min(1).max(160), why: z.string().trim().min(1).max(500) }).strict(),
    access: "write",
    status: "عم بسلّم القرار لـClaude",
    run: async (a) => {
      // nothing goes to Claude while the owner keeps its executor off
      if (!(await getSetting("routine.claude")).on) return toolError("منفّذ Claude مطفي — اطلب القرار من المالك بـ ask_owner");
      if (handed) return toolError("انسلّم قرار من هالتشغيل");
      const x = a as { title: string; why: string };
      const r = await createHandoff({ workflow: jobKey, kind: "needs_input", title: x.title, need: x.why, assignee: "claude" }, ENGINE_ACTOR, now);
      handed = true;
      return toolData({ handed: true, id: r.handoff.id });
    },
  });
  return tools;
}

function ownTools(runRef: string, jobKey: string, now: Date): Tool[] {
  return [
    {
      name: "get_replies",
      description: "قدرة الرد من آخر قراءة لنظام الردود: المحادثات المنتظرة بلا موظف، ومتوسط أول رد والرد (آخر ساعة وآخر 24 ساعة) للحساب ولكل صندوق. أعداد ودقايق بس.",
      input: z.object({}).strict(),
      access: "read",
      status: "عم بقرا أرقام الردود",
      run: async () => {
        const last = await db.jobRun.findFirst({ where: { job: "replies.sync", status: "ok" }, orderBy: { finishedAt: "desc" }, select: { stats: true, finishedAt: true } });
        const s = (last?.stats ?? null) as Record<string, unknown> | null;
        if (!s || s.skipped || s.unanswered === null || s.unanswered === undefined) return toolError("ما في قراءة من نظام الردود (مش مربوط أو آخر سحب فشل)");
        return toolData({ read_at: last?.finishedAt?.toISOString() ?? null, waiting: s.unanswered, first_response_min: s.firstResponseMin ?? null, reply_min: s.replyMin ?? null, hour: s.hour ?? null, day: s.day ?? null, inboxes: s.inboxes ?? [] });
      },
    },
    {
      name: "get_task_runs",
      description: "جدول تشغيل المهام: range = today أو yesterday أو 7d. بيرجّع العدّ (تمت · تعطّلت · فاتت · شغّالة · جايّة) وسطور اللي تعطّلت أو فاتت.",
      input: z.object({ range: z.enum(["today", "yesterday", "7d"]).default("today") }).strict(),
      access: "read",
      status: "عم بقرا جدول المهام",
      run: async (a) => {
        const view = await loadRunTable({ tr: (a as { range: string }).range }, "OWNER", now);
        const c = countRows(view.rows);
        const problems = view.rows.filter((r) => r.state === "broke" || r.state === "missed" || r.state === "wait").slice(-40);
        return toolData({ done: c.done, broke: c.broke, missed: c.missed, running: c.run, waiting: c.wait, upcoming: c.next, problems: problems.map((r) => ({ number: r.number, task: r.name, who: r.who, state: r.word, why: r.broke, at: stampOf(r.planned ?? r.started) })) });
      },
    },
    {
      name: "ask_owner",
      description: "اطلب موافقة المالك على خطوة (صرف، حملة جديدة، إرسال، أو أي إشي برّا القواعد). الطلب بيطلع عنده بـ«بانتظارك». ما بينفّذ شي.",
      input: z.object({ title: z.string().trim().min(1).max(160), why: z.string().trim().min(1).max(400) }).strict(),
      access: "write",
      status: "عم بطلب موافقتك",
      run: async (a) => {
        const x = a as { title: string; why: string };
        const r = await requestApproval({ ref: `engine:${jobKey}:${runRef}:${x.title}`.slice(0, 80), title: x.title, why: x.why, urgency: "orange", workflow: jobKey, run_ref: runRef }, ENGINE_ACTOR);
        return toolData({ asked: true, already: !r.created, id: r.approval.id });
      },
    },
  ];
}

/** The assistant's read tools (it may only look) and the engine's own. */
export function engineTools(runRef: string, jobKey: string, now: Date, base: Tool[] = makeTools(), claude: ClaudeAsk | null = null): Tool[] {
  return [...base.filter((t) => t.access === "read" && t.name !== "explain" && t.name !== "plan_job"), ...ownTools(runRef, jobKey, now), ...brainTools(runRef, jobKey, now, claude)];
}

async function rulesText(jobKey: string): Promise<string> {
  const [rules, sentences, catalog] = await Promise.all([getRules(), listSentenceRules().catch(() => []), loadPieceCatalog().catch(() => null)]);
  const ctx = catalog ? pieceContext(catalog) : null;
  const wfRow = await db.workflow.findUnique({ where: { key: jobKey }, select: { countries: true } }).catch(() => null);
  const lines = ctx ? sentences.filter((r) => r.enabled && scopeApplies(r.scope, { key: jobKey, countries: wfRow?.countries ?? [] })).map((r) => `- ${renderRule(r.kind, r.segs, ctx)}`) : [];
  return [rules.text, ...lines].filter(Boolean).join("\n").slice(0, 8_000);
}

export interface EngineResult {
  ran: string | null;
  status?: "ok" | "failed";
  why?: string;
}

/** Takes the oldest queued run of a site task and carries it out. One at a time. */
export async function runEngine(now = new Date(), deps: { llm?: Llm; tools?: Tool[]; rules?: (key: string) => Promise<string> } = {}): Promise<EngineResult> {
  const queued = await db.workflowRun.findMany({ where: { status: "queued", workflow: { assigneeKey: SITE_DOER, recipe: null, archivedAt: null } }, orderBy: { startedAt: "asc" }, take: 20, include: { workflow: true } });
  // the more urgent task first, then the one that was due earlier
  const next = queueOrder(queued, (r) => ({ priority: r.workflow.priority, due: r.scheduledFor ?? r.startedAt })).find((r) => r.workflow.enabled && r.workflow.permission !== "black" && isEngineJob(r.workflow));
  if (!next) return { ran: null };
  // one at a time: a run of the engine that is still alive holds the queue
  const alive = await db.workflowRun.findFirst({ where: { status: "running", doneBy: SITE_DOER, heartbeatAt: { gte: new Date(now.getTime() - 15 * 60_000) } }, select: { id: true } });
  if (alive) return { ran: null };

  const off = engineOff();
  if (off && !deps.llm && now.getTime() - next.startedAt.getTime() < WAIT_MAX_H * 3_600_000 && next.trigger !== "manual") return { ran: null, why: off };
  const taken = await db.workflowRun.updateMany({ where: { id: next.id, status: "queued" }, data: { status: "running", doneBy: SITE_DOER, startedAt: now, heartbeatAt: now } });
  if (!taken.count) return { ran: null };

  const wf = next.workflow;
  const ref = next.ref;
  const write = (call: Partial<Parameters<typeof logRun>[0]>) => logRun({ job: wf.key, ref, ...call }, ENGINE_ACTOR, "worker", new Date(), { site: true, actorKey: SITE_DOER });
  const fail = async (why: string, node?: string | null): Promise<EngineResult> => {
    const r = await write({ status: "failed", summary: why, ...(node ? { node: { id: node, status: "failed", error: why.slice(0, 200) } } : {}) });
    await emit({ kind: "run.failed", runId: r.run.id, jobKey: wf.key, jobName: wf.name, scheduledFor: next.scheduledFor, minutes: 0, who: "المحرّك", detail: why }, wf.notifyOn);
    await audit(ENGINE_ACTOR, "engine.run", { type: "workflow_run", id: next.id }, { after: { job: wf.key, result: "failed" } });
    return { ran: wf.key, status: "failed", why };
  };

  if (off && !deps.llm) return fail(off);
  const day = dayBlock(wf.week, next.scheduledFor ?? now);
  const steps = withDay(engineSteps(GraphSchema.parse(wf.graph), wf.description), day?.runs ? day : null);
  if (!steps.length) return fail(NO_STEPS);

  const cfg = engineConfig();
  const llm = deps.llm ?? makeCompatLlm({ baseUrl: cfg!.baseUrl, apiKey: cfg!.apiKey });
  const model = cfg?.model || (deps.llm ? "test" : pickModel(await serverModels(cfg!).catch(() => [])));
  if (!model) return fail("ما لقيت نموذج DeepSeek على السيرفر — اكتب اسم النموذج (الإعدادات ← الربط ← المحرّك)");
  const tools = deps.tools ?? engineTools(ref, wf.key, now, undefined, brainOf(wf) === "claude_api" ? { id: next.id, jobName: wf.name } : null);
  const system = engineSystem({ name: wf.name, description: day?.topic ? `${wf.description ?? ""}\nموضوع اليوم: ${day.topic}`.trim() : wf.description, rules: await (deps.rules ?? rulesText)(wf.key), today: ammanKey(now) });
  const ctx: ToolCtx = { caller: { id: SITE_DOER, role: "OWNER", demo: false }, now, place: null };
  // step 18: the server-side model reads staff as codes too (the owner's setting); its report comes back with the real names
  const mask = await staffMask();

  const results: string[] = [];
  let unchecked = false;
  let tokens = 0;
  for (const [i, step] of steps.entries()) {
    if (step.id) await write({ node: { id: step.id, status: "running" } });
    let answer: string;
    try {
      const r = await runLoop<ToolCtx>({ llm, model, system, tools, ctx, canWrite: true, now, price: () => 0, mask }, { question: stepQuestion(step, i + 1, steps.length, results), history: [] });
      if (r.stop !== "answered") return fail(r.stop === "limit" ? `«${step.title}»: وصلت لحد المحاولات بلا نتيجة` : `«${step.title}»: ${engineError(null)}`, step.id);
      answer = r.answer;
      unchecked ||= !r.verified;
      tokens += r.usage.input + r.usage.output;
    } catch (e) {
      return fail(engineError(e instanceof AssistantError ? e.code : null), step.id);
    }
    results.push(`${i + 1}) ${step.title}\n${answer}`);
    if (step.id) await write({ node: { id: step.id, status: "done", proof: "الموقع نفّذها وسجّل جوابها" }, heartbeat: true });
    else await write({ heartbeat: true });
  }

  const note = unchecked ? "\n\nتنبيه: في أرقام بالنتيجة ما انتأكدت من الأدوات — راجعها." : "";
  const report = `${results.join("\n\n")}${note}`.slice(0, REPORT_MAX);
  const summary = `${oneLine(results.at(-1)!.split("\n").slice(1).join("\n"))}${unchecked ? " (فيه رقم ما انتأكد)" : ""}`.slice(0, 300);
  try {
    await write({ status: "ok", summary, report, metrics: { "خطوات": steps.length, "توكن": tokens } });
  } catch {
    // the privacy check refused the text (it held something that looks private): the run is not stored with it
    return fail("النتيجة فيها إشي شبه معلومة خاصة، فما انحفظت");
  }
  await audit(ENGINE_ACTOR, "engine.run", { type: "workflow_run", id: next.id }, { after: { job: wf.key, result: "ok", steps: steps.length } });
  return { ran: wf.key, status: "ok" };
}

/** A run of a site task, put in the engine's queue (a press, or the clock's slot). The same `ref` is one run. */
export async function queueEngineRun(jobKey: string, ref: string, opts: { trigger: "manual" | "schedule" | "event"; scheduledFor?: Date | null }, now = new Date()): Promise<string> {
  const r = await logRun(
    { job: jobKey, ref, status: "queued", trigger: opts.trigger, ...(opts.scheduledFor ? { scheduled_for: opts.scheduledFor.toISOString(), started_at: opts.scheduledFor.toISOString() } : {}), summary: "بالدور عند المحرّك" },
    ENGINE_ACTOR,
    "worker",
    now,
    { site: true },
  );
  return r.run.id;
}
