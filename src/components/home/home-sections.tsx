import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronDown, OctagonAlert } from "lucide-react";
import { AlertStrip } from "@/components/home/alert-strip";
import { TileView } from "@/components/numbers/summary";
import { RunCard } from "@/components/tasks/run-card";
import { BuildCardButton } from "@/components/home/build-card-button";
import { ResultCardView } from "@/components/tasks/result-cards";
import { DayBoard } from "@/components/ui/day-board";
import { JobNumber } from "@/components/ui/job-number";
import { ReadinessCard } from "@/components/ui/readiness-card";
import { SectionTitle } from "@/components/ui/section-title";
import { Skeleton } from "@/components/ui/skeleton";
import { StateWord } from "@/components/ui/state-word";
import type { HomePlan } from "@/core/home";
import { ammanKey } from "@/core/dates";
import { readCards } from "@/core/result-cards";
import { todayLine } from "@/core/office-home";
import { homeCardsOf } from "@/core/site-cards";
import { getSetting } from "@/server/settings";
import { unlinkedLine } from "@/core/market-link";
import { attachDecisions } from "@/core/row-decision";
import { can, canOpenPath } from "@/core/roles";
import { runWordState } from "@/core/state-word";
import { loadHomeCompare, readStoredUpcoming } from "@/server/dash-snapshot";
import { cardsFor } from "@/core/run-access";
import { loadHomeTasks, loadResults } from "@/lib/tasks-view";
import { currentCaller } from "@/server/auth";
import { taskKeysFor } from "@/server/directory";
import { dashMemo } from "@/server/dash-memo";
import { rowDecisions } from "@/server/inbox";
import { listOldRequests, loadEndedNote } from "@/server/old-requests";
import { ProblemCard } from "@/components/tasks/problem-card";
import { listProblems } from "@/server/stuck-rule";
import { EndedNote, OldRequestsCard } from "@/components/home/request-notes";
import { loadNeeds } from "@/server/needs";
import { SummaryConflictCard } from "@/components/tasks/summary-flag";
import { loadSummaryView } from "@/server/summary-source";
import { CountryStrip, waitingWords } from "@/components/tasks/country-strip";
import { selectedCountry, selectedMarket } from "@/server/country";
import { cn } from "@/lib/utils";

/**
 * v7 · 1-B: two quiet notes above the status bar — «طلبات قديمة: N» (the ones made before a request had an end, already past it: closed all at once or kept, never by the deploy) and, once, the morning after,
 * what ended without a decision. Nothing is drawn when there is nothing, and a role with no inbox gets neither.
 */
export async function RequestNotes() {
  const me = await currentCaller();
  if (!me || me.demo || !canOpenPath(me.role, "/inbox")) return null;
  const owner = can(me.role, "owner_only");
  // v7 · step 4-C: ONE card per summary published from two sources
  const [old, ended, problems, sums] = await Promise.all([dashMemo("old-requests", me, "", () => listOldRequests()).catch(() => null), owner ? loadEndedNote().catch(() => null) : Promise.resolve(null), owner ? listProblems({ limit: 3 }).catch(() => []) : Promise.resolve([]), dashMemo("summary-view", me, "", () => loadSummaryView()).catch(() => null)]);
  const conflicts = sums?.conflicts ?? [];
  if (!old?.count && !ended && !problems.length && !conflicts.length) return null;
  return (
    <div className="min-w-0 space-y-3">
      {old?.count ? <OldRequestsCard count={old.count} drawnAt={old.drawnAt.toISOString()} /> : null}
      {ended ? <EndedNote count={ended.count} names={ended.names} /> : null}
      {problems.map((p) => (
        <ProblemCard key={p.id} p={p} name={p.jobKey} />
      ))}
      {conflicts.map((c) => (
        <SummaryConflictCard key={c.summary} c={c} owner={owner} />
      ))}
    </div>
  );
}

/** The loading shape of a section: a title line and a block, so a slow section never moves the others. */
export function SectionSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      <Skeleton className="h-5 w-32" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-card" />
      ))}
    </div>
  );
}

/**
 * THE FIRST TWO LINES OF «لوحة التحكم» (D199). ONE status bar — «N شغلات بدها انتباه» — that opens on what is wrong: the runs that stopped or were missed, then the alerts that ask something of him (red first, nothing cut off), then the
 * informational ones as «للعلم». A shut ad account that spent nothing is not one of them: it is one grey folded line, «حسابات معطّلة (N)». With nothing wrong the bar says so in one line. Under it ONE line
 * «بانتظار قرارك N» that goes to the decisions (the cards are the inbox's, the same press). Everything is read once (`loadNeeds`), so the count and the inbox never disagree.
 */
