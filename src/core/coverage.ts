/**
 * WHICH DAYS OF META'S SPEND WERE REALLY PULLED, PER AD ACCOUNT (D202) — pure. A day with no row for an account is two different things: the account spent nothing, or its pull never reached that day (it failed, or it was never asked).
 * The numbers could not tell them apart, so a stretch pulled for one account only read as a small spend and the comparison with it as «+1608%». Each account's successful pulls are kept as ranges of days; a day is COMPLETE when
 * every account that matters has it in a range. A day that is not complete says «ناقص» — never a number that looks small.
 */
import { addDays, eachDay } from "./dates";

export type Range = { from: string; to: string };
export type Coverage = Record<string, Range[]>;

/** Adds `from..to` to an account's ranges, merging what overlaps or touches (the next day counts as touching). Ranges older than `keepFrom` are dropped. */
export function addRange(cov: Coverage, account: string, from: string, to: string, keepFrom?: string): Coverage {
  if (from > to) return cov;
  const merged: Range[] = [];
  let cur: Range = { from, to };
  const all = [...(cov[account] ?? []), cur].sort((a, b) => a.from.localeCompare(b.from));
  cur = { ...all[0]! };
  for (const r of all.slice(1)) {
    if (r.from <= addDays(cur.to, 1)) cur = { from: cur.from, to: r.to > cur.to ? r.to : cur.to };
    else {
      merged.push(cur);
      cur = { ...r };
    }
  }
  merged.push(cur);
  const kept = keepFrom ? merged.filter((r) => r.to >= keepFrom).map((r) => (r.from < keepFrom ? { from: keepFrom, to: r.to } : r)) : merged;
  return { ...cov, [account]: kept };
}

const covers = (ranges: readonly Range[] | undefined, day: string) => !!ranges?.some((r) => r.from <= day && day <= r.to);

/** The days of `from..to` that at least one of `required` accounts has not been pulled for. With no account that matters, nothing is missing. */
export function uncoveredDays(cov: Coverage, required: readonly string[], from: string, to: string): string[] {
  if (!required.length) return [];
  return eachDay(from, to).filter((d) => required.some((a) => !covers(cov[a], d)));
}

/** The runs of days in `from..to` that `have` does not cover, oldest first (D204: what a pull still has to ask Meta for). With nothing behind it: the whole stretch. */
export function gapsOf(have: readonly Range[], from: string, to: string): Range[] {
  const out: Range[] = [];
  for (const d of eachDay(from, to)) {
    if (covers(have, d)) continue;
    const last = out[out.length - 1];
    if (last && addDays(last.to, 1) === d) last.to = d;
    else out.push({ from: d, to: d });
  }
  return out;
}

/** A Setting value that is not a coverage book (nothing saved, or damaged) reads as an empty one. */
export function readCoverage(v: unknown): Coverage {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Coverage = {};
  for (const [k, list] of Object.entries(v as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const ranges = list.filter((r): r is Range => !!r && typeof r === "object" && typeof (r as Range).from === "string" && typeof (r as Range).to === "string");
    if (ranges.length) out[k] = ranges;
  }
  return out;
}

/** «ناقص» in a sentence, with the days (21/11، 22/11). */
export function gapDaysText(days: readonly string[]): string {
  return days.map((d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`).join("، ");
}
