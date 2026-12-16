import { Num } from "@/components/mb/num";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Table } from "@/components/ui/table";
import { MAX_DIFF_PCT, allWithin, type AccountLine, type AccountState } from "@/core/reconcile";
import { COUNTRY_AR } from "@/core/bank-table";

const HEAD = "h-11 whitespace-nowrap px-3 text-start text-sm font-bold";
const CELL = "px-3 text-center tabular-nums [direction:ltr]";
const TONE: Record<AccountState, PillTone> = { ok: "ok", off: "warn", missing: "danger", none: "neutral" };
const WORD: Record<AccountState, string> = { ok: "مطابق", off: "فرق", missing: "ما انسحب", none: "بلا صرف" };

/**
 * «الصرف: كل حساب إعلاني، الموقع مقابل ميتا نفسو» (D352): for the same days, every account the site knows — Meta's own total, what the site holds, and the difference in percent (under ${MAX_DIFF_PCT}% is «مطابق»). An account Meta has spend for and the site has none of
 * says «ما انسحب» in red: that is the account the site is not reading, never a small number. The line under the table says whether the whole spend is within the limit.
 */
export function AccountsTable({ lines }: { lines: AccountLine[] }) {
  if (lines.length === 0) return <p className="text-base text-fg-muted">ما في حسابات إعلانية معروفة للموقع: اربط حساب ميتا من الإعدادات ← الربط.</p>;
  const within = allWithin(lines);
  const markets = [...new Set(lines.map((l) => l.market ?? ""))];
  return (
    <section aria-label="مطابقة الصرف لكل حساب" className="space-y-2 rounded-card border border-border bg-surface-1 p-3">
      <h2 className="text-base font-extrabold text-fg">الصرف: كل حساب، الموقع مقابل ميتا</h2>
      <div className="overflow-x-auto">
        <Table aria-label="صرف كل حساب إعلاني عند ميتا وعند الموقع">
          <thead>
            <tr className="bg-surface-2 text-fg-muted">
              <th scope="col" className={HEAD}>الحساب</th>
              <th scope="col" className={`${HEAD} text-center`}>ميتا</th>
              <th scope="col" className={`${HEAD} text-center`}>الموقع</th>
              <th scope="col" className={`${HEAD} text-center`}>الفرق</th>
              <th scope="col" className={HEAD}>الحالة</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.metaId} className="h-12 border-t border-border">
                <th scope="row" className="px-3 text-start text-base font-semibold text-fg">
                  {l.name}
                  {l.market ? <span className="ms-2 text-sm font-normal text-fg-muted">{(COUNTRY_AR as Record<string, string>)[l.market] ?? l.market}</span> : null}
                </th>
                <td className={CELL}><Num value={l.meta} unit="$" term="metaSpendRaw" /></td>
                <td className={CELL}><Num value={l.site} unit="$" term="metaSpendRaw" /></td>
                <td className={CELL}>{l.diffPct === null ? "—" : `${l.diffPct > 0 ? "+" : ""}${l.diffPct}%`}</td>
                <td className="px-3"><Pill tone={TONE[l.state]}>{WORD[l.state]}</Pill></td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <ul className="list-disc space-y-1 ps-5 text-base text-fg-muted">
        {lines.filter((l) => l.state === "missing" || l.state === "off").map((l) => (
          <li key={l.metaId}><span className="font-semibold text-fg">{l.name}:</span> {l.why}</li>
        ))}
      </ul>
      <p className={within ? "text-base font-bold text-ok" : "text-base font-bold text-warn"}>
        {within ? `الصرف مطابق لميتا (كل الحسابات تحت ${MAX_DIFF_PCT}%)` : `الصرف مش مطابق لميتا لسا: في حساب فرقو فوق ${MAX_DIFF_PCT}% أو ما انسحب. ${markets.length > 1 ? "اتأكد من كل بلد." : ""}`}
      </p>
    </section>
  );
}
