import { AdsTab } from "@/components/dashboard/ads-tab";
import { DashboardTabs, type DashboardTab } from "@/components/dashboard/dashboard-tabs";
import { NumbersTab, type NumbersSearch } from "@/components/dashboard/numbers-tab";
import type { AdsSearch } from "@/components/ads/ads-screen";
import { Tabs } from "@/components/ui/tabs";
import { canOpenPath } from "@/core/roles";
import { ADS_TABS, NUMBERS_TABS } from "@/lib/nav";
import { currentCaller, requirePage } from "@/server/auth";

export const metadata = { title: "لوحة التحكم" };
export const dynamic = "force-dynamic";

type Search = NumbersSearch & AdsSearch & { tab?: string };

/**
 * لوحة التحكم (LEGO PARITY · P2/P4): the inner tabs «الأرقام» · «الإعلانات» (`?tab=numbers|ads`, the numbers by default) hold the numbers summary and the campaigns table exactly as they were. The
 * deeper tabs of each (products · confirmation and shipping · stock — videos · tests) keep their own addresses and are the second row of links.
 */
export default async function DashboardPage({ searchParams: searchParamsP }: { searchParams: Promise<Search> }) {
  await requirePage(["ads.view", "ops.view"]);
  const me = await currentCaller();
  const role = me?.role ?? "VIEWER";
  const search = await searchParamsP;
  // each tab is for the role that may open that screen (the numbers: ads or operations; the ads: the ads' place)
  const mayNumbers = canOpenPath(role, "/numbers");
  const mayAds = canOpenPath(role, "/ads");
  const tab: DashboardTab = search.tab === "ads" ? (mayAds ? "ads" : "numbers") : mayNumbers ? "numbers" : "ads";
  const items = [...(mayNumbers ? [{ key: "numbers" as const, label: "الأرقام" }] : []), ...(mayAds ? [{ key: "ads" as const, label: "الإعلانات" }] : [])];
  const deeper = (tab === "numbers" ? NUMBERS_TABS : ADS_TABS).filter((t) => canOpenPath(role, t.href.split("?")[0]!));
  return (
    <div className="space-y-4">
      <DashboardTabs active={tab} items={items} />
      {deeper.length > 1 ? <Tabs items={deeper} label={tab === "numbers" ? "الأرقام" : "الإعلانات"} keep={["market"]} /> : null}
      {tab === "numbers" ? <NumbersTab search={search} /> : <AdsTab searchParams={search} />}
    </div>
  );
}
