import { InboxCard } from "@/components/inbox/inbox-card";
import { LiveRefresh } from "@/components/tasks/live";
import { Office } from "@/components/tasks/office";
import { SectionTitle } from "@/components/ui/section-title";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import { countInbox, loadInbox } from "@/server/inbox";
import { loadOffice } from "@/server/office";
import { loadWorldSnapshot } from "@/server/world-snapshot";

export const metadata = { title: "المكتب" };
export const dynamic = "force-dynamic";

/**
 * المكتب (LEGO PARITY · P2): THE OFFICE — who is working now, drawn as desks (the agents two to a row, the people three), with three counters and «ناطرين قرارك» (the decision cards) on top. It is
 * what «المهام ← هلق» showed above its lanes; the lanes stayed in «المهام». The page follows what is going on by itself (the live answer every 5 seconds while a run is going) and the office reads itself
 * again too; pull down at the top to refresh.
 */
export default async function OfficePage() {
  await requirePage("work.view");
  const me = await currentCaller();
  const [office, decisions, decisionCount] = await Promise.all([loadOffice(), me ? loadInbox(me, { limit: 3 }).catch(() => []) : Promise.resolve([]), me ? countInbox(me).catch(() => 0) : Promise.resolve(0)]);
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
            <section aria-label="ناطرين قرارك" className="space-y-3" data-tour="pending">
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
    </div>
  );
}
