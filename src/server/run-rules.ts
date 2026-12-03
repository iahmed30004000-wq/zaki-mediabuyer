/**
 * THE RULES AT RUN TIME, the server side (LEGO · L15): what the site does when a run meets a rule it can check by itself — it holds a piece until the time window opens (and lets it go when it does), it skips or stops or asks or tells, and
 * it drops the items that repeat inside a period. A breach does what the rule's «وإذا انكسرت» says, and the run shows it (the piece's line, the audit row).
 */
import { BREACH_WORDS, checkMessage, checkRepeats, type Breach, type RunCheck } from "@/core/run-rules";
import { cleanBag, type Bag, type Item } from "@/core/run-bag";
import { itemKey } from "@/core/run-bag";
import { ruleForAgent, rulesForTask, type RuleLike } from "@/core/sentence-rules";
import { checkTime } from "@/core/run-rules";
import { GraphSchema, type WfNode } from "@/core/workflow";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { createHandoff } from "./handoffs";
import { createNotification } from "./notify";
import { listSentenceRules } from "./sentence-rules";
import { logRun } from "./workflows";

const SITE: Actor = { type: "system", id: "run-rules" };

/**
 * The sentence rules that are on, as the checks read them. With `task`, the rules of a COUNTRY are settled for that task (T10 · D174): one of a country the task works in becomes the task's own rule, one of another country (or for a
 * task with no countries) is left out. A rule of «all» or of one task key is exactly as it always was.
 */
export async function loadRuleLikes(task?: { key: string; countries?: readonly string[] | null }): Promise<RuleLike[]> {
  const rules = (await listSentenceRules().catch(() => [])).map((r) => ({ id: r.id, key: r.key, kind: r.kind, segs: r.segs, then: r.then, scope: r.scope, enabled: r.enabled }));
  return task ? rulesForTask(rules, task) : rules;
}

export type Outcome = "held" | "skipped" | "stopped" | "continued";

/** Does what a breach says, on a piece of a run. Returns what happened to the run: held back · the piece left out · stopped (given to someone) · goes on. */
export async function applyBreach(breach: Breach, c: { wf: { id: string; key: string; name: string }; node: Pick<WfNode, "id" | "label">; ref: string; why: string; rule?: RuleLike; now: Date }): Promise<Outcome> {
  const note = `${c.why} — ${BREACH_WORDS[breach]}`.slice(0, 200);
  const said = c.rule ? ruleForAgent(c.rule).sentence : null;
  await audit(SITE, "run.rule_breach", { type: "workflow", id: c.wf.key }, { after: { node: c.node.id, breach, rule: c.rule?.key ?? c.rule?.id ?? null } });
  if (breach === "notify") {
    await createNotification({ urgency: "yellow", title: `قاعدة انكسرت بمهمة «${c.wf.name}»`.slice(0, 200), body: note, href: `/tasks/${c.wf.key}`, source: "rules", key: `rule:${c.ref}:${c.node.id}` });
    return "continued";
  }
  if (breach === "skip") {
    await logRun({ job: c.wf.key, ref: c.ref, node: { id: c.node.id, status: "skipped", note } }, SITE, "ui", c.now, { site: true });
    return "skipped";
  }
  if (breach === "hold") {
    await logRun({ job: c.wf.key, ref: c.ref, status: "waiting", node: { id: c.node.id, status: "waiting", note } }, SITE, "ui", c.now, { site: true });
    const run = await db.workflowRun.findFirst({ where: { workflowId: c.wf.id, ref: c.ref }, select: { id: true, bag: true } });
    if (run) await db.workflowRun.update({ where: { id: run.id }, data: { bag: { ...cleanBag(run.bag), hold: { node: c.node.id, ...(said ? { rule: said } : {}) } } as never } });
    return "held";
  }
  // stop · ask · rephrase: somebody has to decide or change it — the piece goes to them, the run waits
  const to = breach === "ask" ? "owner" : "claude";
  await logRun({ job: c.wf.key, ref: c.ref, status: "waiting", node: { id: c.node.id, status: "waiting", note } }, SITE, "ui", c.now, { site: true });
  await createHandoff({ workflow: c.wf.key, kind: "needs_input", node: c.node.id, assignee: to, title: `${c.node.label}: ${c.why}`.slice(0, 160), need: `${said ? `القاعدة: ${said}. ` : ""}${breach === "ask" ? "بدنا تقرر نكمّل أو لأ." : breach === "rephrase" ? "بدّل الصياغة وكمّل." : "ما كمّلنا — راجعها."}`.slice(0, 500), run_ref: c.ref }, SITE, c.now).catch(() => undefined);
  return "stopped";
}

/** The check of a piece against the rules that are on, and what to do. `null` = nothing in the way. */
export function timeCheck(rules: readonly RuleLike[], node: Pick<WfNode, "piece">, task: string, now: Date): RunCheck | null {
  if (!node.piece) return null;
  const r = checkTime(rules, node.piece, now, task);
  return r.ok ? null : r;
}

