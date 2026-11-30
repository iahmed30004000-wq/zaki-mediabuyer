/**
 * «كيف نوصل؟» (LEGO · L16), the server side: the assistant is asked for a plan built from pieces — with the goal, its pace, the connected systems and the desks — and what it proposes is shown as a decision card. Nothing is made here.
 * When the assistant is not connected (or gives nothing sound) the fixed template is the plan, and the card says so. The owner's «اعملها مهمة» is `acceptPlan` (src/server/goals.ts): the same checks as every task.
 */
import { ammanInstant } from "@/core/dates";
import { goalWords, planLines, planQuestion, planWhy, shapePlan, type PlanContext } from "@/core/goal-plan";
import { PERIOD_THIS, planFor } from "@/core/goals";
import { emptyDraft, pieceStep, type JobDraft } from "@/core/job-draft";
import type { Caller } from "./auth";
import { assistantConfigured, externalModelsOff } from "./assistant/config";
import { draftJobFromSentence } from "./assistant/draft-job";
import { db } from "./db";
import { GoalRefused, listGoals } from "./goals";

export interface Proposal {
  source: "assistant" | "template";
  title: string;
  why: string;
  /** the plan's pieces, one sentence each */
  lines: string;
  draft: JobDraft;
  /** a line for the owner when the template is what he sees */
  note: string | null;
}

/** The one who carries the plan out: the first active agent on the desks that thinks (Claude when the directory has nobody else). */
async function assigneeAndContext(): Promise<Omit<PlanContext, "until">> {
  const [actors, systems] = await Promise.all([db.actor.findMany({ where: { active: true, kind: "agent" }, select: { key: true, name: true, thinks: true, deskOrder: true } }), db.systemRow.findMany({ where: { active: true }, select: { name: true, capabilities: true }, orderBy: { order: "asc" } })]);
  const agents = actors.filter((a) => a.key !== "site").sort((a, b) => (a.deskOrder ?? 1e9) - (b.deskOrder ?? 1e9) || a.key.localeCompare(b.key));
  const doer = agents.find((a) => a.thinks) ?? agents[0];
  return { assignee: doer?.key ?? "claude", systems: systems.map((s) => ({ name: s.name, capabilities: s.capabilities })), desks: agents.map((a) => ({ name: a.name, thinks: a.thinks })) };
}

export async function proposePlan(key: string, caller: Caller, now = new Date(), hooks: { ask?: typeof draftJobFromSentence } = {}): Promise<Proposal> {
  const g = (await listGoals({ now, includeOff: true, money: true })).find((x) => x.key === key);
  if (!g) throw new GoalRefused("الهدف مش موجود");
  const until = ammanInstant(g.reading.bounds.to, "23:59");
  if (!until || until.getTime() <= now.getTime() + 30 * 60_000) throw new GoalRefused("خلصت المدّة تقريباً — ما في وقت لخطة");
  const facts = { name: g.name, counts: g.counts, unit: g.unit, target: g.target, period: g.period };
  const base = await assigneeAndContext();
  const ctx: PlanContext = { ...base, until: g.reading.bounds.to };

  let note: string | null = null;
  if (externalModelsOff()) note = "المساعد مقفول بوضع الخصوصية — هاي خطة جاهزة.";
  else if (!(await assistantConfigured())) note = "المساعد مش موصول — هاي خطة جاهزة. اربط مفتاح Claude من الإعدادات لتاخد خطة على مقاس أنظمتك ومكاتبك.";
  else {
    try {
      const r = await (hooks.ask ?? draftJobFromSentence)(planQuestion(facts, g.reading, ctx), caller, { now });
      const shaped = shapePlan(r.draft, facts, ctx, until.toISOString());
      if (shaped) return { source: "assistant", title: shaped.name, why: planWhy(facts, g.reading), lines: planLines(shaped.steps), draft: shaped, note: null };
      note = "المساعد ما رجّع خطة سليمة — هاي خطة جاهزة.";
    } catch {
      note = "ما قدرنا نوصل للمساعد هلق — هاي خطة جاهزة.";
    }
  }
  const t = planFor({ name: g.name, counts: g.counts, period: g.period }, g.reading);
  const draft = emptyDraft({ name: t.title.slice(0, 60), domain: "ads", assigneeKey: "site", when: { kind: "window", everyHours: 6, until: until.toISOString() }, steps: t.steps.map((s) => pieceStep(s.piece, { slots: s.slots })) });
  return { source: "template", title: t.title, why: t.why || `خطة للوصول لهدف «${goalWords(g.counts)}» ${PERIOD_THIS[g.period as keyof typeof PERIOD_THIS] ?? ""}`, lines: planLines(draft.steps), draft, note };
}
