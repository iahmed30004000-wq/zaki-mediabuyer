"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Tap } from "@/components/ui/tap";
import { cn } from "@/lib/utils";

/**
 * THE ONE FILTER BAR of the three tabs of the ads (campaigns · bank · tests) — the same rows in the same order (D370, the owner 17/12):
 *  row 1: dropdowns (product · account · days · sort — the country is the header's);
 *  rows 2…: one row per kind of filter (الحكم · الحالة · المصدر…), each as buttons with their COUNT and their colour; a button with no count is faded (still pressable), the pressed one is marked and pressing it again takes it off;
 *  a small line with how many are shown, and «مسح الفلاتر» — always there.
 * It draws only: the page says what each choice does (nothing is decided here), so one screen cannot drift from the others.
 */
export interface BarSelect {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}
export type BarTone = "ok" | "warn" | "danger" | "neutral";
export interface BarChoice {
  value: string;
  label: string;
  count: number;
  tone?: BarTone;
}
export interface BarRow {
  key: string;
  label: string;
  /** the pressed choice's value, or «all» */
  value: string;
  choices: BarChoice[];
  /** `null` = take the choice off */
  onPick: (value: string | null) => void;
}

const TONE: Record<BarTone, { off: string; on: string }> = {
  ok: { off: "border-ok/40 text-fg", on: "border-ok bg-ok/15 text-fg" },
  warn: { off: "border-warn/40 text-fg", on: "border-warn bg-warn/15 text-fg" },
  danger: { off: "border-danger/40 text-fg", on: "border-danger bg-danger/15 text-fg" },
  neutral: { off: "border-border text-fg-muted", on: "border-accent bg-accent/10 text-fg" },
};

export function FilterBar({ selects, slot, rows, shown, noun, active, onClear, extra }: { selects: BarSelect[]; /** things drawn in the dropdown row (the days) */ slot?: ReactNode; rows: BarRow[]; shown: number; noun: string; active: number; onClear: () => void; /** a button that opens «فلاتر أكتر» */ extra?: ReactNode }) {
  return (
    <div data-tour="filter-bar" className="space-y-3">
      <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-4">
        {selects.map((s) => (
          <Select key={s.key} aria-label={s.label} value={s.value} onChange={(e) => s.onChange(e.target.value)} className="w-full min-w-0">
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        ))}
        {slot ? <div className="min-w-0 [&_button]:w-full">{slot}</div> : null}
      </div>
      {rows.map((r) => (
        <div key={r.key} role="group" aria-label={r.label} className="flex flex-wrap items-center gap-2">
          <span className="min-w-14 text-base font-bold text-fg">{r.label}</span>
          {r.choices.map((c) => {
            const on = r.value === c.value;
            const tone = TONE[c.tone ?? "neutral"];
            return (
              <Tap key={c.value} type="button" aria-pressed={on} onClick={() => r.onPick(on ? null : c.value)} className={cn("inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-base font-semibold", on ? tone.on : tone.off, c.count === 0 && !on && "border-dashed text-fg-muted")}>
                {c.label} <span className="tabular-nums text-sm">{c.count}</span>
              </Tap>
            );
          })}
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base text-fg-muted"><span className="tabular-nums">{shown}</span> {noun}</p>
        <div className="flex items-center gap-2">
          {extra}
          <Button variant="ghost" size="sm" onClick={onClear}>
            مسح الفلاتر{active ? <span className="tabular-nums"> ({active})</span> : null}
          </Button>
        </div>
      </div>
    </div>
  );
}
