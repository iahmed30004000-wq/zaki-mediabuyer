/**
 * «اقسمها لمهمتين» (T11 · D187), the writing half (the plan and the copies' fields are `src/core/country-split.ts`). The owner presses it on ONE old task that says exactly two countries, and confirms; nothing runs by itself and nothing is split in bulk
 * by the site. A job becomes two jobs through the same roads as every other job (`createWorkflow` as a copy, then `updateWorkflow`), so its steps, the sheet of each step and its rules come with it; the sentence rules written for it are copied to each;
 * the original is PUT AWAY (`archivedAt`, the convention of the jobs: hidden, its runs and history kept, brought back by the owner) — never deleted. A person's task is copied row by row and the original put away the same way.
 * If the second copy fails, the first is put away again and the original is left as it was.
 */
import { countryName } from "@/core/places";
import { JOB_COPY_COLUMNS, placesFor, planSplit, taskCopy, type PlaceLookup, type SplitPart } from "@/core/country-split";
import { isDemo } from "@/core/readiness";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { loadPlaces } from "./places";
import { RunRefused, WorkflowPatch, createWorkflow, updateWorkflow, type WorkflowPatchT } from "./workflows";

export interface SplitItem {
  type: "job" | "task";
  key: string;
}

export interface SplitMade {
  from: SplitItem;
  /** the two new tasks: where each is, its name and its country */
  to: { type: "job" | "task"; key: string; name: string; country: string }[];
  /** goals written for the original's key: they stay with the original (a target cannot be halved by a guess); the owner is told */
  goalsLeft: number;
}

export interface SplitResult {
  done: number;
  made: SplitMade[];
  failed: (SplitItem & { error: string })[];
}

/** Splits each item (a job or a person's task that says exactly two countries) in two, one per country. A refusal of one item is said for it and the rest still go. Owner only: the caller checks. */
export async function splitByCountries(items: readonly SplitItem[], actor: Actor): Promise<SplitResult> {
  if (isDemo(process.env)) return { done: 0, made: [], failed: [] };
  const book = await loadPlaces();
  const lookup: PlaceLookup = {
    storeCountry: (k) => book.stores.find((s) => s.key === k)?.countryKey ?? null,
    pageStore: (id) => book.pages.find((p) => p.metaId === id)?.storeKey ?? null,
  };
  const nameOf = (c: string) => countryName(c, book.countries);
  const out: SplitResult = { done: 0, made: [], failed: [] };
  for (const it of items) {
    try {
      const made = it.type === "job" ? await splitJob(it.key, nameOf, lookup, actor) : await splitTask(it.key, nameOf, actor);
      out.made.push(made);
      out.done++;
    } catch (e) {
      out.failed.push({ ...it, error: e instanceof RunRefused || e instanceof Error ? e.message : "صار خطأ" });
    }
  }
  return out;
}

async function splitJob(key: string, nameOf: (c: string) => string, lookup: PlaceLookup, actor: Actor): Promise<SplitMade> {
  const src = await db.workflow.findUnique({ where: { key } });
  if (!src || src.archivedAt || src.mergedInto) throw new RunRefused("المهمة مش موجودة أو انحطّت بالأرشيف");
  const plan = planSplit({ name: src.name, countries: src.countries, nameOf });
  if (!plan.ok) throw new RunRefused(plan.error);
  const rules = await db.sentenceRule.findMany({ where: { scope: src.key } });
  const newKeys: string[] = [];
  const newRules: string[] = [];
  try {
    for (const part of plan.parts) {
      const card = await createWorkflow({ name: part.name, copy_of: src.key, enabled: src.enabled, ...(src.description ? { description: src.description } : {}) }, actor);
      newKeys.push(card.key);
      const places = placesFor(part.country, { storeKey: src.storeKey, pageKeys: src.pageKeys }, lookup);
      const patch: WorkflowPatchT = {
        schedule: src.schedule,
        scheduleText: src.scheduleText,
        kind: src.kind as WorkflowPatchT["kind"],
        runsAt: src.runsAt ? src.runsAt.toISOString() : null,
        priority: src.priority as WorkflowPatchT["priority"],
        brain: src.brain as WorkflowPatchT["brain"],
        flexible: src.flexible,
        lateMin: src.lateMin,
        fallbackKey: src.fallbackKey as WorkflowPatchT["fallbackKey"],
        resultTopic: src.resultTopic,
        rules: src.rules,
        expectedMin: src.expectedMin,
        week: src.week as WorkflowPatchT["week"],
        countries: [part.country],
        storeKey: places.storeKey,
        pageKeys: places.pageKeys,
      };
      await updateWorkflow(card.key, patch, actor);
      // the columns copied straight from the original (the three result fields too: a split is the owner's own action)
      await db.workflow.update({ where: { key: card.key }, data: { ...Object.fromEntries(JOB_COPY_COLUMNS.map((c) => [c, src[c]])), ownerEdited: src.ownerEdited, source: src.source } });
      for (const r of rules) {
        const row = await db.sentenceRule.create({ data: { kind: r.kind, segs: r.segs as never, then: r.then, scope: card.key, enabled: r.enabled, order: r.order, source: r.source } });
        newRules.push(row.id);
      }
    }
    await updateWorkflow(src.key, { archived: true }, actor);
  } catch (e) {
    // all or nothing: what was made is put away again (never deleted) and the original stays as it was
    for (const k of newKeys) await updateWorkflow(k, { archived: true }, actor).catch(() => undefined);
    if (newRules.length) await db.sentenceRule.deleteMany({ where: { id: { in: newRules } } }).catch(() => undefined);
    throw e;
  }
  const goalsLeft = await db.goal.count({ where: { scope: src.key, archivedAt: null } }).catch(() => 0);
  await audit(actor, "workflow.country_split", { type: "workflow", id: src.id }, { before: { countries: src.countries }, after: { into: newKeys, rules: newRules.length } });
  return { from: { type: "job", key: src.key }, to: plan.parts.map((p: SplitPart, i) => ({ type: "job" as const, key: newKeys[i]!, name: p.name, country: p.country })), goalsLeft };
}

async function splitTask(id: string, nameOf: (c: string) => string, actor: Actor): Promise<SplitMade> {
  const src = await db.task.findUnique({ where: { id } });
  if (!src || src.archivedAt) throw new RunRefused("المهمة مش موجودة أو انحطّت بالأرشيف");
  const plan = planSplit({ name: src.title, countries: src.countries, nameOf });
  if (!plan.ok) throw new RunRefused(plan.error);
  const made: string[] = [];
  try {
    for (const part of plan.parts) {
      const row = await db.task.create({ data: taskCopy(src, part) });
      made.push(row.id);
    }
    await db.task.update({ where: { id }, data: { archivedAt: new Date() } });
  } catch (e) {
    if (made.length) await db.task.updateMany({ where: { id: { in: made } }, data: { archivedAt: new Date() } }).catch(() => undefined);
    throw e;
  }
  await audit(actor, "task.country_split", { type: "task", id }, { before: { countries: src.countries }, after: { into: made } });
  return { from: { type: "task", key: id }, to: plan.parts.map((p: SplitPart, i) => ({ type: "task" as const, key: made[i]!, name: p.name, country: p.country })), goalsLeft: 0 };
}
