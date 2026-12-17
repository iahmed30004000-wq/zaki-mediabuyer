import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { COUNTRY_AR } from "@/core/bank-table";
import { BankBars, BankTools } from "@/components/settings/bank-view";
import { AutoStates } from "@/components/bank/auto-states";
import { BankFilters } from "@/components/bank/bank-filters";
import { BankViews } from "@/components/bank/bank-views";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState } from "@/components/ui/card";
import { Fold } from "@/components/ui/fold";
import { MAX_SHOWN, PAGE_SIZE, barCountsOf, cardsFor, type FilterQuery, type Filters } from "@/core/bank-page";
import { driveVsBank, finalBaseOf } from "@/core/bank-finals";
import { MAX_CARDS, type BankPageData } from "@/server/bank-page";

/** the day «today» is in Amman (the owner's day), not in UTC: after midnight there «اليوم» is already the new day */
const ammanDay = (ms: number): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

const agoWords = (iso: string | null, nowMs: number): string => {
  if (!iso) return "ما انحسبت لسا";
  const min = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60_000));
  if (min < 2) return "هلأ";
  if (min < 90) return `قبل ${min} دقيقة`;
  const h = Math.round(min / 60);
  return h < 36 ? `قبل ${h} ساعة` : `قبل ${Math.round(h / 24)} يوم`;
};

/** the address's own query, kept whole so «اعرض كمان» changes only the limit */
export function keepQuery(query: FilterQuery, limit: number): string {
  const keep = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (typeof v === "string" && v !== "" && k !== "limit") keep.set(k, v);
  keep.set("limit", String(limit));
  return keep.toString();
}

/**
 * البنك, the one page (D338 · D347): a search and a switch of six views, the filters in ONE tidy block, the ready filters with their counts, the line «ميوز · الشباب · المعروض» and the bars of how full the bank is, then the videos.
 * Every filter lives in the address, so Back and a shared link keep what the owner chose. A count on a chip is what pressing it would show.
 */
