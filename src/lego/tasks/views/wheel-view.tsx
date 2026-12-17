"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { CoverflowCore } from "@/lib/coverflow-core";
import { Icon } from "../../icon";
import { pillOf } from "../pill";
import type { TasksMapped } from "../types";
import { Avs } from "./parts";
import { rowsOf } from "./model";

/**
 * «عجل دوّار» (D361, the owner's wheel on the tasks): the same tasks as every other view, on a ring that turns under the finger. The engine is the shared `coverflow-core` (the site's wheel uses it too); the card is the board's compact card
 * drawn without the link — a tap on the centre card opens the task, a tap on a side card brings it to the centre. The ring is clipped inside its frame: the page never moves sideways.
 */
export function WheelView({ data, q }: { data: TasksMapped; q: string }) {
  const router = useRouter();
  const rows = useMemo(() => rowsOf(data, q), [data, q]);
  const items = useMemo(
    () =>
      rows.map(({ t, x }) => {
        const pill = pillOf(t, x, data.A);
        return {
          key: t.id,
          title: t.n,
          node: (
            <div className={`tc tkv-c tkv-wc${t.on ? "" : " offc"}`} data-id={t.id} data-state={x.state ?? "none"}>
              <div className="tc-h">
                <span className="tic">
                  <Icon n={t.ic} />
                </span>
                <div className="tc-t">
                  <h3>{t.n}</h3>
                  <p>{x.trigText}</p>
                </div>
              </div>
              <div className="tc-f">
                <span className={pill.cls}>{pill.text}</span>
                <Avs keys={x.avs} A={data.A} />
              </div>
            </div>
          ),
        };
      }),
    [rows, data.A],
  );
  if (!rows.length) return <p className="note">ما في مهمة بهالاسم.</p>;
  return (
    <div className="tkv-wheel">
      <CoverflowCore
        items={items}
        label="عجل المهام"
        onOpen={(i) => {
          const href = rows[i]?.x.href;
          if (href) router.push(href);
        }}
        cardRatio={1.1}
        renderArrow={({ dir, label, className, onClick }) => (
          <button type="button" className={`ib ${className}`} aria-label={label} onClick={onClick}>
            <span style={dir === 1 ? { display: "inline-flex", transform: "scaleX(-1)" } : undefined}>
              <Icon n="arrow-right" />
            </span>
          </button>
        )}
      />
    </div>
  );
}
