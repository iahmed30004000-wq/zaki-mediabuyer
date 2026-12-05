import { AdsTab } from "@/components/dashboard/ads-tab";
import { DashboardTop } from "@/components/dashboard/dashboard-top";
import { DashboardTabs, type DashboardTab } from "@/components/dashboard/dashboard-tabs";
import { NumbersTab, type NumbersSearch } from "@/components/dashboard/numbers-tab";
import type { AdsSearch } from "@/components/ads/ads-screen";
import { RunTable } from "@/components/tasks/run-table";
import { digestRows } from "@/core/run-table";
import { SectionTitle } from "@/components/ui/section-title";
import { Tabs } from "@/components/ui/tabs";
import { homePlan } from "@/core/home";
import { can, canOpenPath } from "@/core/roles";
import { loadRunTable, type RunTableQuery } from "@/lib/run-table";
import { loadMorning } from "@/lib/today-view";
import { ADS_TABS, NUMBERS_TABS } from "@/lib/nav";
import { currentCaller, requirePage } from "@/server/auth";

export const metadata = { title: "لوحة التحكم" };
export const dynamic = "force-dynamic";

type Search = NumbersSearch & AdsSearch & RunTableQuery & { tab?: string };

/**
 * لوحة التحكم (LEGO PARITY · P2/P4): on top, the sections of the old home page (`DashboardTop`: ناطرين قرارك · الأهداف · وين كنا وكيف صرنا · الجاي اليوم · آخر النتائج); under them the inner tabs «الأرقام» ·
 * «الإعلانات» (`?tab=numbers|ads`, the numbers by default) hold the numbers summary and the campaigns table exactly as they were. The deeper tabs of each (products · confirmation and shipping · stock — videos · tests) keep their own addresses and are the second row of links.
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
  // D194: the two reads do not wait for each other (they used to run one after the other)
  const [morning, runs] = await Promise.all([loadMorning(), can(role, "work.view") ? loadRunTable(search, role) : Promise.resolve(null)]);
  // the table's chips change only the table: the tab and the market below stay
  const keep: Record<string, string> = {};
  for (const [k, v] of Object.entries(search)) if (typeof v === "string" && !k.startsWith("t")) keep[k] = v;
  if (typeof search.tab === "string") keep.tab = search.tab;
  // D197: with no chip picked, the dashboard shows the short table (problems · coming · the last 10); a picked chip shows its full table
  const picked = Object.keys(search).some((k) => k.startsWith("t") && k !== "tab" && typeof search[k as keyof Search] === "string");
  const short = runs && !picked ? digestRows(runs.rows) : null;
  return (
    <div className="space-y-6">
      <DashboardTop plan={homePlan(role)} morning={morning} />
      {runs ? (
        <section id="runs" className="scroll-mt-20 space-y-3">
          <SectionTitle href="/tasks/day?view=table" linkLabel="كل الجدول">
            جدول المهام
          </SectionTitle>
          <RunTable view={short ? { ...runs, rows: short.rows } : runs} path="/dashboard" keep={keep} variant="dashboard" hidden={short?.hidden ?? 0} />
        </section>
      ) : null}
      <div className="space-y-4">
        <DashboardTabs active={tab} items={items} />
        {deeper.length > 1 ? <Tabs items={deeper} label={tab === "numbers" ? "الأرقام" : "الإعلانات"} keep={["market"]} /> : null}
        {tab === "numbers" ? <NumbersTab search={search} /> : <AdsTab searchParams={search} />}
      </div>
    </div>
  );
}
