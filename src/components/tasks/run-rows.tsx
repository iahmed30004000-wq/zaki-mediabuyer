"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pill } from "@/components/ui/pill";
import { durationOf, stampOf, TABLE_TONE, type TableRow } from "@/core/run-table";
import { costText } from "@/core/brain";
import { cn } from "@/lib/utils";

const num = (n: number | null) => (n === null ? "—" : `#${String(n).padStart(2, "0")}`);
const dim = (r: TableRow) => (r.state === "off" ? "opacity-60" : "");
/** when it started, or — for one that never did — when it was due */
const startText = (r: TableRow) => (r.started ? stampOf(r.started) : r.planned ? `موعدها ${stampOf(r.planned)}` : "—");
const Badge = ({ r }: { r: TableRow }) => <Pill tone={TABLE_TONE[r.state]}>{r.word}</Pill>;

const WIDE = "(min-width: 768px)";
const subscribe = (on: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", on);
  return () => m.removeEventListener("change", on);
};

/**
 * D197: the rows of «جدول المهام», drawn ONCE — a table from `md` up, two lines a row on a phone. They used to be drawn three times (the table, its own cards under it, and the phone list) and hidden by CSS, which put ~1.5 MB of
 * markup on the dashboard. The server draws the phone list (the screen the owner uses); a wide screen swaps to the table when the page wakes up.
 */
export function RunRows({ rows, variant }: { rows: TableRow[]; variant: "day" | "dashboard" }) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => false);
  if (wide) {
    const cols: Column<TableRow>[] = [
      { key: "n", header: "#", cell: (r) => <span dir="ltr" className={cn("tabular-nums text-fg-muted", dim(r))}>{num(r.number)}</span> },
      { key: "name", header: "المهمة", cell: (r) => <Link href={r.href} className={cn("inline-flex min-h-11 items-center font-semibold text-fg hover:underline", dim(r))}>{r.name}</Link> },
      ...(variant === "day"
        ? [{ key: "on", header: "فعّالة", cell: (r: TableRow) => (r.enabled ? <span aria-label="فعّالة">✓</span> : <span className="text-fg-muted">✗ مطفية</span>) }]
        : [{ key: "who", header: "مين", cell: (r: TableRow) => <span className={dim(r)}>{r.who}</span> }]),
      { key: "state", header: "الحالة", cell: (r) => <Badge r={r} /> },
      { key: "broke", header: "شو تعطّل", cell: (r) => (r.broke ? <span className="text-sm text-fg">{r.broke}</span> : <span className="text-fg-muted">—</span>) },
      { key: "start", header: "البدء", cell: (r) => <span className={cn("whitespace-nowrap text-sm", dim(r))}>{startText(r)}</span> },
      { key: "end", header: "الانتهاء", cell: (r) => <span className="whitespace-nowrap text-sm">{stampOf(r.ended)}</span> },
      { key: "dur", header: "المدة", cell: (r) => <span className="whitespace-nowrap text-sm">{durationOf(r.minutes)}</span> },
      // the column is there only when something was paid for in these rows
      ...(rows.some((r) => r.costUsd) ? [{ key: "cost", header: "الكلفة", cell: (r: TableRow) => <span dir="ltr" className="whitespace-nowrap text-sm tabular-nums">{costText(r.costUsd)}</span> }] : []),
    ];
    return <DataTable tableOnly columns={cols} rows={rows} rowKey={(r) => r.id} label="جدول المهام" />;
  }
  return (
    <ul className="m-0 list-none divide-y divide-border rounded-card border border-border bg-surface-1 p-0" aria-label="جدول المهام">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={r.href} className={cn("block min-h-11 px-3 py-2.5", dim(r))}>
            <span className="flex items-center gap-2">
              <span dir="ltr" className="shrink-0 text-sm tabular-nums text-fg-muted">{num(r.number)}</span>
              <span className="min-w-0 flex-1 break-words text-base font-semibold text-fg">{r.name}</span>
              <Badge r={r} />
            </span>
            <span className="block text-sm text-fg-muted">
              {r.state === "off" ? `${r.who} · مطفية` : [r.who, startText(r), ...(r.ended ? [`${r.state === "broke" ? "وقفت" : "خلصت"} ${stampOf(r.ended)}`] : []), ...(r.minutes === null ? [] : [durationOf(r.minutes)]), ...(r.costUsd ? [costText(r.costUsd)] : [])].join(" · ")}
            </span>
            {r.broke ? <span className={cn("block break-words text-sm", r.state === "broke" ? "text-danger" : "text-warn")}>{r.broke}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
