"use client";

import { useEffect, useState } from "react";
import { Num } from "@/components/mb/num";
import { Tap } from "@/components/ui/tap";
import { CHART_METRICS, chartOf, type ChartMetric } from "@/core/group-compare";
import type { SeriesDay } from "@/core/ads-series";
import { linePoints, pathOf } from "@/core/chart";
import { callJson } from "@/lib/call";
import { cn } from "@/lib/utils";

/** each line has its own colour AND its own stroke (solid · dashed · dotted), so two lines are told apart without the colour */
const LOOK = [
  { stroke: "stroke-info", dash: undefined },
  { stroke: "stroke-warn", dash: "6 4" },
  { stroke: "stroke-ok", dash: "2 4" },
] as const;
const W = 300;
const H = 120;

/** the days already read, for a minute: closing the dialog and opening it again (or ticking and unticking a card) does not read them twice */
const KEPT = new Map<string, { at: number; days: SeriesDay[] }>();
const KEEP_MS = 60_000;

const dm = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/**
 * «ارسمهم» (the owner's order 17/12: «ارسم الـ2 اقارن»): the compared groups' last days drawn on ONE chart, one line each on one scale from zero, with the metric to draw chosen above (spend or the pixel's purchases). Each group's days are read when it opens
 * (the same read as the single «رسم»); a day with no row is a gap in its line, never a zero, and a group whose days did not come says so instead of drawing nothing. The number beside each name is the fact; the lines are for the eye.
 */
export function CompareChart({ ids, names }: { ids: readonly string[]; names: readonly string[] }) {
  const [metric, setMetric] = useState<ChartMetric>("spend");
  const [series, setSeries] = useState<(SeriesDay[] | null | undefined)[]>(() => ids.map(() => undefined));
  // the ids as one text: the groups compared changed only when this changed
  const key = ids.join(",");
  useEffect(() => {
    let alive = true;
    const list = key.split(",");
    setSeries(list.map(() => undefined));
    list.forEach((id, i) => {
      const kept = KEPT.get(id);
      if (kept && Date.now() - kept.at < KEEP_MS) {
        setSeries((s) => s.map((x, k) => (k === i ? kept.days : x)));
        return;
      }
      void callJson<{ days?: SeriesDay[] }>(`/api/ads/series?id=${encodeURIComponent(id)}`).then((r) => {
        if (!alive) return;
        if (r.ok && r.data?.days) KEPT.set(id, { at: Date.now(), days: r.data.days });
        setSeries((s) => s.map((x, k) => (k === i ? (r.ok && r.data?.days ? r.data.days : null) : x)));
      });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  const loading = series.some((s) => s === undefined);
  // the lines that have arrived are drawn at once; the ones still on their way are empty (and the note says so)
  const chart = chartOf(series.map((s) => s ?? null), metric);
  const unit = CHART_METRICS.find((m) => m.key === metric)!.unit;
  const drawn = chart.domain
    ? chart.lines.map((l) => linePoints(l, { width: W, height: H, padX: 4, padY: 6, rtl: true, domain: chart.domain! }))
    : [];
  return (
    <section aria-label="رسم المقارنة" className="space-y-3">
      <p className="text-base font-bold text-fg">ارسمهم</p>
      <div role="group" aria-label="شو نرسم" className="inline-flex gap-1 rounded-lg border border-border bg-surface-1 p-1">
        {CHART_METRICS.map((m) => (
          <Tap key={m.key} type="button" aria-pressed={metric === m.key} onClick={() => setMetric(m.key)} className={cn("min-h-10 rounded-md px-3 text-base font-bold", metric === m.key ? "bg-accent text-accent-fg" : "text-fg-muted")}>
            {m.label}
          </Tap>
        ))}
      </div>
      {loading ? <p role="status" className="text-base text-fg-muted">عم نقرا الأيام…</p> : null}
      <ul className="space-y-1">
        {ids.map((id, i) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span className="inline-flex min-w-0 items-center gap-2">
              <svg width="28" height="8" aria-hidden className="shrink-0"><line x1="0" y1="4" x2="28" y2="4" strokeWidth="3" strokeDasharray={LOOK[i % 3]!.dash} className={LOOK[i % 3]!.stroke} /></svg>
              <span className="min-w-0 break-words text-fg">{names[i]}</span>
            </span>
            <span className="inline-flex items-center gap-2">
              {series[i] === null ? <span className="text-sm text-fg-muted">ما انقرت أيامها — جرّب كمان مرة بتفتح «قارن» من جديد</span> : null}
              <Num value={chart.totals[i] ?? null} unit={unit} mid term={metric === "spend" ? "metaSpendRaw" : "pixelOrders"} />
            </span>
          </li>
        ))}
      </ul>
      {chart.domain ? (
        <div>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${CHART_METRICS.find((m) => m.key === metric)!.label}: ${names.join("، ")}`} className="block h-40 w-full rounded-lg bg-surface-2" focusable="false">
            <line x1="0" x2={W} y1={H - 6} y2={H - 6} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            {drawn.map((d, i) =>
              d.runs.map((run, k) =>
                run.length >= 2 ? (
                  <path key={`${i}-${k}`} d={pathOf(run)} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={LOOK[i % 3]!.dash} vectorEffect="non-scaling-stroke" className={LOOK[i % 3]!.stroke} />
                ) : (
                  // a lone day between gaps is a dot, not nothing
                  <circle key={`${i}-${k}`} cx={run[0]!.x} cy={run[0]!.y} r={3} className={cn("fill-surface-2", LOOK[i % 3]!.stroke)} strokeWidth={2} vectorEffect="non-scaling-stroke" />
                ),
              ),
            )}
          </svg>
          <AxisRow days={chart.days} top={chart.allZero ? null : chart.domain[1]} unit={unit} metric={metric} />
        </div>
      ) : null}
      {!loading && !chart.domain ? <p className="text-base text-fg-muted">ما في أرقام للرسم بهالأيام.</p> : null}
      <p className="text-sm text-fg-muted">كل الخطوط على مقياس واحد من الصفر. اليوم الفاضي (بلا رقم) فجوة بالخط، مش صفر. الأقدم عاليمين.</p>
    </section>
  );
}

/**
 * The line under the chart, in the order the chart is drawn (the oldest day is at the RIGHT on an Arabic page, so it is the FIRST in this row): the oldest day, the biggest number of the scale (with its source badge and «ليش؟»), the newest day.
 * When every number is zero the scale is only drawn, so it says «كلها صفر» instead of a figure nobody had.
 */
export function AxisRow({ days, top, unit, metric }: { days: readonly string[]; top: number | null; unit: "$" | ""; metric: ChartMetric }) {
  return (
    <p className="mt-1 flex items-center justify-between gap-2 text-sm text-fg-muted">
      <span dir="ltr" className="tabular-nums">{days.length ? dm(days[0]!) : ""}</span>
      <span className="inline-flex items-center gap-1">
        {top === null ? "كلها صفر" : <>الأعلى: <Num value={top} unit={unit} term={metric === "spend" ? "metaSpendRaw" : "pixelOrders"} /></>}
      </span>
      <span dir="ltr" className="tabular-nums">{days.length ? dm(days[days.length - 1]!) : ""}</span>
    </p>
  );
}
