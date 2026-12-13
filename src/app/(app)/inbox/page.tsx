import Link from "next/link";
import { InboxCard } from "@/components/inbox/inbox-card";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/card";
import { DOMAIN_AR, type InboxDomain } from "@/core/inbox";
import { loadNeeds } from "@/server/needs";
import { CountryStrip, waitingWords } from "@/components/tasks/country-strip";
import { selectedCountry } from "@/server/country";
import { homePlan } from "@/core/home";
import { AlertStrip } from "@/components/home/alert-strip";
import { RunCard } from "@/components/tasks/run-card";
import { currentCaller, requirePage } from "@/server/auth";
import { cn } from "@/lib/utils";

export const metadata = { title: "بانتظارك" };
export const dynamic = "force-dynamic";

const DOMAINS: readonly (InboxDomain | "all")[] = ["all", "ads", "ops", "work"];

/**
 * بانتظارك ← بانتظار قرارك: every decision that waits, as the same card — what Claude asked, every change to Meta, a job nobody can finish.
 * Red first, then the one that runs out soonest, then the newest. Approved on the site only, never from Telegram.
 */
export default async function InboxPage({ searchParams: searchParamsP }: { searchParams: Promise<{ domain?: string; unplaced?: string; country?: string; market?: string }> }) {
  await requirePage("inbox.view");
  const searchParams = await searchParamsP;
  const caller = await currentCaller();
  const domain = (DOMAINS as readonly string[]).includes(searchParams.domain ?? "") && searchParams.domain !== "all" ? (searchParams.domain as InboxDomain) : undefined;
  // A4: the same list the dashboard counts — the decisions, then the runs that stopped (they are «work»), then the alerts that ask something (shown under «الكل»)
  // T11 · D180: the header's country filters it; `?unplaced=1` lists what waits on a task that has no country yet (the strip opens it)
  const country = await selectedCountry(searchParams);
  const unplacedMode = searchParams.unplaced === "1";
  const plan = caller ? homePlan(caller.role) : null;
  const [needs, waiting] = await Promise.all([caller && plan ? loadNeeds(caller, plan, unplacedMode ? { unplaced: true } : { country }) : null, caller && plan && !unplacedMode ? loadNeeds(caller, plan, { unplaced: true }) : null]);
  const unplaced = waiting ? waiting.decisions.length + waiting.stuck.length : 0;
  const items = (needs?.decisions ?? []).filter((i) => !domain || i.domain === domain);
  // v7 · 1-B: a run that waits on a decision is already a decision card above — it is not a second row here
  const stuck = !domain || domain === "work" ? (needs?.stuck ?? []).filter((c) => c.state !== "approval") : [];
  const alerts = !domain ? [...(needs?.urgent ?? []), ...(needs?.warns ?? [])] : [];
  const nothing = !items.length && !stuck.length && !alerts.length;
  return (
    <div className="space-y-4" data-tour="pending">
      <CountryStrip count={unplaced} text={waitingWords} href="/inbox?unplaced=1" />
      {unplacedMode ? (
        <Link href="/inbox" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
          رجوع لبانتظارك
        </Link>
      ) : null}
      <div className="flex flex-wrap gap-2" role="group" aria-label="المجال">
        {DOMAINS.map((d) => {
          const active = (d === "all" && !domain) || d === domain;
          return (
            <Link key={d} href={d === "all" ? "/inbox" : `/inbox?domain=${d}`} aria-current={active ? "true" : undefined}>
              <Chip className={cn("h-10 max-md:h-[44px] px-3 text-sm", active && "border-accent bg-accent text-accent-fg")}>{d === "all" ? "الكل" : DOMAIN_AR[d]}</Chip>
            </Link>
          );
        })}
      </div>
      {items.length || stuck.length ? (
        <div id="approval" className="grid scroll-mt-24 gap-3 lg:grid-cols-2">
          {items.map((i) => (
            <InboxCard key={i.id} item={i} />
          ))}
          {stuck.map((card) => (
            <RunCard key={card.id} card={card} canControl={needs!.canControl} />
          ))}
        </div>
      ) : null}
      {alerts.length ? <AlertStrip alerts={alerts} /> : null}
      {nothing ? <EmptyState title="ما في شي بانتظارك ✓" hint="لما قاعدة أو Claude يقترح صرف أو سؤال، بيوصلك هون وبالجرس." /> : null}
    </div>
  );
}
