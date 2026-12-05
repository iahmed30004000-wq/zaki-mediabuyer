import Link from "next/link";
import { CURRENCY_AR, missingRateText } from "@/core/currency";

/**
 * Said above the numbers when something could not be added (v6 · P11): a currency with no exchange rate (its amounts are «—», never summed as dollars),
 * and a product in two markets whose pushed days carry no market. Draws nothing when there is nothing to say.
 */
export function FxNotice({ codes, unplaced = [], noProduct = [], spendGap = [] }: { codes: readonly string[]; unplaced?: readonly string[]; noProduct?: readonly { name: string; spend: number }[]; spendGap?: readonly string[] }) {
  if (!codes.length && !unplaced.length && !noProduct.length && !spendGap.length) return null;
  return (
    <div className="space-y-1 rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg" role="status">
      {codes.length ? (
        <p>
          <b>{missingRateText(codes)}</b>
          {codes.some((c) => CURRENCY_AR[c]) ? ` (${codes.map((c) => CURRENCY_AR[c] ?? c).join("، ")})` : ""}. المبالغ بهالعملة ما انجمعت، وكل رقم بيعتمد عليها «—» وما بينحكم عليه.{" "}
          <Link href="/settings/rules#currency" className="inline-flex min-h-11 items-center font-semibold text-info hover:underline">
            اكتب السعر
          </Link>
        </p>
      ) : null}
      {spendGap.length ? (
        <p>
          <b>ناقص</b>: صرف ميتا مش واصل {spendGap.length === 1 ? "ليوم" : "لأيام"} {spendGap.map((d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`).join("، ")} وفيها طلبات، فتكلفة الطلب مش محسوبة لحد ما ينسحب الصرف (ما بنكتب رقم غلط).
        </p>
      ) : null}
      {noProduct.length ? (
        <p>
          <b>صرف بلا منتج</b>: ما قدرنا نعرف منتج هالحملات، فصرفها محسوب بالمجموع بس مش على منتج: {noProduct.slice(0, 8).map((x) => `${x.name} (${x.spend.toFixed(2)}$)`).join("، ")}
          {noProduct.length > 8 ? ` و${noProduct.length - 8} غيرهم` : ""}.
        </p>
      ) : null}
      {unplaced.length ? <p>أرقام Claude المبعوتة ما إلها سوق، فما انحسبت لمنتج ظاهر بأكتر من سوق: {unplaced.join("، ")}.</p> : null}
    </div>
  );
}
