import { Suspense } from "react";
import Link from "next/link";
import { SectionSkeleton } from "@/components/home/home-sections";
import { PeriodSwitcher } from "@/components/numbers/period-switcher";
import { TeamPage } from "@/components/ops/ops-sections";
import { TEAM_PERIODS, TEAM_PERIOD_AR, teamCoversWords, teamPeriod } from "@/core/compare";
import { addDays, ammanKey } from "@/core/dates";
import { requirePage } from "@/server/auth";

export const metadata = { title: "الفريق" };
export const dynamic = "force-dynamic";

const OPTIONS = TEAM_PERIODS.map((p) => ({ value: p, label: TEAM_PERIOD_AR[p] }));

/**
 * الأرقام ← الفريق (step 10-A): each employee's confirmed and pulled orders over the chosen days, the reasons for rejection, the manager's comment and the owner's limits for the flags. The days come from the numbers' one control, with
 * «اليوم لهلق» as its own choice; it opens on the last seven days, which end yesterday like the other tabs. The numbers are the rows stored per person per day (the numbers push), so «اليوم» is as fresh as the last push — the page says so.
 * The rest of the old «التأكيد والشحن» (the road of an order, the leak, the shipping, the couriers) stays on its own address, linked from here until the owner says where each of them lives.
 */
export default async function NumbersTeamPage({ searchParams: searchParamsP }: { searchParams: Promise<{ p?: string; from?: string; to?: string }> }) {
  await requirePage("ops.view");
  const sp = await searchParamsP;
  const now = new Date();
  const w = teamPeriod(sp, now);
  return (
    <div className="space-y-6">
      <PeriodSwitcher period={w.period} from={w.from} to={w.to} yesterday={addDays(ammanKey(now), -1)} options={OPTIONS} covers={teamCoversWords(w)} />
      <Suspense fallback={<SectionSkeleton rows={2} />}>
        <TeamPage days={w} />
      </Suspense>
      <p className="text-base text-fg-muted">
        طريق الطلب والشحن والمندوبين:{" "}
        <Link href="/numbers/ops" className="inline-flex min-h-11 items-center font-semibold text-fg hover:underline">
          التأكيد والشحن بالتفصيل
        </Link>
      </p>
    </div>
  );
}
