/**
 * THE GOALS, the server side (docs/lego/SPEC.md · L8): list with how far each one is, make, change, switch, delete — the owner's. The numbers are the site's own (`loadNumbers`) or a counter the agents push (`CounterDay`);
 * the arithmetic is `src/core/goals.ts`. A goal counted in money is seen only with `money.view`. An hourly pass (`evaluateGoals`) says so when a goal is behind — once per goal per day.
 */
import { z } from "zod";
import { GENERAL, GOAL_SCOPE_RE, GOAL_SCOPE_SENTENCE, counterClash, placementOf, placementOfGoal, splitByCountry, type Placement } from "@/core/country-scope";
import { isMarket } from "@/core/markets";
import { scopeCountry } from "@/core/sentence-rules";
import { ammanKey } from "@/core/dates";
import { GOAL_IF_BEHIND, GOAL_PERIODS, isCountable, refusalForData } from "@/core/lego-push";
import { isMoneyGoal, isSiteNumber, planFor, readGoal, validateGoal, periodBounds, PERIOD_THIS, type GoalReading, type PlanStep } from "@/core/goals";
import { type NumbersSet } from "@/core/numbers";
import { can } from "@/core/roles";
import { loadNumbers } from "@/lib/numbers-view";
import { audit, type Actor } from "./audit";
import { currentCaller } from "./auth";
import { db } from "./db";
import { createNotification } from "./notify";
import { fireEvent } from "./triggers";
import { requestRun } from "./handoffs";
import { createJobFromDraft } from "./jobs-create";
import { ammanInstant } from "@/core/dates";
import { emptyDraft, pieceStep, type JobDraft } from "@/core/job-draft";
import { shapePlan } from "@/core/goal-plan";

export class GoalRefused extends Error {}

/** Where the keys a goal can be scoped to belong (T11 · D181): the tasks' countries and the products' markets, keyed in lower case, and where every goal stands (for the counter check). */
export async function goalContext(): Promise<{ tasks: Map<string, Placement>; productMarkets: Map<string, string | null>; goals: { key: string; counts: string; placement: Placement }[] }> {
  const [tasks, products, goals] = await Promise.all([
    db.workflow.findMany({ select: { key: true, countries: true } }),
    db.productEconomics.findMany({ select: { productCode: true, market: true } }),
    db.goal.findMany({ where: { archivedAt: null }, select: { key: true, counts: true, scope: true } }),
  ]);
  const ctx = { tasks: new Map(tasks.map((t) => [t.key.toLowerCase(), placementOf(t.countries)])), productMarkets: new Map(products.map((p) => [p.productCode.toLowerCase(), p.market ?? null])) };
  return { ...ctx, goals: goals.map((g) => ({ key: g.key, counts: g.counts, placement: placementOfGoal(g.scope, ctx) })) };
}

/** The sentence that refuses a goal whose counter another goal of a different country (or «عام») already counts; null when it is fine. */
export async function counterClashFor(want: { counts: string; scope: string }, selfKey?: string): Promise<string | null> {
  if (isSiteNumber(want.counts)) return null;
  const ctx = await goalContext();
  return counterClash(placementOfGoal(want.scope, ctx), ctx.goals, want.counts, selfKey);
}

export const GoalBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    counts: z.string().trim().min(2).max(40),
    unit: z.string().trim().max(20).nullable().optional(),
    target: z.number().positive().max(1e12),
    period: z.enum(GOAL_PERIODS),
    scope: z.string().trim().regex(GOAL_SCOPE_RE, GOAL_SCOPE_SENTENCE).optional(),
    ifBehind: z.enum(GOAL_IF_BEHIND).optional(),
    ifBehindTask: z.string().trim().regex(/^[a-z0-9-]{2,60}$/).nullable().optional(),
    enabled: z.boolean().optional(),
  })
  .strict();
export type GoalBodyT = z.infer<typeof GoalBody>;
export const GoalPatch = GoalBody.partial().strict();

export interface GoalView {
  id: string;
  key: string;
  name: string;
  counts: string;
  unit: string | null;
  target: number;
  period: string;
  scope: string;
  ifBehind: string;
  ifBehindTask: string | null;
  enabled: boolean;
  order: number;
  reading: GoalReading;
  /** where the number comes from, for «ليش؟» */
  source: "site" | "counter";
  /** the plan «كيف نوصل؟», made by code: only for a goal that is behind */
  plan: { title: string; why: string; steps: PlanStep[] } | null;
}

type Row = { id: string; key: string; name: string; counts: string; unit: string | null; target: unknown; period: string; scope: string; ifBehind: string; ifBehindTask: string | null; enabled: boolean; order: number };

