import { TeamCardLive } from "@/components/home/team-card-live";
import { SectionTitle } from "@/components/ui/section-title";
import { TEAM_PERIOD_AR } from "@/core/compare";
import { can } from "@/core/roles";
import { currentCaller } from "@/server/auth";
import { loadTeamCard } from "@/server/team-card";

/** The four presets of the one day control, with the words of the numbers tab: the card has no picked range (that is on the tab). */
const OPTIONS = (["0", "1", "7", "30"] as const).map((p) => ({ value: p, label: TEAM_PERIOD_AR[p] }));

/**
 * «الفريق» on the home (step 10-C): each employee's pulled · confirmed · rate for the chosen days, from the same loader as the numbers tab (`loadTeamKept` = `loadTeam` kept 30 s, so the home's own redraws do not read the team's rows again), with the same
 * «آخر تعبئة» line. It opens on «اليوم لهلق» (the home's question is «شو بدّه مني اليوم؟»). The days are changed INSIDE the card (`TeamCardLive` asks `/api/team-numbers`), so a change of day does not run the office page again: no bundle, no map. One read per page
 * load, in its own boundary. Names only for a caller who may see people (`ops.people`); anyone else gets the team's total.
 */
export async function TeamHomeCard() {
  const me = await currentCaller();
  if (!me || !can(me.role, "ops.view")) return null;
  const initial = await loadTeamCard({}, me.role);
  return (
    <section className="min-w-0 space-y-3" data-tour="team-card" aria-label="الفريق">
      <SectionTitle href="/numbers/team" linkLabel="كل التفاصيل">
        الفريق
      </SectionTitle>
      <TeamCardLive initial={initial} options={OPTIONS} owner={!me.demo && can(me.role, "owner_only")} canOpen={can(me.role, "work.view")} />
    </section>
  );
}
