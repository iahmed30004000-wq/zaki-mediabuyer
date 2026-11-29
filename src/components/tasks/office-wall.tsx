"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * THE WALL OF THE OFFICE (docs/lego/SPEC.md, Appendix B): the title «المكتب», a clock at the real time (Amman) and a window whose sky follows the hour — a sun by day, a moon and stars by night. It is the top of the
 * page and tells nothing the site does not know: the clock is the clock. The first paint shows no time (the server and the phone must agree), the time appears as soon as the page is alive.
 */
function amman(now: Date): { text: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  return { text: `${hh === "24" ? "00" : hh}:${mm}`, hour: Number(hh) % 24 };
}

/** Day from 6 to 18, evening and morning twilight either side, night the rest. */
export type Sky = "day" | "dusk" | "night";
export const skyOf = (hour: number): Sky => (hour >= 7 && hour < 17 ? "day" : hour >= 5 && hour < 19 ? "dusk" : "night");

export function OfficeWindow({ sky, className }: { sky: Sky; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label={sky === "night" ? "الليل" : sky === "dusk" ? "الفجر أو المغرب" : "النهار"} className={cn("size-16 shrink-0 rounded-2xl border border-border", className)}>
      <rect width="64" height="64" className={sky === "night" ? "fill-scrim" : sky === "dusk" ? "fill-warn/30" : "fill-info/25"} />
      {sky === "night" ? (
        <>
          <circle cx="40" cy="24" r="10" className="fill-surface-1" />
          <circle cx="45" cy="21" r="9" className="fill-scrim" />
          {[[14, 14], [22, 40], [52, 46], [10, 28], [34, 52]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.3" className="fill-white" />
          ))}
        </>
      ) : (
        <>
          <circle cx={sky === "dusk" ? 22 : 32} cy={sky === "dusk" ? 38 : 24} r="9" className="fill-warn" />
          {sky === "day"
            ? [0, 45, 90, 135, 180, 225, 270, 315].map((a) => <line key={a} x1="32" y1="9" x2="32" y2="5" transform={`rotate(${a} 32 24)`} className="stroke-warn" strokeWidth="2" strokeLinecap="round" />)
            : null}
        </>
      )}
      <rect x="0" y="52" width="64" height="12" className="fill-surface-2" />
      <line x1="32" y1="0" x2="32" y2="64" className="stroke-border" strokeWidth="2" />
      <line x1="0" y1="26" x2="64" y2="26" className="stroke-border" strokeWidth="2" />
    </svg>
  );
}

export function OfficeWall({ className }: { className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 20_000);
    return () => window.clearInterval(t);
  }, []);
  const c = now ? amman(now) : null;
  return (
    <header className={cn("flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-1 p-3", className)}>
      <div className="min-w-0">
        <h2 className="font-display text-xl font-extrabold text-fg">المكتب</h2>
        <p className="text-sm text-fg-muted">مين شغّال هلق، ومين ناطر، ومين مقطوع</p>
      </div>
      <div className="flex items-center gap-3">
        <time dir="ltr" className="font-display text-xl font-extrabold tabular-nums text-fg" dateTime={now ? now.toISOString() : undefined}>
          {c ? c.text : "--:--"}
        </time>
        <OfficeWindow sky={c ? skyOf(c.hour) : "day"} />
      </div>
    </header>
  );
}