export function BankPageView({ data, filters, query = {}, canRun, canAsk = false, limit = PAGE_SIZE }: { data: BankPageData; filters: Filters; query?: FilterQuery; canRun: boolean; canAsk?: boolean; limit?: number }) {
  const all = data.cards;
  const shown = cardsFor(all, filters);
  const bar = barCountsOf(all, filters);
  // each product's real count on the whole list (the rows drawn are the first part of it)
  const productTotals: Record<string, { n: number; success: number }> = {};
  for (const c of shown) {
    const t = (productTotals[c.product] ??= { n: 0, success: 0 });
    t.n++;
    if (c.status === "success") t.success++;
  }
  // the bars follow the country and the product chosen above
  const view = { ...data.view, rows: data.view.rows.filter((r) => (filters.country === "all" || r.country === filters.country) && (filters.product === "all" || r.product === filters.product)) };
  const fill = view.rows.reduce((t, r) => (r.slots === null ? t : { slots: t.slots + r.slots, filled: t.filled + r.filled }), { slots: 0, filled: 0 });
  const more = Math.min(limit + PAGE_SIZE, MAX_SHOWN);
  return (
    <div className="space-y-3">
      {/* the title and its line were taken off (the owner, 17/12): the tab above already says «البنك»; the heading stays for a screen reader */}
      <h1 className="sr-only">البنك</h1>

      <AutoStates canRun={canRun} livesAt={data.livesAt} nowMs={data.nowMs} />

      <BankFilters f={filters} bar={bar} shown={shown.length} o={{ countries: data.countries, products: data.products, pages: data.pages, adsets: data.adsets, today: ammanDay(data.nowMs) }} />

      <section data-tour="bank-cards" aria-label="الفيديوهات" className="space-y-3">
        {shown.length === 0 ? (
          all.length === 0 ? (
            <EmptyState title="لسا ما في فيديوهات بالبنك" hint="اكتب مجلدات الدرايف (القواعد ← بنك الفيديوهات ← الفيديوهات النهائية) واضغط «اقرا الفيديوهات النهائية»، وبتنزل هون كل فيديو ببطاقة." art="empty-creatives" />
          ) : (
            <EmptyState title="ما في فيديو بهالاختيار" hint="شيل فلتر أو غيّر البلد أو المنتج من فوق." art="empty-creatives" />
          )
        ) : (
          <>
            <BankViews cards={shown.slice(0, limit)} sort={filters.sort} canAsk={canAsk} totals={productTotals} />
            {shown.length > limit && limit < MAX_SHOWN ? (
              <ButtonLink href={`/ads/videos?${keepQuery(query, more)}`} variant="secondary" scroll={false}>
                اعرض {Math.min(PAGE_SIZE, shown.length - limit)} كمان ({shown.length - limit} باقيين)
              </ButtonLink>
            ) : null}
          </>
        )}
        {data.cut ? <p className="text-base text-warn">فيديوهات البنك أكتر من {MAX_CARDS}: الصفحة بتعرض الأجدد.</p> : null}
        {shown.length > limit && limit >= MAX_SHOWN ? <p className="text-base text-fg-muted">بنعرض أول {MAX_SHOWN}: ضيّق الاختيار لتشوف الباقي.</p> : null}
      </section>

      {/* D370: everything that is a TOOL (how full the bank is, the Drive against the site, recount and analyse, the other screens) is one folded part: the page is the videos */}
      <Fold id="bank.tools" title="أدوات البنك" defaultClosed tour="bank-bars">
      <section aria-label="امتلاء البنك" className="space-y-2">
        {fill.slots > 0 ? (
          <div className="space-y-1">
            <p className="text-sm text-fg-muted">امتلاء البنك: <span className="font-bold tabular-nums text-fg">{fill.filled}</span> من <span className="tabular-nums">{fill.slots}</span> خانة</p>
            <div className="h-3 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="امتلاء البنك" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((fill.filled / fill.slots) * 100)}>
              <div className="h-full origin-right bg-accent" style={{ transform: `scaleX(${Math.min(1, fill.filled / fill.slots)})`, width: "100%" }} />
            </div>
          </div>
        ) : null}
      </section>

      <section aria-label="تعبئة البنك" className="space-y-2">
        <h2 className="text-base font-extrabold text-fg">تعبئة البنك لكل منتج وبلد</h2>
        <BankBars view={view} compact />
        <p className="text-sm text-fg-muted">
          الخانات والنص اللي بينزل إعلانات أول من{" "}
          <Link href="/rules#bank-flow" className="font-semibold text-info hover:underline">
            القواعد ← بنك الفيديوهات
          </Link>
          .
        </p>
      </section>

      <DriveCount data={data} />

      <section aria-label="تحديث وتحليل" className="space-y-2">
        <h2 className="text-base font-extrabold text-fg">تحديث الحالات وتحليل الناجح</h2>
        <p className="text-sm text-fg-muted">الحالات بتنحسب لحالها لما بتفتح الصفحة؛ هاد الزر لو بدك تحسبها هلق.</p>
        <BankTools canEdit={canRun} />
      </section>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-fg-muted">
        <span>شاشات تانية للبنك:</span>
        <ButtonLink href="/ads/videos?view=board" size="sm" variant="ghost">طلبات هيرمز وترتيب الرابحين</ButtonLink>
        <ButtonLink href="/ads/videos?view=verdict" size="sm" variant="ghost">الحكم بالألوان</ButtonLink>
        <ButtonLink href="/ads/videos?view=flow" size="sm" variant="ghost">المسار</ButtonLink>
        <ButtonLink href="/ads/videos?view=table" size="sm" variant="ghost">جدول البنك (الشيتات)</ButtonLink>
        {data.sheets.map((sh) => (
          <a key={sh.country} href={sh.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent hover:underline">
            افتح شيت {(COUNTRY_AR as Record<string, string>)[sh.country] ?? sh.country} <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ))}
      </p>
      </Fold>
    </div>
  );
}

/** «الدرايف مقابل الموقع» (D353): per product, the videos in the Drive folders against the bank's; a gap says how many have not come in yet (the worker reads the folders by itself, every few minutes) */
function DriveCount({ data }: { data: BankPageData }) {
  if (!data.drive) return <EmptyState title="قراءة الدرايف: ما قرات لسا" hint="القراءة تلقائية: اكتب المجلدات من القواعد ← بنك الفيديوهات ← الفيديوهات النهائية وبتبلّش لحالها." art="empty-creatives" />;
  const site: Record<string, number> = {};
  // only the bank's rows that come from the Drive's final videos count (a package-intake row is not one of them)
  for (const c of data.cards) {
    const p = finalBaseOf(c.name);
    if (p) site[p.product] = (site[p.product] ?? 0) + 1;
  }
  const lines = driveVsBank(data.drive.byProduct, site);
  const gap = lines.reduce((t, l) => t + Math.max(0, l.diff), 0);
  return (
    <section aria-label="الدرايف مقابل الموقع" className="space-y-2">
      <h2 className="text-base font-extrabold text-fg">الدرايف مقابل الموقع لكل منتج</h2>
      <p className="text-sm text-fg-muted">آخر قراءة: {agoWords(data.drive.at, data.nowMs)}. {data.drive.more ? "القراءة ناقصة (المجلدات كبيرة): العدّ تحت مش كامل. " : ""}{data.cut ? "البنك أكتر من الحد: الفرق مش دقيق. " : gap === 0 ? "كل فيديو بالدرايف عندنا." : `${gap} فيديو بالدرايف لسا ما نزلوا (بينزلوا بالقراءة الجاية).`}</p>
      <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
        {lines.map((l) => (
          <li key={l.product} className="flex items-center justify-between gap-3 px-3 py-2 text-base">
            <span dir="ltr" className="font-bold text-fg">{l.product}</span>
            <span className="tabular-nums text-fg-muted">الدرايف {l.drive} · الموقع {l.site}</span>
            <span className={l.diff === 0 ? "tabular-nums text-ok" : "tabular-nums font-bold text-warn"} dir="ltr">{l.diff > 0 ? `+${l.diff}` : l.diff}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
