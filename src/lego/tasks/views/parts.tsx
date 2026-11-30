"use client";

import Link from "next/link";
import { Icon } from "../../icon";
import type { Actor, Task } from "../../types";
import { Av } from "../av";
import { pillOf } from "../pill";
import type { CardExtra, TasksMapped } from "../types";

/** The avatars of who carries a task out (app.js:165 `avsH`). */
export function Avs({ keys, A }: { keys: readonly string[]; A: Record<string, Actor> }) {
  return (
    <span className="avs">
      {keys.map((k) => (A[k] ? <Av key={k} a={A[k]!} /> : null))}
    </span>
  );
}

/**
 * THE COMPACT CARD (the board's, the lane's): the mockup's task card without the chain of pieces — its icon and name, when it starts, the state pill and who carries it out. A press opens the task. It is a real link, so a keyboard and a
 * long press behave like everywhere else.
 */
export function CompactCard({ t, x, A }: { t: Task; x: CardExtra; A: TasksMapped["A"] }) {
  const pill = pillOf(t, x, A);
  return (
    <Link href={x.href} className={`tc tkv-c${t.on ? "" : " offc"}`} data-id={t.id} data-state={x.state ?? "none"}>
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
        <Avs keys={x.avs} A={A} />
      </div>
    </Link>
  );
}
