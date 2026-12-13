import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Num } from "@/components/mb/num";
import { BankRefresh } from "@/components/bank/bank-refresh";
import { COUNTRY_AR, MISSING_AR, type BankMissing, type BankRow, type BankSnapshot } from "@/core/bank-table";

const LIMIT_KEYS: BankMissing[] = ["wrongedLimit", "successLimit", "pixelFactor"];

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
export function BankTableCard({ snapshot, nowMs, canRefresh = false, compact = false }: { snapshot: BankSnapshot; nowMs: number; canRefresh?: boolean; compact?: boolean }) {
  const t = snapshot.table;
  const judged = !!t && !t.missing.some((m) => LIMIT_KEYS.includes(m));
  const cols: Column<BankRow>[] = [
    { key: "p", header: "المنتج", cell: (r) => <span className="font-semibold text-fg">{r.product} · {COUNTRY_AR[r.country]}</span> },
    { key: "up", header: "ينفع يطلع", numeric: true, cell: (r) => <Num value={r.up} term="bankUp" /> },
    { key: "run", header: "شغّال هلأ", numeric: true, cell: (r) => <Num value={r.running} term="bankRunning" /> },
    { key: "won", header: "نجحت", numeric: true, cell: (r) => <Num value={judged ? r.won : null} term="bankDone" /> },
    { key: "failed", header: "فشلت", numeric: true, cell: (r) => <Num value={judged ? r.failed : null} term="bankDone" /> },
    { key: "w2", header: "انظلمت مرتين", numeric: true, cell: (r) => <Num value={t?.missing.includes("wrongedLimit") ? null : r.wrongedTwice} term="bankDone" /> },
  ];
  const unknown = t ? t.rows.reduce((n, r) => n + r.unknown, 0) : 0;
  return (
    <section className="min-w-0 space-y-3" data-tour="bank-table" aria-label="جدول البنك">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base text-fg-muted">
          {snapshot.builtAt ? `انبنى ${agoWords(snapshot.builtAt, nowMs)}` : "ما انبنى لسا"}
          {snapshot.error ? <span className="text-warn"> · قديم: {snapshot.error}</span> : null}
        </p>
        <div className="flex items-center gap-3">
          {canRefresh ? <BankRefresh /> : null}
          {compact ? (
            <Link href="/ads/videos?view=table" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
              الجدول كامل
            </Link>
          ) : null}
        </div>
      </div>
      {t && t.rows.length ? (
        <DataTable columns={cols} rows={t.rows} rowKey={(r) => `${r.country}-${r.product}`} label="جدول البنك: لكل منتج وكل بلد" />
      ) : (
        <p className="rounded-card border border-border bg-surface-1 px-4 py-3 text-base text-fg-muted">{t ? "ما في فيديوهات بالشيت لسا." : "الجدول ما انبنى لسا: انكتب رابط الشيت بالإعدادات ← متقدّم ← الأتمتة، وبيبنيه الموقع لحاله."}</p>
      )}
      {t && t.missing.length ? <p className="text-base text-fg-muted">«—» لأنو لسا فاضي عندك: {t.missing.map((m) => MISSING_AR[m]).join(" · ")}.</p> : null}
      {unknown > 0 ? <p className="text-base text-fg-muted">{unknown} فيديو ما انصنّف (حالتو بالشيت مش من الكلمات المكتوبة، أو بدو رقم ناقص).</p> : null}
      {t && t.unplacedAds > 0 ? <p className="text-base text-fg-muted">{t.unplacedAds} إعلان إلو رقم فيديو بس ما لقينا صفّو بشيت البلد.</p> : null}
      <p className="text-base text-fg-muted">للعرض والمرجع بس: ما في جولة ولا قرار بيعتمد عليه. القرار على طلبات الـOMS المؤكدة.</p>
    </section>
  );
}
