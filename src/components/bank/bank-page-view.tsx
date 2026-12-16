import Link from "next/link";
import { BankBars, BankTools } from "@/components/settings/bank-view";
import { BankVideoCard } from "@/components/bank/bank-video-card";
import { ButtonLink } from "@/components/ui/button-link";
import { ChipLinks, type ChipLinkItem } from "@/components/ui/chip-links";
import { EmptyState } from "@/components/ui/card";
import { SECTIONS, SECTION_AR, STATUS_WORD, cardsFor, countsOf, type Filters } from "@/core/bank-page";
import { BANK_STATUSES } from "@/core/bank-flow";
import { COUNTRY_AR } from "@/core/bank-table";
import { MAX_CARDS, type BankPageData } from "@/server/bank-page";

/** how many cards one screen draws; «اعرض كمان» adds this many (a bank of thousands is never drawn at once) */
export const PAGE_SIZE = 40;
/** the most one address may ask for (a card is a client component: the payload is only what is drawn) */
export const MAX_SHOWN = 200;

const agoWords = (iso: string | null, nowMs: number): string => {
  if (!iso) return "ما انحسبت لسا";
  const min = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60_000));
  if (min < 2) return "هلأ";
  if (min < 90) return `قبل ${min} دقيقة`;
  const h = Math.round(min / 60);
  return h < 36 ? `قبل ${h} ساعة` : `قبل ${Math.round(h / 24)} يوم`;
};

/**
 * البنك, the one page (D338): under the country and the product, the three sections of the drawing (ميوز · الشباب · كل الفيديوهات), the colour of each status, and the bars of how full the bank is (the owner's own numbers, from the rules).
 * Every filter lives in the address, so Back and a shared link keep what the owner chose. A count on a chip is what pressing it would show.
 */
