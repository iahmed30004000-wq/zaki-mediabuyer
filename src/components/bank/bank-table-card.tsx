import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Num } from "@/components/mb/num";
import { BankRefresh } from "@/components/bank/bank-refresh";
import { COUNTRY_AR, MISSING_AR, snapshotOld, type BankRow, type BankSnapshot } from "@/core/bank-table";

/** how long ago, in the owner's words: nothing is guessed from a clock that is not there */
export function agoWords(iso: string | null, nowMs: number): string {
  if (!iso) return "ما انبنى لسا";
  const min = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60_000));
  if (min < 2) return "هلأ";
  if (min < 90) return `قبل ${min} دقيقة`;
  const h = Math.round(min / 60);
  return h < 36 ? `قبل ${h} ساعة` : `قبل ${Math.round(h / 24)} يوم`;
}

/**
 * «البنك» (owner request 13/12, D270): per product per country — can go up · running now · done. DISPLAY ONLY: no ad round, ChangeSet or agent decision reads it. It reads the STORED copy (no Google call,
 * no query per video on a view), says the hour it was built, and says «قديم» when the last try failed. A number the table cannot tell is «—», never zero; the empty settings that stop it are named.
 */
/** on the home the table shows its first rows only (most can go up first); the rest are behind «الجدول كامل» */
export const HOME_ROWS = 6;

export function BankTableCard({ snapshot, nowMs, canRefresh = false, compact = false }: { snapshot: BankSnapshot; nowMs: number; canRefresh?: boolean; compact?: boolean }) {
  const t = snapshot.table;
  const k = t?.known; // from the settings, not from the rows: an empty setting is «—» even when no row is waiting on it
  const cols: Column<BankRow>[] = [
    { key: "p", header: "المنتج", cell: (r) => <span className="font-semibold text-fg">{r.product} · {COUNTRY_AR[r.country]}</span> },
    { key: "up", header: "ينفع يطلع", numeric: true, cell: (r) => <Num value={k?.up ? r.up : null} term="bankUp" /> },
    { key: "run", header: "شغّال هلأ", numeric: true, cell: (r) => <Num value={k?.running ? r.running : null} term="bankRunning" /> },
    { key: "won", header: "نجحت", numeric: true, cell: (r) => <Num value={k?.won ? r.won : null} term="bankDone" /> },
    { key: "failed", header: "فشلت", numeric: true, cell: (r) => <Num value={k?.failed ? r.failed : null} term="bankDone" /> },
    { key: "w2", header: "انظلمت مرتين", numeric: true, cell: (r) => <Num value={k?.wrongedTwice ? r.wrongedTwice : null} term="bankDone" /> },
  ];
  const all = t?.rows ?? [];
  const shown = compact ? [...all].sort((a, b) => (k?.up ? b.up - a.up : 0) || a.product.localeCompare(b.product)).slice(0, HOME_ROWS) : all;
  const unknown = t ? t.rows.reduce((n, r) => n + r.unknown, 0) : 0;
  return (
    <section className="min-w-0 space-y-3" data-tour="bank-table" aria-label="جدول البنك">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base text-fg-muted">
          {snapshot.builtAt ? `انبنى ${agoWords(snapshot.builtAt, nowMs)}` : "ما انبنى لسا"}
          {snapshot.error ? <span className="text-warn"> · قديم: {snapshot.error}</span> : snapshotOld(snapshot, nowMs, 12) && snapshot.builtAt ? <span className="text-warn"> · قديم</span> : null}
        </p>
        <div className="flex items-center gap-3">
          {canRefresh ? <BankRefresh /> : null}
          {compact ? (
            <Link href="/ads/videos?view=table" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
              {all.length > shown.length ? `الجدول كامل (+${all.length - shown.length})` : "الجدول كامل"}
            </Link>
          ) : null}
        </div>
      </div>
      {t && t.rows.length ? (
        <DataTable columns={cols} rows={shown} rowKey={(r) => `${r.country}-${r.product}`} label="جدول البنك: لكل منتج وكل بلد" />
      ) : (
        <p className="rounded-card border border-border bg-surface-1 px-4 py-3 text-base text-fg-muted">{t ? "ما في فيديوهات بالشيت لسا." : "الجدول ما انبنى لسا: انكتب رابط الشيت بالإعدادات ← متقدّم ← الأتمتة، وبيبنيه الموقع لحاله."}</p>
      )}
      {t && t.missing.length ? <p className="text-base text-fg-muted">«—» لأنو لسا فاضي عندك: {t.missing.map((m) => MISSING_AR[m]).join(" · ")}.</p> : null}
      {unknown > 0 ? <p className="text-base text-fg-muted">{unknown} فيديو ما انصنّف (حالتو بالشيت مش من الكلمات المكتوبة، أو بدو رقم ناقص).</p> : null}
      {t && t.skipped > 0 ? <p className="text-base text-fg-muted">{t.skipped} صف بالشيت ما انحسب (بلا رقم فيديو أو بمنتج مش معروف).</p> : null}
      {t && t.archived > 0 ? <p className="text-base text-fg-muted">{t.archived} فيديو مؤرشف ما انحسب.</p> : null}
      {t && t.ignored > 0 ? <p className="text-base text-fg-muted">{t.ignored} فيديو حالتو من «ما بتنعدّ» (مرفوض أو محذوف أو مؤرشف): ما انحسب.</p> : null}
      {t && t.unplacedAds > 0 ? <p className="text-base text-fg-muted">{t.unplacedAds} إعلان إلو رقم فيديو بس ما لقينا صفّو بشيت البلد.</p> : null}
      <p className="text-base text-fg-muted">للعرض والمرجع بس: ما في جولة ولا قرار بيعتمد عليه. القرار على طلبات الـOMS المؤكدة.</p>
    </section>
  );
}
