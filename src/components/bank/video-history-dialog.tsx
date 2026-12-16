"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Pill, type PillTone } from "@/components/ui/pill";
import { dayWords, type BankCard } from "@/core/bank-page";
import type { HistoryKind } from "@/core/bank-history";
import { callJson } from "@/lib/call";

interface Ev {
  at: string;
  kind: HistoryKind;
  text: string;
}
const WORD: Record<HistoryKind, [string, PillTone]> = { came: ["نزل", "neutral"], uploaded: ["انرفع", "info"], ran: ["اشتغل", "ok"], stopped: ["وقف", "danger"], started: ["شغّل", "ok"], budget: ["ميزانية", "warn"], verdict: ["حكم", "neutral"] };

/** «سجل الفيديو» (D353): when it came to the bank, when it went up to Meta, the ad sets it ran in, every stop, start and budget change with the time, who and why. Read when it opens. */
export function VideoHistoryDialog({ open, onClose, c }: { open: boolean; onClose: () => void; c: BankCard }) {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open || events) return;
    let alive = true;
    void callJson<{ events?: Ev[] }>(`/api/bank/video-history?id=${encodeURIComponent(c.id)}`).then((r) => {
      if (!alive) return;
      if (r.ok && r.data?.events) setEvents(r.data.events);
      else setError(r.error ?? "ما قدرنا نقرا السجل");
    });
    return () => {
      alive = false;
    };
  }, [open, events, c.id]);
  return (
    <Modal open={open} title={`سجل ${c.number ?? c.name}`} onClose={onClose}>
      {error ? <p className="text-base text-danger">{error}</p> : null}
      {!events && !error ? <p className="text-base text-fg-muted">عم نقرا السجل…</p> : null}
      {events ? (
        <ol className="space-y-3">
          {events.map((e, i) => (
            <li key={i} className="flex gap-3">
              <span dir="ltr" className="w-24 shrink-0 text-sm tabular-nums text-fg-muted">{dayWords(e.at.slice(0, 10)) ?? "—"}</span>
              <span className="min-w-0 space-y-1">
                <Pill tone={WORD[e.kind][1]}>{WORD[e.kind][0]}</Pill>
                <span className="block text-base text-fg">{e.text}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Modal>
  );
}
