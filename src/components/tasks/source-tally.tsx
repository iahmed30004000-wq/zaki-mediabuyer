import { Num } from "@/components/mb/num";
import type { SourceTallyRow } from "@/server/result-cards";

/**
 * v7 · 9-A3b (D275) · «من وين إجت النتايج» on the task's page: per source, how many cards it brought and how many decisions came out of them in the last 30 days, each with its «ليش؟», built only from cards the viewer may see
 * (the types a role may not read do not count). Cards that came with no source are one line of their own («—»). When the window held more than one read takes, nothing is claimed (the numbers would be short).
 */
export function SourceTally({ rows, withoutSource, truncated }: { rows: readonly SourceTallyRow[]; withoutSource: number; truncated: boolean }) {
  const named = rows.filter((r) => r.name !== null);
  if (!rows.length && !withoutSource && !truncated) return <p className="text-base text-fg-muted">لسا ما إجت نتيجة بآخر 30 يوم.</p>;
  return (
    <div className="space-y-2">
      <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1 p-0">
        {named.map((r) => (
          <li key={r.sourceKey} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-base">
            <span className="font-bold text-fg">{r.name}</span>
            <span className="flex items-center gap-3 text-fg-muted">
              <Num value={truncated ? null : r.cards} term="sourceCards" source="log" label="بطاقات" />
              <Num value={truncated ? null : r.pressed} term="sourcePresses" source="log" label="قرارات" />
            </span>
          </li>
        ))}
      </ul>
      <p className="text-base text-fg-muted">
        بطاقات إجت بلا مصدر: <Num value={truncated ? null : withoutSource} term="sourceCards" source="log" />
      </p>
      {truncated ? <p className="text-base text-fg-muted">فيه بيانات أكتر من اللي بتنقرا مرة وحدة، فما منعرض أرقام ناقصة.</p> : null}
    </div>
  );
}
