import Link from "next/link";
import { Num } from "@/components/mb/num";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pill } from "@/components/ui/pill";
import { noAnswerRate, teamFreshness, teamRateWhy, type OpsRules, type PersonFlag } from "@/core/ops";
import type { TeamData, TeamRow } from "@/server/ops";

/**
 * THE TEAM, AS A VIEW (step 10-C): the table, the «آخر تعبئة» line and the one row of a role that may not see names. No server import (only types): «الفريق» (the tab), the home card and its live redraw all draw the same thing from the same loader.
 */
const pctText = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const num = (v: number | null) => (v === null ? "—" : String(Math.round(v)));

const flagPill = (f: PersonFlag | null) => (f ? <Pill tone={f.tone}>{f.label}</Pill> : <span className="text-fg-muted">—</span>);

/**
 * When the team's numbers were last filled — said every time — and, when they are older than the owner's limit for a window that reaches today, «⚠️ الأرقام قديمة» with what to do: the task that fills them (the owner types its key in the limits under the team) or, until he does, where to
 * say it. The limit is his (`teamStaleMin`); nothing here is read live from the order system.
 */
export function TeamFresh({ filledAt, rules, reachesToday, owner, canOpen = true }: { filledAt: string | null; rules: Pick<OpsRules, "teamStaleMin" | "teamFillTask">; reachesToday: boolean; owner: boolean; /** may this role open a task page (`work.view`)? the link is for the ones who can */ canOpen?: boolean }) {
  const f = teamFreshness(filledAt, new Date(), rules.teamStaleMin, reachesToday);
  return (
    <div className="space-y-2">
      <p className="text-base text-fg-muted">{f.line}</p>
      {f.stale ? (
        <div role="status" className="space-y-1 rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg">
          <p className="font-semibold">⚠️ الأرقام قديمة</p>
          <p>
            🔧{" "}
            {rules.teamFillTask && canOpen ? (
              <Link href={`/tasks/${encodeURIComponent(rules.teamFillTask)}`} className="inline-flex min-h-11 items-center font-semibold hover:underline">
                افتح المهمة اللي بتعبّي أرقام الفريق وشغّلها
              </Link>
            ) : rules.teamFillTask ? (
              "المهمة اللي بتعبّي أرقام الفريق محدّدة؛ اطلب من المسؤول يشغّلها."
            ) : owner ? (
              "اكتب مفتاح المهمة اللي بتعبّي أرقام الفريق بآخر هالصفحة (حدود الشارات)."
            ) : (
              "المالك بيحدّد أي مهمة بتعبّي أرقام الفريق."
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** The team table: a row per person, or one row for the whole team when the caller may not see names (the loader decides, not this table). */
export function TeamTable({ rows }: { rows: TeamRow[] }) {
  const cols: Column<TeamRow>[] = [
    { key: "name", header: "الموظف", cell: (r) => <span className="font-bold text-fg">{r.name}</span> },
    { key: "claims", header: "مسكات", numeric: true, cell: (r) => num(r.claims) },
    { key: "confirmed", header: "مؤكد", numeric: true, cell: (r) => num(r.confirmed) },
    { key: "rate", header: "نسبة التأكيد", numeric: true, cell: (r) => (r.confirmRate === null ? "—" : <span className="inline-flex flex-col items-end"><Num value={Math.round(r.confirmRate * 100)} unit="%" term="teamConfirmRate" /><span className="text-sm text-fg-muted">{teamRateWhy(r)}</span></span>) },
    { key: "noAnswer", header: "ما ردّ", numeric: true, cell: (r) => (r.noAnswer === null ? "—" : `${r.noAnswer} (${pctText(r.noAnswerRate)})`) },
    { key: "stuck", header: "عالق +48", numeric: true, cell: (r) => num(r.stuck48h) },
    { key: "flag", header: "الوضع", cell: (r) => flagPill(r.flag) },
  ];
  return <DataTable columns={cols} rows={rows} rowKey={(r) => r.key} label="فريق التأكيد" />;
}

/** One row for the whole team, for a role that may not see names. */
export const wholeTeam = (t: TeamData): TeamRow[] =>
  t.total.claims === null && t.total.confirmed === null ? [] : [{ key: "all", name: "كل الفريق", claims: t.total.claims, confirmed: t.total.confirmed, rejected: t.total.rejected, confirmRate: t.total.confirmRate, noAnswer: t.total.noAnswer, noAnswerRate: noAnswerRate({ claims: t.total.claims, noAnswer: t.total.noAnswer }), firstClaimSec: null, stuck48h: t.total.stuck48h, reactivated: null, daysOfData: 0, flag: null }];


