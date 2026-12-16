import { Num } from "@/components/mb/num";
import { SectionTitle } from "@/components/ui/section-title";
import { reasonWords } from "@/core/rejection";
import type { OrderBreakdownView } from "@/server/order-breakdown";

const dm = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const STATE_AR: Record<keyof OrderBreakdownView["byState"], string> = { new: "جديد بانتظار التأكيد", confirmed: "مؤكد", shipped: "انشحن", delivered: "انسلّم", returned: "رجع", canceled: "ملغي (غير المكرر)" };

/**
 * «شو عم نعدّ بالطلبات الجديدة؟» (D359): the count made of its parts, for the same days and country as the numbers above — the orders that came, what left the count and why, what is counted, and where the counted ones stand. The owner lays it
 * beside the order system's own count of the same days. Each number says where it comes from; nothing here is computed beyond adding the parts.
 */
export function OrderCountCard({ b }: { b: OrderBreakdownView }) {
  const left = b.left.reduce((n, x) => n + x.count, 0);
  const perDay = b.days > 0 ? Math.round((b.counted / b.days) * 10) / 10 : null;
  return (
    <section className="space-y-3" aria-label="شو عم نعدّ بالطلبات الجديدة">
      <SectionTitle hint={`${b.from === b.to ? dm(b.from) : `من ${dm(b.from)} لـ ${dm(b.to)}`} (${b.days === 1 ? "يوم" : `${b.days} يوم`}) — قارنها مع عدّاد نظام الطلبات لنفس الأيام (أرقام Claude المبعوتة لأيام بتغلب على عدّ النظام بالرقم اللي فوق)`}>شو عم نعدّ بالطلبات الجديدة؟</SectionTitle>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 rounded-card border border-border p-3 text-base sm:grid-cols-2">
        <Row label="الطلبات اللي إجت من نظام الطلبات" value={b.came + b.fake} />
        {b.fake ? <Row label="وهمي (طالع من كل الأرقام)" value={-b.fake} plain /> : null}
        {b.left.map((x) => <Row key={x.code} label={`${reasonWords(x.code)} (ملغي، ما بينعدّ)`} value={-x.count} plain />)}
        <Row label="طلبات جديدة (اللي بنعدّه)" value={b.counted} strong />
        <Row label="باليوم" value={perDay} digits={1} strong />
        {Object.entries(b.byState).map(([k, n]) => (n ? <Row key={k} label={STATE_AR[k as keyof typeof STATE_AR]} value={n} plain /> : null))}
        {b.counted - Object.values(b.byState).reduce((x, y) => x + y, 0) > 0 ? <Row label="حالة تانية" value={b.counted - Object.values(b.byState).reduce((x, y) => x + y, 0)} plain /> : null}
        {b.pushed ? <Row label="منها مكتوبة من أرقام Claude مش من النظام" value={b.pushed} plain /> : null}
      </dl>
      {left + b.fake > 0 ? <p className="text-sm text-fg-muted">اللي طلع من العدّ بيتغيّر من القواعد ← شو بنعدّ طلب جديد؟</p> : null}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted" aria-label="الطلبات يوم بيوم">
        {b.perDay.slice(-14).map((d) => (
          <li key={d.day}>
            {Number(d.day.slice(8))}/{Number(d.day.slice(5, 7))}: <b className="text-fg">{d.counted}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({ label, value, strong = false, digits, plain = false }: { label: string; value: number | null; strong?: boolean; digits?: number; /** a part of the count, not the count itself: no «ليش؟» of «الطلبات الجديدة» on it */ plain?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/60 py-1 last:border-0">
      <dt className={strong ? "font-bold text-fg" : "text-fg-muted"}>{label}</dt>
      <dd className="font-display font-bold tabular-nums text-fg">
        <Num value={value} {...(plain ? {} : { term: "realOrders" as const })} source="truth" {...(digits !== undefined ? { digits } : {})} />
      </dd>
    </div>
  );
}
