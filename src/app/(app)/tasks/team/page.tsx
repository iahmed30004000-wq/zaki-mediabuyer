import { CountryStrip } from "@/components/tasks/country-strip";
import { countUnplaced } from "@/server/country-assign";
import { selectedCountry } from "@/server/country";
import { TasksBoard } from "@/components/tasks/tasks-board";
import { TeamNumbersPanel } from "@/components/tasks/team-numbers";
import { can } from "@/core/roles";
import { loadTasksCustom } from "@/lib/ui-view";
import { currentCaller, requirePage } from "@/server/auth";
import { taskKeysFor } from "@/server/directory";
import { listTasks } from "@/server/tasks";
import { teamNumbers } from "@/server/workspace-setup";

export const metadata = { title: "مهام الفريق" };
export const dynamic = "force-dynamic";

/** المهام ← مهام الفريق: who does what and by when, on one line each — any task an agent asks for lands here too. Grouped by person (the late ones first), or the five columns. The same board as before, at its new address. */
export default async function TasksTeamPage({ searchParams: searchParamsP }: { searchParams: Promise<{ board?: string; country?: string; market?: string }> }) {
  await requirePage(["tasks.own", "tasks.manage"]);
  const searchParams = await searchParamsP;
  const now = new Date();
  const me = await currentCaller();
  const keys = me ? await taskKeysFor(me) : []; // no caller: no tasks
  // T11 · D179: the header's country filters the board; what has no country is counted in the strip
  const [country, unplaced] = await Promise.all([selectedCountry(searchParams), countUnplaced()]);
  const tasks = await listTasks({ limit: 300, doneWithinDays: 14, country, ...(keys ? { assigneeIn: keys } : {}) }, now);
  const custom = await loadTasksCustom(tasks.map((t) => t.id));
  // a Workspace that is down or slow never holds this page back: no numbers, the board as it is
  const wait = new Promise<never[]>((r) => setTimeout(() => r([]), 4_000));
  const numbers = me && !me.demo ? await Promise.race([teamNumbers(keys).catch(() => []), wait]) : [];
  return (
    <div className="space-y-3">
      <CountryStrip count={unplaced} />
      <TeamNumbersPanel rows={numbers} />
      <TasksBoard initial={tasks} canEdit={!!me && can(me.role, "tasks.manage") && !me.demo} nowIso={now.toISOString()} custom={custom} initialBoard={/^[a-z0-9_-]{1,40}$/i.test(searchParams.board ?? "") ? searchParams.board : undefined} />
    </div>
  );
}
