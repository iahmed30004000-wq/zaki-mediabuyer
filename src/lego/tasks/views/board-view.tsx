"use client";

import { useMemo } from "react";
import type { TasksMapped } from "../types";
import { buildBoard } from "./board";
import { CompactCard } from "./parts";

/**
 * «لوحة الحالات»: a column for each state — واقفة · شغّالة هلق · فاتت · جاية اليوم · خلصت اليوم · (مش اليوم) · موقّفة. A column with nothing is a thin header (its name written sideways); on a phone the columns slide sideways and
 * snap one by one. The cards inside are the compact card of the tasks list; the column a card stands in is the real state of its run and the moments of its day.
 */
export function BoardView({ data, q, now }: { data: TasksMapped; q: string; now: number }) {
  const cols = useMemo(() => buildBoard(data, q, now), [data, q, now]);
  if (!cols.some((c) => c.rows.length)) return <p className="note">ما في مهمة بهالاسم.</p>;
  return (
    <div className="tkv-bd" role="list" aria-label="لوحة الحالات">
      {cols.map((c) => (
        <section key={c.id} role="listitem" className={`tkv-col c-${c.id}${c.rows.length ? "" : " nil"}`} aria-label={`${c.title}: ${c.rows.length}`} data-col={c.id}>
          <header className="tkv-ch">
            <h3>{c.title}</h3>
            <span className="tkv-n">{c.rows.length}</span>
          </header>
          {c.rows.length ? (
            <div className="tkv-cc">
              {c.rows.map(({ t, x }) => (
                <CompactCard key={t.id} t={t} x={x} A={data.A} />
              ))}
            </div>
          ) : null}
        </section>
      ))}
    </div>
  );
}
