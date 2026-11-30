"use client";

import { useRef, type ReactNode } from "react";
import { Icon } from "../icon";
import type { Actor, Mood, PickOpt, PickSheet } from "../types";
import { LegoSheet } from "./sheet";
import { useLegoToast } from "./toast";

/** An option of the pick sheet: the mockup's `PickOpt` plus `why` (app.js:314 `x.why`: the toast a disabled option gives). */
export type LegoPickOpt = PickOpt & { why?: string };
/** What the pick sheet shows (app.js:99 `pickSheet(o)`): the mockup's `PickSheet` with `why` allowed on the options. */
export type LegoPickData = Omit<PickSheet, "opts"> & { opts: LegoPickOpt[] };

/**
 * THE PICK SHEET (mockup app.js:99–101 `pickSheet(o)` + `ACT.opt` / `ACT.cus`): a sheet with a title, an optional note, the list of options (`.opts` > `.opt`, the chosen one `.on` with a check, `.dis`, `.red`;
 * an icon `.oi`, or a drawn actor `av`, a small line `sub`) and, when `custom`, the field «أو اكتب غيرها». The mockup has no search box and no groups; neither does this.
 * A pick closes the sheet and then calls `onPick(v)` (so `onPick` may open the next sheet and the one history entry stays); a disabled option only says why in a toast («مش متاح» when it gives none).
 * `pick = null` = closed. `renderAv` draws an option's actor (the mockup's `av(a, mood)`, the office lane's picture of the character); without it such an option shows no picture.
 */
export function LegoPickSheet({ pick, onClose, renderAv }: { pick: LegoPickData | null; onClose: () => void; renderAv?: (a: Actor, mood: Mood) => ReactNode }) {
  const toast = useLegoToast();
  const cus = useRef<HTMLInputElement>(null);
  const done = (v: string) => {
    if (!pick) return;
    onClose();
    pick.onPick(v);
  };
  const custom = () => {
    const v = (cus.current?.value ?? "").trim();
    if (v) done(v);
  };
  return (
    <LegoSheet open={!!pick} title={pick?.title ?? ""} onClose={onClose}>
      {pick ? (
        <>
          {pick.note ? <p>{pick.note}</p> : null}
          <div className="opts">
            {pick.opts.map((x, i) => (
              <button
                key={`${i}:${x.v}`}
                type="button"
                className={`opt${x.v === pick.cur ? " on" : ""}${x.dis ? " dis" : ""}${x.red ? " red" : ""}`}
                aria-disabled={x.dis || undefined}
                onClick={() => (x.dis ? toast(x.why || "مش متاح") : done(x.v))}
              >
                {x.av ? renderAv?.(x.av, x.mood ?? "") : x.ic ? (
                  <span className="oi">
                    <Icon n={x.ic} />
                  </span>
                ) : null}
                <span>
                  {x.l}
                  {x.sub ? <small>{x.sub}</small> : null}
                </span>
                {x.v === pick.cur ? <Icon n="check" /> : null}
              </button>
            ))}
          </div>
          {pick.custom ? (
            <div className="field">
              <input
                ref={cus}
                id="cus"
                type="text"
                placeholder="أو اكتب غيرها"
                autoComplete="off"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    custom();
                  }
                }}
              />
              <button type="button" className="btn" onClick={custom}>
                تم
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </LegoSheet>
  );
}
