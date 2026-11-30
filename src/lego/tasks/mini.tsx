import { Fragment, type CSSProperties } from "react";
import { Icon } from "../icon";
import { AxIcon } from "../motion";
import type { KindMap, Piece } from "../types";
import { TRIGGER_ICON, kindIcon } from "./icons";

/**
 * THE MINI CHAIN (mockup app.js:164 `miniOf(ps, cur, o)`): the start tile (`i.f-trig`, an alarm) and one small coloured tile per piece (`i.f-<family>`), then — only while the task is on a piece (`cur`) — the striped belt `.mtrack` whose fill is the share
 * of pieces behind the current one. `cur` = the piece the run is on (running, waiting or stopped); the pieces before it are `done` (the current flows through them, in the CSS); `just` flips one in once (it has JUST finished); `zap` is the piece
 * that stopped while a request for Claude is really open (a lightning, the red tile). The icon of the current piece moves (`AxIcon`) only because it is the current one — real state, never a timer.
 */
export interface MiniOpts {
  /** the piece that has just finished (compared with the render before) */
  just?: readonly number[] | number | null;
  /** the piece that sparks */
  zap?: number | null;
}

export const beltWidth = (cur: number, n: number): number => Math.round(((cur + 0.5) / Math.max(1, n)) * 100);

export function Mini({ ps, T, cur = null, o = {} }: { ps: readonly Pick<Piece, "k">[]; T: KindMap; cur?: number | null; o?: MiniOpts }) {
  const just = o.just == null ? [] : Array.isArray(o.just) ? o.just : [o.just as number];
  return (
    <>
      <div className="mc">
        <i className="f-trig">
          <Icon n={TRIGGER_ICON} />
        </i>
        {ps.map((p, i) => {
          const t = T[p.k] ?? T.free;
          const fam = t?.f ?? "proc";
          const ic = t?.ic ?? kindIcon(p.k);
          const cls = [`f-${fam}`, cur != null && i < cur ? "done" : "", i === cur ? "cur" : "", just.includes(i) ? "just" : "", o.zap === i ? "zap" : ""].filter(Boolean).join(" ");
          return (
            <i key={i} className={cls} style={{ "--d": `${(i * 0.14).toFixed(2)}s` } as CSSProperties}>
              {o.zap === i ? <Icon n="lightning" /> : <AxIcon n={ic} on={i === cur} />}
            </i>
          );
        })}
      </div>
      {cur != null ? (
        <b className="mtrack">
          <s style={{ width: `${beltWidth(cur, ps.length)}%` }} />
        </b>
      ) : null}
    </>
  );
}

/** A mini chain with no state (the templates, the run history): the start tile and the pieces, nothing moving. */
export const MiniStill = ({ ps, T }: { ps: readonly Pick<Piece, "k">[]; T: KindMap }) => (
  <Fragment>
    <Mini ps={ps} T={T} />
  </Fragment>
);
