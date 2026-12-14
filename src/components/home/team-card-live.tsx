"use client";

import { useState } from "react";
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

  async function choose(p: string) {
    setPeriod(p);
    setBusy(true);
    setError(null);
    const r = await callJson<TeamCardData>(`/api/team-numbers?p=${encodeURIComponent(p)}`);
    setBusy(false);
    if (r.ok && r.data) setData(r.data);
    else {
      setError(r.error ?? "ما قدرت أجيب أرقام الفريق");
      setPeriod(data.period);
    }
  }

  return (
    <div className="space-y-3" aria-busy={busy}>
      <Segmented<string> label="الفترة" value={period} onChange={(p) => void choose(p)} options={options} className="max-w-full flex-wrap" />
      <p className="m-0 text-base text-fg-muted">{data.covers}</p>
      {error ? <p role="alert" className="text-base text-danger">{error}</p> : null}
      <TeamFresh filledAt={data.filledAt} rules={data.rules} reachesToday={data.reachesToday} owner={owner} canOpen={canOpen} />
      {data.rows.length ? <TeamTable rows={data.rows} /> : <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">ما في أرقام للفريق بهالأيام. لما Claude يبعتها بتظهر هون.</p>}
    </div>
  );
}
