/**
 * The team card's data (step 10-C), for the home's first paint and for the card's own redraw (`GET /api/team-numbers`): ONE function, so the two cannot differ. The days are one of the card's four presets (today · yesterday · seven · thirty) — they are kept 30 s
 * (`loadTeamKept`); a range anybody typed in the address is read fresh and never kept (it would fill the shared memo). Names only for a role with `ops.people`; any other role gets the team's one row, decided here, not by the screen.
 */
import { teamCoversWords, teamPeriod } from "@/core/compare";
import { ammanKey } from "@/core/dates";
import { isDemo } from "@/core/readiness";
import { can, type RoleKey } from "@/core/roles";

import { loadOpsRules, loadTeam, loadTeamKept, wholeTeam, type TeamRow } from "./ops";

export interface TeamCardData {
  period: string;
  from: string;
  to: string;
  /** «آخر 7 أيام · 07/12 – 13/12» */
  covers: string;
  rows: TeamRow[];
  filledAt: string | null;
  reachesToday: boolean;
  rules: { teamStaleMin: number | null; teamFillTask: string };
}

const PRESETS = new Set(["0", "1", "7", "30"]);

export async function loadTeamCard(q: { p?: string | null; from?: string | null; to?: string | null }, role: RoleKey, now = new Date()): Promise<TeamCardData> {
  const w = teamPeriod({ ...q, p: q.p ?? "0" }, now);
  const people = can(role, "ops.people");
  const read = PRESETS.has(w.period) ? loadTeamKept : loadTeam;
  const [team, rules] = await Promise.all([read(w, { people }), loadOpsRules()]);
  return { period: w.period, from: w.from, to: w.to, covers: teamCoversWords(w), rows: people ? team.rows : wholeTeam(team), filledAt: team.filledAt, reachesToday: w.to >= ammanKey(now), rules: { teamStaleMin: isDemo(process.env) ? null : rules.teamStaleMin, teamFillTask: rules.teamFillTask } };
}
