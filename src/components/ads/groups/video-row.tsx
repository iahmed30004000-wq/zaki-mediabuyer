"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Num } from "@/components/mb/num";
import { RESULT_AR, type Result } from "@/core/ad-results";
import type { VideoView } from "@/core/ad-groups";

const TONE: Record<Result, PillTone> = { success: "ok", even: "warn", fail: "danger" };

function One({ label, cost, result, arrow }: { label: string; cost: number | null; result: Result | null; arrow?: "down" | "up" | null }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="text-sm text-fg-muted">{label}</span>
      <span className="flex flex-wrap items-center gap-1.5">
        <Num value={cost} unit="$" term="bankCost" />
        {result ? <Pill tone={TONE[result]}>{RESULT_AR[result]}</Pill> : null}
        {arrow ? (
          <span className={arrow === "down" ? "text-ok" : "text-danger"} aria-label={arrow === "down" ? "التكلفة عم تنزل" : "التكلفة عم تطلع"}>
            {arrow === "down" ? <ArrowDown className="size-4" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** A video of an ad set, on ONE line (D356): its number, whether it runs, its result since it came and over the last days (an arrow says which way the cost went), «مظلوم» when it never got the spend, a stop/start button and its log. */
export function VideoRow({ v, days, readOnly, busy, onToggle, onLog }: { v: VideoView; days: number; readOnly: string | null; busy: boolean; onToggle: (v: VideoView) => void; onLog: (v: VideoView) => void }) {
  return (
    <li className="space-y-2 rounded-lg bg-surface-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span dir="ltr" className="text-lg font-extrabold tabular-nums text-fg">{v.label}</span>
        <Pill tone={v.running ? "ok" : "neutral"}>{v.running ? "شغّال" : "موقوف"}</Pill>
        {v.unfair ? <Pill tone="info">مظلوم</Pill> : null}
        <span className="ms-auto flex gap-2">
          <Button size="sm" variant="secondary" disabled={!!readOnly || busy || (!v.running && !v.canResume)} title={!v.running && !v.canResume ? "موقوف من برّا الموقع: شغّلو من ميتا" : undefined} confirm={`${v.running ? "وقّف" : "شغّل"} ${v.label}؟`} onClick={() => onToggle(v)}>
            {v.running ? "وقّف" : "شغّل"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onLog(v)}>سجل</Button>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <One label="من أول ما نزل" cost={v.since.cost} result={v.since.result} />
        {days > 0 ? <One label={`آخر ${days} أيام (تقدير من البكسل)`} cost={v.recent.cost} result={v.recent.result} arrow={v.trend} /> : null}
      </div>
    </li>
  );
}
