"use client";

import { Icon } from "../../icon";
import { VIEWS, type ViewId } from "./model";

/**
 * THE SWITCH OF VIEWS and the search by name. The switch is a small list that opens from one line («طريقة العرض: بطاقات»), the cards being the default. The search
 * is the mockup's `.field`. Both stay above every view.
 */
export function ViewBar({ view, onView, q, onQ }: { view: ViewId; onView: (v: ViewId) => void; q: string; onQ: (q: string) => void }) {
  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0]!;
  return (
    <div className="tkv-bar">
      {/* D340: ONE way to look is shown (the cards); the others are a small list, not a row of buttons */}
      <details className="tkv-menu">
        <summary>
          <Icon n={current.icon} />
          طريقة العرض: {current.label}
          <Icon n="arrow-down" />
        </summary>
        <div className="tkv-list" role="group" aria-label="طريقة عرض المهام">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={v.id === view ? "on" : ""}
              aria-pressed={v.id === view}
              data-view={v.id}
              onClick={(e) => {
                onView(v.id);
                e.currentTarget.closest("details")?.removeAttribute("open");
              }}
            >
              <Icon n={v.icon} />
              {v.label}
            </button>
          ))}
        </div>
      </details>
      <div className="field tkv-q">
        <span className="tkv-qi" aria-hidden="true">
          <Icon n="magnifying-glass" />
        </span>
        <input type="search" value={q} onChange={(e) => onQ(e.target.value)} placeholder="دوّر على مهمة بالاسم" aria-label="دوّر على مهمة بالاسم" enterKeyHint="search" autoComplete="off" />
        {q ? (
          <button type="button" className="ib tkv-qx" aria-label="امسح البحث" onClick={() => onQ("")}>
            <Icon n="x" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
