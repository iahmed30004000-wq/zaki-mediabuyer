import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { JobNumber } from "@/components/ui/job-number";
import { StateWord } from "@/components/ui/state-word";
import { ammanClock, ammanKey, isKey } from "@/core/dates";
import { buildBoard, dayByHour, weekBars } from "@/core/results-board";
import { ResultsBoard } from "@/components/tasks/results-board";
import { ResultsTimeline } from "@/components/tasks/results-timeline";
import { oldReportAddress } from "@/core/legacy-links";
import { DOMAIN_AR } from "@/core/jobs";
import { runWordState } from "@/core/state-word";
import { loadBoard, loadResults } from "@/lib/tasks-view";
import { ResultsFilters } from "@/components/tasks/results-filters";
import { ResultCardList } from "@/components/tasks/result-card-list";
import { resultsPeriod, resultsPeriodQuery } from "@/core/compare";
import { parseResultFilters, resultsAddress, runAheadWords } from "@/core/results-filter";
import { loadResultList, loadRunVsCard } from "@/server/result-list";
import { cn } from "@/lib/utils";
import { canOpenPath } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import { CountryStrip } from "@/components/tasks/country-strip";
import { countUnplaced } from "@/server/country-assign";
import { selectedCountry } from "@/server/country";

export const metadata = { title: "النتائج" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/**
 * المهام ← النتائج: what every run said when it finished, and the periodic reports — newest first; filter by job, area and day. A report with nothing in it is not listed: one line at the end
 * counts them and says why. The same result twice in a row is one line with a count. Never a bracket of JSON: a report of the code is read as sentences on its own page.
 */
export default async function TasksResultsPage({ searchParams: searchParamsP }: { searchParams: Promise<{ r?: string; v?: string; job?: string; domain?: string; day?: string; country?: string; market?: string; p?: string; from?: string; to?: string; type?: string; state?: string; source?: string; line?: string; mine?: string; q?: string; cursor?: string }> }) {
  await requirePage("work.view");
  const sp = await searchParamsP;
  // an old address of a report (`/work/reports?r=<id>`) arrives here with its query: it opens that report
  const old = oldReportAddress(sp.r);
  if (old) redirect(old);
  const domain = sp.domain === "ads" || sp.domain === "ops" ? sp.domain : undefined;
  const day = isKey(sp.day) ? sp.day : undefined;
  const job = /^[a-z0-9][a-z0-9_.-]{0,79}$/i.test(sp.job ?? "") ? sp.job : undefined;
  const me = await currentCaller();
  // the strip leads to `/tasks/all`: a role that cannot open it neither sees nor is counted the tasks waiting for a country
  const mayPlace = !me || canOpenPath(me.role, "/tasks/all");
  // D239 (09 §2): three ways to see the same results behind one switch — the board (first), today's list, and the timeline
  // v7 · 9-B: the cards are the results (chips, filters, source label); the three ways of looking that were here stay beside them
  // D361: «عجل دوّار» is the cards on a wheel (the same read, the same filters): it is `v=cards` with the wheel on
  const wheel = sp.v === "wheel";
  const v: "cards" | "board" | "list" | "timeline" = wheel ? "cards" : sp.v === "board" || sp.v === "list" || sp.v === "timeline" ? sp.v : domain || job ? "list" : "cards";
  const now = new Date();
  const today = ammanKey(now);
  const filters = parseResultFilters(sp);
  const period = resultsPeriod({ p: sp.p, from: sp.from, to: sp.to, day: sp.day }, now);
  // the address of the cards view without its cursor: every filter and the period (a change of one keeps the rest)
  const cardsBase: Record<string, string | undefined> = { v: wheel ? "wheel" : undefined, q: filters.q ?? undefined, type: filters.type ?? undefined, state: filters.state ?? undefined, source: filters.source ?? undefined, line: filters.line ?? undefined, mine: filters.mine ? "1" : undefined, ...Object.fromEntries(new URLSearchParams(resultsPeriodQuery(period)).entries()) };
  // the list starts at once (it does not wait for the country and the count of tasks without one, which it does not use)
  const cardsRead = v === "cards" ? loadResultList(filters, period, me?.role ?? "VIEWER") : null;
  const [country, unplaced, cards] = await Promise.all([selectedCountry(sp), mayPlace ? countUnplaced() : Promise.resolve(0), cardsRead]);
  // D341: when the newest run is newer than the newest card, the page says so (the answer to «ليش آخر نتيجة 14/12؟»)
  const ahead = v === "cards" ? runAheadWords(await loadRunVsCard(me?.role ?? null).catch(() => null), (d) => when(d.toISOString())) : null;
  const board = v === "list" || v === "cards" ? null : await loadBoard({ country, ...(domain ? { domain } : {}), role: me?.role ?? null, now, withTimeline: v === "timeline" });
  const view = v === "list" ? await loadResults({ limit: 60, country, ...(domain ? { domain } : {}), ...(day ? { day } : {}), ...(job ? { jobKey: job } : {}) }) : null;
  const q = (extra: Record<string, string | undefined>) => {
    const all: Record<string, string | undefined> = { v: v === "cards" ? undefined : v, domain, day, job, ...extra };
    const qs = Object.entries(all)
      .filter(([, x]) => x)
      .map(([k, x]) => `${k}=${encodeURIComponent(x!)}`)
      .join("&");
    return `/tasks/results${qs ? `?${qs}` : ""}`;
  };
  const href = (d: string | undefined) => q({ domain: d });
  const timelineDay = day && board?.days.includes(day) ? day : today;
  const chip = (on: boolean) => cn("h-10 max-md:h-11 px-3 text-sm", on && "border-accent bg-accent text-accent-fg");
  return (
    <div className="space-y-4">
      <CountryStrip count={unplaced} />
      {cards && v === "cards" ? (
        <ResultsFilters
          base={cardsBase}
          filters={filters}
          all={cards.all}
          chips={cards.chips}
          sources={cards.sources}
          lineFilter={cards.lineFilter}
          period={period}
          today={today}
          owner={me?.role === "OWNER"}
        />
      ) : null}
      {v !== "cards" ? (
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="المجال">
        {([undefined, "ads", "ops"] as const).map((d) => (
          <Link key={d ?? "all"} href={href(d)} aria-current={d === domain ? "true" : undefined}>
            <Chip className={chip(d === domain)}>{d ? DOMAIN_AR[d] : "الكل"}</Chip>
          </Link>
        ))}
        {v === "list" ? (
        <form method="get" action="/tasks/results" className="ms-auto flex flex-wrap items-center gap-2">
          <Input type="hidden" name="v" value="list" readOnly />
          {domain ? <Input type="hidden" name="domain" value={domain} readOnly /> : null}
          {job ? <Input type="hidden" name="job" value={job} readOnly /> : null}
          <label className="flex items-center gap-2 text-base text-fg-muted">
            يوم
            <Input type="date" name="day" dir="ltr" defaultValue={day} className="h-11 w-44" />
          </label>
          <Button type="submit" variant="secondary" size="sm">
            اعرض
          </Button>
          {day || job ? (
            <Link href={domain ? `/tasks/results?v=list&domain=${domain}` : "/tasks/results?v=list"} className="text-base font-semibold text-info hover:underline">
              الكل
            </Link>
          ) : null}
        </form>
        ) : null}
      </div>
      ) : null}
      {cards && v === "cards" ? (
        <div className="space-y-3">
          {cards.cards.length ? <ResultCardList cards={cards.cards} wheel={wheel} /> : <EmptyState title="ما في نتائج" hint="ما في نتيجة بهالفترة والفلاتر. غيّر الفترة أو شيل فلتر." />}
          {cards.nextCursor ? (
            <Link href={resultsAddress(cardsBase, { cursor: cards.nextCursor })} className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
              كمان نتايج
            </Link>
          ) : null}
        </div>
      ) : null}
      {ahead ? <p className="rounded-card border border-border bg-surface-1 p-3 text-base text-fg-muted">{ahead}</p> : null}
      {v === "cards" ? (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-fg-muted">
          <span>بشكل تاني:</span>
          {wheel ? <Link href="/tasks/results" className="font-semibold text-info hover:underline">بطاقات</Link> : <Link href="/tasks/results?v=wheel" className="font-semibold text-info hover:underline">عجل دوّار</Link>}
          <Link href="/tasks/results?v=board" className="font-semibold text-info hover:underline">سبورة</Link>
          <Link href="/tasks/results?v=list" className="font-semibold text-info hover:underline">قائمة</Link>
          <Link href="/tasks/results?v=timeline" className="font-semibold text-info hover:underline">خط زمني</Link>
        </p>
      ) : (
        <Link href="/tasks/results" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">← رجوع للبطاقات</Link>
      )}
      {board?.truncated ? <p className="text-base text-fg-muted">في تشغيلات كتير هالأسبوع، فممكن تكون بعض النتايج القديمة ناقصة.</p> : null}
      {board && v === "board" ? <ResultsBoard {...buildBoard(board.tasks, now, { doneShown: 8 })} /> : null}
      {board && v === "timeline" ? (
        <ResultsTimeline
          bars={weekBars(board.runs, board.days, (iso) => ammanKey(new Date(iso)))}
          day={timelineDay}
          today={today}
          hours={dayByHour(board.runs, timelineDay, (iso) => ammanKey(new Date(iso)), (iso) => ammanClock(new Date(iso)).hour)}
          hrefOf={(d) => q({ v: "timeline", day: d })}
        />
      ) : null}
      {view && v === "list" ? (
        view.rows.length ? (
        <ul className="m-0 list-none divide-y divide-border rounded-2xl border border-border bg-surface-1 p-0">
          {view.rows.map((r) => (
            <li key={r.id}>
              <Link href={r.href} className="block space-y-1 px-4 py-3 hover:bg-surface-2">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {r.jobNumber ? <JobNumber n={r.jobNumber} className="size-8 text-sm" /> : null}
                  <b className="min-w-0 text-base font-bold text-fg">{r.title}</b>
                  {r.status ? <StateWord state={runWordState(r.status)} /> : <Chip>دوري</Chip>}
                  {r.count > 1 ? <Chip>× {r.count}</Chip> : null}
                  <span className="ms-auto text-sm text-fg-muted">{when(r.at)}</span>
                </span>
                {r.summary ? <span className="block text-base text-fg-muted">{r.summary}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="ما في نتائج" hint="لما تخلص مهمة وتنقل نتيجتها بتظهر هون." />
      )
      ) : null}
      {view && view.hidden > 0 ? (
        <p className="text-base text-fg-muted">
          {view.hidden} تقرير فاضي مخفيين{view.hiddenWhy ? ` — ${view.hiddenWhy}` : ""}
        </p>
      ) : null}
    </div>
  );
}
