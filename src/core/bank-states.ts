/**
 * B5 · where each video of the bank stands, from the real ads (pure). Three moves, on the owner's own numbers:
 *  - جديد → بالإعلان: an ad with the video's name (`PRODUCT_V<n>`, in its country) exists;
 *  - مظلوم → بالإعلان: it is back in an ad that is live (delivering or only waiting);
 *  - بالإعلان → ناجح · مظلوم · فاشل: every ad of it has ended and the LAST one is judged by `judgeRun` (the owner's «bank.table» numbers: wronged under so many hours or dollars, success at or under a cost per real order, the pixel factor) and `settle` (src/core/bank-flow.ts: wronged again after the allowed times = failed for good).
 * A run that cannot be judged with the numbers typed so far leaves the video where it is — never a guess. Success and failure are ends: nothing moves them. Nothing here reads a database or a clock.
 */
import { enoughSales, lifetimeOf } from "./bank-success";
import { settle, type BankStatus, type FlowSettings } from "./bank-flow";
import { judgeRun, type AdRun, type BankSettings } from "./bank-table";

export interface StateItem {
  id: string;
  product: string;
  /** the number of the video: 183 for `V183` · null = the video has none (a final video of the Drive): its ads are the runs joined through its creative (`run.bankId`) */
  number: number | null;
  /** null = the video was read with no country: any country's ads count */
  country: string | null;
  status: BankStatus;
  wrongedTimes: number;
}

export interface Change {
  id: string;
  from: BankStatus;
  to: BankStatus;
  wrongedTimes: number;
  /** why, in words for the screen */
  why: string;
}

/** `V183` → 183 (the number inside the bank's own spelling); null when it is not one */
export function numberOf(videoNumber: string | null | undefined): number | null {
  const m = /^V(\d{1,6})$/.exec(videoNumber ?? "");
  return m ? Number(m[1]) : null;
}

const WHY = {
  started: "بدا إعلانو",
  back: "رجع لإعلان شغّال",
  won: "الإعلان خلص ونجح",
  failed: "الإعلان خلص وفشل",
  wronged: "الإعلان وقف بدري (مظلوم)",
  failedForGood: "انظلم مرة تانية: فاشل نهائياً",
} as const;

/** The moves to make now. `maxTimes(country)` is the number of times a video may be wronged where it is judged (the bank's own setting, per country). */
export function nextStates(items: readonly StateItem[], runs: readonly AdRun[], s: BankSettings, maxTimes: (country: string | null) => number, minSales: (country: string | null) => number | null = () => null): Change[] {
  const by = new Map<string, AdRun[]>();
  // the runs joined to a video that has no number of its own, by the video's id (one pass, never a scan per video)
  const byBank = new Map<string, AdRun[]>();
  for (const r of runs) {
    if (r.bankId) {
      (byBank.get(r.bankId) ?? byBank.set(r.bankId, []).get(r.bankId)!).push(r);
      continue;
    }
    const k = `${r.product}|${r.number}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  }
  const out: Change[] = [];
  for (const it of items) {
    if (it.status === "success" || it.status === "failed") continue;
    // a video with no country is nobody's: another country's ad must not move it
    if (it.country === null) continue;
    const mine = it.number === null ? (byBank.get(it.id) ?? []).filter((r) => r.country === it.country!.toUpperCase()) : (by.get(`${it.product.toUpperCase()}|${it.number}`) ?? []).filter((r) => r.country === it.country!.toUpperCase());
    if (mine.length === 0) continue;
    // «live»: delivering, or only waiting (campaign paused, in review): not over, so not judged yet
    const active = mine.some((r) => r.active || r.ended === false);
    if (it.status === "new") {
      out.push({ id: it.id, from: "new", to: "in_ad", wrongedTimes: it.wrongedTimes, why: WHY.started });
    } else if (it.status === "wronged") {
      if (active) out.push({ id: it.id, from: "wronged", to: "in_ad", wrongedTimes: it.wrongedTimes, why: WHY.back });
    } else if (!active) {
      // in an ad and every ad of it has ended: the last one to end decides
      // an ad that never delivered (no daily numbers) is not a result, and must not hide an older one that finished
      const ran = mine.filter((r) => r.livedHours !== null);
      if (ran.length === 0) continue;
      const last = ran.map((r, i) => ({ r, i })).sort((a, b) => (a.r.at ?? -Infinity) - (b.r.at ?? -Infinity) || a.i - b.i).at(-1)!.r;
      const outcome = judgeRun(last, s);
      if (outcome === null) continue;
      // a cheap run is a success only with enough real orders over the video's whole life; short of that it waits (never called a success, never failed on this alone)
      if (outcome === "won" && !enoughSales(lifetimeOf(ran, s.pixelFactor).orders, minSales(it.country))) continue;
      const done = settle(it, outcome === "won" ? "success" : outcome, { maxWrongedTimes: maxTimes(it.country) });
      const why = done.status === "success" ? WHY.won : done.status === "wronged" ? WHY.wronged : outcome === "wronged" ? WHY.failedForGood : WHY.failed;
      out.push({ id: it.id, from: "in_ad", to: done.status, wrongedTimes: done.wrongedTimes, why });
    }
  }
  return out;
}
