/**
 * THE COUNTRY OF EACH TASK, BY ITS NUMBER ON THE SITE (D222) — pure. The owner's classification of 6/12: a task works in Syria (`SY`), in Jordan, in both (`SY+JO`, one task that runs for the two countries) or for everybody (`all` = «عام»).
 * The worker applies it once (`tasks.countries`, `src/jobs/task-countries.ts`): only to a task that has NO country written yet — what anybody wrote since is never written over.
 */
import { GENERAL } from "./country-scope";

const ALL = [27, 36, 50, 76, 40, 53, 55, 56, 59, 77, 74, 63, 65, 45, 72, 52, 43, 44, 51, 54, 49, 75, 73, 83];
const SY = [38, 41, 42, 46, 47, 57, 62, 64, 66, 68, 70, 78, 79, 58, 69, 60, 67, 71];
const BOTH = [37, 61, 48, 82];

/** task number → its countries (what `Workflow.countries` holds) */
export const TASK_COUNTRIES: ReadonlyMap<number, readonly string[]> = new Map<number, readonly string[]>([
  ...ALL.map((n) => [n, [GENERAL]] as const),
  ...SY.map((n) => [n, ["SY"]] as const),
  ...BOTH.map((n) => [n, ["JO", "SY"]] as const),
]);

export interface CountryRow {
  key: string;
  number: number | null;
  countries: readonly string[] | null;
  ownerEdited: readonly string[] | null;
}

export interface CountryPlan {
  /** tasks that get their country now */
  set: { key: string; number: number; countries: string[] }[];
  /** tasks that already say a country: left as they are */
  had: number;
  /** numbers of the classification that no task on the site has (said, never invented) */
  missing: number[];
}

/** Which tasks get which country: only the ones with an empty `countries`, found by their number. */
export function planTaskCountries(rows: readonly CountryRow[]): CountryPlan {
  const byNumber = new Map<number, CountryRow>();
  for (const r of rows) if (r.number !== null) byNumber.set(r.number, r);
  const plan: CountryPlan = { set: [], had: 0, missing: [] };
  for (const [number, countries] of TASK_COUNTRIES) {
    const row = byNumber.get(number);
    if (!row) plan.missing.push(number);
    else if ((row.countries ?? []).length) plan.had++;
    else plan.set.push({ key: row.key, number, countries: [...countries] });
  }
  plan.set.sort((a, b) => a.number - b.number);
  plan.missing.sort((a, b) => a - b);
  return plan;
}
