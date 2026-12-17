import { CreativesView } from "@/components/creatives/creatives-view";
import { BoardView } from "@/components/videos/board-view";
import { ButtonLink } from "@/components/ui/button-link";
import { can } from "@/core/roles";
import { loadCreatives, loadDuplicates } from "@/lib/creatives-view";
import { STAGE_FLOW } from "@/core/ads-model";
import { loadDataset } from "@/lib/source";
import { boardOf, loadBoard } from "@/lib/videos-board";
import { currentCaller, requirePage } from "@/server/auth";
import { restoreLastFilters } from "@/server/restore-filters";
import Link from "next/link";
import { CountryStrip, noProductMarketWords } from "@/components/tasks/country-strip";
import { marketShows, GENERAL } from "@/core/country-scope";
import { countryChoices, productHomeMarkets, selectedCountry } from "@/server/country";
import { MarketSuggestList } from "@/components/ads/market-suggest-list";
import { suggestForProducts } from "@/server/market-confirm";
import { BankTableCard } from "@/components/bank/bank-table-card";
import { readBankView } from "@/server/bank-table";
import { VerdictPanel } from "@/components/videos/verdict-panel";
import { BankPageView } from "@/components/bank/bank-page-view";
import { loadBankPage, scriptsOf } from "@/server/bank-page";
import { cardsFor, filtersOf, hookOf, limitOf, type FilterQuery } from "@/core/bank-page";

export const metadata = { title: "البنك" };
export const dynamic = "force-dynamic";

/**
 * الإعلانات ← البنك (D338, the owner's drawing 16/12): ONE page — the bank's videos as cards under the country and product, in three sections (ميوز · الشباب · كل الفيديوهات), each with its status in colour, how many times it ran, its
 * sales and its whole-life cost per order. The older views stay (nothing is removed): `?view=board` (the requests to Hermes and the winners per product), `?view=verdict` (the colour judgement of the groups),
 * `?view=table` (the sheet table) and `?view=flow` (the road each video walks) — they open from the one line under the cards, not from a row of tabs.
 */
export default async function VideosPage({ searchParams: searchParamsP }: { searchParams: Promise<FilterQuery & { view?: string; unplaced?: string; country?: string; market?: string; limit?: string }> }) {
  await requirePage("ads.view");
  const searchParams = await searchParamsP;
  const flow = searchParams.view === "flow";
  const table = searchParams.view === "table";
  const verdict = searchParams.view === "verdict";
  const board = searchParams.view === "board";
  const back = (
    <ButtonLink href="/ads/videos" size="sm" variant="ghost">
      ← رجوع للبنك
    </ButtonLink>
  );
  const switcher = <div data-tour="tabs">{back}</div>;
  if (!flow && !table && !verdict && !board) {
    await restoreLastFilters("bank", "/ads/videos", searchParams as Record<string, unknown>);
    const [me, data] = await Promise.all([currentCaller(), loadBankPage()]);
    // the bank has no country filter of its own any more (the header's country is the one): an old saved `bcountry` is ignored, never a filter nobody can see
    const filters = { ...filtersOf({ ...searchParams, bcountry: undefined }), edges: data.edges };
    const limit = limitOf(searchParams.limit);
    // only the cards on screen read their script
    const onScreen = cardsFor(data.cards, filters).slice(0, limit);
    const scripts = await scriptsOf(onScreen.map((c) => c.id));
    // the cards on screen carry their script and its first line (the hook); the rest of the bank carries neither
    const cards = data.cards.map((c) => (scripts[c.id] ? { ...c, script: scripts[c.id]!, hook: hookOf(scripts[c.id]) } : c));
    return <BankPageView data={{ ...data, cards }} filters={filters} query={searchParams} limit={limit} canRun={!!me && !me.demo && can(me.role, "owner_only")} canAsk={!!me && !me.demo && can(me.role, "ads.propose")} />;
  }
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
  const here = flow ? "/ads/videos?view=flow" : "/ads/videos?view=board";
  if (board) {
    const [whole, me] = await Promise.all([loadBoard(), currentCaller()]);
    const board = boardOf(whole, keep);
    // T11 · D188: in the list of products with no market, each one shows what the site suggests and a confirm button (nothing is written before)
    const suggestions = unplacedMode ? await suggestForProducts(board.products.map((p) => ({ code: p.code, name: p.name }))) : [];
    const options = unplacedMode ? await countryChoices() : [];
    const unplaced = unplacedMode || choice === GENERAL ? 0 : whole.products.filter((p) => marketShows(homes.get(p.code) ?? null, choice) === "unplaced").length;
    return (
      <div className="space-y-4">
        {switcher}
        <CountryStrip count={unplaced} text={noProductMarketWords} href="/ads/videos?view=board&unplaced=1" />
        {unplacedMode ? <Link href="/ads/videos?view=board" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">رجوع للفيديوهات</Link> : null}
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
