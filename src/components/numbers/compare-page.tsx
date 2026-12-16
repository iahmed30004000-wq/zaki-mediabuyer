import { AccountsTable } from "@/components/numbers/accounts-table";
import { CompareTable } from "@/components/numbers/compare-table";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { ChipLinks, type ChipLinkItem } from "@/components/ui/chip-links";
import { EmptyState } from "@/components/ui/card";
import { FactsTable } from "@/components/ui/facts-table";
import { ammanKey } from "@/core/dates";
import type { CompareData } from "@/server/reconcile";

const PERIODS: ChipLinkItem[] = [
  { value: "today", label: "اليوم" },
  { value: "yesterday", label: "أمس" },
  { value: "7d", label: "آخر 7 أيام" },
];

/**
 * الأرقام ← طابق الأرقام (D348): the same days, three sides — what Meta says, what the site judges by, what the order system says — with the period written on top, the way each cost is worked out under the table, and one sentence per gap.
 * It reads the numbers of the Numbers screen, so it explains them; it changes nothing.
 */
export function ComparePage({ data, chosen }: { data: CompareData; chosen: "today" | "yesterday" | "7d" | "custom" }) {
  const feeWords = data.fee > 0 ? `${Math.round(data.fee * 1000) / 10}%` : "بلا رسوم";
  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-extrabold text-fg">طابق الأرقام</h1>
        <p className="text-base text-fg-muted">نفس الأيام بثلاث جهات: مدير إعلانات ميتا، وحساب الموقع، ونظام الطلبات. وتحت كل جدول ليش بيختلفوا.</p>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <ChipLinks items={PERIODS} param="d" label="الفترة" unit="" className="min-w-0" />
        <DateRangeFilter range={chosen === "custom" ? { from: data.from, to: data.to } : { from: null, to: null }} today={ammanKey(new Date(data.nowMs))} />
      </div>
      <p className="text-base font-bold text-fg">الفترة: <span dir="ltr" className="tabular-nums">{data.label}</span>{data.market ? ` · ${data.market}` : " · كل البلدان"}</p>
      <AccountsTable lines={data.accounts} />
      {data.spendGapDays.length ? (
        <p className="text-base text-warn">في {data.spendGapDays.length} يوم من الفترة فيه طلبات من نظام الطلبات وما انسحب إلو صرف من ميتا: تكلفة الطلب لأي منتج إلو طلبات بهالأيام «—» (ناقصة) مش رقم صغير.</p>
      ) : null}
      {data.lines.length === 0 ? (
        <EmptyState title="ما في أرقام للفترة" hint="اختار فترة تانية أو بلد تاني." art="empty-creatives" />
      ) : (
        <>
          <CompareTable lines={data.lines} total={data.total} />
          <section aria-label="كيف انحسب كل رقم" className="space-y-2">
            <h2 className="text-base font-extrabold text-fg">كيف انحسب كل رقم</h2>
            <FactsTable
              showEmpty
              facts={[
                { label: "ميتا · الصرف", value: "صرف الموقع ÷ (1 + رسوم البطاقة)، أي صرف مدير الإعلانات بالدولار حسب أسعارك (ممكن يفرق سنت واحد بسبب التقريب)." },
                { label: "ميتا · تكلفة الطلب", value: "صرف ميتا ÷ شراء البكسل (رقم ميتا الخام)." },
                { label: "الموقع · الصرف", value: `صرف ميتا + رسوم البطاقة (${feeWords}).` },
                { label: "الموقع · تكلفة الطلب", value: data.lines[0]?.site.costBasis ?? null },
                { label: "النظام · المؤكد", value: "طلبات نظام الطلبات اللي تأكدت بأيام الفترة (بيوم التأكيد) وما زالت مؤكدة." },
                { label: "النظام · تكلفة المؤكد", value: "الصرف مع الرسوم ÷ المؤكد." },
                { label: "الرقم اللي بنحكم فيه", value: "كل بلد بيتحكم برقم حسب اختيارك بالقواعد (متل اليوم · النظام بس · ميتا · ميتا × نسبة)؛ الاستثناء معلّم بجنب كل منتج." },
              ]}
            />
          </section>
        </>
      )}
    </div>
  );
}
