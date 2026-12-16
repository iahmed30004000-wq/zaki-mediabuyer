/**
 * RUNNING STEPS FROM THE SITE (v3 · F), the server half. The owner presses «شغّلها من الموقع» on a workflow; the site walks its
 * straight line of green steps whose doer is n8n, an HTTP address or Telegram (src/core/step-exec.ts says which and why), logs
 * each step on the run as it goes, and at the first step it may not run — or one that fails — puts that step in the handoff
 * queue with its words and stops. Nothing here spends, approves or touches Meta; what leaves is words that passed the privacy
 * check, to addresses the owner listed himself.
 */
import { silenceOf } from "@/core/task-window";
import { loadSilenceRule } from "@/server/task-window";
import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { TopicRefusal, sendTaskResult, telegramTokenFromEnv } from "./topics";
import { isPrivateIp, overdueNodes, planWorkflow, replyNote, retryDelays, signBody, siteConfigFrom, siteRun, stepBody, stepMessage, timeoutMs, type PlanStep, type SiteConfig, type StepContext } from "@/core/step-exec";
import { fallbackAssignee, type DoerCtx } from "@/core/doer";
import { handoffPrompt, rulesTouching, shortResult } from "@/core/piece-run";
import { GraphSchema, type NodeStates } from "@/core/workflow";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { createHandoff } from "./handoffs";
import { loadJob } from "./job-map";
import { ADAPTERS, adapterMissing, adapterSupports } from "./piece-adapters";
import { cleanBag, type Bag } from "@/core/run-bag";
import { openApprovalGate, openConfirmGate, CONFIRM_KIND } from "./approval-gate";
import { OWNER_WAIT_WORD } from "@/core/owner-wait";
import { modeOf } from "@/core/job-mode";
import type { Breach } from "@/core/run-rules";
import type { RuleLike } from "@/core/sentence-rules";
import { applyBreach, enforceRepeats, timeCheck } from "./run-rules";
import { listSentenceRules } from "./sentence-rules";
import { rulesForTask } from "@/core/sentence-rules";
import { UnknownJob, logRun } from "./workflows";

export class ExecRefused extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface ExecDeps {
  cfg: SiteConfig;
  fetch: typeof fetch;
  /** every address a host name points to */
  resolve: (host: string) => Promise<string[]>;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  /** T9 · D168: a step that tells Telegram goes to the topic its TASK chose (`jobKey`); the bot's key is all it needs */
  telegram: ((text: string, jobKey: string, runRef?: string) => Promise<void>) | null;
}

export function realDeps(): ExecDeps {
  const tg = telegramTokenFromEnv();
  return {
    cfg: siteConfigFrom(process.env),
    fetch,
    resolve: async (host) => (await lookup(host, { all: true })).map((a) => a.address),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => new Date(),
    telegram: tg ? (text, jobKey, runRef) => sendTaskResult(jobKey, text, {}, runRef) : null,
  };
}

type StepResult = { ok: true; note: string } | { ok: false; error: string; retryable: boolean; breach?: Breach; rule?: RuleLike };
const fail = (error: string, retryable = false): StepResult => ({ ok: false, error, retryable });

