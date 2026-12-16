import Link from "next/link";
import { Suspense } from "react";
import { CheckCircle2 } from "lucide-react";
import { RequestNotes, TodayLine, TopStatus } from "@/components/home/home-sections";
import { InboxCard } from "@/components/inbox/inbox-card";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionTitle } from "@/components/ui/section-title";
import type { InboxItem } from "@/core/inbox";
import { homePlan } from "@/core/home";
import { can } from "@/core/roles";
import { resultsWaitingLine, seeAllWords, splitDecisions } from "@/core/office-home";
import { currentCaller } from "@/server/auth";
import { TeamHomeCard } from "@/components/home/team-card";
import { BankBars } from "@/components/settings/bank-view";
import { HomeCardsSection } from "@/components/home/home-sections";
import { loadBankCounts, type BankView } from "@/server/bank-states";

/**
 * «بانتظار قرارك» on the home (v7 · step 8): the decisions that hold something up, each a `DecisionCard`, the first `HOME_DECISIONS` of them; the rest are counted behind one «شوف الكل».
 * It is the list: «مكتبك» in the office keeps its figure and its count only. A result card with unanswered buttons is not listed here — one line at the end counts them (`resultsWaiting`,
 * null until the result types carry buttons: step 9, so no number is drawn rather than a guessed one).
 */
export function DecisionsSection({ items, count, resultsWaiting = null }: { items: readonly InboxItem[]; count: number; resultsWaiting?: number | null }) {
  const { shown, more } = splitDecisions(items, count);
  const results = resultsWaitingLine(resultsWaiting);
  return (
    <section className="min-w-0 space-y-3" data-tour="decisions" aria-label="بانتظار قرارك">
      <SectionTitle {...(more > 0 ? { href: "/inbox", linkLabel: seeAllWords(Math.max(count, items.length)) } : {})}>بانتظار قرارك</SectionTitle>
      {shown.length ? (
        <div className="grid gap-3 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
          {shown.map((i) => (
            <InboxCard key={i.id} item={i} />
          ))}
        </div>
      ) : (
        <p className="flex min-h-12 items-center gap-2 rounded-card border border-border bg-surface-1 px-4 py-2 text-base text-fg-muted">
          <CheckCircle2 className="size-5 shrink-0 text-ok" aria-hidden /> ما في شي بانتظار قرارك ✓
        </p>
      )}
      {results ? (
        <Link href="/tasks/results" className="flex min-h-11 items-center justify-between gap-3 text-base font-semibold text-info hover:underline">
          <span>{results}</span>
          <span>النتائج</span>
        </Link>
      ) : null}
    </section>
  );
}

/**
 * «البنك» on the home (D342): the NEW bank — for each product and country how full it is and how many of each state (the bars of the bank page), read from the bank's own rows. It no longer reads the sheets' table («ما في فيديوهات بالشيت»).
 * The first six pairs only, «افتح البنك» for the rest.
 */
export async function BankSection() {
  // D342: the bars come from COUNTS the database makes (one groupBy), not from reading the videos: the home's cost does not grow with the bank
  const view: BankView = await loadBankCounts(new Date()).catch(() => ({ rows: [], noCountry: 0, cut: false, error: true as const }));
  const rows = view.rows.slice(0, 6);
  return (
    <div className="space-y-3" data-tour="home-bank">
      <SectionTitle href="/ads/videos" linkLabel={view.rows.length > rows.length ? `افتح البنك (+${view.rows.length - rows.length})` : "افتح البنك"}>البنك</SectionTitle>
      <BankBars view={{ ...view, rows }} compact />
    </div>
  );
}

/**
 * THE HOME'S SECTIONS (step 8), in the order of the question «شو بدّه مني اليوم؟»: what holds something up first — the old requests, the open problems, the two-sources flag (`RequestNotes`),
 * what needs attention (the red alarms and the stopped runs, `TopStatus` without its line to the decisions), the decisions as cards, then today in one line. Each reads what it read on the
 * dashboard before (the minute summary for the owner, the 4-second memo for the rest); the decisions are the ones the office page already read: the status bar does not read them again for a role without a kept summary, and the kept summary is read once per request. «شوف الكل» and the old requests are counted by what the page read (the old requests and the summary flag are kept 4 s like the rest).
 */
export async function OfficeHome({ items, count }: { items: readonly InboxItem[]; count: number }) {
  const me = await currentCaller();
  if (!me) return null;
  const plan = homePlan(me.role);
  const mayDecide = can(me.role, "inbox.view");
  return (
    <div className="min-w-0 space-y-4 px-4" data-tour="office-home">
      <Suspense fallback={null}>
        <RequestNotes />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-12 w-full rounded-card" />}>
        <TopStatus plan={plan} decisionsLine={false} />
      </Suspense>
      {mayDecide ? <DecisionsSection items={items} count={count} /> : null}
      {can(me.role, "ads.view") ? (
        <Suspense fallback={null}>
          <HomeCardsSection always />
        </Suspense>
      ) : null}
      {can(me.role, "ads.view") ? (
        <Suspense fallback={null}>
          <BankSection />
        </Suspense>
      ) : null}
      {can(me.role, "ops.view") ? (
        <Suspense fallback={<Skeleton className="h-40 w-full rounded-card" />}>
          <TeamHomeCard />
        </Suspense>
      ) : null}
      {plan.tasks ? (
        <Suspense fallback={null}>
          <TodayLine />
        </Suspense>
      ) : null}
    </div>
  );
}
