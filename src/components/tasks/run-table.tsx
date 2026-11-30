import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Chip } from "@/components/ui/chip";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { durationOf, RANGE_WORD, stampOf, TABLE_TONE, TABLE_WORD, type TableRange, type TableRow, type TableState } from "@/core/run-table";
import { costText } from "@/core/brain";
import type { RunTableView } from "@/lib/run-table";
import { cn } from "@/lib/utils";

/** the most rows drawn; the CSV file has them all */
const DRAWN = 500;

const num = (n: number | null) => (n === null ? "—" : `#${String(n).padStart(2, "0")}`);
const dim = (r: TableRow) => (r.state === "off" ? "opacity-60" : "");
/** when it started, or — for one that never did — when it was due */
const startText = (r: TableRow) => (r.started ? stampOf(r.started) : r.planned ? `موعدها ${stampOf(r.planned)}` : "—");

const Badge = ({ r }: { r: TableRow }) => <Pill tone={TABLE_TONE[r.state]}>{r.word}</Pill>;

export interface RunTableProps {
  view: RunTableView;
  /** the page it stands on, and what of its address stays (`view=table`, the dashboard's own tab) */
  path: string;
  keep: Record<string, string>;
  /** «day»: all the filters, newest first. «dashboard»: the short chips, in the order of the day. */
  variant: "day" | "dashboard";
}

/** «جدول المهام» (A15): one row for each run of the window, with four counters that filter it. Two lines a row on a phone, a table from `md` up. */
export function RunTable({ view, path, keep, variant }: RunTableProps) {
  const { window: w, job, who, state } = view;
  const current: Record<string, string> = { tr: w.range, ...(w.range === "custom" ? { tfrom: w.from, tto: w.to } : {}), ...(job ? { tj: job } : {}), ...(who ? { tw: who } : {}), ...(state ? { ts: state } : {}) };
  const query = (next: Record<string, string | null>, base: Record<string, string> = { ...keep, ...current }) => {
    const out = new URLSearchParams(base);
    for (const [k, v] of Object.entries(next)) {
      if (v === null) out.delete(k);
      else out.set(k, v);
    }
    return out.toString();
  };
  const href = (next: Record<string, string | null>) => `${path}?${query(next)}${variant === "dashboard" ? "#runs" : ""}`;
  const chip = (on: boolean) => cn("h-10 max-md:h-11 px-3 text-sm", on && "border-accent bg-accent text-accent-fg");
  const ranges: TableRange[] = ["today", "yesterday", "7d"];
  const counters: TableState[] = variant === "day" ? ["done", "broke", "missed", "run"] : ["done", "broke", "missed", "next"];

  const off = view.rows.filter((r) => r.state === "off");
  const timed = view.rows.filter((r) => r.state !== "off");
  // the day table reads backwards from now; what is still to come follows, soonest first
  const happened = timed.filter((r) => r.state !== "next");
  const coming = timed.filter((r) => r.state === "next");
  const all = [...(variant === "day" ? [...[...happened].reverse(), ...coming] : timed), ...off];
  const rows = all.slice(0, DRAWN);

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
    ...(view.rows.some((r) => r.costUsd) ? [{ key: "cost", header: "الكلفة", cell: (r: TableRow) => <span dir="ltr" className="whitespace-nowrap text-sm tabular-nums">{costText(r.costUsd)}</span> }] : []),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="الفترة">
        {ranges.map((r) => (
          <Link key={r} href={href({ tr: r, tfrom: null, tto: null })} aria-current={w.range === r ? "true" : undefined}>
            <Chip className={chip(w.range === r)}>{RANGE_WORD[r]}</Chip>
          </Link>
        ))}
        <Link href={href({ ts: state === "problems" ? null : "problems" })} aria-current={state === "problems" ? "true" : undefined}>
          <Chip className={chip(state === "problems")}>{variant === "day" ? "بس المتعطّل" : "المشاكل بس"}</Chip>
        </Link>
      </div>

      <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0" aria-label="العدّ">
        {counters.map((s) => (
          <li key={s}>
            <Link
              href={href({ ts: state === s ? null : s })}
              aria-current={state === s ? "true" : undefined}
              className={cn("flex min-h-16 flex-col items-center justify-center rounded-card border bg-surface-1 px-1 py-2", state === s ? "border-accent" : "border-border")}
            >
              <span dir="ltr" className="font-display text-xl font-bold tabular-nums text-fg">{view.counts[s]}</span>
              <Pill tone={TABLE_TONE[s]}>{TABLE_WORD[s]}</Pill>
            </Link>
          </li>
        ))}
      </ul>

      {variant === "day" ? (
        <details className="rounded-card border border-border bg-surface-1 p-3" open={!!(job || who || w.range === "custom")}>
          <summary className="min-h-11 cursor-pointer text-base font-semibold text-fg">فلتر: تاريخ، مهمة، مين</summary>
          <form action={path} method="get" className="grid gap-3 pt-2 md:grid-cols-5 md:items-end">
            {Object.entries({ ...keep, ...(state ? { ts: state } : {}) }).map(([k, v]) => (
              <Input key={k} type="hidden" name={k} value={v} readOnly />
            ))}
            <Input type="hidden" name="tr" value="custom" readOnly />
            <Field label="من يوم">
              <Input type="date" name="tfrom" defaultValue={w.from} />
            </Field>
            <Field label="لـ يوم">
              <Input type="date" name="tto" defaultValue={w.to} />
            </Field>
            <Field label="المهمة">
              <Select name="tj" defaultValue={job ?? ""}>
                <option value="">كل المهام</option>
                {view.jobs.map((j) => (
                  <option key={j.key} value={j.key}>{j.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="مين">
              <Select name="tw" defaultValue={who ?? ""}>
                <option value="">الكل</option>
                {view.people.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </Select>
            </Field>
            <Button type="submit" variant="secondary">اعرض</Button>
          </form>
        </details>
      ) : null}

      {rows.length ? (
        <>
          <DataTable className="hidden md:block" columns={cols} rows={rows} rowKey={(r) => r.id} label="جدول المهام" />
          <ul className="m-0 list-none divide-y divide-border rounded-card border border-border bg-surface-1 p-0 md:hidden" aria-label="جدول المهام">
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
        </>
      ) : (
        <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">{view.demo ? "بالوضع التجريبي ما في تشغيلات حقيقية." : "ما في سطور بهالفلتر."}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-muted">
          اليوم من 6 الصبح لـ6 الصبح، بتوقيت عمّان.
          {all.length > rows.length ? ` معروض ${rows.length} من ${all.length} سطر — الملف فيه الكل.` : ""}
          {view.cut ? " التشغيلات كتير على هالفترة: ضيّقها." : ""}
        </p>
        <ButtonLink href={`/api/jobs/run-table?${query({}, current)}`} prefetch={false} variant="secondary" size="sm">
          نزّل CSV
        </ButtonLink>
      </div>
    </div>
  );
}
