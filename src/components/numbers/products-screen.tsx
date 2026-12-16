import { FxNotice } from "@/components/numbers/fx-notice";
import { selectedMarket } from "@/server/country";
import { NumbersView } from "@/components/numbers/numbers-view";
import { isMarket, withMarket } from "@/core/markets";
import { PeriodSwitcher } from "@/components/numbers/period-switcher";
import { RangeLine } from "@/components/numbers/summary";
import { dayWindow, periodQuery } from "@/core/compare";
import { addDays, ammanKey, previousRange } from "@/core/dates";
import { freshness } from "@/core/freshness";
import { isDemo } from "@/core/readiness";
import { can } from "@/core/roles";
import { loadWindowNumbers } from "@/lib/compare-view";
import { loadSourceFacts } from "@/lib/source-facts";
import { currentCaller } from "@/server/auth";

/**
 * «الأرقام ← المنتجات» (v6 · P6): every number of the window, per product and in total, each with the window before it and the difference in words — the same screen the old «المنتجات» address shows until P8
 * moves it. The window always ends yesterday (a day that is not finished takes no part in a comparison); the choice lives in the address.
 */
export async function ProductsScreen({ search }: { search: { p?: string; from?: string; to?: string; market?: string; country?: string } }) {
  const now = new Date();
  const w = dayWindow(search, now);
  const market = await selectedMarket(search);
  const [data, me] = await Promise.all([loadWindowNumbers(w, market, now), currentCaller()]);
  const read = await loadSourceFacts({ now, products: data.products });
  const facts = { ...read, ...(data.missingRates.length ? { fxMissing: data.missingRates } : {}), ...(data.spendGapDays?.length ? { spendGap: data.spendGapDays } : {}), ...(data.prevSpendGapDays?.length ? { prevSpendGap: data.prevSpendGapDays } : {}) };
  // «ألصق أرقام» is the owner's, on real data: it starts from yesterday (the closed day)
  const pasteDay = me && !me.demo && !isDemo(process.env) && can(me.role, "owner_only") ? addDays(ammanKey(now), -1) : undefined;
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <PeriodSwitcher period={w.period} from={w.from} to={w.to} yesterday={addDays(ammanKey(now), -1)} />
        <RangeLine line={freshness(facts).line} range={w} prev={w.period === "0" ? null : previousRange(w)} />
      </div>
      <FxNotice codes={data.missingRates} unplaced={data.unplacedPushed} noProduct={data.noProduct ?? []} spendGap={data.spendGapDays ?? []} canHide={!!me && !me.demo && can(me.role, "owner_only")} />
      <NumbersView data={data} facts={facts} compared={w.period !== "0"} query={`d=custom&from=${w.from}&to=${w.to}${market ? `&market=${market}` : ""}`} linkQuery={withMarket(periodQuery(w), market)} {...(pasteDay ? { pasteDay } : {})} />
    </div>
  );
}
