"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, CardBody, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Lamp } from "@/components/ui/lamp";
import { Pill, type PillTone } from "@/components/ui/pill";
import { StateWord } from "@/components/ui/state-word";
import { DOMAIN_AR } from "@/core/jobs";
import { KIND_AR, STATE_AR, type CardState } from "@/core/result-cards";
import {
  COLUMN_AR,
  type BoardCard,
  type BoardColumn,
} from "@/core/results-board";
import { cn } from "@/lib/utils";

type Col = {
  key: BoardColumn;
  title: string;
  cards: BoardCard[];
  hiddenCount: number;
};

const TONE: Record<CardState, PillTone> = {
  new: "info",
  changed: "info",
  seen_before: "neutral",
  needs_decision: "warn",
  danger: "danger",
  fyi: "neutral",
};
const LAMP_WORD = {
  off: "بلا نتيجة",
  run: "شغّالة",
  done: "خلصت",
  wait: "بانتظار",
  fail: "وقفت",
  missed: "فاتت",
} as const;
const when = (iso: string) =>
  new Intl.DateTimeFormat("ar-SY-u-nu-latn", {
    timeZone: "Asia/Amman",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));

/** One task on the board (09 §3 «the card on the board»): its kind of area and name, ONE state, the result in one line, what it found as a pile of cards, the hour, who ran it, and the lamps of its last seven runs. */
function TaskCard({ c }: { c: BoardCard }) {
  const run = c.run!;
  const first = run.cards[0];
  return (
    <Card
      className={cn(
        c.column === "problem" && c.cardState === "danger" && "border-danger",
        c.column === "decision" && "border-warn",
      )}
    >
      <CardBody className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Chip>{DOMAIN_AR[c.domain]}</Chip>
          <StateWord state={run.state} />
          {c.cardState && c.cardState !== "fyi" ? (
            <Pill tone={TONE[c.cardState]}>{STATE_AR[c.cardState]}</Pill>
          ) : null}
        </div>
        <Link
          href={c.href}
          className="block text-base font-bold leading-7 text-fg hover:underline"
        >
          {c.name}
        </Link>
        {run.summary ? (
          <p className="m-0 text-base text-fg-muted">{run.summary}</p>
        ) : null}
        {first ? (
          <p className="m-0 text-base text-fg">
            <span className="text-fg-muted">{KIND_AR[first.kind]} · </span>
            {first.title}
            {run.cards.length > 1 ? (
              <span className="text-fg-muted">
                {" "}
                · {run.cards.length} بطاقات
              </span>
            ) : null}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
          <span>{when(run.finishedAt ?? run.startedAt)}</span>
          <span>{run.who}</span>
          <span
            className="ms-auto inline-flex items-center gap-1"
            role="img"
            aria-label={`آخر ${c.lamps.length} تشغيلات: ${c.lamps.map((l) => LAMP_WORD[l]).join("، ")}`}
          >
            {c.lamps.map((l, i) => (
              <Lamp key={i} state={l} size={10} />
            ))}
          </span>
        </div>
      </CardBody>
    </Card>
  );
}

/**
 * The board (09 §3): four columns — «بانتظار قرارك» first. On a phone ONE column at a time with four counters on top (each a button with the column's name and its count); from 1024 px the columns stand side by side.
 * Nothing is hidden silently: «خلصت» says how many more there are.
 */
export function ResultsBoard({
  columns,
  total,
}: {
  columns: Col[];
  total: number;
}) {
  const first = columns.find((c) => c.cards.length)?.key ?? "decision";
  const [active, setActive] = useState<BoardColumn>(first);
  if (!total)
    return (
      <EmptyState
        title="ما في مهام عليها تشغيلات بآخر 7 أيام"
        hint="لما تشتغل مهمة بتظهر هون بعمود يقلك شو بدها منك."
      />
    );
  return (
    <div className="space-y-3">
      <div
        className="grid grid-cols-2 gap-2 lg:hidden"
        role="group"
        aria-label="أعمدة السبورة"
      >
        {columns.map((c) => (
          <Button
            key={c.key}
            variant={c.key === active ? "primary" : "secondary"}
            size="sm"
            aria-pressed={c.key === active}
            onClick={() => setActive(c.key)}
          >
            {COLUMN_AR[c.key]} · {c.cards.length + c.hiddenCount}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-4">
        {columns.map((c) => (
          <section
            key={c.key}
            className={cn(
              "space-y-3",
              c.key === active ? "block" : "hidden",
              "lg:block",
            )}
            aria-label={COLUMN_AR[c.key]}
          >
            <h2 className="m-0 hidden text-base font-bold text-fg lg:block">
              {COLUMN_AR[c.key]}{" "}
              <span className="text-fg-muted">
                · {c.cards.length + c.hiddenCount}
              </span>
            </h2>
            {c.cards.length ? (
              <ul className="m-0 list-none space-y-3 p-0">
                {c.cards.map((t) => (
                  <li key={t.key}>
                    <TaskCard c={t} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 rounded-card border border-dashed border-border p-4 text-base text-fg-muted">
                ما في شي هون
              </p>
            )}
            {c.hiddenCount ? (
              <p className="m-0 text-base text-fg-muted">
                و{c.hiddenCount} كمان — «كل المهام» أو شوف القائمة
              </p>
            ) : null}
          </section>
        ))}
      </div>
      <p className="m-0 text-base text-fg-muted">
        {total} مهمة على السبورة (آخر 7 أيام). اللي ما اشتغلت بهالفترة بتلاقيها
        بـ«كل المهام».
      </p>
    </div>
  );
}