const slug = (name: string) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return base.length >= 2 ? base : "goal";
};

async function freeKey(name: string): Promise<string> {
  const base = slug(name);
  for (let i = 0; i < 50; i++) {
    const k = i === 0 ? base : `${base}-${i + 1}`;
    if (!(await db.goal.findUnique({ where: { key: k } }))) return k;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** What each goal has reached in its period: from the site's numbers (one read per distinct period) or from the counter's days. `now` is read as Amman. */
export async function reachedFor(rows: readonly Pick<Row, "counts" | "period" | "scope">[], now: Date): Promise<(number | null)[]> {
  const today = ammanKey(now);
  const sets = new Map<string, Promise<{ totals: NumbersSet; byProduct: Map<string, NumbersSet> } | null>>();
  const load = (period: string) => {
    const b = periodBounds(period as never, today);
    const to = b.to < today ? b.to : today;
    if (!sets.has(period))
      sets.set(
        period,
        loadNumbers({ d: "custom", from: b.from, to }, now)
          .then((n) => (n.demo ? null : { totals: n.totals.current, byProduct: new Map(n.products.map((p) => [p.code, p.current] as const)) }))
          .catch(() => null),
      );
    return sets.get(period)!;
  };
  const byMarket = new Map<string, Promise<{ totals: NumbersSet } | null>>();
  const loadMarket = (period: string, market: string) => {
    const k = `${period}|${market}`;
    if (!byMarket.has(k)) {
      const b = periodBounds(period as never, today);
      const to = b.to < today ? b.to : today;
      byMarket.set(k, loadNumbers({ d: "custom", from: b.from, to, market }, now).then((n) => (n.demo ? null : { totals: n.totals.current })).catch(() => null));
    }
    return byMarket.get(k)!;
  };
  const out: (number | null)[] = [];
  for (const g of rows) {
    const b = periodBounds(g.period as never, today);
    const to = b.to < today ? b.to : today;
    if (isSiteNumber(g.counts)) {
      const s = await load(g.period);
      const c = scopeCountry(g.scope);
      // T11 · D181: a country's goal reads that market's numbers (a country the numbers have no market for is «—», never every market)
      const set = c ? (isMarket(c) ? ((await loadMarket(g.period, c))?.totals ?? null) : null) : !s ? null : g.scope === "all" ? s.totals : (s.byProduct.get(g.scope) ?? null);
      const v = set ? set[g.counts as keyof NumbersSet] : null;
      out.push(typeof v === "number" && Number.isFinite(v) ? v : null);
    } else {
      const days = await db.counterDay.findMany({ where: { key: g.counts, day: { gte: new Date(`${b.from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } } });
      out.push(days.length ? days.reduce((s, d) => s + Number(d.value), 0) : null);
    }
  }
  return out;
}

/** The goals that are on, with how far each is. Without `money.view` the goals counted in money are left out (not shown as zero). */
export async function listGoals(opts: { now?: Date; includeOff?: boolean; money?: boolean; /** T11 · D181: only the goals that belong under this country («عام» = scope `all`; a product's goal takes its market) */ country?: string | null; /** only the goals that are not placed (a product with no market, an unknown key) */ unplaced?: boolean } = {}): Promise<GoalView[]> {
  const now = opts.now ?? new Date();
  const money = opts.money ?? (await viewerMayMoney());
  const rows = (await db.goal.findMany({ where: { archivedAt: null, ...(opts.includeOff ? {} : { enabled: true }) }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] })) as unknown as Row[];
  const ctx = opts.country || opts.unplaced ? await goalContext() : null;
  const placed = ctx ? splitByCountry(rows, (r) => placementOfGoal(r.scope, ctx), opts.country ?? "") : null;
  const seen = (placed ? (opts.unplaced ? placed.unplaced : placed.shown) : rows).filter((r) => money || !isMoneyGoal(r.counts));
  const reached = await reachedFor(seen, now);
  return seen.map((r, i) => {
    const target = Number(r.target);
    const reading = readGoal({ counts: r.counts, target, period: r.period as never }, reached[i] ?? null, now);
    return {
      id: r.id,
      key: r.key,
      name: r.name,
      counts: r.counts,
      unit: r.unit,
      target,
      period: r.period,
      scope: r.scope,
      ifBehind: r.ifBehind,
      ifBehindTask: r.ifBehindTask,
      enabled: r.enabled,
      order: r.order,
      reading,
      source: isSiteNumber(r.counts) ? "site" : "counter",
      plan: reading.state === "behind" ? planFor({ name: r.name, counts: r.counts, period: r.period }, reading) : null,
    };
  });
}

async function viewerMayMoney(): Promise<boolean> {
  try {
    const c = await currentCaller();
    return !!c && can(c.role, "money.view");
  } catch {
    return true; // outside a request (the worker): the real numbers
  }
}

async function checkBody(b: { name: string; counts: string; target: number; period: string; ifBehind: string; ifBehindTask?: string | null }): Promise<void> {
  const priv = refusalForData([b.name, b.counts]);
  if (priv) throw new GoalRefused(priv);
  const bad = validateGoal(b);
  if (bad) throw new GoalRefused(bad);
  if (!isCountable(b.counts)) throw new GoalRefused("اختار رقم من أرقام الموقع، أو عدّاد");
  if (!isSiteNumber(b.counts) && !(await db.counterDay.findFirst({ where: { key: b.counts } }))) throw new GoalRefused("هالعدّاد ما وصله ولا رقم لهلق — خلّي الوكيل يبعتله أول");
  if (b.ifBehind === "task") {
    const t = b.ifBehindTask ? await db.workflow.findUnique({ where: { key: b.ifBehindTask } }) : null;
    if (!t || t.archivedAt) throw new GoalRefused("المهمة اللي اخترتها مش موجودة");
  }
}

export async function createGoal(input: GoalBodyT, actor: Actor): Promise<{ key: string }> {
  const ifBehind = input.ifBehind ?? "notify";
  await checkBody({ ...input, ifBehind });
  const clash = await counterClashFor({ counts: input.counts, scope: input.scope ?? "all" });
  if (clash) throw new GoalRefused(clash);
  const last = await db.goal.findFirst({ orderBy: { order: "desc" } });
  const key = await freeKey(input.name);
  await db.goal.create({
    data: { key, name: input.name, counts: input.counts, unit: input.unit ?? null, target: input.target, period: input.period, scope: input.scope ?? "all", ifBehind, ifBehindTask: ifBehind === "task" ? (input.ifBehindTask ?? null) : null, enabled: input.enabled ?? true, order: (last?.order ?? -1) + 1, source: "ui" },
  });
  await audit(actor, "goal.create", { type: "goal", id: key }, { after: { counts: input.counts, period: input.period, target: input.target } });
  return { key };
}

export async function updateGoal(key: string, patch: z.infer<typeof GoalPatch>, actor: Actor): Promise<boolean> {
  const before = await db.goal.findUnique({ where: { key } });
  if (!before || before.archivedAt) return false;
  const want = {
    name: patch.name ?? before.name,
    counts: patch.counts ?? before.counts,
    unit: patch.unit === undefined ? before.unit : patch.unit,
    target: patch.target ?? Number(before.target),
    period: patch.period ?? before.period,
    scope: patch.scope ?? before.scope,
    ifBehind: patch.ifBehind ?? before.ifBehind,
    ifBehindTask: patch.ifBehindTask === undefined ? before.ifBehindTask : patch.ifBehindTask,
    enabled: patch.enabled ?? before.enabled,
  };
  await checkBody(want);
  const clash = await counterClashFor({ counts: want.counts, scope: want.scope }, key);
  if (clash) throw new GoalRefused(clash);
  await db.goal.update({ where: { key }, data: { ...want, ifBehindTask: want.ifBehind === "task" ? want.ifBehindTask : null } });
  await audit(actor, "goal.update", { type: "goal", id: key }, { before: { target: Number(before.target), enabled: before.enabled }, after: { target: want.target, enabled: want.enabled } });
  return true;
}

/** A goal is archived, never wiped: what it counted stays. */
export async function deleteGoal(key: string, actor: Actor): Promise<boolean> {
  const there = await db.goal.findUnique({ where: { key } });
  if (!there || there.archivedAt) return false;
  await db.goal.update({ where: { key }, data: { archivedAt: new Date(), enabled: false } });
  await audit(actor, "goal.delete", { type: "goal", id: key }, { before: { name: there.name } });
  return true;
}

// ───────────────────────────── when a goal is behind ─────────────────────────────

export type EvaluateReport = { checked: number; behind: number; acted: number };

/**
 * The hourly pass: for each goal that is on and behind, once a day, do what it says — a notice to the owner («نبّهني» and «اقترح خطة»: the plan itself is made on the screen, the notice points at it) or ask for the task to run («شغّل مهمة»).
 * Safe to run twice: the notice has a key per goal per day, and a run is asked once per day by its own reference.
 */
export async function evaluateGoals(now = new Date()): Promise<EvaluateReport> {
  const day = ammanKey(now);
  const goals = await listGoals({ now, money: true });
  let behind = 0;
  let acted = 0;
  for (const g of goals) {
    if (g.reading.state !== "behind") continue;
    behind++;
    // LEGO · L14: «لما هدف يتأخر» — a job that waits for it starts, once per goal per day (its reference carries the day)
    await fireEvent({ kind: "goal_behind", id: `${g.key}:${day}`, detail: g.key }, now).catch(() => undefined);
    const line = g.reading.neededPerDay !== null ? `لازم ${g.reading.neededPerDay}${g.unit ? ` ${g.unit}` : ""} باليوم` : "خلص الوقت تقريباً";
    const title = `متأخرين عن هدف «${g.name}» ${PERIOD_THIS[g.period as keyof typeof PERIOD_THIS] ?? ""}`.trim();
    if (g.ifBehind === "task" && g.ifBehindTask) {
      // the notice is the once-a-day guard: the task is asked for only by whoever made it first today
      const told = await createNotification({ urgency: "yellow", title, body: `${line}. شغّلنا مهمة «${g.ifBehindTask}» عشان نلحق.`, href: "/numbers", source: "goals", key: `goal:${g.key}:${day}` });
      if (!told.created) continue;
      try {
        await requestRun(g.ifBehindTask, { type: "system", id: "goals" }, now);
      } catch {
        // the task is off or gone: the notice says so on the next pass of the day after, the owner still has the line above
      }
      acted++;
      continue;
    }
    const n = await createNotification({ urgency: "yellow", title, body: g.ifBehind === "plan" ? `${line}. في خطة جاهزة بانتظار موافقتك.` : line, href: g.ifBehind === "plan" ? "/numbers#goals" : "/numbers", source: "goals", key: `goal:${g.key}:${day}` });
    if (n.created) acted++;
  }
  return { checked: goals.length, behind, acted };
}

// ───────────────────────────── «كيف نوصل؟» ─────────────────────────────

/** How many goals are not placed under any country (T11 · D181): the strip's number. No numbers are read. */
export async function countUnplacedGoals(): Promise<number> {
  const ctx = await goalContext();
  return ctx.goals.filter((g) => g.placement.kind === "unset").length;
}

/** Counter keys that have a number (what a goal may count besides the site's own numbers). */
export async function counterKeys(opts: { /** T11 · D181: only the counters that fit this country: one that another country's (or «عام») goal already counts is left out, so the countries never mix */ country?: string | null } = {}): Promise<string[]> {
  const rows = await db.counterDay.findMany({ distinct: ["key"], select: { key: true }, orderBy: { key: "asc" }, take: 100 });
  const keys = rows.map((r) => r.key);
  if (!opts.country) return keys;
  const ctx = await goalContext();
  const mine: Placement = opts.country === GENERAL ? { kind: "general" } : { kind: "country", key: opts.country };
  return keys.filter((k) => counterClash(mine, ctx.goals, k) === null);
}

/**
 * The owner said yes to the plan: it becomes a task (made of pieces, checked like any task) that watches the goal until its period ends — and nothing runs before this. The plan is made again here from the numbers as they are now:
 * what the screen showed is never trusted. Returns the task's page.
 */
export async function acceptPlan(key: string, actor: Actor, now = new Date(), proposed?: JobDraft | null): Promise<{ href: string }> {
  const g = (await listGoals({ now, includeOff: true, money: true })).find((x) => x.key === key);
  if (!g) throw new GoalRefused("الهدف مش موجود");
  const plan = g.plan ?? planFor({ name: g.name, counts: g.counts, period: g.period }, g.reading);
  const until = ammanInstant(g.reading.bounds.to, "23:59");
  if (!until || until.getTime() <= now.getTime() + 30 * 60_000) throw new GoalRefused("خلصت المدّة تقريباً — ما في وقت لخطة");
  // the plan the owner saw (the assistant's, checked again here: its pieces, an approval before anything that changes or sends, the site's own time) — else the template
  const facts = { name: g.name, counts: g.counts, unit: g.unit, target: g.target, period: g.period };
  const shaped = proposed ? shapePlan(proposed, facts, { until: g.reading.bounds.to, assignee: proposed.assigneeKey }, until.toISOString()) : null;
  if (proposed && !shaped) throw new GoalRefused("الخطة اللي ظهرت مش سليمة — اطلبها كمان مرة");
  const draft =
    shaped ??
    emptyDraft({
      name: plan.title.slice(0, 60),
      domain: "ads",
      assigneeKey: "site",
      when: { kind: "window", everyHours: 6, until: until.toISOString() },
      steps: plan.steps.map((s) => pieceStep(s.piece, { slots: s.slots })),
    });
  const made = await createJobFromDraft(draft, actor, now);
  if (made.kind !== "job") throw new GoalRefused("ما انعملت المهمة");
  await audit(actor, "goal.plan_accept", { type: "goal", id: key }, { after: { task: made.key } });
  return { href: made.href };
}
