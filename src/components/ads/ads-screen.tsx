import { AdsView } from "@/components/ads/ads-view";
import { SpendSourceLine } from "@/components/ads/spend-source-note";
import { FxNotice } from "@/components/numbers/fx-notice";
import { countryChoices, selectedMarket } from "@/server/country";
import { suggestForCampaigns } from "@/server/market-confirm";
import { can } from "@/core/roles";
import { CountryStrip } from "@/components/tasks/country-strip";
import { NoMarketList, noMarketWords } from "@/components/ads/no-market-list";
import { isMarket } from "@/core/markets";
import { onlyAccount, resolveAccount, shareOfAccount, type Filters } from "@/core/ads-table";
import { loadAdsTable } from "@/lib/ads-table";
import { loadExperiments, loadLaunchOptions } from "@/lib/launch-view";
import { productMarketViews } from "@/core/ads-model";
import { loadSpendSource } from "@/lib/spend-source";
import { loadDataset } from "@/lib/source";
import { loadColumns } from "@/server/ads-prefs";
import { currentCaller } from "@/server/auth";
import { readVerdictSnapshot } from "@/server/verdict-snapshot";
import { snapFor } from "@/core/verdict-snapshot";
import { AdsFilterBar } from "@/components/ads/ads-filter-bar";
import { PERMISSION_AR } from "@/core/account-permission";
import { visibleAccount } from "@/core/hidden-accounts";
import { loadHiddenAccounts } from "@/server/hidden-accounts";
import { loadHiddenCampaigns } from "@/server/not-ours";

export interface AdsSearch {
  open?: string;
  product?: string;
  page?: string;
  kind?: string;
  status?: string;
  market?: string;
  country?: string;
  /** D339: `archive` = the campaigns that are not running and did not spend in the last 7 days, or are in a closed account */
  scope?: string;
  /** an ad account (its Meta id): only its campaigns */
  account?: string;
  /** D370: the tests tab's state filter */
  es?: string;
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
  const [loadedTable, ds, launchOptions, experiments, columns, hiddenAccounts, hiddenCampaigns] = await Promise.all([
    loadAdsTable(searchParams),
    loadDataset(),
    loadLaunchOptions(),
    loadExperiments(),
    loadColumns(caller && !caller.demo ? caller.id : null),
    loadHiddenAccounts(),
    loadHiddenCampaigns(),
  ]);
  // the accounts the owner hid (D354) are off the page: their rows, their chips and their launch choice — nothing in Meta changes
  const notOurs = new Set(hiddenCampaigns);
  const table = { ...loadedTable, rows: loadedTable.rows.filter((r) => visibleAccount(hiddenAccounts, r.account) && !notOurs.has(r.id)) };

  // the accounts as chips come from the launch options (already read here: one read of the accounts, not two)
  const accounts = launchOptions.accounts.filter((a) => visibleAccount(hiddenAccounts, a.metaId)).map((a) => ({ metaId: a.metaId, name: a.name, permission: a.permission }));
  const spendNote = await loadSpendSource(table.range).catch(() => null);

  const market = await selectedMarket(searchParams);
  // T11 · D182: the header's country is the market filter (its own «السوق» menu is gone). A campaign whose name and account say no market is not shown under a country by a guess: it is counted in the strip and listed by `?unplaced=1`.
  // step 11 · B: the account chips. An account the site does not know is «all» (never an empty table by a stale link)
  const account = resolveAccount(accounts, searchParams.account);
  const ofAccount = onlyAccount(table.rows, account);
  const noMarket = ofAccount.filter((r) => r.level === "campaign" && !r.market);
  const inMarket = market ? table.rows.filter((r) => r.market === market) : table.rows;
  const rowsHere = onlyAccount(inMarket, account);
  // the test-share gauge counts what is on screen: with an account chosen it is that account's campaigns (a spend with no rate keeps it unknown, as before)
  const share = shareOfAccount(table.rows, account, table.share, (table.missingRates ?? []).length > 0);
  // D339: only the campaigns of the scope in the address travel to the page (the archive is hundreds of old rows: it comes when it is asked for)
  const archive = searchParams.scope === "archive";
  const scopeCounts = { recent: ofAccount.filter((r) => r.recent !== false).length, archive: ofAccount.filter((r) => r.recent === false).length };
  const inScope = ofAccount.filter((r) => (archive ? r.recent === false : r.recent !== false));
  const verdicts = await readVerdictSnapshot().then((s) => snapFor(s, inScope)).catch(() => undefined);
  const scoped = { ...table, verdicts, scopeCounts, canRefreshVerdict: !!caller && !caller.demo && can(caller.role, "owner_only"), share, rows: inScope, products: market || account ? table.products.filter((p) => rowsHere.some((r) => r.product?.code === p.code)) : table.products, pages: market || account ? [...new Set(rowsHere.flatMap((r) => r.pages))].sort() : table.pages };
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
    archive: searchParams.scope === "archive",
  };

  const here = tab === "tests" ? "/ads/tests" : "/ads";
  // the tests of this market, and the state the bar asked for (its counts are under the market only)
  const ofMarket = experiments.filter((e) => (!market || e.market === market) && (!account || e.account === account));
  const expState = searchParams.es === "running" || searchParams.es === "done" || searchParams.es === "stopped" || searchParams.es === "planned" ? searchParams.es : "all";
  const expCounts = { running: 0, done: 0, stopped: 0, planned: 0 };
  for (const e of ofMarket) expCounts[e.status]++;
  const testsShown = ofMarket.filter((e) => expState === "all" || e.status === expState);
  if (searchParams.unplaced === "1") {
    // T11 · D188: each campaign with what the site suggests for it; the owner confirms (nothing is written before)
    const [items, options] = await Promise.all([suggestForCampaigns(noMarket.map((r) => r.id)), countryChoices()]);
    return <NoMarketList items={items} options={options} canConfirm={!!caller && !caller.demo && can(caller.role, "owner_only")} back={here} />;
  }
  return (
    <div className="space-y-4">
      {market ? <CountryStrip count={noMarket.length} text={noMarketWords} href={`${here}${here.includes("?") ? "&" : "?"}unplaced=1`} /> : null}
      <AdsFilterBar
        accounts={accounts.length > 1 || (accounts.length === 1 && accounts[0]!.permission === "read") ? accounts.map((a) => ({ value: a.metaId, label: `${a.name} · ${PERMISSION_AR[a.permission]} (${tab === "tests" ? experiments.filter((e) => (!market || e.market === market) && e.account === a.metaId).length : inMarket.filter((r) => r.account === a.metaId).length})` })) : []}
        account={account}
        shown={tab === "tests" ? testsShown.length : rowsHere.length}
        noun={tab === "tests" ? "اختبار" : "حملة"}
        {...(tab === "tests" ? { tests: { value: expState, counts: expCounts } } : {})}
      />
      {spendNote ? <SpendSourceLine note={spendNote} /> : null}
      <FxNotice codes={table.missingRates ?? []} />
      <AdsView key={`${market ?? "all"}-${account ?? "all"}`} table={scoped} accounts={accounts} columns={columns} filters={filters} products={products} initialTab={tab} openId={searchParams.open} launchOptions={launchOptions} experiments={testsShown} />
    </div>
  );
}