/** One try of one step. Never throws: a failure is a result. */
type Work = { prev: string | null; bag: Bag; workflowId: string };
type StepResult2 = StepResult & { bag?: Bag };
async function tryStep(step: PlanStep, ctx: StepContext, workflowName: string, d: ExecDeps, w: Work = { prev: null, bag: {}, workflowId: "" }): Promise<StepResult2> {
  // a piece the site runs by itself (LEGO · L9): its adapter, with the short result of the piece before it
  if (step.adapter) {
    const adapter = ADAPTERS[step.adapter];
    if (!adapter) return fail("الموقع ما بينفّذ هاي القطعة");
    try {
      const r = await adapter.run({ workflow: ctx.workflow, workflowId: w.workflowId, workflowName, runRef: ctx.runRef, node: ctx.node as never, prev: w.prev, bag: w.bag, now: d.now(), deps: { fetch: d.fetch, resolve: d.resolve, cfg: d.cfg } });
      return r.ok ? { ok: true, note: shortResult(r.note) ?? "تمّت", ...(r.bag ? { bag: r.bag } : {}) } : { ...fail(r.error, r.retryable), ...(r.breach ? { breach: r.breach } : {}), ...(r.rule ? { rule: r.rule } : {}) };
    } catch {
      return fail("القطعة فشلت من الموقع", true);
    }
  }
  const target = step.target;
  if (!target?.ok) return fail(target?.why ?? "الهدف مش واضح");
  const now = d.now();
  if (target.executor === "telegram") {
    const m = stepMessage(workflowName, ctx);
    if (!m.ok) return fail(m.why);
    if (!d.telegram) return fail("تيليجرام مش مربوط");
    try {
      await d.telegram(m.text, ctx.workflow, ctx.runRef);
      return { ok: true, note: "انبعتت لتيليجرام" };
    } catch (e) {
      // what the owner must write (a topic, a key) is said as it is and never retried
      if (e instanceof TopicRefusal) return fail(e.message);
      // the token is part of Telegram's address: say only that it failed, never what the error carries
      return fail(e instanceof Error && /answered (\d+)/.test(e.message) ? `تيليجرام ${e.message.match(/answered (\d+)/)![1]}` : "تيليجرام ما ردّ", true);
    }
  }
  const body = stepBody(ctx, now.toISOString());
  if (!body.ok) return fail(body.why);
  const url = new URL(target.url!);
  const headers: Record<string, string> = { "content-type": "application/json", "user-agent": "ZakiMediaBuyer/1", "x-mb-run-ref": ctx.runRef };
  if (target.executor === "n8n") {
    const ts = String(Math.floor(now.getTime() / 1000));
    headers["x-mb-timestamp"] = ts;
    headers["x-mb-signature"] = signBody(d.cfg.n8nSecret!, ts, body.body);
  } else {
    // an address the owner listed, but a name can point anywhere: every address it points to must be a public one
    let addrs: string[];
    try {
      addrs = await d.resolve(url.hostname);
    } catch {
      return fail("ما انحلّ اسم الموقع", true);
    }
    if (!addrs.length || addrs.some(isPrivateIp)) return fail("الاسم بيدلّ على عنوان داخلي — ممنوع");
  }
  try {
    const res = await d.fetch(url, { method: "POST", headers, body: body.body, redirect: "manual", signal: AbortSignal.timeout(timeoutMs(ctx.node)) });
    const text = (await res.text().catch(() => "")).slice(0, 2000);
    if (res.status >= 200 && res.status < 300) return { ok: true, note: replyNote(res.status, text) };
    if (res.status >= 300 && res.status < 400) return fail(`الرد تحويل (${res.status}) — ما بنتّبع التحويلات`);
    return fail(`ردّ ${res.status}`, res.status >= 500 || res.status === 429 || res.status === 408);
  } catch {
    return fail("ما ردّ بوقته أو انقطع الاتصال", true);
  }
}

async function runStep(step: PlanStep, ctx: StepContext, workflowName: string, d: ExecDeps, w?: Work): Promise<StepResult2> {
  const waits = retryDelays(step.node.retries);
  let r = await tryStep(step, ctx, workflowName, d, w);
  for (const ms of waits) {
    if (r.ok || !r.retryable) break;
    await d.sleep(ms);
    r = await tryStep(step, ctx, workflowName, d, w);
  }
  return r;
}

export interface ExecResult {
  ref: string;
  status: "ok" | "waiting";
  ran: { id: string; label: string; status: "done" | "failed"; note: string }[];
  /** the step the run stopped at, and who has it now */
  handedOver?: { id: string; label: string; why: string };
}

const sec = (s: string, n: number) => s.slice(0, n);

