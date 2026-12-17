"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Icon } from "../icon";
import { useLegoToast } from "../sheets";
import { useOpenedOnce } from "../sheets/lazy";
import type { KindMap, Task } from "../types";
import { NO_FX, fxBetween, isFresh, snapSignature, type CardFx, type CardSnap } from "./card-motion";
import { runNow, setEnabled } from "./actions";
import type { NewTaskData } from "./new-task";
import { Mini } from "./mini";
import { pillOf, tks } from "./pill";
import type { CardExtra, TasksMapped } from "./types";
import { Avs } from "./views/parts";
import { BoardView, DEFAULT_VIEW, LanesView, ListView, TimelineView, VIEW_STORE_KEY, ViewBar, WheelView, matches, parseSort, parseView, useClock, viewParam, type SortId, type ViewId } from "./views";

/**
 * THE TASKS LIST (mockup app.js:166 `vTasks` · `liveH` · `miniOf` · `avsH`): the header «المهام» with the count, the big «مهمة جديدة» button and one card per task — its icon and name, when it starts, the switch, the mini chain of its pieces,
 * the state pill and who carries it out. The cards move with the REAL run, not with the mockup's timers (`tasksLive`): while a run goes the card is `.running` / `.waiting`, the current piece rings and the belt moves; a piece that has just finished
 * flips in once; a run that has just stopped jolts the card once, and «انقطعت · Claude استلم» is written ONLY when a request for Claude is really open; a run that has just finished lights the ring once (`.lap`). Each of these is decided by
 * comparing this render with the last one of the same run (src/lego/tasks/card-motion.ts, the pure rules of the W4 lane) — a first look at a card, or the same state again, is calm.
 */

/** What each run showed the last time it was drawn (a card that comes back after a refresh still knows what changed). Bounded. */
/** «مهمة جديدة»: its sheet (the sentence reader, the templates, the draft schema) comes down the first time it is asked for, not with the page. */
const NewTaskSheet = dynamic(() => import("./new-task").then((m) => m.NewTaskSheet), { ssr: false });

const SEEN = new Map<string, { snap: CardSnap; at: number }>();
const SEEN_MAX = 300;
function remember(id: string, snap: CardSnap, at: number) {
  SEEN.delete(id);
  SEEN.set(id, { snap, at });
  if (SEEN.size > SEEN_MAX) SEEN.delete(SEEN.keys().next().value as string);
}

const snapOf = (t: Task, x: CardExtra): CardSnap => ({ state: x.state ?? "next", steps: t.p.map((p, i) => ({ id: p.id, lamp: x.lamps[i] ?? "off" })), claudeTook: x.claudeHandoff });

function TaskCard({ t, x, data, canControl, owner, decision }: { t: Task; x: CardExtra; data: TasksMapped; canControl: boolean; owner: boolean; decision?: ReactNode }) {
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
      {/* v7 · 1-B: the decision is on the row — the card's own buttons (the same door, `/api/approvals/[id]`), compact when the whole request fits, the full card when it names an amount or comes from a red step */}
      {on && decision ? (
        <div className="mt-3" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {decision}
        </div>
      ) : null}
      <div className="tc-f">
        <span className={pill.cls}>{pill.text}</span>
        {x.gaps ? <span className="pill s-wait">ناقص {x.gaps}</span> : null}
        {x.sheetMissing ? <span className="pill s-wait" title={x.sheetMissing}>ورقة ناقصة</span> : null}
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

/** The view the address names (`?v=`), else the one this browser remembers; cards when neither says. Both reads are guarded: a private window or blocked storage just means «the cards». */
function remembered(): ViewId | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("v");
    if (fromUrl) return parseView(fromUrl);
    const saved = window.localStorage.getItem(VIEW_STORE_KEY);
    return saved ? parseView(saved) : null;
  } catch {
    return null;
  }
}

export function TasksScreen({ data, canControl, owner, canCreate, newTask, initialView = DEFAULT_VIEW, frozenClock = false, banner, decisions }: { data: TasksMapped; canControl: boolean; owner: boolean; canCreate: boolean; newTask: NewTaskData; initialView?: ViewId; frozenClock?: boolean; /** D212: the strip «بدها تحديد بلد» (the shared one), drawn under the title and the create button */ banner?: ReactNode; /** v7 · 1-B: the card of the open decision of each task (by its key), drawn by the page (the lego fence imports no screen kit) */ decisions?: Record<string, ReactNode> }) {
  const [sheet, setSheet] = useState(false);
  const sheetSeen = useOpenedOnce(sheet);
  const [view, setView] = useState<ViewId>(initialView);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortId>(parseSort(null));
  const on = data.tasks.filter((t) => t.on).length;
  const now = useClock(data.nowIso, !frozenClock);

  // the address and this browser say which view it is; the server drew `initialView` (from the address), a browser that remembers another one moves to it
  useEffect(() => {
    const v = remembered();
    if (v && v !== initialView) setView(v);
  }, [initialView]);

  const pick = useCallback((v: ViewId) => {
    setView(v);
    try {
      const url = new URL(window.location.href);
      const p = viewParam(v);
      if (p) url.searchParams.set("v", p);
      else url.searchParams.delete("v");
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* the address stays as it was */
    }
    try {
      window.localStorage.setItem(VIEW_STORE_KEY, v);
    } catch {
      /* private window / blocked storage: the choice just is not remembered */
    }
  }, []);

  const empty = data.tasks.length === 0;
  const shown = data.tasks.filter((t) => matches(t.n, q));
  return (
    <div className="pg tkv-pg">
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
      {banner}
      {empty ? null : <ViewBar view={view} onView={pick} q={q} onQ={setQ} />}
      {empty ? (
        <div className="cards">
          <p className="note">ما في مهام. ابدأ بأول مهمة.</p>
        </div>
      ) : view === "timeline" ? (
        <TimelineView data={data} q={q} now={now} />
      ) : view === "doer" ? (
        <LanesView data={data} q={q} />
      ) : view === "board" ? (
        <BoardView data={data} q={q} now={now} />
      ) : view === "wheel" ? (
        <WheelView data={data} q={q} />
      ) : view === "list" ? (
        <ListView data={data} q={q} sort={sort} onSort={setSort} now={now} />
      ) : (
        <div className="cards">
          {shown.map((t) => (
            <TaskCard key={t.id} t={t} x={data.extra[t.id]!} data={data} canControl={canControl} owner={owner} decision={decisions?.[t.id]} />
          ))}
          {shown.length ? null : <p className="note">ما في مهمة بهالاسم.</p>}
        </div>
      )}
      {sheetSeen ? <NewTaskSheet open={sheet} onClose={() => setSheet(false)} data={newTask} T={data.T} /> : null}
    </div>
  );
}

export type { KindMap };