export async function TopStatus({ plan, decisionsLine = true }: { plan: HomePlan; /** step 8: the office draws the decisions as cards itself, so it asks for the status without the one line to them */ decisionsLine?: boolean }) {
  const me = await currentCaller();
  // T11 · D180: the header's country filters what waits (a decision or a stopped run takes its country from its task); what waits on a task without a country is counted in the strip
  const country = await selectedCountry();
  // step 8: the office draws the decisions from what its page already read, so for a role that has no kept summary the status bar does not read them again for the country; the owner's kept summary has them anyway
  const statusPlan: HomePlan = !decisionsLine && me?.role !== "OWNER" ? { ...plan, decisions: false } : plan;
  const [{ decisions, stuck: stuckAll, urgent, warns, told, quiet, canControl }, waiting] = await Promise.all([loadNeeds(me, statusPlan, { country }), loadNeeds(me, plan, { unplaced: true })]);
  const unplaced = waiting.decisions.length + waiting.stuck.length;
  // v7 · 1-B: a run that waits on the owner carries its decision on the row (read from the one read of the open requests)
  const stuck = me && stuckAll.length ? attachDecisions(stuckAll, await rowDecisions(me).catch(() => new Map())) : stuckAll;
  const alerts = [...urgent, ...warns];
  const attention = stuck.length + alerts.length;
  const red = urgent.length > 0;
  return (
    <section className="min-w-0 space-y-3" data-tour="needs" aria-label="شو بدّه انتباهك">
      {/* D212: ONE status strip — what needs attention (or «ما في شي بدّه انتباه») and, in the same card, the line «بدها تحديد بلد» when something waits for a country */}
      <div className={cn("min-w-0 overflow-hidden rounded-card border bg-surface-1", red ? "border-danger/40" : attention > 0 ? "border-warn/40" : "border-border")}>
        {attention > 0 ? (
          <details className="group min-w-0">
            <summary className={cn("flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 text-base font-bold", red ? "text-danger" : "text-warn")}>
              <span className="inline-flex min-w-0 items-center gap-2">
                {red ? <OctagonAlert className="size-5 shrink-0" aria-hidden /> : <AlertTriangle className="size-5 shrink-0" aria-hidden />}
                <span>{attention === 1 ? "شغلة وحدة بدها انتباه" : `${attention} شغلات بدها انتباه`}</span>
              </span>
              <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="min-w-0 space-y-3 border-t border-border p-3">
              {stuck.length ? (
                <div className="grid gap-3 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
                  {stuck.map((card) => (
                    <RunCard key={card.id} card={card} canControl={canControl} />
                  ))}
                </div>
              ) : null}
              {alerts.length ? <AlertStrip alerts={alerts} /> : null}
            </div>
          </details>
        ) : (
          <p className="flex min-h-12 items-center gap-2 px-4 py-2 text-base text-fg-muted">
            <CheckCircle2 className="size-5 shrink-0 text-ok" aria-hidden /> ما في شي بدّه انتباه ✓
          </p>
        )}
        {unplaced > 0 ? (
          <div className="border-t border-border">
            <CountryStrip bare count={unplaced} text={waitingWords} href="/inbox?unplaced=1" />
          </div>
        ) : null}
      </div>
      {plan.decisions && decisionsLine ? <DecisionsLine count={decisions.length} /> : null}
      {told.length > 0 ? <Told alerts={told} /> : null}
      {quiet.length > 0 ? <QuietAccounts accounts={quiet} /> : null}
    </section>
  );
}

/** «بانتظار قرارك N»: one line to the decisions. The cards are the inbox's. */
function DecisionsLine({ count }: { count: number }) {
  return (
    <Link href="/inbox" className="flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-card border border-border bg-surface-1 px-4 py-2 hover:bg-surface-2" aria-label="بانتظار قرارك">
      <span className="inline-flex min-w-0 items-center gap-2 text-base font-bold text-fg">
        بانتظار قرارك
        {count > 0 ? <span className="rounded-full bg-warn px-2.5 py-0.5 font-display text-base font-bold tabular-nums text-warn-fg">{count}</span> : <span className="text-base font-normal text-fg-muted">ما في قرار ✓</span>}
      </span>
      <span className="shrink-0 text-base font-semibold text-info">{count > 0 ? "كل القرارات" : "بانتظارك"}</span>
    </Link>
  );
}

