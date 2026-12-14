import { PeriodSwitcher } from "@/components/numbers/period-switcher";
import { TeamFresh, TeamTable, mayNames } from "@/components/ops/ops-sections";
import { SectionTitle } from "@/components/ui/section-title";
import { TEAM_PERIODS, TEAM_PERIOD_AR, teamCoversWords, teamPeriod } from "@/core/compare";
import { addDays, ammanKey } from "@/core/dates";
import { can } from "@/core/roles";
import { currentCaller } from "@/server/auth";
import { loadOpsRules, loadTeamKept, type TeamData, type TeamRow } from "@/server/ops";

const OPTIONS = TEAM_PERIODS.map((p) => ({ value: p, label: TEAM_PERIOD_AR[p] }));

/** One row for the whole team, for a role that may not see names. */
const wholeRow = (t: TeamData): TeamRow[] =>
  t.total.claims === null && t.total.confirmed === null
    ? []
    : [{ key: "all", name: "كل الفريق", claims: t.total.claims, confirmed: t.total.confirmed, rejected: t.total.rejected, confirmRate: t.total.confirmRate, noAnswer: t.total.noAnswer, noAnswerRate: null, firstClaimSec: null, stuck48h: t.total.stuck48h, reactivated: null, daysOfData: 0, flag: null }];

/**
 * «الفريق» on the home (step 10-C): each employee's pulled · confirmed · rate for the chosen days — the same loader as the numbers tab (`loadTeamKept` is `loadTeam` kept for 30 seconds, so a live redraw of the home does not read
 * the team's rows again), the same control (it opens on «اليوم لهلق», the home's question being «شو بدّه مني اليوم؟») and the same «آخر تعبئة» line. Names only for a caller who may see people (`ops.people`); anyone else gets the team's total. It is one
 * read, once per page load or change of day, in its own boundary: a change of day does not load the office again.
 */
export async function TeamHomeCard({ search }: { search: { p?: string; from?: string; to?: string } }) {
  const me = await currentCaller();
  if (!me || !can(me.role, "ops.view")) return null;
  const now = new Date();
  const w = teamPeriod({ ...search, p: search.p ?? "0" }, now);
  const people = await mayNames();
  const [team, rules] = await Promise.all([loadTeamKept(w, { people }), loadOpsRules()]);
  const shown = people ? team.rows : wholeRow(team);
  return (
    <section className="min-w-0 space-y-3" data-tour="team-card" aria-label="الفريق">
      <SectionTitle href="/numbers/team" linkLabel="كل التفاصيل">
        الفريق
      </SectionTitle>
      <PeriodSwitcher period={w.period} from={w.from} to={w.to} yesterday={addDays(ammanKey(now), -1)} options={OPTIONS} covers={teamCoversWords(w)} keep="all" fallback="0" />
      <TeamFresh filledAt={team.filledAt} rules={rules} reachesToday={w.to >= ammanKey(now)} owner={!me.demo && can(me.role, "owner_only")} />
      {shown.length ? (
        <TeamTable rows={shown} />
      ) : (
        <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">ما في أرقام للفريق بهالأيام. لما Claude يبعتها بتظهر هون.</p>
      )}
    </section>
  );
}
