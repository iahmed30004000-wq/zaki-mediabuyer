import { Num } from "@/components/mb/num";
import { Pill } from "@/components/ui/pill";
import { Table } from "@/components/ui/table";
import { MAX_DIFF_PCT, type CompareLine } from "@/core/reconcile";

const whole = (n: number | null) => (n === null ? null : Math.round(n));
const HEAD = "h-11 whitespace-nowrap px-3 text-start text-sm font-bold";
const CELL = "px-3 text-center tabular-nums [direction:ltr]";

/**
 * «طابق الأرقام» (D348): one small table per product, the same three columns every time — ميتا · الموقع · النظام — and the same three rows — the spend, the orders, the cost of an order — so a number is always in the same place and read from the same edge.
 * A number a side does not have is «—» (the reason is in the sentences under the table), never a zero. Under each table: how its cost was worked out, and one sentence per gap.
 */
export function CompareBlock({ l, total = false }: { l: CompareLine; total?: boolean }) {
  return (
    <section aria-label={`مطابقة ${l.name}`} className="space-y-2 rounded-card border border-border bg-surface-1 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-extrabold text-fg">
          {l.name}
          {l.market ? <span className="ms-2 text-sm font-normal text-fg-muted">{l.market}</span> : null}
        </h3>
        {total ? null : <Pill tone={l.basis === "meta" || l.basis === "meta_ratio" ? "warn" : "neutral"}>بنحكم فيه: {l.site.judgedBy}</Pill>}
      </div>
      <div className="overflow-x-auto">
        <Table aria-label={`ميتا والموقع ونظام الطلبات: ${l.name}`}>
          <thead>
            <tr className="bg-surface-2 text-fg-muted">
              <th scope="col" className={HEAD} />
              <th scope="col" className={`${HEAD} text-center`}>ميتا</th>
              <th scope="col" className={`${HEAD} text-center`}>الموقع</th>
              <th scope="col" className={`${HEAD} text-center`}>نظام الطلبات</th>
            </tr>
          </thead>
          <tbody>
            <tr className="h-12 border-t border-border">
              <th scope="row" className="px-3 text-start text-base font-semibold text-fg">الصرف</th>
              <td className={CELL}><Num value={l.meta.spend} unit="$" term="metaSpendRaw" /></td>
              <td className={CELL}><Num value={l.site.spend} unit="$" term="spend" /></td>
              <td className={`${CELL} text-fg-muted`}>—</td>
            </tr>
            <tr className="h-12 border-t border-border">
              <th scope="row" className="px-3 text-start text-base font-semibold text-fg">الطلبات</th>
              <td className={CELL}><Num value={whole(l.meta.orders)} term="pixelOrders" /></td>
              <td className={CELL}><Num value={whole(l.site.orders)} term="orders" /></td>
              <td className={CELL}><Num value={whole(l.oms.confirmed)} term="confirmedOrdersDay" /></td>
            </tr>
            <tr className="h-12 border-t border-border">
              <th scope="row" className="px-3 text-start text-base font-semibold text-fg">تكلفة الطلب</th>
              <td className={CELL}><Num value={l.meta.cost} unit="$" term="cpaPixel" /></td>
              <td className={CELL}><Num value={l.site.cost} unit="$" term="costPerOrder" /></td>
              <td className={CELL}><Num value={l.oms.costConfirmed} unit="$" term="costPerConfirmedDay" /></td>
            </tr>
          </tbody>
        </Table>
      </div>
      <p className={l.ordersDiffPct !== null && Math.abs(l.ordersDiffPct) >= MAX_DIFF_PCT ? "text-base font-semibold text-warn" : "text-base text-fg-muted"}>
        فرق الطلبات (البكسل مقابل نظام الطلبات): {l.ordersDiffPct === null ? "—" : <span dir="ltr" className="tabular-nums">{l.ordersDiffPct > 0 ? "+" : ""}{l.ordersDiffPct}%</span>}
      </p>
      <p className="text-sm text-fg-muted">الطلبات: ميتا = شراء البكسل · الموقع = طلبات النظام الجديدة · النظام = المؤكد بيوم التأكيد.</p>
      {l.why.length === 0 ? <p className="text-base text-fg-muted">ما في فرق ملحوظ بين الجهات الثلاث.</p> : null}
      <ul className="list-disc space-y-1 ps-5 text-base text-fg-muted">
        {l.why.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </section>
  );
}

export function CompareTable({ lines, total }: { lines: CompareLine[]; total: CompareLine | null }) {
  return (
    <div className="space-y-3">
      {total ? <CompareBlock l={total} total /> : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {lines.map((l) => (
          <CompareBlock key={l.key} l={l} />
        ))}
      </div>
    </div>
  );
}
