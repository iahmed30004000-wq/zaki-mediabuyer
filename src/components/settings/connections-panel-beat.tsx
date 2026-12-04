"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RowView } from "@/server/connections";
import { cn } from "@/lib/utils";
import { when } from "./connections-panel-util";

/** T4 · D141: «آخر مزامنة · الجاية · واقفة؟» for the OMS pull — the line, and «ليش؟» when it is not simply fine. */
export function OmsBeatLine({ beat }: { beat: NonNullable<RowView["heartbeat"]> }) {
  const [open, setOpen] = useState(false);
  const good = beat.state === "ok" || beat.state === "never";
  const stopped = beat.state === "stalled";
  return (
    <div role="status" className="space-y-1 rounded-lg border border-border bg-surface-2 p-3">
      <p className={cn("flex items-start gap-1.5 text-base font-semibold", good ? "text-fg" : stopped ? "text-danger" : "text-warn")}>
        {good ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
        <span>{beat.say}</span>
      </p>
      <p className="text-sm text-fg-muted">
        آخر سحب ناجح: {beat.lastSync ? when(beat.lastSync) : "ولا مرة"} · الجاي: {beat.next ? when(beat.next) : "—"}
      </p>
      {beat.state === "ok" ? null : (
        <>
          <Button size="sm" variant="ghost" type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            ليش؟
          </Button>
          {open ? <p className="text-sm leading-6 text-fg-muted">{beat.why}</p> : null}
        </>
      )}
    </div>
  );
}
