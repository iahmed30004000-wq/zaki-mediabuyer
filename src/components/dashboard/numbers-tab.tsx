import { FunnelView, PeriodSwitcher, ProductsCompareTable, RangeLine, ReadinessBlock, SummaryChart, TileView, TodaySoFar } from "@/components/numbers/summary";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/home-sections";
import { CouriersSection } from "@/components/ops/couriers-section";
import { FunnelSection, LeakSection, ShippingPage } from "@/components/ops/ops-sections";
import Link from "next/link";
import { FxNotice } from "@/components/numbers/fx-notice";
import { selectedMarket } from "@/server/country";
import { OrderCountCard } from "@/components/numbers/order-count-card";
import { loadOrderBreakdown } from "@/server/order-breakdown";
import { ButtonLink } from "@/components/ui/button-link";
import { SectionTitle } from "@/components/ui/section-title";
import { isMarket, withMarket } from "@/core/markets";
import { missingCount } from "@/core/numbers-readiness";
import { dayWindow, periodQuery } from "@/core/compare";
import { addDays, ammanKey } from "@/core/dates";
import { compareForRole, seesAdsNumbers } from "@/core/numbers-scope";
import { can, canOpenPath } from "@/core/roles";
import { isDemo } from "@/core/readiness";
import { loadCompare } from "@/lib/compare-view";
import { chartRange, loadEvents } from "@/lib/events-view";
import { loadNumbers } from "@/lib/numbers-view";
import { currentCaller } from "@/server/auth";

/**
 * لوحة التحكم ← الأرقام (the summary of «الأرقام», v6 · P6, docs/rebuild-v6/04-numbers.md §7): the period switcher and the line that says when the numbers last moved → four «كنا ← صرنا» tiles (or what is missing for them, in a card) → the
 * big chart of the cost of a real order with what we did on its days → «كل منتج: كنا وصرنا» with its verdict → «رحلة الطلب». Every number is computed by the code and carries its source; the window always
 * ends yesterday except «اليوم لهلق», which is a choice of its own and is compared with nothing (step 10-B).
 */
export interface NumbersSearch {
  p?: string;
  from?: string;
  to?: string;
  market?: string;
  country?: string;
}

