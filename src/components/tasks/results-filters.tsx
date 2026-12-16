import Link from "next/link";
import { PeriodSwitcher } from "@/components/numbers/period-switcher";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { RESULT_PERIODS, RESULT_PERIOD_AR, type ResultPeriod } from "@/core/compare";
import { STATE_FILTERS, STATE_FILTER_AR, resultsAddress, type Chip as TypeChip, type ResultFilters } from "@/core/results-filter";
import { LINE_FILTER_NONE } from "@/core/business-lines";
import type { ResultLineFilter, SourceOption } from "@/server/result-list";
import { cn } from "@/lib/utils";
import { FilterToggle } from "@/components/tasks/filter-toggle";

const SOURCES_SHOWN = 30;
const OPTIONS = RESULT_PERIODS.map((p) => ({ value: p, label: RESULT_PERIOD_AR[p] }));
const chip = (on: boolean) => cn("h-10 max-md:h-11 shrink-0 px-3 text-sm", on && "border-accent bg-accent text-accent-fg");
const dm = (day: string): string => `${day.slice(8)}/${day.slice(5, 7)}`;

/** «آخر 7 أيام · 08/12 – 14/12»: the dates the choice covers, said beside it (a seven that ends today here, one that ends yesterday on the numbers) */
export const coversWords = (p: ResultPeriod): string => (p.from === p.to ? `${RESULT_PERIOD_AR[p.period]} · ${dm(p.from)}` : `${RESULT_PERIOD_AR[p.period]} · ${dm(p.from)} – ${dm(p.to)}`);

/**
 * «النتائج»: the chips (the types that have a result in the window, with their counts), the filter box (date · state · source · search) and «طلباتي». Every choice lives in the address and narrows the same list. Rendered on the server;
 * the date control is the one the numbers screens use (it only gets its own choices). The chips scroll sideways on a phone.
 */
export function ResultsFilters({ base, filters, all, chips, sources, lineFilter = null, period, today, owner }: { /** v7 · 9-C: the lines (no count on «النتايج») */ lineFilter?: ResultLineFilter | null; base: Record<string, string | undefined>; filters: ResultFilters; all: number; chips: readonly TypeChip[]; sources: readonly SourceOption[]; period: ResultPeriod; today: string; owner: boolean }) {
  const go = (change: Record<string, string | undefined>) => resultsAddress(base, change);
  const picked = sources.find((s) => s.key === filters.source);
  // the biggest few; the one picked is always among them
  const shown = [...sources.slice(0, SOURCES_SHOWN), ...(picked && !sources.slice(0, SOURCES_SHOWN).includes(picked) ? [picked] : [])];
  const active = [filters.type, filters.state, filters.source, filters.line, filters.mine ? "1" : null].filter(Boolean).length;
  return (
    <FilterToggle active={active} openAtFirst={false} leading={
      <form method="get" action="/tasks/results" className="flex flex-wrap items-center gap-2" role="search">
        {Object.entries(base)
          .filter(([k, v]) => v && k !== "q")
          .map(([k, v]) => (
            <Input key={k} type="hidden" name={k} value={v} readOnly />
          ))}
        <Input type="search" name="q" defaultValue={filters.q ?? ""} placeholder="دوّر بعنوان النتيجة أو نوعها" maxLength={60} aria-label="بحث" className="h-11 min-w-0 flex-1" />
        <Button type="submit" variant="secondary" size="sm">
          دوّر
        </Button>
      </form>
    }>
      <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="النوع" data-tour="results-chips">
        <Link href={go({ type: undefined })} aria-current={!filters.type ? "true" : undefined} className="shrink-0">
          <Chip className={chip(!filters.type)}>الكل · {all}</Chip>
        </Link>
        {chips.map((c) => (
          <Link key={c.key} href={go({ type: c.key })} aria-current={filters.type === c.key ? "true" : undefined} className="shrink-0">
            <Chip className={chip(filters.type === c.key)}>
              {c.name} · {c.count}
            </Chip>
          </Link>
        ))}
        {owner ? (
          <Link href="/settings/advanced/results" className="shrink-0 text-base font-semibold text-info hover:underline">
            رتّب الأنواع
          </Link>
        ) : null}
      </div>
      <PeriodSwitcher period={period.period} from={period.from} to={period.to} yesterday={today} options={OPTIONS} keep="all" covers={coversWords(period)} />
      <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="الحالة">
        <Link href={go({ state: undefined })} aria-current={!filters.state ? "true" : undefined} className="shrink-0">
          <Chip className={chip(!filters.state)}>كل الحالات</Chip>
        </Link>
        {STATE_FILTERS.map((s) => (
          <Link key={s} href={go({ state: s })} aria-current={filters.state === s ? "true" : undefined} className="shrink-0">
            <Chip className={chip(filters.state === s)}>{STATE_FILTER_AR[s]}</Chip>
          </Link>
        ))}
        {owner ? (
          <Link href={go({ mine: filters.mine ? undefined : "1" })} aria-current={filters.mine ? "true" : undefined} className="shrink-0">
            <Chip className={chip(filters.mine)}>طلباتي</Chip>
          </Link>
        ) : null}
      </div>
      {lineFilter && (lineFilter.options.length || lineFilter.none) ? (
        <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="الخط" data-tour="results-lines">
          <Link href={go({ line: undefined })} aria-current={!filters.line ? "true" : undefined} className="shrink-0">
            <Chip className={chip(!filters.line)}>كل الخطوط</Chip>
          </Link>
          {lineFilter.options.map((l) => (
            <Link key={l.key} href={go({ line: l.key })} aria-current={lineFilter.chosen.kind === "line" && lineFilter.chosen.key === l.key ? "true" : undefined} className="shrink-0">
              <Chip className={chip(lineFilter.chosen.kind === "line" && lineFilter.chosen.key === l.key)}>{l.nameAr}</Chip>
            </Link>
          ))}
          {lineFilter.none ? (
            <Link href={go({ line: LINE_FILTER_NONE })} aria-current={lineFilter.chosen.kind === "none" ? "true" : undefined} className="shrink-0">
              <Chip className={chip(lineFilter.chosen.kind === "none")}>بلا خط</Chip>
            </Link>
          ) : null}
        </div>
      ) : null}
      <details className="rounded-2xl border border-border bg-surface-1 px-4 py-2" open={!!filters.source}>
        <summary className="min-h-11 cursor-pointer list-none text-base font-bold text-fg">المصدر{picked ? `: ${picked.name}` : ""}</summary>
        {sources.length ? (
          <div className="flex flex-wrap items-center gap-2 pb-2">
            <Link href={go({ source: undefined })} aria-current={!filters.source ? "true" : undefined}>
              <Chip className={chip(!filters.source)}>كل المصادر</Chip>
            </Link>
            {shown.map((s) => (
              <Link key={s.key} href={go({ source: s.key })} aria-current={filters.source === s.key ? "true" : undefined}>
                <Chip className={chip(filters.source === s.key)}>
                  {s.name} · {s.count}
                </Chip>
              </Link>
            ))}
          </div>
        ) : (
          <p className="m-0 pb-2 text-base text-fg-muted">ما في مصدر مكتوب على نتايج هالفترة.</p>
        )}
      </details>
    </FilterToggle>
  );
}
