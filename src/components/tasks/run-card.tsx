"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { JobNumber } from "@/components/ui/job-number";
import { Lamp } from "@/components/ui/lamp";
import { LightStrip } from "@/components/ui/light-strip";
import { MiniChain, type MiniPiece } from "@/components/ui/mini-chain";
import { StateWord } from "@/components/ui/state-word";
import { CLAUDE_TOOK_WORD, NO_FX, cardMotionClass, fxBetween, isFresh, showsChain, snapSignature, zapIndex, type CardFx, type CardSnap } from "@/components/ui/motion/task-card-motion";
import type { PieceState } from "@/components/ui/piece";
import type { Lamp as LampState } from "@/core/run-state";
import type { NowCard } from "@/core/tasks-view";
import { cn } from "@/lib/utils";
import { InboxCard } from "@/components/inbox/inbox-card";
import { RunButtons } from "./run-buttons";

/**
 * A run as a card (docs/rebuild-v6/02-screens.md §3.1): the number and the name, the ONE word of its state with who it waits on, the light strip (a lamp for every step, as the run
 * stored them), the sentence under the rope and the buttons of its state. The head is a link to the run's page; the buttons are beside it, not inside it.
 *
 * It moves with the REAL run (lane W4-task-card-motion): while the run goes, a chain of tiles rings on the current step, the current flows through the done ones and a belt moves under them;
 * a step that has just finished flips in once; a run that has just stopped jolts the card once; one that has just finished lights a ring once. Each of these is decided by comparing this render
 * with the last one of the same run (`fxBetween`) — a first look at a card, or the same state again, is calm. «انقطعت · Claude استلم» and the sparks appear ONLY when a hand-off to Claude is
 * really open for the stopped step (`card.claudeHandoff`); without it the stopped card is plainly «وقفت».
 */
export type RunCardData = NowCard & {
  /** a hand-off to Claude is really open for the step that stopped (the loader sets it from the open `Handoff`; absent = none) */
  claudeHandoff?: boolean;
};

const PIECE_OF_LAMP: Record<LampState, PieceState> = { off: "resting", missed: "resting", run: "running", done: "done", wait: "waiting", fail: "stopped" };

/** What each run showed the last time it was drawn, so a card that moves to another lane (it finished) still knows what changed. Bounded. */
const SEEN = new Map<string, { snap: CardSnap; at: number }>();
const SEEN_MAX = 300;
function remember(id: string, snap: CardSnap, at: number) {
  SEEN.delete(id);
  SEEN.set(id, { snap, at });
  if (SEEN.size > SEEN_MAX) SEEN.delete(SEEN.keys().next().value as string);
}

const snapOf = (card: RunCardData): CardSnap => ({ state: card.state, steps: card.steps.map((s) => ({ id: s.id, lamp: s.lamp })), claudeTook: card.claudeHandoff === true });

export function RunCard({ card, canControl }: { card: RunCardData; canControl: boolean }) {
  const quiet = card.state === "done" || card.state === "skipped";
  const snap = snapOf(card);
  const sig = snapSignature(snap);
  const cardRef = useRef(card);
  cardRef.current = card;
  const [fx, setFx] = useState<CardFx>(NO_FX);

  useEffect(() => {
    const now = Date.now();
    const next = snapOf(cardRef.current);
    const before = SEEN.get(card.id);
    remember(card.id, next, now);
    setFx(before && isFresh(before.at, now) ? fxBetween(before.snap, next) : NO_FX);
    // `sig` is the whole of what a card shows: compare only when it changes
  }, [card.id, sig]);

  const zap = zapIndex(snap);
  const chain = showsChain(snap);
  const pieces: MiniPiece[] = card.steps.map((s, i) => ({ family: "proc", text: String(i + 1), state: PIECE_OF_LAMP[s.lamp], ...(s.label ? { label: s.label } : {}) }));
  const stopped = card.state === "fail" || card.state === "stuck";
  const tookIt = stopped && card.claudeHandoff === true;
  const motionClass = fx.card !== "idle" ? cardMotionClass(fx.card) : card.state === "run" ? cardMotionClass("running") : "";

  return (
    <article
      className={cn(
        "space-y-3 rounded-2xl border border-border bg-surface-1 p-4",
        card.state === "fail" || card.state === "lost" ? "border-danger/45" : card.state === "stuck" || card.state === "approval" || card.state === "queued" ? "border-warn/45" : "",
        motionClass,
      )}
      data-job={card.jobKey}
      data-state={card.state}
    >
      <Link href={card.href} className="block space-y-3 rounded-lg">
        <span className="flex items-center gap-3">
          <JobNumber n={card.number} />
          <b className={cn("min-w-0 flex-1 text-base font-extrabold leading-6", quiet ? "text-fg-muted" : "text-fg")}>{card.name}</b>
          {tookIt ? (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-danger">
              <Lamp state="fail" size={10} />
              {CLAUDE_TOOK_WORD}
            </span>
          ) : (
            <StateWord state={card.state} who={card.who} />
          )}
        </span>
        {card.steps.length ? <LightStrip steps={card.steps} label={card.sentence} /> : null}
        {chain ? <MiniChain pieces={pieces} max={pieces.length} motion={{ live: card.state === "run", just: fx.just, zap, belt: true }} /> : null}
        <span className="block text-base text-fg">
          {card.sentence}
          {card.more > 0 ? <span className="text-fg-muted"> · و {card.more} قبلها</span> : null}
        </span>
      </Link>
      {/* v7 · 1-B: the decision is on the row — the card's own buttons, the same door; the row keeps «سكّر التشغيل» */}
      {card.decision ? <InboxCard item={card.decision.item} compact={card.decision.compact} /> : null}
      <RunButtons jobKey={card.jobKey} runId={card.runId} actions={card.decision ? card.actions.filter((a) => a.key !== "open") : card.actions} canControl={canControl} />
    </article>
  );
}