export async function NumbersTab({ search }: { search: NumbersSearch }) {
  const me = await currentCaller();
  // the ads' side (spend, cost, products, «شو عملنا») is for a role with `ads.view`; a role that only has the operations' numbers is never handed it (src/core/numbers-scope.ts)
  const ads = !!me && seesAdsNumbers(me.role);
  const ops = !!me && can(me.role, "ops.view");
  const now = new Date();
  const market = await selectedMarket(search);
  const [loaded, events, today] = await Promise.all([
    loadCompare({ now, period: search, market }),
    ads ? loadEvents(chartRange(now)).catch(() => []) : Promise.resolve([]),
    ads && dayWindow(search, now).period !== "0" ? loadNumbers({ d: "today", market }, now).catch(() => null) : Promise.resolve(null),
  ]);
  const c = me ? compareForRole(loaded, me.role) : compareForRole(loaded, "MEMBER");
  // D359: what «طلبات جديدة» is made of, for the same days and country (one read of the orders; never blocks the page)
  const counts = ads && !me?.demo && !isDemo(process.env) ? await loadOrderBreakdown(c.range, market).catch(() => null) : null;
  const canOpen = (href: string) => !!me && canOpenPath(me.role, href);
  const win = { period: c.period, from: c.range.from, to: c.range.to, days: c.range.days };
  const query = withMarket(periodQuery({ period: c.period, from: c.range.from, to: c.range.to }), market);
  return (
    <div className="space-y-6">
      {c.demo ? <p className="rounded-card border border-dashed border-warn/50 bg-warn/5 p-3 text-base text-warn">بيانات تجريبية — أرقام مثال بنفس الحسابات.</p> : null}
      <div className="space-y-2">
        <PeriodSwitcher period={c.period} from={c.range.from} to={c.range.to} yesterday={addDays(ammanKey(now), -1)} />
        <RangeLine line={c.freshness.line} range={c.range} prev={c.prev} />
      </div>
      <FxNotice codes={c.missingRates ?? []} unplaced={c.unplacedPushed ?? []} noProduct={c.noProduct ?? []} spendGap={c.spendGapDays ?? []} canHide={!!me && !me.demo && can(me.role, "owner_only")} />

      <section className="space-y-3" data-tour="kpis" aria-label="وين كنا وكيف صرنا">
        {c.allMissing ? (
          <ReadinessBlock c={c} canOpen={canOpen} />
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {c.tiles.map((t) => (
              <TileView key={t.key} t={t} />
            ))}
          </div>
        )}
        {today ? <TodaySoFar spend={today.totals.current.spend} orders={today.totals.current.ordersIn} cost={today.totals.current.costPerOrder} facts={c.facts} /> : null}
      </section>

      {ads ? <SummaryChart c={c} events={events} now={now} /> : null}

      {ads ? (
        <section className="space-y-3" data-tour="products" aria-label="كل منتج: كنا وصرنا">
          <SectionTitle hint={c.prev ? `آخر ${c.range.days === 1 ? "يوم" : `${c.range.days} يوم`} مقابل اللي قبلهم` : "اليوم لهلق، بلا مقارنة"} href={`/numbers/products${query ? `?${query}` : ""}`} linkLabel="كل الأرقام">
            كل منتج: كنا وصرنا
          </SectionTitle>
          <ProductsCompareTable rows={c.products} query={query} />
          <div data-tour="compare">
            <ButtonLink href={`/numbers/compare?from=${c.range.from}&to=${c.range.to}${market ? `&market=${market}` : ""}`} variant="secondary" size="sm">
              طابق الأرقام مع ميتا ونظام الطلبات
            </ButtonLink>
          </div>
        </section>
      ) : null}

      {counts ? <OrderCountCard b={counts} /> : null}

      <FunnelView steps={c.funnel} />

      {/* the old «التأكيد والشحن» page's order road and leak, moved here (step 10-D): for the same days as the rest; a role with the operations only */}
      {ops ? (
        <>
          <Suspense fallback={<SectionSkeleton rows={1} />}>
            <FunnelSection market={market} window={win} now={now} />
          </Suspense>
          <Suspense fallback={null}>
            <LeakSection window={win} />
          </Suspense>
          <section className="space-y-3" data-tour="shipping" aria-label="الشحن">
            <Suspense fallback={<SectionSkeleton rows={2} />}>
              <ShippingPage market={market} window={win} now={now} />
            </Suspense>
            <Suspense fallback={<SectionSkeleton rows={2} />}>
              <CouriersSection market={market} />
            </Suspense>
          </section>
          {canOpen("/tasks/all") || canOpen("/rules") ? (
            <p className="text-base text-fg-muted" data-tour="ops-links">
              {canOpen("/tasks/all") ? (
                <>
                  مهام التشغيل بـ
                  <Link href="/tasks/all" className="inline-flex min-h-11 items-center px-1 font-semibold text-fg hover:underline">
                    المهام
                  </Link>
                </>
              ) : null}
              {canOpen("/tasks/all") && canOpen("/rules") ? "، و" : null}
              {canOpen("/rules") ? (
                <>
                  الأوامر السارية بـ
                  <Link href="/rules" className="inline-flex min-h-11 items-center px-1 font-semibold text-fg hover:underline">
                    القواعد
                  </Link>
                </>
              ) : null}
              .
            </p>
          ) : null}
        </>
      ) : null}

      {!c.allMissing && missingCount(c.readiness) > 0 ? <ReadinessBlock c={c} canOpen={canOpen} /> : null}
    </div>
  );
}
