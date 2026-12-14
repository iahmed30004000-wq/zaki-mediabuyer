"use client";

import { useEffect, useRef, useState } from "react";
import { TeamFresh, TeamTable } from "@/components/ops/team-view";
import { Segmented } from "@/components/ui/segmented";
import { callJson } from "@/lib/call";
import type { TeamCardData } from "@/server/team-card";

/**
 * The team card of the home (step 10-C). It draws what the server gave it and, when the days change, asks `GET /api/team-numbers` for the card alone — the page is not asked again, so the office, its map and the other sections stay as they are. The choices are
 * the four presets of the one control (the tab has the picked range). The words come from the server; nothing is computed here.
 */
export function TeamCardLive({ initial, options, owner, canOpen }: { initial: TeamCardData; options: readonly { value: string; label: string }[]; owner: boolean; canOpen: boolean }) {
  const [data, setData] = useState(initial);
  const [period, setPeriod] = useState(initial.period);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // the newest ask wins: an answer that comes back after a later tap is dropped (the card never shows the days of one button under another)
  const ask = useRef(0);

  async function load(p: string, quiet: boolean) {
    const mine = ++ask.current;
    if (!quiet) {
      setPeriod(p);
      setBusy(true);
      setError(null);
    }
    const r = await callJson<TeamCardData>(`/api/team-numbers?p=${encodeURIComponent(p)}`);
    if (mine !== ask.current) return;
    setBusy(false);
    if (r.ok && r.data) {
      setData(r.data);
      setPeriod(r.data.period);
    } else if (!quiet) {
      setError(r.error ?? "ما قدرت أجيب أرقام الفريق");
      setPeriod(data.period);
    }
  }

  // the page was refreshed by the office's own heartbeat: the card takes the new numbers (for the days it shows) without a tap
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (period === initial.period) setData(initial);
    else void load(period, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  return (
    <div className="space-y-3" aria-busy={busy}>
      <Segmented<string> label="الفترة" value={period} onChange={(p) => void load(p, false)} options={options} className="max-w-full flex-wrap" />
      <p className="m-0 text-base text-fg-muted">{data.covers}</p>
      {error ? <p role="alert" className="text-base text-danger">{error}</p> : null}
      <TeamFresh filledAt={data.filledAt} rules={data.rules} reachesToday={data.reachesToday} owner={owner} canOpen={canOpen} />
      {data.rows.length ? <TeamTable rows={data.rows} /> : <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">ما في أرقام للفريق بهالأيام. لما Claude يبعتها بتظهر هون.</p>}
    </div>
  );
}