/** What the clock adds when it is the one that asks: the slot's own ref, the slot it answers, and that it is not a manual run. */
export interface ExecOpts {
  ref?: string;
  scheduledFor?: Date;
  trigger?: "schedule" | "manual" | "event";
  /** LEGO · L9: go on with a run that is already going (a piece someone else did is finished): the pieces already done are skipped and the run is not started again */
  resume?: boolean;
}

/** Who can do what, as the site knows it — the agents, how they are ordered, what they reported they can reach. */
export async function loadDoerContext(): Promise<{ doers: DoerCtx; names: (key: string) => string }> {
  const [actors, reach] = await Promise.all([db.actor.findMany({ select: { key: true, name: true, kind: true, active: true, thinks: true, deskOrder: true } }), db.actorReach.findMany({ select: { actorKey: true, system: true, state: true } })]);
  const label: Record<string, string> = Object.fromEntries(actors.map((a) => [a.key, a.name]));
  return {
    doers: { actors: actors.filter((a) => a.kind === "agent" || a.kind === "person").map((a) => ({ key: a.key, kind: a.kind as "agent" | "person", active: a.active, thinks: a.thinks, deskOrder: a.deskOrder })), reach },
    names: (key) => (key === "site" ? "الموقع" : key === "owner" ? "المالك" : (label[key] ?? key)),
  };
}

/**
 * Runs the steps the site may run for a job. One at a time per job (W-18): the check for a run that is going and the first write of this one happen
 * under one lock, so two presses of the button, or the button and the clock, cannot both start; a run that went quiet is the watchdog's to close
 * (a site run that lost its news is `failed`, and the owner's «أعد المحاولة» continues it).
 */