/** the informational alerts: a quiet line each, never counted */
function Told({ alerts }: { alerts: { key: string; href: string; text: string }[] }) {
  return (
    <ul className="m-0 min-w-0 list-none space-y-1 p-0 text-sm text-fg-muted" aria-label="للعلم">
      {alerts.map((a) => (
        <li key={a.key} className="min-w-0">
          <Link href={a.href} className="hover:underline">
            للعلم: {a.text}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** «حسابات معطّلة (N)»: the shut accounts that spent nothing in 30 days — one grey folded line, never an alert (D196). */
function QuietAccounts({ accounts }: { accounts: { name: string; word: string }[] }) {
  return (
    <details className="group min-w-0 rounded-card border border-border bg-surface-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 text-base text-fg-muted">
        <span>حسابات معطّلة ({accounts.length})</span>
        <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="min-w-0 space-y-1 border-t border-border p-3 text-base text-fg-muted">
        <ul className="m-0 list-none space-y-1 p-0">
          {accounts.map((a) => (
            <li key={a.name} className="min-w-0">
              {a.name} — {a.word}
            </li>
          ))}
        </ul>
        <p className="text-sm">ما صرفت ولا دولار بآخر 30 يوم، فما بتنعدّ مشكلة.</p>
      </div>
    </details>
  );
}

/**
 * «وين كنا وكيف صرنا» (section 4): four tiles — the last seven complete days against the seven before. A tile whose number is missing says WHY in a sentence; when all four are missing
 * the card «شو ناقص لتطلع الأرقام» stands in place of four dashes, each missing thing with the button that fixes it (a button the role cannot open is not drawn).
 */
export async function NumbersSection({ plan }: { plan: HomePlan }) {
  const me = await currentCaller();
  // D217: the tiles follow the country chosen in the header (عام = all markets)
  const market = await selectedMarket();
  const c = await dashMemo("compare", me, market ?? "all", () => loadHomeCompare(market));
  const rows = c.readiness.map((r) => ({ ...r, action: r.action && me && canOpenPath(me.role, r.action.href) ? r.action : null }));
  // D218: what no country of the site holds is said on its own line, never dropped
  const unlinked = unlinkedLine(c.unlinked);
  return (
    <section className="space-y-3" data-tour="numbers" aria-label="وين كنا وكيف صرنا">
      <SectionTitle hint="آخر 7 أيام مقابل الـ7 اللي قبلهم" {...(plan.numbersHref ? { href: plan.numbersHref, linkLabel: "كل الأرقام" } : {})}>
        وين كنا وكيف صرنا
      </SectionTitle>
      {c.allMissing ? (
        <ReadinessCard rows={rows} fold />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {c.tiles.map((t) => (
            <TileView key={t.key} t={t} compact />
          ))}
        </div>
      )}
      {unlinked ? (
        <p className="text-sm text-fg-muted">
          {unlinked} · <Link href="/settings/advanced/places" className="underline">اربطه ببلد</Link>
        </p>
      ) : null}
    </section>
  );
}

/** «الجاي اليوم» (section 5): the first three moments still to come, as the board of an airport, and the link to the whole day. Nothing to come: not drawn. */
export async function UpcomingSection() {
  const me = await currentCaller();
  const country = await selectedCountry();
  // D215: the owner's «الجاي اليوم» is what the worker kept a minute ago, while nothing of his own was written since
  const kept = me && me.role === "OWNER" && !me.demo ? await readStoredUpcoming(country ?? "") : null;
  const upcoming = kept ?? (await dashMemo("upcoming", me, country ?? "", async () => loadHomeTasks(me ? await taskKeysFor(me) : [], { country }))).upcoming;
  const tasks = { upcoming };
  if (!tasks.upcoming.lines.length) return null;
  const rows = tasks.upcoming.lines.slice(0, 3).map((l) => ({ id: l.id, time: l.time, title: l.name, who: l.who, state: "next" as const, href: l.href }));
  return (
    <section className="space-y-3" aria-label="الجاي اليوم">
      <SectionTitle href="/tasks/day" linkLabel={tasks.upcoming.total > rows.length ? `كل جدول اليوم (${tasks.upcoming.total})` : "كل جدول اليوم"}>
        الجاي اليوم
      </SectionTitle>
      <div className="rounded-card border border-border bg-surface-1 px-4">
        <DayBoard rows={rows} label="الجاي اليوم" />
      </div>
    </section>
  );
}

/** The home's «today in one line» (step 8): the same read as «الجاي اليوم» (the minute summary for the owner, else the 4-second memo), drawn as one sentence. */
export async function TodayLine() {
  const me = await currentCaller();
  const country = await selectedCountry();
  const kept = me && me.role === "OWNER" && !me.demo ? await readStoredUpcoming(country ?? "") : null;
  const upcoming = kept ?? (await dashMemo("upcoming", me, country ?? "", async () => loadHomeTasks(me ? await taskKeysFor(me) : [], { country }))).upcoming;
  const line = todayLine(upcoming);
  if (!line) return null;
  return (
    <Link href="/tasks/day" className="flex min-h-11 items-center justify-between gap-3 text-base text-fg-muted hover:underline">
      <span className="min-w-0">{line}</span>
      <span className="shrink-0 font-semibold text-info">جدول اليوم</span>
    </Link>
  );
}

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** «آخر النتائج» (section 6): the last three results, each as ONE sentence with its word; «الكل» opens them all. Empty ones are not listed; with nothing to show it is not drawn. */
export async function ResultsSection() {
  const view = await loadResults({ limit: 12, country: await selectedCountry() });
  const rows = view.rows.slice(0, 3);
  if (!rows.length) return null;
  return (
    <section className="space-y-3" aria-label="آخر النتائج">
      <SectionTitle href="/tasks/results" linkLabel="الكل">
        آخر النتائج
      </SectionTitle>
      <ul className="m-0 list-none divide-y divide-border rounded-card border border-border bg-surface-1 p-0">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="block space-y-1 px-4 py-3 hover:bg-surface-2">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {r.jobNumber ? <JobNumber n={r.jobNumber} className="size-8 text-sm" /> : null}
                <b className="min-w-0 text-base font-bold text-fg">{r.title}</b>
                {r.status ? <StateWord state={runWordState(r.status)} /> : null}
                <span className="ms-auto text-sm text-fg-muted">{when(r.at)}</span>
              </span>
              {r.summary ? <span className="block text-base text-fg-muted">{r.summary}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}


/**
 * «اللي صار أمس وبالليل» (owner decision 11, 13 Dec): the card the worker built in the morning, read from ONE stored value (`home.cards`) — no query of its own on the home screen. Nothing is shown before the first
 * card exists, and a card from an older day is said to be old, never passed off as today's.
 */
export async function HomeCardsSection({ always = false }: { /** the office home always has both places (D342); the older dashboard keeps its old way (nothing until a card exists) */ always?: boolean } = {}) {
  // the card carries the ads' own numbers (spend, cost of a confirmed order): it is for the roles that may see the ads
  const me = await currentCaller();
  if (!me || !can(me.role, "ads.view")) return null;
  const all = homeCardsOf(await getSetting("home.cards"));
  const nowAt = new Date();
  const today = ammanKey(nowAt);
  // «اللي صار اليوم»: on the day it was built for, and after midnight until the new day's morning card exists (so the finished day's figures do not vanish when they become final); then the morning card says it
  const yesterday = ammanKey(new Date(nowAt.getTime() - 86_400_000));
  const eveningFresh = all.evening.day === today || (all.evening.day === yesterday && all.morning.day !== today);
  const evening = eveningFresh ? cardsFor(me.role, readCards(all.evening.cards)) : [];
  const morning = cardsFor(me.role, readCards(all.morning.cards));
  const showMorning = !!all.morning.day && morning.length > 0;
  if (!always && !evening.length && !showMorning) return null;
  const owner = can(me.role, "owner_only") && !me.demo;
  // D342: the two cards are always on the home (the owner's decision 13/12): before one is built it says so, and the owner may build it now
  const empty = (words: string, slot: "morning" | "evening") => (
    <div className="flex flex-wrap items-center gap-3 rounded-card border border-dashed border-border bg-surface-1 p-4">
      <p className="m-0 min-w-0 flex-1 text-base text-fg-muted">{words}</p>
      {owner ? <BuildCardButton slot={slot} /> : null}
    </div>
  );
  return (
    <>
      <section className="space-y-3" aria-label="شو صار اليوم">
        <SectionTitle>شو صار اليوم (كل الحسابات)</SectionTitle>
        {evening.length ? (
          <>
            {all.evening.day !== today ? <p className="m-0 text-sm text-fg-muted">هاي بطاقة يوم {all.evening.day}.</p> : null}
            <div className="space-y-3">
              {evening.map((c, i) => (
                <ResultCardView key={c.key ?? i} card={c} />
              ))}
            </div>
          </>
        ) : (
          empty("بطاقة اليوم بتنبني آخر اليوم. ممكن تبنيها هلق بأرقام لحد هلأ.", "evening")
        )}
      </section>
      <section className="space-y-3" aria-label="شو صار امبارح بالليل">
        <SectionTitle>شو صار امبارح بالليل (كل الحسابات)</SectionTitle>
        {showMorning ? (
          <>
            {all.morning.day !== today ? <p className="m-0 text-sm text-fg-muted">هاي بطاقة يوم {all.morning.day}، لسا ما انبنت بطاقة اليوم.</p> : null}
            <div className="space-y-3">
              {morning.map((c, i) => (
                <ResultCardView key={c.key ?? i} card={c} />
              ))}
            </div>
          </>
        ) : (
          empty("لسا ما انبنت بطاقة أمس: بتنبني لحالها الصبح لما يكون بناء البطاقات شغّال (من الإعدادات ← المهام الدورية).", "morning")
        )}
      </section>
    </>
  );
}
