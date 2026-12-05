import { RunTable } from "@/components/tasks/run-table";
import { isChip } from "@/core/dash-folds";
import { digestRows } from "@/core/run-table";
import { loadRunTable, type RunTableQuery } from "@/lib/run-table";
import type { RoleKey } from "@/core/roles";

/**
 * «جدول المهام» on the dashboard — inside its fold, so it is read only when opened (D199). With no chip picked it is the short table (problems · coming · the last 10); a picked chip shows its full table (D197).
 * The chips change only the table: the period and the market of the numbers stay in the address.
 */
export async function RunsSection({ search, role }: { search: RunTableQuery & Record<string, string | string[] | undefined>; role: RoleKey }) {
  const runs = await loadRunTable(search, role);
  const keep: Record<string, string> = {};
  for (const [k, v] of Object.entries(search)) if (typeof v === "string" && !isChip(k)) keep[k] = v;
  if (typeof search.tab === "string") keep.tab = search.tab;
  const picked = Object.keys(search).some((k) => isChip(k) && typeof search[k] === "string");
  const short = !picked ? digestRows(runs.rows) : null;
  return <RunTable view={short ? { ...runs, rows: short.rows } : runs} path="/dashboard" keep={keep} variant="dashboard" hidden={short?.hidden ?? 0} />;
}
