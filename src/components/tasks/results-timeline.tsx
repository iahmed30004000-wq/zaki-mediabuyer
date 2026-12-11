import Link from "next/link";
import { EmptyState } from "@/components/ui/card";
import { StateWord } from "@/components/ui/state-word";
import { runWordState } from "@/core/state-word";
import type { DayBar, TimelineRun } from "@/core/results-board";
import { cn } from "@/lib/utils";

const DAY_WORD = new Intl.DateTimeFormat("ar-SY-u-nu-latn", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "numeric",
});
const dayWord = (key: string) => DAY_WORD.format(new Date(`${key}T00:00:00Z`));
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

/**
 * The timeline (09 §4): the week as seven days, each with a bar of how its runs ended (good · stopped · the rest), then the chosen day hour by hour. The bars are links: a tap chooses the day.
 */
export function ResultsTimeline({
  bars,
  day,
  hours,
  hrefOf,
  today,
}: {
  bars: DayBar[];
  day: string;
  hours: { hour: number; runs: TimelineRun[] }[];
  hrefOf: (day: string) => string;
  today: string;
}) {
  const most = Math.max(1, ...bars.map((b) => b.good + b.problem + b.other));
  return (
    <div className="space-y-4">
      <ul
        className="m-0 grid list-none grid-cols-7 gap-1.5 p-0"
        aria-label="أيام الأسبوع"
      >
        {bars.map((b) => {
          const n = b.good + b.problem + b.other;
          return (
            <li key={b.day}>
              <Link
                href={hrefOf(b.day)}
                aria-current={b.day === day ? "true" : undefined}
                className={cn(
                  "flex min-h-11 flex-col items-stretch gap-1 rounded-lg border border-border bg-surface-1 p-1.5 text-center",
                  b.day === day && "border-accent",
                )}
              >
                <span
                  className="flex h-16 flex-col-reverse overflow-hidden rounded bg-surface-2"
                  role="img"
                  aria-label={`${n} تشغيل: ${b.good} خلصت، ${b.problem} وقفت أو فاتت، ${b.other} غيرها`}
                >
                  <i
                    className="block bg-ok"
                    style={{ height: `${(b.good / most) * 100}%` }}
                  />
                  <i
                    className="block bg-danger"
                    style={{ height: `${(b.problem / most) * 100}%` }}
                  />
                  <i
                    className="block bg-muted"
                    style={{ height: `${(b.other / most) * 100}%` }}
                  />
                </span>
                <span className="text-sm font-bold text-fg">
                  {b.day === today ? "اليوم" : dayWord(b.day)}
                </span>
                <span className="text-sm text-fg-muted">{n}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {hours.length ? (
        <ol className="m-0 list-none space-y-3 p-0">
          {hours.map((h) => (
            <li key={h.hour} className="grid grid-cols-[4rem_1fr] gap-3">
              <span
                className="text-base font-bold tabular-nums text-fg"
                dir="ltr"
              >
                {hh(h.hour)}
              </span>
              <ul className="m-0 list-none space-y-1.5 p-0">
                {h.runs.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={r.href}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface-1 px-3 py-2 hover:bg-surface-2"
                    >
                      <b className="text-base text-fg">{r.jobName}</b>
                      <StateWord state={runWordState(r.status)} />
                      {r.summary ? (
                        <span className="w-full text-base text-fg-muted">
                          {r.summary}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState
          title="ما في تشغيلات هاليوم"
          hint="اختار يوم تاني من الأسبوع فوق."
        />
      )}
    </div>
  );
}