export function BankPageView({ data, filters, canRun, limit = PAGE_SIZE, scripts = {} }: { data: BankPageData; filters: Filters; canRun: boolean; limit?: number; scripts?: Record<string, string> }) {
  const all = data.cards;
  const shown = cardsFor(all, filters);
  const counts = countsOf(all, filters);
  const countryItems: ChipLinkItem[] = [
    { value: null, label: "كل البلدان", count: cardsFor(all, filters, "country").length },
    ...[...new Set([...Object.keys(COUNTRY_AR), ...data.countries])].map((code) => ({ value: code, label: (COUNTRY_AR as Record<string, string>)[code] ?? code, count: cardsFor(all, { ...filters, country: code }).length })),
  ];
  const productItems: ChipLinkItem[] = [
    { value: null, label: "كل المنتجات", count: cardsFor(all, filters, "product").length },
    ...data.products.map((p) => ({ value: p.code, label: p.name, count: cardsFor(all, { ...filters, product: p.code }).length })),
  ];
  const sectionItems: ChipLinkItem[] = SECTIONS.map((s) => ({ value: s === "all" ? null : s, label: SECTION_AR[s], count: counts.section[s] }));
  const statusItems: ChipLinkItem[] = [{ value: null, label: "كل الحالات", count: Object.values(counts.status).reduce((n, x) => n + x, 0) }, ...BANK_STATUSES.map((s) => ({ value: s, label: STATUS_WORD[s], count: counts.status[s] ?? 0 }))];
  // the bars follow the country and the product chosen above
  const view = { ...data.view, rows: data.view.rows.filter((r) => (filters.country === "all" || r.country === filters.country) && (filters.product === "all" || r.product === filters.product)) };
  const more = Math.min(limit + PAGE_SIZE, MAX_SHOWN);
  const keep = new URLSearchParams();
  if (filters.country !== "all") keep.set("country", filters.country);
  if (filters.product !== "all") keep.set("product", filters.product);
  if (filters.status !== "all") keep.set("status", filters.status);
  if (filters.section !== "all") keep.set("section", filters.section);
  keep.set("limit", String(more));
  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-extrabold text-fg">البنك</h1>
        <p className="text-base text-fg-muted">كل فيديوهاتك بمكان واحد: مين عملها، وين وصلت، وكم جابت. الأرقام آخر مرة ضغطت «حدّث الحالات»: {agoWords(data.livesAt, data.nowMs)}.</p>
      </header>

      <div data-tour="bank-filters" className="space-y-2">
        <ChipLinks items={countryItems} param="country" label="البلد" unit="فيديو" />
        <ChipLinks items={productItems} param="product" label="المنتج" unit="فيديو" />
      </div>

      <section data-tour="bank-bars" aria-label="تعبئة البنك" className="space-y-2">
        <h2 className="text-base font-extrabold text-fg">تعبئة البنك</h2>
        <BankBars view={view} compact />
        <p className="text-base text-fg-muted">
          عدد الخانات لكل منتج وبلد، والنص اللي بينزل إعلانات أول، بتكتبهم إنت من{" "}
          <Link href="/rules#bank-flow" className="font-semibold text-info hover:underline">
            القواعد ← بنك الفيديوهات
          </Link>
          .
        </p>
      </section>

      <section data-tour="bank-cards" aria-label="الفيديوهات" className="space-y-3">
        <ChipLinks items={sectionItems} param="section" label="مين عمل الفيديو" unit="فيديو" />
        <ChipLinks items={statusItems} param="status" label="الحالة" unit="فيديو" />
        {shown.length === 0 ? (
          all.length === 0 ? (
            <EmptyState title="لسا ما في فيديوهات بالبنك" hint="لما تضبط مجلد الدرايف وتضغط «اقرا هلق» (القواعد ← بنك الفيديوهات) بتنزل هون كل فيديو ببطاقة." art="empty-creatives" />
          ) : (
            <EmptyState title="ما في فيديو بهالاختيار" hint="غيّر البلد أو المنتج أو الحالة من فوق." art="empty-creatives" />
          )
        ) : (
          <>
            <p className="text-base text-fg-muted">{shown.length === all.length ? `${all.length} فيديو` : `${shown.length} من ${all.length} فيديو`}، الأجدد أول.</p>
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {shown.slice(0, limit).map((c) => (
                <BankVideoCard key={c.id} c={{ ...c, script: scripts[c.id] ?? null }} />
              ))}
            </ul>
            {shown.length > limit && limit < MAX_SHOWN ? (
              <ButtonLink href={`/ads/videos?${keep.toString()}`} variant="secondary" scroll={false}>
                اعرض {Math.min(PAGE_SIZE, shown.length - limit)} كمان ({shown.length - limit} باقيين)
              </ButtonLink>
            ) : null}
          </>
        )}
        {data.cut ? <p className="text-base text-warn">فيديوهات البنك أكتر من {MAX_CARDS}: الصفحة بتعرض الأجدد.</p> : null}
        {shown.length > limit && limit >= MAX_SHOWN ? <p className="text-base text-fg-muted">بنعرض أول {MAX_SHOWN}: ضيّق الاختيار (بلد أو منتج أو حالة) لتشوف الباقي.</p> : null}
      </section>

      <section aria-label="تحديث وتحليل" className="space-y-2">
        <h2 className="text-base font-extrabold text-fg">تحديث الحالات وتحليل الناجح</h2>
        <BankTools canEdit={canRun} />
      </section>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-fg-muted">
        <span>شاشات تانية للبنك:</span>
        <ButtonLink href="/ads/videos?view=board" size="sm" variant="ghost">طلبات هيرمز وترتيب الرابحين</ButtonLink>
        <ButtonLink href="/ads/videos?view=verdict" size="sm" variant="ghost">الحكم بالألوان</ButtonLink>
        <ButtonLink href="/ads/videos?view=flow" size="sm" variant="ghost">المسار</ButtonLink>
        <ButtonLink href="/ads/videos?view=table" size="sm" variant="ghost">جدول البنك (الشيتات)</ButtonLink>
      </p>
    </div>
  );
}
