import Link from "next/link";
import { Fold } from "@/components/ui/fold";
import { CardsPanel } from "@/components/ads/groups/cards-panel";
import { GroupFiltersBar } from "@/components/ads/groups/group-filters";
import { GroupsView } from "@/components/ads/groups/groups-view";
import { FxNotice } from "@/components/numbers/fx-notice";
import { parseResultRules, resultOf, isUnfair, type ResultRules } from "@/core/ad-results";
import { activeGroupFilters, filterGroups, groupBarCounts, groupFiltersOf, groupSortOf, groupsOf, metaUrlOf, orderGroups, totalsOf, type GroupView, type VideoView } from "@/core/ad-groups";
import { readOnlyAccountOf } from "@/core/ads-table";
import { visibleAccount } from "@/core/hidden-accounts";
import { loadAdsTable } from "@/lib/ads-table";
import { loadLaunchOptions } from "@/lib/launch-view";
import type { AdsSearch } from "@/components/ads/ads-screen";
import { loadVideoCosts } from "@/server/ads-videos";
import { lastRaiseBefore, resumableIds } from "@/server/ads-history";
import { loadPagePrefs } from "@/server/ads-page-prefs";
import { currentCaller } from "@/server/auth";
import { loadHiddenAccounts } from "@/server/hidden-accounts";
import { loadHiddenCampaigns } from "@/server/not-ours";
import { getSetting } from "@/server/settings";
import { defaultView, pageOfQuery, paged } from "@/core/ad-groups-page";
import { selectedMarket } from "@/server/country";

export interface AdGroupsSearch extends AdsSearch {
  acct?: string;
  cn?: string;
  st?: string;
  vd?: string;
  camp?: string;
  /** the page of the list (D366) */
  pg?: string;
  /** D370: the sort of the bar */
  srt?: string;
  /** «all»: the stopped groups and the ones that spent nothing are shown too */
  sh?: string;
  view?: string;
  /** the way to look at the cards: `wheel` = the turning wheel */
  vw?: string;
}

const videoLabel = (name: string, v: { product: string; number: number } | null) => (v ? `V${v.number}` : name);

/**
 * الإعلانات (D356, the owner's design 17/12): the date at the top (always, every number is on it), the small cards (his to edit), the dropdown filters in two rows, and below them a card per AD SET — a campaign is only a filter. The numbers are the table's own (the
 * calculator's); the limits that give «ناجحة / فاشلة» are his rules and the video results' are his settings (`ads.results`); nothing is fixed in a screen. The older table (with «إطلاق») stays one line below.
 */
