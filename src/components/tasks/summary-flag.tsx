import { Panel } from "@/components/mb/section";
import { FLAG_WORD, type SummaryConflict } from "@/core/summary-source";
import { SummaryAct } from "./summary-act";

/** ONE flag per summary published from several sources (v7 · step 4-C): who says what, and — for the owner — the buttons that name the one source. The site does not pick. */
export function SummaryConflictCard({ c, owner }: { c: SummaryConflict; owner: boolean }) {
  return (
    <Panel className="space-y-2">
      <p className="text-base font-bold text-fg">{FLAG_WORD.conflict}</p>
      <p className="text-base text-fg">{c.summary}</p>
      <ul className="space-y-1 text-base text-fg-muted">
        {c.tasks.map((t) => (
          <li key={t.key}>
            {t.name} — {t.source}
          </li>
        ))}
      </ul>
      {owner ? <SummaryAct approve={{ summary: c.summary, sources: c.sources }} /> : <p className="text-base text-fg-muted">القرار للمالك: هو اللي بيحدد المصدر الواحد.</p>}
    </Panel>
  );
}

/** «مصدرها مش المعتمد» on the task that publishes the summary from another source than the one the owner named. */
export function SummaryNotApprovedCard({ jobKey, summary, source, approved, owner }: { jobKey: string; summary: string; source: string; approved: string; owner: boolean }) {
  return (
    <Panel className="space-y-2">
      <p className="text-base font-bold text-fg">{FLAG_WORD.not_approved}</p>
      <p className="text-base text-fg-muted">
        {summary}: المهمة بتقول «{source}» والمصدر المعتمد «{approved}».
      </p>
      {owner ? <SummaryAct follow={{ jobKey, source: approved }} /> : null}
    </Panel>
  );
}
