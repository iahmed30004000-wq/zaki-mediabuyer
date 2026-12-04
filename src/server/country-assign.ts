/**
 * «بدها تحديد بلد» (T11 · D179): how many jobs and open tasks wait for a country, and how the owner places them. A job goes through the same road as every other edit of it (`updateWorkflow`: the one-country check, the version, the audit);
 * a person's task is written here. Nothing is split, filled or guessed: only what the owner picks is written, and only on the rows he picked.
 */
import { GENERAL, normalizeChoice, placementOf, singleCountryRefusal } from "@/core/country-scope";
import { isDemo } from "@/core/readiness";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { loadPlaces } from "./places";
import { RunRefused, WorkflowPatch, updateWorkflow } from "./workflows";

/** How many jobs (not put away, not merged) and open person's tasks have no country or more than one. 0 in the demo. */
export async function countUnplaced(): Promise<number> {
  if (isDemo(process.env)) return 0;
  const [jobs, tasks] = await Promise.all([
    db.workflow.findMany({ where: { archivedAt: null, mergedInto: null }, select: { countries: true } }),
    db.task.findMany({ where: { archivedAt: null, status: { not: "done" } }, select: { countries: true }, take: 300 }),
  ]);
  return [...jobs, ...tasks].filter((r) => placementOf(r.countries).kind === "unset").length;
}

export interface AssignItem {
  type: "job" | "task";
  key: string;
}

export interface AssignResult {
  done: number;
  failed: { type: "job" | "task"; key: string; error: string }[];
}

/** Places each item under ONE country (a code the book holds, active) or «عام». A refusal of one item (a store of another country, say) is said for it and the rest still go. Owner only: the caller checks. */
export async function assignCountry(items: readonly AssignItem[], countryIn: string, actor: Actor): Promise<AssignResult> {
  const country = normalizeChoice(countryIn);
  if (!country) throw new RunRefused("اختار بلد أو «عام»");
  const one = singleCountryRefusal([country]);
  if (one) throw new RunRefused(one);
  if (country !== GENERAL) {
    const book = await loadPlaces();
    if (!book.countries.some((c) => c.key === country && c.active)) throw new RunRefused(`ناقص: البلد «${country}» — ضيفه أو فعّله من الإعدادات ← متقدّم ← البلدان والمتاجر`);
  }
  const out: AssignResult = { done: 0, failed: [] };
  for (const it of items) {
    try {
      if (it.type === "job") {
        const card = await updateWorkflow(it.key, WorkflowPatch.parse({ countries: [country] }), actor);
        if (!card) throw new RunRefused("المهمة مش موجودة");
      } else {
        const row = await db.task.findUnique({ where: { id: it.key }, select: { countries: true } });
        if (!row) throw new RunRefused("المهمة مش موجودة");
        await db.task.update({ where: { id: it.key }, data: { countries: [country] } });
        await audit(actor, "task.country", { type: "task", id: it.key }, { before: { countries: row.countries }, after: { countries: [country] } });
      }
      out.done++;
    } catch (e) {
      out.failed.push({ ...it, error: e instanceof RunRefused || e instanceof Error ? e.message : "صار خطأ" });
    }
  }
  return out;
}
