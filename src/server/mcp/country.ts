/**
 * T11 · D183: the country an MCP caller asks about. ADDITIVE: no `country` = exactly what every tool answered before (plus `country_unset`, what is waiting for a country). With one:
 * only what is shown under it (a country shows only its own, «عام» only what is written `all`, the same reading as the screens), and what has no single country is listed apart in `country_unset` — never dropped, never guessed.
 * Nothing here changes what runs: a rule on `all` always applies and a run is always recorded.
 */
import { GENERAL, normalizeChoice, placementOf, splitByCountry, splitByTask, splitRulesByCountry, type Placement } from "@/core/country-scope";
import { jobPlacements } from "../country";

export const COUNTRY_ARG_HINT = "T11: رمز بلد واحد (SY · JO…) أو all = «عام». بدونه: كل شي متل قبل، ومعه بس اللي تحت هالبلد، واللي بلا بلد بيطلع بـ country_unset";

/** What the caller wrote: a country code or `all`; nothing is fine (null); anything else is a clear sentence (never a silent guess). */
export function askedCountry(raw: string | null | undefined): { ok: true; choice: string | null } | { ok: false; text: string } {
  if (raw === undefined || raw === null || !raw.trim()) return { ok: true, choice: null };
  const choice = normalizeChoice(raw);
  return choice ? { ok: true, choice } : { ok: false, text: `country: «${raw.trim()}» مش بلد — اكتب رمز بلد واحد (SY · JO…) أو all للعام` };
}

/** The word a placement is sent as: the country code, `SY+JO` for a task of two countries (D222), `all`, or null when it needs a country. */
export const placementWord = (p: Placement): string | null => (p.kind === "country" ? p.key : p.kind === "countries" ? p.keys.join("+") : p.kind === "general" ? GENERAL : null);

export interface UnsetRow {
  key: string;
  name: string;
  why: "empty" | "many";
  countries: string[];
}

/** Why a row sits in `country_unset`: nothing written, or two countries (never touched, the owner places it). */
export const whyUnset = (p: Placement): "empty" | "many" => (p.kind === "unset" ? p.why : "empty");

/** Rows that are tasks themselves (a job, a task): split by their own `countries`. */
export function splitOwn<T extends { countries?: readonly string[] | null }>(rows: readonly T[], choice: string | null): { shown: T[]; unset: T[] } {
  if (!choice) return { shown: [...rows], unset: rows.filter((r) => placementOf(r.countries).kind === "unset") };
  const s = splitByCountry(rows, (r) => placementOf(r.countries), choice);
  return { shown: s.shown, unset: s.unplaced };
}

/** Rows that take their country from their job (an approval, a handoff). No jobs known (demo) = nothing is filtered. */
export async function splitByJob<T>(rows: readonly T[], jobOf: (r: T) => string | null | undefined, choice: string | null): Promise<{ shown: T[]; unset: T[] }> {
  const places = await jobPlacements();
  if (!places.size) return { shown: [...rows], unset: [] };
  const unsetOf = (r: T) => {
    const k = jobOf(r);
    return !!k && (places.get(k)?.kind ?? "unset") === "unset";
  };
  if (!choice) return { shown: [...rows], unset: rows.filter(unsetOf) };
  const s = splitByTask(rows, jobOf, places, choice);
  return { shown: s.shown, unset: s.unplaced };
}

/** The rules that APPLY to work in this country: every `all` rule, the country's own, and the rules of tasks placed there. A rule of a task with no country is listed in `unset` (it still applies to that task). */
export async function splitSentences<T extends { scope: string }>(rows: readonly T[], choice: string | null): Promise<{ shown: T[]; unset: T[] }> {
  const places = await jobPlacements();
  const s = splitRulesByCountry(rows, places, choice ?? GENERAL);
  if (!choice) return { shown: [...rows], unset: s.unplaced };
  // a `all` rule always applies to work in any country (display never hides one that runs); keep the owner's order
  const keep = new Set<T>([...s.shown, ...rows.filter((r) => r.scope === GENERAL)]);
  const shown = rows.filter((r) => keep.has(r));
  return { shown, unset: s.unplaced };
}