/** The pieces held back by a time window whose window is open now are let go: the run goes on from them. */
export async function releaseHeldRuns(now = new Date()): Promise<number> {
  const waiting = await db.workflowRun.findMany({ where: { status: "waiting" }, take: 300 });
  const runs = waiting.filter((r) => !!cleanBag(r.bag).hold);
  if (!runs.length) return 0;
  const flows = await db.workflow.findMany({ where: { id: { in: [...new Set(runs.map((r) => r.workflowId))] } } });
  const rules = await loadRuleLikes();
  let n = 0;
  for (const r of runs) {
    const wfRow = flows.find((w) => w.id === r.workflowId);
    if (!wfRow) continue;
    const run = { ...r, workflow: wfRow };
    const hold = cleanBag(run.bag).hold!;
    const g = GraphSchema.safeParse(run.workflow.graph);
    const node = g.success ? g.data.nodes.find((x) => x.id === hold.node) : undefined;
    if (!node || (timeCheck(rulesForTask(rules, { key: run.workflow.key, countries: run.workflow.countries }), node, run.workflow.key, now) !== null)) continue;
    const { hold: _h, ...rest } = cleanBag(run.bag);
    void _h;
    await db.workflowRun.update({ where: { id: run.id }, data: { bag: rest as never } });
    await logRun({ job: run.workflow.key, ref: run.ref, status: "running", node: { id: node.id, status: "running", note: "انفتح الوقت المسموح" } }, SITE, "ui", now, { site: true });
    const { continueRun, realDeps } = await import("./step-exec");
    await continueRun(run.workflow.key, run.ref, SITE, { ...realDeps(), now: () => now });
    n++;
  }
  return n;
}

/** The moments each item was done before (the runs of the last 31 days that are not this one), by the item's own key. */
async function historyOf(workflowKey: string, scope: "all" | "task", ref: string, now: Date): Promise<Map<string, Date[]>> {
  const runs = await db.workflowRun.findMany({ where: { startedAt: { gte: new Date(now.getTime() - 31 * 86_400_000) }, ref: { not: ref } }, include: { workflow: { select: { key: true } } }, take: 400 });
  const h = new Map<string, Date[]>();
  for (const r of runs) {
    if (scope === "task" && r.workflow.key !== workflowKey) continue;
    for (const i of cleanBag(r.bag).items ?? []) h.set(itemKey(i), [...(h.get(itemKey(i)) ?? []), r.startedAt]);
  }
  return h;
}

/**
 * «ممنوع يتكرر»: the items a piece leaves are checked against what was done before inside the period. The repeats go (or the rule's own answer happens); returns the items that stay and the line for the piece. Nothing in the way: the items as they are.
 */
export async function enforceRepeats(wf: { id: string; key: string; name: string }, node: Pick<WfNode, "id" | "label">, ref: string, items: readonly Item[], rules: readonly RuleLike[], now: Date): Promise<{ items: Item[]; note: string | null; outcome: Outcome }> {
  if (!items.length || !rules.some((r) => r.kind === "once" && r.enabled)) return { items: [...items], note: null, outcome: "continued" };
  const scopeTask = rules.some((r) => r.kind === "once" && r.enabled && r.scope === wf.key);
  const history = await historyOf(wf.key, scopeTask ? "task" : "all", ref, now);
  const rep = checkRepeats(items, history, rules, now, wf.key);
  if (!rep) return { items: [...items], note: null, outcome: "continued" };
  const why = `${rep.items.length} عنصر اتكرر خلال المدة`;
  // the default answer to a repeat: the repeats are left out and the run goes on (a held or skipped piece makes no sense here: the piece did its work)
  if (rep.breach === "skip" || rep.breach === "hold") {
    await audit(SITE, "run.rule_breach", { type: "workflow", id: wf.key }, { after: { node: node.id, breach: "skip", rule: rep.rule.key ?? rep.rule.id ?? null, repeats: rep.items.length } });
    return { items: rep.keep, note: `${why} — اتشالت وكمّلنا`, outcome: "continued" };
  }
  const outcome = await applyBreach(rep.breach, { wf, node, ref, why, rule: rep.rule, now });
  return { items: outcome === "continued" ? [...items] : rep.keep, note: `${why} — ${BREACH_WORDS[rep.breach]}`, outcome };
}

/** The check of a message the site is about to send for a piece (a post, a message, a reminder): no customer data, what the rules say it must hold, and the mention alone on the last line. Used by every adapter that sends words. */
export async function guardOutgoing(text: string, node: Pick<WfNode, "piece" | "slots">, task: string): Promise<RunCheck> {
  const wfRow = await db.workflow.findUnique({ where: { key: task }, select: { countries: true } }).catch(() => null);
  const rules = await loadRuleLikes({ key: task, countries: wfRow?.countries ?? [] });
  const mentionKey = node.slots?.mention?.trim();
  let mention: string[] = [];
  if (mentionKey && mentionKey !== "none" && mentionKey !== "بلا") {
    const a = await db.actor.findUnique({ where: { key: mentionKey }, select: { name: true } });
    mention = [`@${mentionKey}`, ...(a ? [`@${a.name}`] : [])];
  }
  return checkMessage(text, rules, node.piece ?? "", task, mention);
}
export type { Bag };
