"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Icon } from "../../icon";
import type { TasksMapped } from "../types";
import { buildTimeline, clockWords, nowPlace, type NodeKind, type TlNode } from "./timeline";

const DOT: Record<NodeKind, string> = { done: "check", run: "play", wait: "hourglass-medium", zap: "lightning", missed: "x", next: "clock", skipped: "minus" };
const HEAD: [NodeKind, string][] = [
  ["done", "خلصت"],
  ["run", "شغّالة هلق"],
  ["wait", "ناطرة"],
  ["zap", "وقفت"],
  ["missed", "فاتت"],
  ["next", "جاية"],
];

function Node({ n }: { n: TlNode }) {
  return (
    <li className={`tkv-nd k-${n.kind}${n.claude ? " claude" : ""}`} data-kind={n.kind}>
      <span className="tkv-dot">
        <Icon n={DOT[n.kind]} />
      </span>
      <Link href={n.href} className="tkv-cd">
        <span className="tkv-r1">
          <b className="tkv-tm">
            <bdi dir="ltr">{n.time}</bdi>
          </b>
          <h3>{n.name}</h3>
        </span>
        <span className="tkv-r2">
          <span className={n.pill}>{n.word}</span>
          {n.line ? <span className="tkv-ln">{n.line}</span> : null}
        </span>
      </Link>
    </li>
  );
}

const NowMark = ({ ms }: { ms: number }) => (
  <li className="tkv-now" aria-label={`هلق ${clockWords(ms)}`}>
    <span className="tkv-dot" aria-hidden="true" />
    <span className="tkv-nb">
      هلق · <bdi dir="ltr">{clockWords(ms)}</bdi>
    </span>
  </li>
);

/**
 * «خط زمني»: TODAY on a vertical axis (Amman time), from the first moment to the last, an hour at a time. Every moment of every task is a node on it — the lamp of its state in the mockup's looks (finished ✓, the going one rings like the current
 * piece, the stopped one is the lightning, a missed one is hollow, one to come is calm) — and «هلق» is a line that stands where the real clock is. A press on a node opens the task. On a wide screen the hours run in two columns.
 */
export function TimelineView({ data, q, now }: { data: TasksMapped; q: string; now: number }) {
  const tl = useMemo(() => buildTimeline(data, q), [data, q]);
  const at = now ? nowPlace(tl, now) : null;
  if (!tl.total) return <p className="note">{q.trim() ? "ما في مهمة بهالاسم." : "ما في مواعيد باليوم."}</p>;
  const head = HEAD.filter(([k]) => tl.counts[k]).map(([k, w]) => `${w} ${tl.counts[k]}`).join(" · ");
  return (
    <section className="tkv-tl" aria-label="خط اليوم">
      <p className="tkv-sum">{head}</p>
      <div className="tkv-axis">
        {at?.edge === "before" ? (
          <ol className="tkv-hr tkv-edge">
            <NowMark ms={now} />
          </ol>
        ) : null}
        {tl.hours.map((h, hi) => {
          const here = at?.edge === "inside" && at.hour === hi ? at.after : -1;
          return (
            <ol key={h.key} className={`tkv-hr${h.nodes.length ? "" : " nil"}`} aria-label={h.label}>
              <li className="tkv-hl">
                <bdi dir="ltr">{h.label}</bdi>
              </li>
              {h.nodes.map((n, i) => (
                <FragmentAt key={n.id} mark={here === i ? now : null}>
                  <Node n={n} />
                </FragmentAt>
              ))}
              {here === h.nodes.length ? <NowMark ms={now} /> : null}
            </ol>
          );
        })}
        {at?.edge === "after" ? (
          <ol className="tkv-hr tkv-edge">
            <NowMark ms={now} />
          </ol>
        ) : null}
      </div>
    </section>
  );
}

/** A node, with the «هلق» marker before it when the clock stands just above it. */
function FragmentAt({ mark, children }: { mark: number | null; children: React.ReactNode }) {
  return (
    <>
      {mark ? <NowMark ms={mark} /> : null}
      {children}
    </>
  );
}
