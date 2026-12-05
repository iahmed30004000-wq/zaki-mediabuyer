/**
 * THE ONE-TIME REBUILD OF THE LAST 62 DAYS, IN ORDER (D202). It used to be three worker tasks (link the campaigns · pull Meta · work the truth out again), each with its own once-only slot — and a deploy that restarts the worker
 * made the third start while the second was still running in the old container, so the truth was worked out BEFORE the pull ended. Now it is ONE task: link → pull (each account, in weeks) → work out the 62 days → and only then
 * say whether it finished. An account that could not be pulled makes the task FAIL (it is tried again, and the failure is on `/api/health`), after the truth of what did come in is worked out — never «ok» over a missing account.
 */
import { metaToken, relinkProducts, syncMeta } from "./meta-sync";
import { JobFailure } from "./runner";
import { rebuildLastDays } from "./truth";
import { addDays } from "@/core/dates";

export const HISTORY_DAYS = 62;

export async function rebuildHistory(now: Date, opts: { fetch?: typeof fetch; pause?: (ms: number) => Promise<void> } = {}) {
  if (!(await metaToken())) return { skipped: "no Meta token yet" };
  const today = now.toISOString().slice(0, 10);
  const relinked = await relinkProducts().catch(() => null);
  // the pull works out nothing itself here (the truth is worked out once, after ALL of it). `resume`: the days an account was already pulled for are not asked again — a new attempt goes on from where the last one stopped
  let pulled: Awaited<ReturnType<typeof syncMeta>>;
  try {
    pulled = await syncMeta({ since: addDays(today, -HISTORY_DAYS), until: addDays(today, -1), fetch: opts.fetch, pause: opts.pause, resume: true, truth: async () => ({ truthRows: 0 }) });
  } catch (e) {
    // whatever came in is worked out too; the error stays on the run
    await rebuildLastDays(now).catch(() => undefined);
    throw e;
  }
  if ("skipped" in pulled) return pulled;
  // D204: the truth of the days that DID come in is worked out whether or not an account failed
  const truth = await rebuildLastDays(now);
  const failed = pulled.failed ?? [];
  const spend = pulled.reconcile?.map((r) => ({ account: r.account, adRows: r.adRows, meta: r.meta, residual: r.residual, currency: r.currency, ...(r.error ? { error: r.error } : {}) }));
  const unverified = (spend ?? []).filter((r) => r.error);
  if (failed.length || unverified.length) {
    const parts = [
      ...failed.map((f) => `${f.account} — ${f.error}`),
      ...unverified.map((r) => `${r.account} — مجموع ميتا ما انقرا: ${r.error}`),
    ];
    throw new JobFailure(`حسابات ما انسحبت كاملة أو ما انطابقت (${parts.length}): ${parts.join(" | ")}`.slice(0, 1900), { rows: pulled.rows, failed: failed.map((f) => ({ account: f.account, error: f.error })), spend, truth });
  }
  return { relinked: relinked?.linked ?? null, rows: pulled.rows, accounts: pulled.reconcile?.length ?? 0, spend, truth };
}
