"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "../icon";
import { useLegoToast } from "../sheets";
import type { Actor, KindMap, Task } from "../types";
import { Av } from "./av";
import { NO_FX, fxBetween, isFresh, snapSignature, type CardFx, type CardSnap } from "./card-motion";
import { runNow, setEnabled } from "./actions";
import { NewTaskSheet, type NewTaskData } from "./new-task";
import { Mini } from "./mini";
import { pillOf, tks } from "./pill";
import type { CardExtra, TasksMapped } from "./types";

/**
 * THE TASKS LIST (mockup app.js:166 `vTasks` · `liveH` · `miniOf` · `avsH`): the header «المهام» with the count, the big «مهمة جديدة» button and one card per task — its icon and name, when it starts, the switch, the mini chain of its pieces,
 * the state pill and who carries it out. The cards move with the REAL run, not with the mockup's timers (`tasksLive`): while a run goes the card is `.running` / `.waiting`, the current piece rings and the belt moves; a piece that has just finished
 * flips in once; a run that has just stopped jolts the card once, and «انقطعت · Claude استلم» is written ONLY when a request for Claude is really open; a run that has just finished lights the ring once (`.lap`). Each of these is decided by
 * comparing this render with the last one of the same run (src/lego/tasks/card-motion.ts, the pure rules of the W4 lane) — a first look at a card, or the same state again, is calm.
 */

/** What each run showed the last time it was drawn (a card that comes back after a refresh still knows what changed). Bounded. */
const SEEN = new Map<string, { snap: CardSnap; at: number }>();
const SEEN_MAX = 300;
function remember(id: string, snap: CardSnap, at: number) {
  SEEN.delete(id);
  SEEN.set(id, { snap, at });
  if (SEEN.size > SEEN_MAX) SEEN.delete(SEEN.keys().next().value as string);
}

const snapOf = (t: Task, x: CardExtra): CardSnap => ({ state: x.state ?? "next", steps: t.p.map((p, i) => ({ id: p.id, lamp: x.lamps[i] ?? "off" })), claudeTook: x.claudeHandoff });

/** The avatars of who carries a task out (app.js:165 `avsH`). */
function Avs({ keys, A }: { keys: readonly string[]; A: Record<string, Actor> }) {
  return (
    <span className="avs">
      {keys.map((k) => (A[k] ? <Av key={k} a={A[k]!} /> : null))}
    </span>
  );
}

function TaskCard({ t, x, data, canControl, owner }: { t: Task; x: CardExtra; data: TasksMapped; canControl: boolean; owner: boolean }) {
  const router = useRouter();
  const toast = useLegoToast();
  const [on, setOn] = useState(t.on);
  const [busy, setBusy] = useState(false);
  const [fx, setFx] = useState<CardFx>(NO_FX);
  useEffect(() => setOn(t.on), [t.on]);

  const task: Task = { ...t, on };
  const snap = snapOf(t, x);
  const sig = snapSignature(snap);
  const ref = useRef(snap);
  ref.current = snap;
  useEffect(() => {
    const now = Date.now();
    const next = ref.current;
    const before = SEEN.get(t.id);
    remember(t.id, next, now);
    setFx(before && isFresh(before.at, now) ? fxBetween(before.snap, next) : NO_FX);
    // `sig` is the whole of what a card shows: compare only when it changes
  }, [t.id, sig]);

  const lv = t.live ?? { s: "none" as const };
  const running = on && lv.s === "run";
  const waiting = on && lv.s === "wait";
  const cur = on && (lv.s === "run" || lv.s === "wait") ? lv.i : x.zap != null && on ? x.zap : null;
  const pill = pillOf(task, x, data.A, { lap: fx.card === "lap" });
  const motion = fx.card === "failed" ? "jolt" : fx.card === "lap" ? "lap" : "";

  const open = () => router.push(x.href);
  const onKey = (e: KeyboardEvent) => {
    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      open();
    }
  };
  const toggle = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!owner || busy) return;
    const next = !on;
    setOn(next);
    setBusy(true);
    const r = await setEnabled(t.id, next);
    setBusy(false);
    if (!r.ok || !r.refresh) setOn(!next);
    toast(r.message);
    if (r.refresh) router.refresh();
  };
  const go = async (e: MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    const r = await runNow(t.id);
    setBusy(false);
    toast(r.message);
    if (r.refresh) router.refresh();
  };

  return (
    <article className={["tc", on ? "" : "offc", running ? "running" : "", waiting ? "waiting" : "", motion].filter(Boolean).join(" ")} data-id={t.id} data-state={x.state ?? "none"} role="link" tabIndex={0} onClick={open} onKeyDown={onKey}>
      <div className="tc-h">
        <span className="tic">
          <Icon n={t.ic} />
        </span>
        <div className="tc-t">
          <h3>{t.n}</h3>
          <p>{x.trigText}</p>
        </div>
        <button type="button" className={`tg${on ? " on" : ""}`} aria-label="تشغيل وإيقاف" aria-pressed={on} disabled={!owner || busy} onClick={toggle} />
      </div>
      <Mini ps={t.p} T={data.T} cur={cur} o={{ just: on ? fx.just : [], zap: on ? x.zap : null }} />
      <div className="tc-f">
        <span className={pill.cls}>{pill.text}</span>
        {canControl && on && lv.s !== "run" && lv.s !== "wait" ? (
          <button type="button" className="mini" disabled={busy} onClick={go}>
            <Icon n="play" />
            شغّلها هلق
          </button>
        ) : null}
        <Avs keys={x.avs} A={data.A} />
      </div>
    </article>
  );
}

export function TasksScreen({ data, canControl, owner, canCreate, newTask }: { data: TasksMapped; canControl: boolean; owner: boolean; canCreate: boolean; newTask: NewTaskData }) {
  const [sheet, setSheet] = useState(false);
  const on = data.tasks.filter((t) => t.on).length;
  return (
    <div className="pg">
      <div className="hd">
        <h1>المهام</h1>
        <p>
          {tks(data.tasks.length)}، {on} منها شغّالة
        </p>
      </div>
      {canCreate ? (
        <button type="button" className="btn full" onClick={() => setSheet(true)}>
          <Icon n="plus" />
          مهمة جديدة
        </button>
      ) : null}
      <div className="cards">
        {data.tasks.length ? data.tasks.map((t) => <TaskCard key={t.id} t={t} x={data.extra[t.id]!} data={data} canControl={canControl} owner={owner} />) : <p className="note">ما في مهام. ابدأ بأول مهمة.</p>}
      </div>
      <NewTaskSheet open={sheet} onClose={() => setSheet(false)} data={newTask} T={data.T} />
    </div>
  );
}

export type { KindMap };