export async function AdGroupsScreen({ searchParams }: { searchParams: AdGroupsSearch }) {
  const caller = await currentCaller();
  // the shared calendar writes `from` and `to`; the table's own reader wants `d=custom` with them
  const custom = typeof searchParams.from === "string" && typeof searchParams.to === "string" && !searchParams.d;
  const [table, launch, hiddenAccounts, hiddenCampaigns, prefs, resultsRaw] = await Promise.all([
    loadAdsTable(custom ? { ...searchParams, d: "custom" } : searchParams),
    loadLaunchOptions(),
    loadHiddenAccounts(),
    loadHiddenCampaigns(),
    loadPagePrefs(caller && !caller.demo ? caller.id : null),
    getSetting("ads.results").catch(() => null),
  ]);
  const rules: ResultRules = parseResultRules(resultsRaw);
  // the default is what runs or stopped in the last days; the old campaigns are one choice of the state dropdown away («أرشيف»)
  const archive = searchParams.st === "archive";
  const notOurs = new Set(hiddenCampaigns);
  const rows = table.rows.filter((r) => visibleAccount(hiddenAccounts, r.account) && !notOurs.has(r.id) && (archive ? r.recent === false : r.recent !== false));
  const accounts = launch.accounts.filter((a) => visibleAccount(hiddenAccounts, a.metaId)).map((a) => ({ metaId: a.metaId, name: a.name, permission: a.permission }));
  // the header's country is the ONE country filter of the site (D178): the cards, the numbers on top and the counts follow it («عام» = every country); the page has no country dropdown of its own
  const market = await selectedMarket(searchParams);
  const all = groupsOf(rows, { target: table.target }).filter((g) => !market || g.market === market);
  const filters = { ...groupFiltersOf(searchParams), country: "all" as const };
  const hidden = new Set(prefs.hidden);
  const filtered = filterGroups(all, filters, hidden);
  const sort = groupSortOf(searchParams.srt);
  const bar = groupBarCounts(all, filters, hidden);
  // D366: the list shows what RUNS and spent; the stopped ones and the ones that spent nothing are one button away; the numbers on top still stand on everything the filters pass
  const view = defaultView(filtered, { state: filters.state, showAll: searchParams.sh === "all" || filters.verdict !== "all", pinned: prefs.pinned });
  const page = paged(orderGroups(view.shown, prefs.pinned, sort), pageOfQuery(searchParams.pg), prefs.perPage);
  const shown = page.rows;
  const names = new Map(table.products.map((p) => [p.code, p.name]));
  const totals = totalsOf(filtered, names);
  // the extra reads are for the cards that run (a stopped card is one short line): the video costs, the budget before the last raise and the stops the site can undo
  const live = shown.filter((g) => g.running);
  const [costs, raised, resumable] = await Promise.all([
    loadVideoCosts(live.flatMap((g) => g.videos.map((v) => ({ id: v.id, video: v.video, market: g.market }))), rules.recentDays ?? 0).catch(() => new Map()),
    lastRaiseBefore(new Map(live.map((g) => [g.id, g.budget]))).catch(() => new Map<string, number>()),
    resumableIds(shown.flatMap((g) => [g.id, ...g.videos.map((v) => v.id)])).catch(() => new Set<string>()),
  ]);
  const activeFilters = activeGroupFilters(filters) + (sort !== "spend" ? 1 : 0);
  const accountName = new Map(accounts.map((a) => [a.metaId, a.name]));
  const launchCurrency = new Map(launch.accounts.map((a) => [a.metaId, a.currency]));
  const views: GroupView[] = shown.map((g) => ({
    ...g,
    videos: g.videos.map((v): VideoView => {
      const c = costs.get(v.id) ?? { since: null, recent: null };
      const trend = c.since === null || c.recent === null || c.since === c.recent ? null : c.recent < c.since ? "down" : "up";
      return { id: v.id, label: videoLabel(v.name, v.video), running: v.status === "active" || v.status === "learning", spend: v.spend, since: { cost: c.since, result: resultOf(c.since, rules) }, recent: { cost: c.recent, result: resultOf(c.recent, rules) }, trend, unfair: isUnfair(v.spend, g.spend, rules), canResume: resumable.has(v.id) };
    }),
    accountName: g.account ? (accountName.get(g.account) ?? null) : null,
    readOnly: readOnlyAccountOf(accounts, g.account)?.name ?? null,
    lastRaiseBefore: raised.get(g.id) ?? null,
    metaUrl: metaUrlOf(g.account, g.id),
    canResume: resumable.has(g.id),
    dollars: launchCurrency.get(g.account ?? "") === "USD",
    canScale: g.canScale && launchCurrency.get(g.account ?? "") === "USD",
    pinned: prefs.pinned.includes(g.id),
  }));
  const products = [...new Map(all.filter((g) => g.productCode).map((g) => [g.productCode as string, { code: g.productCode as string, name: names.get(g.productCode as string) ?? (g.productCode as string) }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const campaigns = [...new Map(all.map((g) => [g.campaignId, { id: g.campaignId, name: g.campaignName }])).values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300);
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold text-fg">الإعلانات</h1>
      </header>
      <p className="text-base font-bold text-fg">الفترة: <span dir="ltr" className="tabular-nums">{table.label}</span> — كل الأرقام تحتها على هالأيام</p>
      <FxNotice codes={table.missingRates ?? []} />
      <Fold id="ads.cards" title="الأرقام"><CardsPanel cards={prefs.cards} totals={totals} perPage={prefs.perPage} /></Fold>
      <Fold id="ads.filters" tour="ads-filters" title="الفلاتر" extra={activeFilters ? `(${activeFilters} شغّالة)` : undefined}><GroupFiltersBar f={filters} o={{ accounts, products, campaigns }} count={page.total} bar={bar} sort={sort} range={{ from: table.range.from, to: table.range.to }} today={table.today} /></Fold>
      <GroupsView key={`${prefs.hidden.join(",")}|${prefs.pinned.join(",")}`} groups={views} hidden={prefs.hidden} pinnedAll={prefs.pinned} days={rules.recentDays ?? 0} wheel={searchParams.vw === "wheel"} page={page.page} pages={page.pages} total={page.total} readOnlyNames={[...new Set(view.shown.flatMap((g) => { const n = readOnlyAccountOf(accounts, g.account)?.name; return n ? [n] : []; }))]} stoppedKept={view.kept} showAll={searchParams.sh === "all"} productOptions={table.products.map((p) => ({ code: p.code, name: p.name })).sort((a, b) => a.name.localeCompare(b.name))} />
      <p className="text-base text-fg-muted">
        الجدول القديم (فيه «إطلاق حملة» والأعمدة):{" "}
        <Link href="/ads?view=table" className="font-semibold text-info hover:underline">افتحو</Link>
      </p>
    </div>
  );
}
