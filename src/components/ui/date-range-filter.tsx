"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { RANGE_SHORTCUTS, RANGE_SHORTCUT_AR, dayWords, isDay, rangeOf, shortcutOf, type DateRange } from "@/core/date-range";
import { useQueryNav } from "@/lib/use-query-nav";

/**
 * THE CALENDAR «من – لـ» (D347, the owner's 16/12), the same on every screen: one small button that says the range, and a window with the four shortcuts (today · yesterday · 7 days · 30 days) and two days to type. It writes `from` and `to` in the address.
 * `today` is read by the server (a component never reads the clock while it draws).
 */
export function DateRangeFilter({ range, today, label = "التاريخ" }: { range: DateRange; today: string; label?: string }) {
  const nav = useQueryNav();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(range.from ?? "");
  const [to, setTo] = useState(range.to ?? "");
  const short = shortcutOf(range, today);
  const words = short ? RANGE_SHORTCUT_AR[short] : range.from || range.to ? `${range.from ? dayWords(range.from) : "…"} – ${range.to ? dayWords(range.to) : "…"}` : "كل الأيام";
  const apply = (r: DateRange) => {
    nav.set({ from: r.from, to: r.to });
    setOpen(false);
  };
  return (
    <>
      <Button variant="secondary" onClick={() => { setFrom(range.from ?? ""); setTo(range.to ?? ""); setOpen(true); }} aria-label={`${label}: ${words}`}>
        <CalendarDays className="size-4" aria-hidden /> {words}
      </Button>
      <Modal open={open} title={label} onClose={() => setOpen(false)}>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {RANGE_SHORTCUTS.map((s) => (
              <Button key={s} variant={short === s ? "primary" : "secondary"} size="sm" onClick={() => apply(rangeOf(s, today))}>
                {RANGE_SHORTCUT_AR[s]}
              </Button>
            ))}
            <Button variant="ghost" size="sm" onClick={() => apply({ from: null, to: null })}>كل الأيام</Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="من"><Input type="date" dir="ltr" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="لـ"><Input type="date" dir="ltr" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></Field>
          </div>
          <Button block disabled={!isDay(from) && !isDay(to)} onClick={() => apply({ from: isDay(from) ? from : null, to: isDay(to) ? to : null })}>طبّق</Button>
        </div>
      </Modal>
    </>
  );
}