export async function executeWorkflow(key: string, actor: Actor, d: ExecDeps = realDeps(), opts: ExecOpts = {}): Promise<ExecResult> {
  const wf = await loadJob(key);
  if (!wf || wf.archivedAt) throw new UnknownJob((await db.workflow.findMany({ where: { archivedAt: null }, select: { key: true }, orderBy: { key: "asc" } })).map((w) => w.key));
  key = wf.key; // a key that was merged into another job leads to it
  if (!wf.enabled) throw new ExecRefused("هالورك فلو مطفي — شغّله أول", 409);
  if (wf.permission === "black") throw new ExecRefused("هالورك فلو أسود — ممنوع على الوكلاء وعلى الموقع", 403);
  const graph = GraphSchema.parse(wf.graph);
  const { doers, names } = await loadDoerContext();
  // «منفّذ بزر تأكيد»: what the owner already pressed for in THIS run lets its step through (only the site's own gate counts: see openConfirmGate)
  const confirmOn = modeOf(wf.mode) === "confirm";
  const approvedHere = new Set<string>();
  if (confirmOn && opts.resume && opts.ref) {
    const rows = await db.approval.findMany({ where: { kind: CONFIRM_KIND, ref: { startsWith: "confirm:" }, status: "approved", source: { not: "mcp" }, requestedBy: null, runRef: opts.ref, workflowKey: key }, select: { nodeId: true } });
    for (const r of rows) if (r.nodeId) approvedHere.add(r.nodeId);
  }
  const full = planWorkflow(graph, d.cfg, { adapters: adapterSupports, missing: adapterMissing, doers, jobAssignee: wf.assigneeKey, names, ...(confirmOn ? { confirm: { approved: approvedHere } } : {}) });
  // a run that goes on: the pieces already done (by the site, or by whoever took them) are not done again
  const resumed = opts.resume && opts.ref ? await db.workflowRun.findFirst({ where: { workflowId: wf.id, ref: opts.ref } }) : null;
  const states = ((resumed?.nodeStates ?? {}) as unknown as NodeStates) ?? {};
  const plan = resumed ? full.filter((p) => !["done", "skipped"].includes(states[p.node.id]?.status ?? "")) : full;
  let prev: string | null = resumed ? shortResult([...full].reverse().map((p) => (states[p.node.id]?.status === "done" ? states[p.node.id]?.note : null)).find(Boolean)) : null;
  const mine = siteRun(plan);
  if (!mine.length && !resumed && plan[0]?.node.piece !== "approve" && !plan[0]?.confirm) throw new ExecRefused(`ما في خطوة بينفّذها الموقع هون${plan[0]?.reason ? ` — أول خطوة («${plan[0].node.label}»): ${plan[0].reason}` : ""}. استعمل «شغّل هلق» لتسلّمها لـ Claude.`);
  if (await db.handoff.findFirst({ where: { workflowKey: key, status: { in: ["open", "claimed"] } } })) throw new ExecRefused("في تسليم مفتوح للورك فلو — خلّصه أو الغِه أول", 409);

  const now = d.now();
  const ref = opts.ref ?? `site-${now.getTime().toString(36)}-${randomBytes(2).toString("hex")}`;
  const triggers = graph.nodes.filter((n) => n.type === "trigger" && !n.disabled).map((n) => ({ id: n.id, status: "done" as const }));
  const silenceRule = await loadSilenceRule();
  if (!resumed) await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`exec:${wf.key}`}))`;
      const going = await tx.workflowRun.findFirst({ where: { workflowId: wf.id, status: "running", ref: { not: ref }, updatedAt: { gt: new Date(now.getTime() - silenceOf(wf, silenceRule).min * 60_000) } } });
      if (going) throw new ExecRefused("في تشغيل شغّال للمهمة هلق — استنى يخلص أو يوقف", 409);
      await logRun(
        { job: wf.key, ref, status: "running", trigger: opts.trigger ?? "manual", started_at: now.toISOString(), ...(opts.scheduledFor ? { scheduled_for: opts.scheduledFor.toISOString() } : {}), summary: "عم يشتغل من الموقع", ...(triggers.length ? { nodes: triggers } : {}) },
        actor,
        "ui",
        now,
      );
    },
    { timeout: 20_000 },
  );

  // what passes between the pieces of this run (LEGO · L10): the list and the last number
  let bag: Bag = cleanBag((await db.workflowRun.findFirst({ where: { workflowId: wf.id, ref }, select: { bag: true } }))?.bag);
  const ran: ExecResult["ran"] = [];
  // the sentence rules that are on: the one who takes a piece is told the ones that touch it
  const sentenceRules = rulesForTask((await listSentenceRules().catch(() => [])).map((r) => ({ id: r.id, key: r.key, kind: r.kind, segs: r.segs, then: r.then, scope: r.scope, enabled: r.enabled })), { key, countries: (wf as { countries?: string[] }).countries ?? [] });
  const promptOf = (step: PlanStep) => handoffPrompt(step.node, prev, undefined, step.node.piece ? rulesTouching(step.node.piece, sentenceRules, key) : [], bag.items ?? []);
  const handoff = async (step: PlanStep, kind: "node_failed" | "needs_input", why: string, lastError?: string) => {
    await createHandoff(
      {
        workflow: key,
        kind,
        // a piece its doer could not carry out goes to Claude through the queue — and to the owner when Claude was the doer (LEGO · L6); an old step goes where it always went
        ...(kind === "node_failed" && step.node.piece ? { assignee: fallbackAssignee(step.node.assignee ?? wf.assigneeKey) } : step.assignee && step.node.piece ? { assignee: step.assignee } : {}),
        node: step.node.id,
        title: sec(`${step.node.label}: ${why}`, 160),
        need: sec(step.node.fallback ?? (kind === "node_failed" ? "الخطوة فشلت من الموقع — كمّلها أو أعد المحاولة" : why), 500),
        ...(lastError ? { last_error: sec(lastError, 500) } : {}),
        ...(promptOf(step) ? { prompt: sec(promptOf(step)!, 2000) } : {}),
        run_ref: ref,
      },
      actor,
      d.now(),
    );
  };

  // LEGO · L15: a rule's time window holds a piece back until it opens (the worker lets it go); the rule's own answer happens when it is broken
  const meetsRules = async (step: PlanStep): Promise<"go" | "skipped" | "left"> => {
    const tc = timeCheck(sentenceRules, step.node, key, d.now());
    if (!tc) return "go";
    const o = await applyBreach(tc.breach!, { wf, node: step.node, ref, why: tc.why!, ...(tc.rule ? { rule: tc.rule } : {}), now: d.now() });
    return o === "skipped" ? "skipped" : o === "continued" ? "go" : "left";
  };
  for (const step of mine) {
    const gate = await meetsRules(step);
    if (gate === "skipped") {
      ran.push({ id: step.node.id, label: step.node.label, status: "done", note: "اتخطّت بقاعدة" });
      continue;
    }
    if (gate === "left") return { ref, status: "waiting", ran, handedOver: { id: step.node.id, label: step.node.label, why: "وقفت بقاعدة" } };
    await logRun({ job: key, ref, node: { id: step.node.id, status: "running" } }, actor, "ui", d.now());
    const r = await runStep(step, { workflow: key, runRef: ref, node: step.node }, wf.name, d, { prev, bag, workflowId: wf.id });
    if (r.ok) {
      if (r.bag) {
        bag = r.bag;
        // «ممنوع يتكرر»: the items this piece leaves are checked against what was done before inside the period
        if (r.bag.items) {
          const e = await enforceRepeats(wf, step.node, ref, r.bag.items, sentenceRules, d.now());
          if (e.note) {
            bag = { ...bag, items: e.items };
            r.note = `${r.note} · ${e.note}`.slice(0, 200);
          }
        }
        await db.workflowRun.updateMany({ where: { workflowId: wf.id, ref }, data: { bag: bag as never } });
      }
      prev = shortResult(r.note) ?? prev;
      ran.push({ id: step.node.id, label: step.node.label, status: "done", note: r.note });
      await logRun({ job: key, ref, node: { id: step.node.id, status: "done", note: r.note } }, actor, "ui", d.now());
      continue;
    }
    // LEGO · L21: a rule was broken by what the piece was about to send — the rule's own answer happens, not the plain fallback
    if (r.breach) {
      const o = await applyBreach(r.breach, { wf, node: step.node, ref, why: r.error, ...(r.rule ? { rule: r.rule } : {}), now: d.now() });
      if (o === "skipped" || o === "continued") {
        ran.push({ id: step.node.id, label: step.node.label, status: "done", note: o === "skipped" ? "اتخطّت بقاعدة" : "انكسرت قاعدة — نبّهنا المالك" });
        continue;
      }
      return { ref, status: "waiting", ran, handedOver: { id: step.node.id, label: step.node.label, why: r.error } };
    }
    ran.push({ id: step.node.id, label: step.node.label, status: "failed", note: r.error });
    await logRun({ job: key, ref, node: { id: step.node.id, status: "failed", note: sec(r.error, 200) } }, actor, "ui", d.now());
    await handoff(step, "node_failed", `فشلت من الموقع (${sec(r.error, 80)})`, r.error);
    await audit(actor, "workflow.execute", { type: "workflow", id: key }, { after: { ref, ran: ran.length, failedAt: step.node.id } });
    return { ref, status: "waiting", ran, handedOver: { id: step.node.id, label: step.node.label, why: r.error } };
  }

  const next = plan[mine.length];
  if (next) {
    const gate = await meetsRules(next);
    if (gate === "skipped") return await executeWorkflow(key, actor, d, { ref, resume: true });
    if (gate === "left") return { ref, status: "waiting", ran, handedOver: { id: next.node.id, label: next.node.label, why: "وقفت بقاعدة" } };
  }
  // LEGO · L12: an approval piece is a real decision — the same card with its two buttons; the run waits on it and the owner's answer goes on or stops
  if (next?.node.piece === "approve") {
    await openApprovalGate(wf, next.node, ref, actor, d.now());
    await audit(actor, "workflow.execute", { type: "workflow", id: key }, { after: { ref, ran: ran.length, gate: next.node.id } });
    return { ref, status: "waiting", ran, handedOver: { id: next.node.id, label: next.node.label, why: OWNER_WAIT_WORD } };
  }
  // «منفّذ بزر تأكيد»: the step the site could run waits for the owner's press on the site; his yes lets the SITE run it
  if (next?.confirm) {
    await openConfirmGate(wf, next.node, ref, actor, d.now());
    await audit(actor, "workflow.execute", { type: "workflow", id: key }, { after: { ref, ran: ran.length, confirm: next.node.id } });
    return { ref, status: "waiting", ran, handedOver: { id: next.node.id, label: next.node.label, why: OWNER_WAIT_WORD } };
  }
  if (next) {
    const why = next.reason ?? "بدها حدا";
    await handoff(next, "needs_input", why);
    await audit(actor, "workflow.execute", { type: "workflow", id: key }, { after: { ref, ran: ran.length, handedTo: next.node.id } });
    return { ref, status: "waiting", ran, handedOver: { id: next.node.id, label: next.node.label, why } };
  }
  await logRun({ job: key, ref, status: "ok", finished_at: d.now().toISOString(), summary: sec(`خلصت من الموقع: ${ran.length} خطوة`, 300) }, actor, "ui", d.now());
  await audit(actor, "workflow.execute", { type: "workflow", id: key }, { after: { ref, ran: ran.length } });
  return { ref, status: "ok", ran };
}

/**
 * LEGO · L9: a piece somebody else carried out (an agent, the owner) is finished: the site goes on with the rest of the run it started — the pieces it can run itself, and the handoff for the next one. Quiet when the run is not the site's,
 * has nothing left, or may not go on (a job switched off, another handoff open): it never fails the completion that called it.
 */
export async function continueRun(key: string, ref: string, actor: Actor, d: ExecDeps = realDeps()): Promise<ExecResult | null> {
  // a run the site drives: one it started (a «site-» ref) or one the clock asked of a job whose clock is the site's own run
  if (!ref.startsWith("site-") && (await db.workflow.findUnique({ where: { key }, select: { wake: true } }))?.wake !== "site_run") return null;
  try {
    return await executeWorkflow(key, actor, d, { ref, resume: true });
  } catch (e) {
    if (e instanceof ExecRefused || e instanceof UnknownJob) return null;
    console.error("continueRun failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Steps that are «running» past their own timeout (any workflow, whoever runs it) go to the handoff queue as «انتهت المهلة», once each.
 * The run turns «waiting» through the handoff, so it is not swept twice.
 */
export async function sweepTimeouts(now = new Date()): Promise<{ checked: number; created: number }> {
  const runs = await db.workflowRun.findMany({ where: { status: "running" }, include: { workflow: true }, take: 200 });
  let created = 0;
  for (const run of runs) {
    const parsed = GraphSchema.safeParse(run.workflow.graph);
    if (!parsed.success || run.workflow.archivedAt) continue;
    for (const { node, overBySec } of overdueNodes(parsed.data, (run.nodeStates ?? {}) as unknown as NodeStates, now.getTime())) {
      const open = await db.handoff.findFirst({ where: { workflowKey: run.workflow.key, runRef: run.ref, nodeId: node.id, kind: "timeout", status: { in: ["open", "claimed"] } } });
      if (open) continue;
      await createHandoff(
        {
          workflow: run.workflow.key,
          kind: "timeout",
          ...(node.piece ? { assignee: fallbackAssignee(node.assignee ?? run.workflow.assigneeKey) } : {}),
          node: node.id,
          title: sec(`انتهت مهلة «${node.label}»`, 160),
          need: sec(node.fallback ?? "الخطوة ما خلصت بوقتها — كمّلها أو أعد المحاولة", 500),
          last_error: `مهلتها ${node.timeoutS} ثانية وتعدّت بـ ${overBySec} ثانية`,
          ...(node.prompt ? { prompt: sec(node.prompt, 2000) } : {}),
          run_ref: run.ref,
        },
        { type: "system", id: "workflow.timeouts" },
        now,
      );
      created += 1;
    }
  }
  return { checked: runs.length, created };
}
