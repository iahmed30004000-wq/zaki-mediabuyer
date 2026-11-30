"use client";

import { Icon } from "../../icon";
import { VIEWS, type ViewId } from "./model";

/**
 * THE SWITCH OF VIEWS and the search by name. The switch is the mockup's own chips (`.days`: a chip of the floor colour, the chosen one in ink) with the icon of the view; on a phone the row scrolls sideways instead of wrapping. The search
 * is the mockup's `.field`. Both stay above every view.
 */
export function ViewBar({ view, onView, q, onQ }: { view: ViewId; onView: (v: ViewId) => void; q: string; onQ: (q: string) => void }) {
  return (
    <div className="tkv-bar">
      <div className="days tkv-sw" role="group" aria-label="طريقة عرض المهام">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" className={v.id === view ? "on" : ""} aria-pressed={v.id === view} data-view={v.id} onClick={() => onView(v.id)}>
            <Icon n={v.icon} />
            {v.label}
          </button>
        ))}
      </div>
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
