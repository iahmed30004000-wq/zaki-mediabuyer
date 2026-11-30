import Link from "next/link";
import { InboxCard } from "@/components/inbox/inbox-card";
import { LiveRefresh } from "@/components/tasks/live";
import { NowLanes } from "@/components/tasks/now-lanes";
import { Office } from "@/components/tasks/office";
import { SectionTitle } from "@/components/ui/section-title";
import { can } from "@/core/roles";
import { loadNow } from "@/lib/tasks-view";
import { currentCaller, requirePage } from "@/server/auth";
import { taskKeysFor } from "@/server/directory";
import { countInbox, loadInbox } from "@/server/inbox";
import { loadOffice } from "@/server/office";
import { loadWorldSnapshot } from "@/server/world-snapshot";

export const metadata = { title: "المهام" };
export const dynamic = "force-dynamic";

/**
 * المهام ← هلق (LEGO · L5): THE OFFICE — who is working now, drawn as desks (the agents two to a row, the people three), with three counters and «ناطرين قرارك» (the decision cards) on top. Under it
 * everything «هلق» ever showed stays: the lanes — what waits for somebody, what was missed, what is going, what comes today, what the team owes, what finished. The page follows what is going on by itself
 * (the live answer every 5 seconds while a run is going) and the office reads itself again too; pull down at the top to refresh.
 */
export default async function TasksPage() {
  await requirePage("work.view");
  const me = await currentCaller();
  const keys = me ? await taskKeysFor(me) : [];
  const [data, office, decisions, decisionCount] = await Promise.all([loadNow({ taskKeys: keys }), loadOffice(), me ? loadInbox(me, { limit: 3 }).catch(() => []) : Promise.resolve([]), me ? countInbox(me).catch(() => 0) : Promise.resolve(0)]);
  const owner = !!me && !me.demo && can(me.role, "owner_only");
  const world = await loadWorldSnapshot(new Date(), office).catch(() => null);
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <Office
        initial={office}
        world={world}
        canEdit={owner}
        decisions={
          decisions.length ? (
            <section aria-label="ناطرين قرارك" className="space-y-3">
              <SectionTitle href="/inbox" linkLabel="كل القرارات">
                ناطرين قرارك
                <span className="ms-2 rounded-full bg-warn px-2.5 py-0.5 align-middle font-display text-base font-bold tabular-nums text-warn-fg">{Math.max(decisionCount, decisions.length)}</span>
              </SectionTitle>
              {decisions.map((d) => (
                <InboxCard key={d.id} item={d} compact />
              ))}
            </section>
          ) : null
        }
      />
      <section aria-label="الشغل الجاري" className="space-y-4">
        <SectionTitle hint="كل اللي كان بـ«هلق»: الواقف والشغّال والجاي والخالص">الشغل الجاري</SectionTitle>
        {data.needs > 0 ? (
          <p role="status" className="text-base font-bold text-warn">
            {data.needs === 1 ? "مهمة وحدة بدها حدا" : `${data.needs} مهام بدها حدا`}
          </p>
        ) : null}
        <NowLanes data={data} canControl={!!me && !me.demo && can(me.role, "work.control")} />
        <Link href="/tasks/all" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
          كل المهام
        </Link>
      </section>
    </div>
  );
}
