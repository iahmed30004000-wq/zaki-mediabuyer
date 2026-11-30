import { Panel } from "@/components/mb/section";
import type { TeamNumbers } from "@/server/workspace-setup";

const N = ({ label, value }: { label: string; value: string }) => (
  <span className="whitespace-nowrap text-sm text-fg-muted">
    {label} <span dir="ltr" className="font-semibold tabular-nums text-fg">{value}</span>
  </span>
);

/** The numbers of each matched person, as «لوحة المالك» of Workspace counts them (the last 14 days) — read, never counted again here. */
export function TeamNumbersPanel({ rows }: { rows: TeamNumbers[] }) {
  if (!rows.length) return null;
  return (
    <Panel className="space-y-2">
      <p className="text-base font-bold text-fg">أرقام الفريق من الورك سبيس · آخر 14 يوم</p>
      <ul className="m-0 list-none divide-y divide-border p-0">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
            <span className="min-w-0 flex-1 text-base font-semibold text-fg">{r.name}</span>
            <N label="خلّص" value={String(r.stats.completed)} />
            <N label="مفتوحة" value={String(r.stats.open)} />
            <N label="متأخرة" value={String(r.stats.overdue)} />
            <N label="بوقتها" value={r.stats.onTimePercent === null ? "—" : `${r.stats.onTimePercent}%`} />
            {r.stats.link ? (
              <a href={r.stats.link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm text-accent hover:underline">
                صفحته بالورك سبيس
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
