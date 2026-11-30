"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Icon } from "../../icon";
import { pillOf } from "../pill";
import type { TasksMapped } from "../types";
import { buildList, SORTS, type SortId } from "./list";
import { Avs } from "./parts";

/**
 * «قائمة»: one dense row for each task — name · who · when · the result of the last run · the state — for a computer and for a phone (where a row is two short lines). A press on a row opens the task. The sort is three chips: الأقرب وقتاً · الاسم · الحالة.
 */
export function ListView({ data, q, sort, onSort, now }: { data: TasksMapped; q: string; sort: SortId; onSort: (s: SortId) => void; now: number }) {
  const rows = useMemo(() => buildList(data, { q, sort, now: new Date(now) }), [data, q, sort, now]);
  return (
    <section className="tkv-list">
      <div className="tkv-sort">
        <span>رتّب حسب</span>
        <div className="days" role="group" aria-label="ترتيب القائمة">
          {SORTS.map((s) => (
            <button key={s.id} type="button" className={s.id === sort ? "on" : ""} aria-pressed={s.id === sort} onClick={() => onSort(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <ul className="tkv-ls">
          <li className="tkv-lhd" aria-hidden="true">
            <span>المهمة</span>
            <span>مين</span>
            <span>متى</span>
            <span>آخر تشغيل</span>
            <span>الحالة</span>
          </li>
          {rows.map((r) => {
            const pill = pillOf(r.t, r.x, data.A);
            const who = r.x.doer ? data.A[r.x.doer]?.n : null;
            return (
              <li key={r.t.id}>
                <Link href={r.x.href} className={`tkv-lr${r.t.on ? "" : " offc"}`} data-id={r.t.id}>
                  <span className="tkv-c1">
                    <span className="tic">
                      <Icon n={r.t.ic} />
                    </span>
                    <b>{r.t.n}</b>
                  </span>
                  <span className="tkv-c2">
                    <Avs keys={r.x.avs} A={data.A} />
                    {who ? <small>{who}</small> : null}
                  </span>
                  <span className="tkv-c3">
                    {r.x.trigText}
                    {r.nextTime && r.col !== "paused" ? <small>الجاية {r.nextTime}</small> : null}
                  </span>
                  <span className={`tkv-c4${r.last === "—" ? " nil" : ""}`}>
                    {r.last}
                    {r.result ? <small>{r.result}</small> : null}
                  </span>
                  <span className="tkv-c5">
                    <span className={pill.cls}>{pill.text}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="note">ما في مهمة بهالاسم.</p>
      )}
    </section>
  );
}
