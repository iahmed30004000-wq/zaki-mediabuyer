import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { RANGE_WORD, TABLE_TONE, TABLE_WORD, type TableRange, type TableState } from "@/core/run-table";
import { RunRows } from "./run-rows";
import type { RunTableView } from "@/lib/run-table";
import { cn } from "@/lib/utils";

/** the most rows drawn; the CSV file has them all */
const DRAWN = 500;

export interface RunTableProps {
  view: RunTableView;
  /** the page it stands on, and what of its address stays (`view=table`, the dashboard's own tab) */
  path: string;
  keep: Record<string, string>;
  /** «day»: all the filters, newest first. «dashboard»: the short chips, in the order of the day. */
  variant: "day" | "dashboard";
  /** D197: the dashboard draws a short table; this many rows are left to «كل الجدول» */
  hidden?: number;
}

/** «جدول المهام» (A15): one row for each run of the window, with four counters that filter it. Two lines a row on a phone, a table from `md` up. */
export function RunTable({ view, path, keep, variant, hidden = 0 }: RunTableProps) {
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
        <RunRows rows={rows} variant={variant} />
      ) : (
        <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">{view.demo ? "بالوضع التجريبي ما في تشغيلات حقيقية." : "ما في سطور بهالفلتر."}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-muted">
          اليوم من 6 الصبح لـ6 الصبح، بتوقيت عمّان.
          {all.length > rows.length ? ` معروض ${rows.length} من ${all.length} سطر — الملف فيه الكل.` : ""}
          {hidden > 0 ? ` هاد ملخّص: المشاكل والجاي وآخر 10. فيه ${hidden} سطر كمان بـ«كل الجدول».` : ""}
          {view.cut ? " التشغيلات كتير على هالفترة: ضيّقها." : ""}
        </p>
        <ButtonLink href={`/api/jobs/run-table?${query({}, current)}`} prefetch={false} variant="secondary" size="sm">
          نزّل CSV
        </ButtonLink>
      </div>
    </div>
  );
}
