import { AdsView } from "@/components/ads/ads-view";
import { SpendSourceLine } from "@/components/ads/spend-source-note";
import { FxNotice } from "@/components/numbers/fx-notice";
import { countryChoices, selectedMarket } from "@/server/country";
import { suggestForCampaigns } from "@/server/market-confirm";
import { can } from "@/core/roles";
import { CountryStrip } from "@/components/tasks/country-strip";
import { NoMarketList, noMarketWords } from "@/components/ads/no-market-list";
import { isMarket } from "@/core/markets";
import type { Filters } from "@/core/ads-table";
import { loadAdsTable } from "@/lib/ads-table";
import { loadExperiments, loadLaunchOptions } from "@/lib/launch-view";
import { productMarketViews } from "@/core/ads-model";
import { loadSpendSource } from "@/lib/spend-source";
import { loadDataset } from "@/lib/source";
import { loadColumns } from "@/server/ads-prefs";
import { currentCaller } from "@/server/auth";

export interface AdsSearch {
  open?: string;
  product?: string;
  page?: string;
  kind?: string;
  status?: string;
  market?: string;
  country?: string;
  /** T11 · D182: `1` lists the campaigns that have no market */
  unplaced?: string;
  d?: string;
  from?: string;
  to?: string;
}

/**
 * The ads table and its views, built on the server (every number through the calculator) and handed as plain rows to the client view.
 * `tab` says which of the three the address is: the products (the dashboard for now), the campaigns, or the tests.
 */
export async function AdsScreen({ tab, searchParams }: { tab: "products" | "campaigns" | "tests"; searchParams: AdsSearch }) {
  const caller = await currentCaller();
  const [table, ds, launchOptions, experiments, columns] = await Promise.all([
    loadAdsTable(searchParams),
    loadDataset(),
    loadLaunchOptions(),
    loadExperiments(),
    loadColumns(caller && !caller.demo ? caller.id : null),
  ]);

  const spendNote = await loadSpendSource(table.range).catch(() => null);

  const market = await selectedMarket(searchParams);
  // T11 · D182: the header's country is the market filter (its own «السوق» menu is gone). A campaign whose name and account say no market is not shown under a country by a guess: it is counted in the strip and listed by `?unplaced=1`.
  const noMarket = table.rows.filter((r) => r.level === "campaign" && !r.market);
  const rowsHere = market ? table.rows.filter((r) => r.market === market) : table.rows;
  const scoped = { ...table, products: market ? table.products.filter((p) => rowsHere.some((r) => r.product?.code === p.code)) : table.products, pages: market ? [...new Set(rowsHere.flatMap((r) => r.pages))].sort() : table.pages };
  // v6 · P11: «حسب المنتج» is a line per product AND market — a product in two markets is never folded into one
  const products = productMarketViews(ds)
    .filter((v) => !market || v.market === market)
    .map((v) => ({ key: v.key, code: v.product.code, name: v.name, market: v.market, stockDays: v.product.stockDays, view: v.view, targets: v.targets }));

  // the filters live in the address: Back, a refresh and a shared link keep them
  const filters: Filters = {
    product: searchParams.product || null,
    page: searchParams.page || null,
    kind: searchParams.kind === "test" || searchParams.kind === "scale" ? searchParams.kind : "all",
    status: searchParams.status || null,
    market,
  };

  const here = tab === "tests" ? "/ads/tests" : "/dashboard?tab=ads";
  if (searchParams.unplaced === "1") {
    // T11 · D188: each campaign with what the site suggests for it; the owner confirms (nothing is written before)
    const [items, options] = await Promise.all([suggestForCampaigns(noMarket.map((r) => r.id)), countryChoices()]);
    return <NoMarketList items={items} options={options} canConfirm={!!caller && !caller.demo && can(caller.role, "owner_only")} back={here} />;
  }
  return (
    <div className="space-y-4">
      {market ? <CountryStrip count={noMarket.length} text={noMarketWords} href={`${here}${here.includes("?") ? "&" : "?"}unplaced=1`} /> : null}
      {spendNote ? <SpendSourceLine note={spendNote} /> : null}
      <FxNotice codes={table.missingRates ?? []} />
      <AdsView key={market ?? "all"} table={scoped} columns={columns} filters={filters} products={products} initialTab={tab} openId={searchParams.open} launchOptions={launchOptions} experiments={experiments.filter((e) => !market || e.market === market)} />
    </div>
  );
}
