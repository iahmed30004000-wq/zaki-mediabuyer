"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Pill, type PillTone } from "@/components/ui/pill";
import type { LogKind } from "@/core/ads-history";
import { callJson } from "@/lib/call";

interface Ev {
  at: string;
  kind: LogKind;
  text: string;
}
const WORD: Record<LogKind, [string, PillTone]> = { raised: ["تكبير", "warn"], lowered: ["تنزيل", "info"], stopped: ["وقف", "danger"], started: ["تشغيل", "ok"] };
const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)).replace(",", "");

/** «السجل» of a campaign, an ad set or a video (D356): every raise, return, stop and start on it, with the time (Amman), who and why. Read when it opens. */
export function AdsLogDialog({ level, id, title, onClose }: { level: "campaign" | "adset" | "ad"; id: string; title: string; onClose: () => void }) {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void callJson<{ events?: Ev[] }>(`/api/ads/history?level=${level}&id=${encodeURIComponent(id)}`).then((r) => {
      if (!alive) return;
      if (r.ok && r.data?.events) setEvents(r.data.events);
      else setError(r.error ?? "ما قدرنا نقرا السجل");
    });
    return () => {
      alive = false;
    };
  }, [level, id]);
  return (
    <Modal open title={`سجل ${title}`} onClose={onClose}>
      {error ? <p className="text-base text-danger">{error}</p> : null}
      {!events && !error ? <p className="text-base text-fg-muted">عم نقرا السجل…</p> : null}
      {events && events.length === 0 ? <p className="text-base text-fg-muted">ما صار عليها ولا تغيير (تكبير أو وقف أو تشغيل) لحد هلق.</p> : null}
      {events && events.length ? (
        <ol className="space-y-3">
          {events.map((e, i) => (
            <li key={i} className="space-y-1">
              <p className="flex flex-wrap items-center gap-2">
                <Pill tone={WORD[e.kind][1]}>{WORD[e.kind][0]}</Pill>
                <span dir="ltr" className="text-sm tabular-nums text-fg-muted">{when(e.at)}</span>
              </p>
              <p className="text-base text-fg">{e.text}</p>
            </li>
          ))}
        </ol>
      ) : null}
    </Modal>
  );
}
