import { Panel } from "@/components/mb/section";
import { CAUSE_WORD, type StuckCause } from "@/core/stuck-rule";
import type { ProblemOut } from "@/server/stuck-rule";

const STATUS: Record<string, string> = { open: "Claude عم يدوّر", owner: "بانتظار قرارك", answered: "Claude جاوب" };

/** The one problem line of a stuck step (problem · cause · fix · who), or where it stands while Claude has not answered. Shown on the task's page and on the home page. */
export function ProblemCard({ p, name }: { p: ProblemOut; name?: string }) {
  const why = CAUSE_WORD[p.cause as StuckCause] ?? p.cause;
  return (
    <Panel className="space-y-1">
      <p className="text-base font-bold text-fg">
        {name ? `${name}: ` : ""}
        {p.problem ?? why}
      </p>
      <p className="text-base text-fg-muted">{STATUS[p.status] ?? p.status}</p>
      {p.causeText ? <p className="text-base text-fg">السبب: {p.causeText}</p> : null}
      {p.fix ? <p className="text-base text-fg">التصليح: {p.fix}</p> : null}
      {p.who ? <p className="text-base text-fg">على: {p.who}</p> : null}
    </Panel>
  );
}
