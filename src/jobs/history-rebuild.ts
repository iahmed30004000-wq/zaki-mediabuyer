/**
 * THE ONE-TIME REBUILD OF THE LAST 62 DAYS, IN ORDER (D202). It used to be three worker tasks (link the campaigns · pull Meta · work the truth out again), each with its own once-only slot — and a deploy that restarts the worker
 * made the third start while the second was still running in the old container, so the truth was worked out BEFORE the pull ended. Now it is ONE task: link → pull (each account, in weeks) → work out the 62 days → and only then
 * say whether it finished. An account that could not be pulled makes the task FAIL (it is tried again, and the failure is on `/api/health`), after the truth of what did come in is worked out — never «ok» over a missing account.
 */
import { metaToken, relinkProducts, syncMeta } from "./meta-sync";
import { rebuildLastDays } from "./truth";
import { addDays } from "@/core/dates";

export const HISTORY_DAYS = 62;

export async function rebuildHistory(now: Date, opts: { fetch?: typeof fetch; pause?: (ms: number) => Promise<void> } = {}) {
  if (!(await metaToken())) return { skipped: "no Meta token yet" };
  const today = now.toISOString().slice(0, 10);
  const relinked = await relinkProducts().catch(() => null);
  // the pull works out nothing itself here (the truth is worked out once, after ALL of it)
  const pulled = await syncMeta({ since: addDays(today, -HISTORY_DAYS), until: addDays(today, -1), fetch: opts.fetch, pause: opts.pause, truth: async () => ({ truthRows: 0 }) });
  if ("skipped" in pulled) return pulled;
  const truth = await rebuildLastDays(now);
  const failed = pulled.failed ?? [];
  if (failed.length) throw new Error(`حسابات ما انسحبت كاملة (${failed.length}): ${failed.map((f) => `${f.account} — ${f.error}`).join(" | ")}`.slice(0, 1500));
  return { relinked: relinked?.linked ?? null, rows: pulled.rows, accounts: pulled.reconcile?.length ?? 0, spend: pulled.reconcile?.map((r) => ({ account: r.account, adRows: r.adRows, meta: r.meta, residual: r.residual, currency: r.currency, ...(r.error ? { error: r.error } : {}) })), truth };
}
