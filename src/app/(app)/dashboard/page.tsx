import { AdsTab } from "@/components/dashboard/ads-tab";
import { DashboardTop } from "@/components/dashboard/dashboard-top";
import { Fold } from "@/components/dashboard/fold";
import { ScrollTo } from "@/components/dashboard/scroll-to";
import {
  NumbersTab,
  type NumbersSearch,
} from "@/components/dashboard/numbers-tab";
import { RunsSection } from "@/components/dashboard/runs-section";
import { GoalsSection } from "@/components/goals/goals-section";
import { ResultsSection } from "@/components/home/home-sections";
import type { AdsSearch } from "@/components/ads/ads-screen";
import { Tabs } from "@/components/ui/tabs";
import {
  FOLD_TITLE,
  foldHref,
  openFolds,
  type DashSearch,
  type FoldId,
} from "@/core/dash-folds";
import { homePlan } from "@/core/home";
import { can, canOpenPath } from "@/core/roles";
import type { RunTableQuery } from "@/lib/run-table";
import { loadMorning } from "@/lib/today-view";
import { ADS_TABS, NUMBERS_TABS } from "@/lib/nav";
import { currentCaller, requirePage } from "@/server/auth";
import { timedPage } from "@/server/timing";

export const metadata = { title: "لوحة التحكم" };
export const dynamic = "force-dynamic";

type Search = NumbersSearch &
  AdsSearch &
  RunTableQuery & { tab?: string; open?: string } & DashSearch;

/**
 * لوحة التحكم (D199): the FIRST screen is short — the status bar, «ناطرين قرارك», four small numbers, the next three moments (`DashboardTop`) — and everything else is folded and NOT read until it is opened: the
 * goals, the last results, the tasks' table, «الأرقام بالتفصيل والمنتجات» and «الإعلانات والحملات». A fold is `?open=…` (src/core/dash-folds.ts), so the page works with no script, the back button and a shared link
 * keep what was open, and the old addresses still open what they opened (`?tab=ads`, a period, a chip of the table). Nothing was taken off the page: it moved into a fold.
 */
async function DashboardPage({
  searchParams: searchParamsP,
}: {
  searchParams: Promise<Search>;
}) {
  await requirePage(["ads.view", "ops.view"]);
  const me = await currentCaller();
  const role = me?.role ?? "VIEWER";
  const search = await searchParamsP;
  const plan = homePlan(role);
  const mayNumbers = canOpenPath(role, "/numbers");
  const mayAds = canOpenPath(role, "/ads");
  const mayRuns = can(role, "work.view");
  // each fold is for the role that may open that screen
  const allowed: FoldId[] = [
    ...(can(role, "work.view") ? (["goals"] as const) : []),
    ...(plan.tasks ? (["results"] as const) : []),
    ...(mayRuns ? (["runs"] as const) : []),
    ...(mayNumbers ? (["numbers"] as const) : []),
    ...(mayAds ? (["ads"] as const) : []),
  ];
  const open = openFolds(search, allowed);
  const morning = await loadMorning();
  const fold = (id: FoldId, hint?: string) => ({
    id,
    title: FOLD_TITLE[id],
    open: open.has(id),
    href: foldHref(search, id),
    ...(hint ? { hint } : {}),
  });
  const deeper = (tab: "numbers" | "ads") =>
    (tab === "numbers" ? NUMBERS_TABS : ADS_TABS).filter((t) =>
      canOpenPath(role, t.href.split("?")[0]!),
    );
  const numbersLinks = deeper("numbers");
  const adsLinks = deeper("ads");
  // the older addresses of the two screens (`?tab=ads`, `?tab=numbers`) bring that screen to the top
  const focus: FoldId | null =
    search.tab === "ads" && open.has("ads")
      ? "ads"
      : search.tab === "numbers" && open.has("numbers")
        ? "numbers"
        : null;
  return (
    <div className="min-w-0 space-y-4">
      {focus ? <ScrollTo id={focus} /> : null}
      <DashboardTop plan={plan} morning={morning} />
      <div className="min-w-0 space-y-3" data-tour="dash-folds">
        {allowed.includes("goals") ? (
          <Fold {...fold("goals")}>
            <GoalsSection where="home" />
          </Fold>
        ) : null}
        {allowed.includes("results") ? (
          <Fold {...fold("results")}>
            <ResultsSection />
          </Fold>
        ) : null}
        {allowed.includes("runs") ? (
          <Fold {...fold("runs")}>
            <RunsSection search={search} role={role} />
          </Fold>
        ) : null}
        {allowed.includes("numbers") ? (
          <Fold {...fold("numbers")}>
            {numbersLinks.length > 1 ? (
              <Tabs items={numbersLinks} label="الأرقام" keep={["market"]} />
            ) : null}
            <NumbersTab search={search} />
          </Fold>
        ) : null}
        {allowed.includes("ads") ? (
          <Fold {...fold("ads")}>
            {adsLinks.length > 1 ? (
              <Tabs items={adsLinks} label="الإعلانات" keep={["market"]} />
            ) : null}
            <AdsTab searchParams={search} />
          </Fold>
        ) : null}
      </div>
    </div>
  );
}

/** D205: this page's own loads show as `page` in the Server-Timing header */
export default timedPage(DashboardPage);
