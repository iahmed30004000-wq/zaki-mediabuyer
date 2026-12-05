/**
 * ONE-TIME (D222): puts each task under its country by its number — the owner's classification (`src/core/task-countries.ts`). Only a task with no country is written; the country is then marked as the owner's, so an agent's `push_jobs`
 * never writes over it. Nothing is deleted and nothing else on the task changes.
 */
import { mergeOwnerEdited } from "@/core/push-jobs";
import { planTaskCountries } from "@/core/task-countries";
import { db } from "@/server/db";

export async function placeTasksByNumber() {
  const rows = await db.workflow.findMany({ where: { number: { not: null } }, select: { key: true, number: true, countries: true, ownerEdited: true } });
  const plan = planTaskCountries(rows);
  for (const s of plan.set) {
    const row = rows.find((r) => r.key === s.key)!;
    await db.workflow.update({ where: { key: s.key }, data: { countries: s.countries, ownerEdited: mergeOwnerEdited(row.ownerEdited ?? [], ["countries"]) } });
  }
  return { set: plan.set.length, had: plan.had, missing: plan.missing, numbers: plan.set.map((s) => s.number) };
}
