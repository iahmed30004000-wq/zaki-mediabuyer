import { CreativesView } from "@/components/creatives/creatives-view";
import { BoardView } from "@/components/videos/board-view";
import { ButtonLink } from "@/components/ui/button-link";
import { can } from "@/core/roles";
import { loadCreatives, loadDuplicates } from "@/lib/creatives-view";
import { STAGE_FLOW } from "@/core/ads-model";
import { loadDataset } from "@/lib/source";
import { boardOf, loadBoard } from "@/lib/videos-board";
import { currentCaller, requirePage } from "@/server/auth";
import Link from "next/link";
import { CountryStrip, noProductMarketWords } from "@/components/tasks/country-strip";
import { marketShows, GENERAL } from "@/core/country-scope";
import { countryChoices, productHomeMarkets, selectedCountry } from "@/server/country";
import { MarketSuggestList } from "@/components/ads/market-suggest-list";
import { suggestForProducts } from "@/server/market-confirm";
import { BankTableCard } from "@/components/bank/bank-table-card";
import { readBankView } from "@/server/bank-table";
import { VerdictPanel } from "@/components/videos/verdict-panel";

export const metadata = { title: "الفيديوهات" };
export const dynamic = "force-dynamic";

/**
 * الإعلانات ← الفيديوهات: two ways to look at the same videos — the board per product (the bank against 50, the winners, the tired)
 * and the road each video walks from Drive to live to tired. `?view=flow` is the road; the board is the first.
 */
export default async function VideosPage({ searchParams: searchParamsP }: { searchParams: Promise<{ view?: string; unplaced?: string; country?: string; market?: string }> }) {
  await requirePage("ads.view");
  const searchParams = await searchParamsP;
  const flow = searchParams.view === "flow";
  const table = searchParams.view === "table";
  const verdict = searchParams.view === "verdict";
  const switcher = (
    <div className="flex flex-wrap gap-2" data-tour="tabs">
      <ButtonLink href="/ads/videos" size="sm" variant={flow || table || verdict ? "ghost" : "secondary"}>
        البنك
      </ButtonLink>
      <ButtonLink href="/ads/videos?view=table" size="sm" variant={table ? "secondary" : "ghost"}>
        جدول البنك
      </ButtonLink>
      <ButtonLink href="/ads/videos?view=verdict" size="sm" variant={verdict ? "secondary" : "ghost"}>
        الحكم بالألوان
      </ButtonLink>
      <ButtonLink href="/ads/videos?view=flow" size="sm" variant={flow ? "secondary" : "ghost"}>
        المسار
      </ButtonLink>
    </div>
  );
  if (verdict) {
    const me = await currentCaller();
    return (
      <div className="space-y-4">
        {switcher}
        <VerdictPanel canRun={!!me && !me.demo && can(me.role, "owner_only")} />
      </div>
    );
  }
  if (table) {
    const [me, view] = await Promise.all([currentCaller(), readBankView()]);
    return (
      <div className="space-y-4">
        {switcher}
        <BankTableCard snapshot={view.snapshot} nowMs={view.nowMs} canRefresh={!!me && !me.demo && can(me.role, "owner_only")} />
      </div>
    );
  }
  // T11 · D182: a video takes its product's market; the header's country picks the products (and «عام» is every market). A product whose market nobody knows is counted in the strip and listed by `?unplaced=1`.
  const [choice, homes] = await Promise.all([selectedCountry(searchParams), productHomeMarkets()]);
  const unplacedMode = searchParams.unplaced === "1";
  const keep = (code: string) => {
    const w = marketShows(homes.get(code) ?? null, choice);
    return unplacedMode ? w === "unplaced" : w === "shown";
  };
  const here = flow ? "/ads/videos?view=flow" : "/ads/videos";
  if (!flow) {
    const [whole, me] = await Promise.all([loadBoard(), currentCaller()]);
    const board = boardOf(whole, keep);
    // T11 · D188: in the list of products with no market, each one shows what the site suggests and a confirm button (nothing is written before)
    const suggestions = unplacedMode ? await suggestForProducts(board.products.map((p) => ({ code: p.code, name: p.name }))) : [];
    const options = unplacedMode ? await countryChoices() : [];
    const unplaced = unplacedMode || choice === GENERAL ? 0 : whole.products.filter((p) => marketShows(homes.get(p.code) ?? null, choice) === "unplaced").length;
    return (
      <div className="space-y-4">
        {switcher}
        <CountryStrip count={unplaced} text={noProductMarketWords} href="/ads/videos?unplaced=1" />
        {unplacedMode ? <Link href="/ads/videos" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">رجوع للفيديوهات</Link> : null}
        {unplacedMode ? <MarketSuggestList items={suggestions} options={options} canConfirm={!!me && !me.demo && can(me.role, "owner_only")} /> : null}
        <BoardView data={board} canEdit={!!me && !me.demo && can(me.role, "ads.propose")} />
      </div>
    );
  }
  const [all, duplicates, ds] = await Promise.all([loadCreatives(), loadDuplicates(), loadDataset()]);
  const creatives = all.filter((c) => keep(c.product));
  const flowProducts = ds.products.filter((p) => keep(p.code)).map((p) => ({ code: p.code, name: p.name }));
  const flowMe = unplacedMode ? await currentCaller() : null;
  const [flowSuggestions, flowOptions] = unplacedMode ? await Promise.all([suggestForProducts(flowProducts), countryChoices()]) : [[], []];
  const unplaced = unplacedMode || choice === GENERAL ? 0 : all.filter((c) => marketShows(homes.get(c.product) ?? null, choice) === "unplaced").length;
  return (
    <div className="space-y-4">
      {switcher}
      <CountryStrip count={unplaced} text={noProductMarketWords} href={`${here}&unplaced=1`} />
      {unplacedMode ? <Link href={here} className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">رجوع للفيديوهات</Link> : null}
      {unplacedMode ? <MarketSuggestList items={flowSuggestions} options={flowOptions} canConfirm={!!flowMe && !flowMe.demo && can(flowMe.role, "owner_only")} /> : null}
      <CreativesView creatives={creatives} duplicates={duplicates} flow={STAGE_FLOW} products={flowProducts} />
    </div>
  );
}
