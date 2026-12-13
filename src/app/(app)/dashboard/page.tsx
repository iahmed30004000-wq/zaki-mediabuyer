import { DashboardTop } from "@/components/dashboard/dashboard-top";
import { Fold } from "@/components/dashboard/fold";
import { RunsSection } from "@/components/dashboard/runs-section";
import { GoalsSection } from "@/components/goals/goals-section";
import { ResultsSection } from "@/components/home/home-sections";
import {
  FOLD_TITLE,
  foldHref,
  openFolds,
  type DashSearch,
  type FoldId,
} from "@/core/dash-folds";
import { homePlan } from "@/core/home";
import { can } from "@/core/roles";
import type { RunTableQuery } from "@/lib/run-table";
import { loadMorning } from "@/lib/today-view";
import { currentCaller, requirePage } from "@/server/auth";
import { dashMemo } from "@/server/dash-memo";

export const metadata = { title: "الأهداف والتشغيل" };
export const dynamic = "force-dynamic";

type Search = RunTableQuery & { open?: string } & DashSearch;

/**
 * الأهداف والتشغيل (D199 → v7 · step 7, D266): the second tab of «النتائج». The FIRST screen is short — the status bar, «بانتظار قرارك», four small numbers, the next three moments (`DashboardTop`) — and the rest is folded and NOT
 * read until it is opened: the goals, the last results and the tasks' table. A fold is `?open=…` (src/core/dash-folds.ts), so the page works with no script and a shared link keeps what was open. The dashboard's numbers and
 * its ads are pages of their own now (`/numbers`, `/ads`): `?tab=ads`, `?tab=numbers` and a period redirect there (next.config.mjs). Nothing was taken off the site: it moved.
 */
export default async function DashboardPage({
  searchParams: searchParamsP,
}: {
  searchParams: Promise<Search>;
}) {
  await requirePage(["ads.view", "ops.view"]);
  const me = await currentCaller();
  const role = me?.role ?? "VIEWER";
  const search = await searchParamsP;
  const plan = homePlan(role);
  const mayRuns = can(role, "work.view");
  // each fold is for the role that may open that screen
  const allowed: FoldId[] = [
    ...(can(role, "work.view") ? (["goals"] as const) : []),
    ...(plan.tasks ? (["results"] as const) : []),
    ...(mayRuns ? (["runs"] as const) : []),
  ];
  const open = openFolds(search, allowed);
  const morning = await dashMemo("morning", me, "", () => loadMorning());
  const fold = (id: FoldId, hint?: string) => ({
    id,
    title: FOLD_TITLE[id],
    open: open.has(id),
    href: foldHref(search, id),
    ...(hint ? { hint } : {}),
  });
  return (
    <div className="min-w-0 space-y-4">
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
      </div>
    </div>
  );
}
