"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { timeOf } from "@/core/day";
import type { CardAction } from "@/core/tasks-view";
import { STATE_WORDS, type WordState } from "@/core/state-word";
import type { DoerCtx } from "@/core/doer";
import { FREE_PIECE, defaultSlots, doerRuleOf, isPieceKey, pieceContext, pieceDef, PIECES, suggestNext, type PieceDef, type SlotSpec } from "@/core/pieces";
import { gapCtxOf, readyWords, stepGapLine, taskGaps } from "@/core/task-gaps";
import { MAX_STEPS, VERB_AR, VERB_HINT, draftGraph, duplicateStep, graphToSteps, insertStep, moveStep, nodeToStep, pieceStep, removeStep, setElse, setPiece, setStepOff, setStepText, settleLayout, validateSteps, type DraftStep } from "@/core/job-draft";
import type { EventSpec } from "@/core/triggers";
import { stepOrder, type Executor, type WfGraph } from "@/core/workflow";
import { graphDiff, isChanged } from "@/core/workflow-edit";
import { SET_KEYS } from "@/core/numbers";
import { callJson } from "@/lib/call";
import { buzz } from "@/lib/haptic";
import { metricLabel } from "@/lib/glossary";
import type { DryStep } from "@/core/piece-run";
import type { PieceCatalog } from "@/server/lego";
import { Icon } from "../icon";
import { AxIcon } from "../motion";
import { LegoSheet, useLegoToast } from "../sheets";
import type { Actor, Mood, Trig } from "../types";
import { patchJob, runAction } from "./actions";
import { Av } from "./av";
import { OWNER_KEY } from "./actors";
import { Frame } from "./frame";
import { Mini } from "./mini";
import { SlotSheet, type SlotTarget } from "./slot-sheet";
import { TaskSheets, type RuleLine, type TaskSheetKey } from "./task-sheets";
import { TrigSheet, type TrigChip } from "./trig-sheet";
import { daysText, startPatch, trigText } from "./trig";
import { FORD } from "./catalog";
import { capsOf, doerOf, kindOfStep, resFromDraft, resFromDry, runLines, sentenceOf, tryBanner, tryOk, type NodeRun, type ResMap, type ResLine } from "./builder-model";
import type { JobRunLineData } from "./task-types";
import type { StepSheetInfo } from "@/core/job-sheet";
import type { TasksMapped } from "./types";

/**
 * THE TASK'S OWN PAGE = THE BUILDER (mockup app.js:174 `topH` · :192 `vBuilder` · :175 `pieceH` · :189 `sugH` · :198 `dockH`): the title with its icon, the chain of pieces under the start piece (`.pc`, the white words are chips, the doer's face on the
 * side), «شو بعدها؟», the tray of all the pieces (`.tray`), the dock «＋ قطعة» «جرّبها», the sheets. It is built over the site's own builder rules — every change to the steps is a function of `src/core/job-draft.ts`, a save is a new version of the
 * drawing with the version this page was loaded with (409 «حدا عدّلها قبلك»), the start is saved through the same PATCH as the old «غيّر الوقت», «جرّبها» is the dry run (`/api/workflow/:key/try`) and never touches anything. What is real here and
 * only simulated in the mockup: a run that is going rings its current piece (`.now`) and writes what each piece said (`.res`), read from the stored run — never a timer.
 * Below the chain: the run strip (the last runs, each a link to its page) and the places the task's data lives.
 */
const METRIC_LABELS: Record<string, string> = Object.fromEntries(SET_KEYS.map((k) => [k, metricLabel(k)]));

export interface TaskPageProps {
  data: TasksMapped;
  jobKey: string;
  name: string;
  enabled: boolean;
  version: number;
  executor: Executor;
  graph: WfGraph;
  demo: boolean;
  owner: boolean;
  canControl: boolean;
  recipe: boolean;
  catalog: PieceCatalog;
  event: EventSpec | null;
  jobDoer: string | null;
  /** D221: what the sheet of this active task still lacks («ناقص: …»), or null */
  sheetMissing?: string | null;
  /** why the drawing is not a plain line (read only), or null */
  notLine: string | null;
  /** what each piece of the run that is going says (by node id) */
  nodeRun: Record<string, NodeRun>;
  rules: RuleLine[];
  today: string;
  nowIso: string;
  /** D210 · و: the sheet of each step by node id (who starts it, to whom it hands, where the result goes, how long) — opened in place under the step */
  sheet: Record<string, StepSheetInfo>;
  /** D210 · و: the line under the name: who runs it, where it works, and its last run */
  meta: { assignee: string | null; place: string | null; last: { state: WordState; at: string } | null };
}

const dayWords = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
const read = (g: WfGraph): DraftStep[] | null => {
  const r = graphToSteps(g);
  return r.ok ? r.steps.map((st, i) => ({ ...st, nodeId: r.ids[i]!, off: r.off[i] })) : null;
};
/** a drawing that is not a plain line, listed in the order it was drawn */
const listed = (g: WfGraph): DraftStep[] =>
  stepOrder(g)
    .filter((n) => n.type !== "trigger")
    .flatMap((n) => {
      const s = nodeToStep(n);
      return s ? [{ ...s, nodeId: n.id, off: !!n.disabled }] : [];
    });

const HINT_KEY = "tk-hint-done";
const lineIc = (t: ResLine["tone"]) => (t === "warn" ? "warning" : t === "rule" ? "shield-check" : "check");

export function TaskPage(p: TaskPageProps) {
  const router = useRouter();
  const toast = useLegoToast();
  const { data, catalog } = p;
  const task = data.tasks[0];
  const x = task ? data.extra[task.id] : undefined;
  const A = data.A;
  const T = data.T;
  const ctx = useMemo(() => pieceContext(catalog, METRIC_LABELS), [catalog]);
  const caps = useMemo(() => capsOf(catalog), [catalog]);
  const lineSteps = useMemo(() => read(p.graph), [p.graph]);
  const editable = p.owner && !p.recipe && !!lineSteps;
  const first = useMemo(() => lineSteps ?? listed(p.graph), [lineSteps, p.graph]);
  const [base, setBase] = useState<WfGraph>(p.graph);
  const [steps, setSteps] = useState<DraftStep[]>(first);
  const [sel, setSel] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [tray, setTray] = useState(false);
  const [fam, setFam] = useState<(typeof FORD)[number]>("get");
  const [slot, setSlot] = useState<(SlotTarget & { at: number }) | null>(null);
  const [whoAt, setWhoAt] = useState<number | null>(null);
  const [chip, setChip] = useState<TrigChip | null>(null);
  const [sheet, setSheet] = useState<TaskSheetKey | null>(null);
  const [tryV, setTryV] = useState<{ res: ResMap; ok: boolean; busy: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [hint, setHint] = useState(false);
  const [trig, setTrig] = useState<Trig | null>(x?.trig ?? null);
  const warned = useRef<string | null>(null);
  const [popped, setPopped] = useState<string | null>(null);
  const els = useRef<Record<number, HTMLElement | null>>({});

  // a new version of the drawing arrives (a save, a refresh after a change somewhere else): start from it; an edit that is not saved is not lost by a live refresh, only by a new version
  useEffect(() => {
    setBase(p.graph);
    setSteps(first);
    setSel(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by version only
  }, [p.version]);
  useEffect(() => setTrig(x?.trig ?? null), [x?.trig]);
  useEffect(() => {
    try {
      setHint(localStorage.getItem(HINT_KEY) !== "1");
    } catch {
      setHint(true);
    }
  }, []);

  const doerCtx: DoerCtx = useMemo(() => ({ actors: catalog.actors.map((a) => ({ key: a.key, kind: a.kind, active: true, thinks: a.thinks, deskOrder: a.deskOrder })), reach: catalog.reach }), [catalog]);
  const doers = useMemo(() => steps.map((s) => doerOf(s, doerCtx, catalog.reach, p.jobDoer)), [steps, doerCtx, catalog.reach, p.jobDoer]);
  const systemName = (k: string) => catalog.systems.find((s) => s.key === k)?.name ?? k;
  const actorName = (k: string) => A[k]?.n ?? k;

  const next = useMemo(() => {
    try {
      return settleLayout(p.graph, draftGraph(steps, { executor: p.executor, triggerLabel: "", keep: { base, ids: steps.map((s) => s.nodeId ?? null) } }));
    } catch {
      return p.graph;
    }
  }, [steps, base, p.graph, p.executor]);
  const dirty = editable && isChanged(graphDiff(p.graph, next));
  // D209 · أ + د: what is missing, from the drawing as it is NOW (an edit that is not saved yet counts): an empty word, nobody to carry a step out, a doer cut off from its system. A recipe is the site's own fixed steps.
  const gaps = useMemo(() => (p.recipe ? [] : taskGaps(next, gapCtxOf(catalog, p.jobDoer, METRIC_LABELS))), [next, catalog, p.jobDoer, p.recipe]);

  if (!task || !x || !trig) return <Frame>{null}</Frame>;

  const change = (s: DraftStep[]) => {
    setTryV(null);
    setSteps(s);
  };
  const focus = (i: number) => requestAnimationFrame(() => els.current[i]?.scrollIntoView({ block: "center", behavior: "smooth" }));

  const add = (key: string, end = false) => {
    if (!editable || steps.length >= MAX_STEPS) return;
    const step = pieceStep(key, {}, ctx, defaultSlots(key, ctx));
    const at = sel !== null && !end && sel < steps.length ? sel + 1 : steps.length;
    change(insertStep(steps, at, step));
    setSel(sel !== null && !end ? at : null);
    setFresh(at);
    const f = pieceDef(key)?.family;
    if (f && f !== "start" && f !== "legacy") setFam(f);
    buzz();
    focus(at);
  };
  const remove = (i: number) => {
    const before = steps.map((s) => ({ ...s }));
    change(removeStep(steps, i));
    setSel(null);
    toast("انشالت القطعة", () => change(before));
  };
  const openSlot = (at: number, spec: SlotSpec, value: string | null, otherwise = false) => {
    if (!editable) return;
    setSlot({ at, spec, value, otherwise });
  };
  const applySlot = (value: string) => {
    if (!slot) return;
    const s = steps[slot.at];
    if (!s) return;
    const spec = slot.spec;
    if (!s.piece) {
      if (spec.key === "else") change(setElse(steps, slot.at, value === "end" ? "end" : Number(value)));
      else change(setStepText(steps, slot.at, value));
    } else if (slot.otherwise) change(setPiece(steps, slot.at, { otherwise: value }, ctx));
    else {
      const def = pieceDef(s.piece)!;
      const slots = { ...(s.slots ?? {}), [spec.key]: value };
      if (def.alt && spec.key === def.alt.when) delete slots[def.slots[0]!.key];
      if (def.alt && spec.key === def.slots[0]!.key) delete slots[def.alt.when];
      // a new system: what was picked inside the old one no longer belongs to it
      if (spec.type === "sys") for (const other of def.slots) if (other.type === "what" && other.of === spec.key && s.slots?.[spec.key] !== value) delete slots[other.key];
      change(setPiece(steps, slot.at, { slots }, ctx));
    }
    setPopped(`${slot.at}:${spec.key}`);
    buzz(8);
    window.setTimeout(() => setPopped(null), 400);
  };

  const save = async () => {
    const check = validateSteps(steps, ctx);
    if (!check.ok) return toast(check.message);
    if (!steps.length) return toast("ضيف خطوة وحدة على الأقل");
    setSaving(true);
    try {
      const r = await patchJob(p.jobKey, { graph: next, baseVersion: p.version }, "تمّت — انحفظت نسخة جديدة من القطع");
      toast(r.message);
      if (r.ok) router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const tryIt = async () => {
    if (!steps.length) return toast("ضيف قطعة أول");
    setSel(null);
    setTray(false);
    if (dirty || !lineSteps) {
      const res = resFromDraft(steps, ctx, doers, actorName, systemName);
      return setTryV({ res, ok: tryOk(res), busy: false });
    }
    setTryV({ res: {}, ok: false, busy: true });
    const r = await callJson<{ steps: DryStep[]; ready: boolean }>(`/api/workflow/${encodeURIComponent(p.jobKey)}/try`, { method: "POST" });
    if (!r.ok || !r.data) {
      setTryV(null);
      return toast(r.error ?? "ما قدرنا نجرّبها");
    }
    const res = resFromDry(r.data.steps);
    setTryV({ res, ok: r.data.ready && tryOk(res), busy: false });
  };

  const commitStart = async (t: Trig, ev: EventSpec | null) => {
    const r = startPatch(t, ev, { now: new Date(), wasEvent: !!p.event });
    if (!r.ok) return toast(r.error);
    // v7 · 4-B: the same save pressed again after the warning goes through (`overlapOk`)
    const again = warned.current === JSON.stringify(r.body);
    const o = await patchJob(p.jobKey, again ? { ...r.body, overlapOk: true } : r.body, "اتغيّر الوقت");
    if (o.overlap) {
      warned.current = JSON.stringify(r.body);
      return toast(`${o.message} — اضغط نفس التغيير مرة تانية لتأكيد الحفظ`);
    }
    warned.current = null;
    toast(o.message);
    if (o.ok) {
      setTrig(t);
      router.refresh();
    }
  };

  // ───────── the pieces ─────────
  const R = tryV;
  const live = x.state === "run" || x.state === "approval" || x.state === "stuck" || x.state === "queued";
  const claudeTook = x.claudeHandoff;

  // D209 · أ: the word that is still empty is red (and the line under the step says which: «ناقص: …»)
  const emptyAt = (i: number, key: string, otherwise: boolean): boolean => gaps.some((g) => g.n === i + 1 && g.kind === "slot" && g.slots?.includes(otherwise ? "otherwise" : key));
  const chipEl = (i: number, spec: SlotSpec, value: string | null, display: string, otherwise = false) => (
    <button key={`${i}:${spec.key}`} type="button" className={`chip${popped === `${i}:${spec.key}` ? " pop" : ""}${emptyAt(i, spec.key, otherwise) ? " empty" : ""}`} aria-label={`${spec.label}: ${display}`} onClick={() => openSlot(i, spec, otherwise ? (steps[i]?.otherwise ?? null) : value, otherwise)}>
      {display}
    </button>
  );

  const sentence = (s: DraftStep, i: number) => {
    const v = sentenceOf(s, ctx);
    if (!v) {
      // an old step: its words are one chip; a condition says where its «no» goes
      return (
        <>
          <b>{VERB_AR[s.verb]}</b> {chipEl(i, { key: "text", type: "text", label: VERB_HINT[s.verb] }, s.text, s.text.trim() || "…")}
          {s.verb === "decide" ? (
            <span className="tl">
              وإلا روح لـ
              <button type="button" className="chip" onClick={() => openSlot(i, { key: "else", type: "pick", label: "وإلا (لو لأ) روح لـ", options: [], closed: true }, typeof s.elseGoto === "number" ? String(s.elseGoto) : "end")}>
                {typeof s.elseGoto === "number" ? `الخطوة ${s.elseGoto + 1}` : "النهاية"}
              </button>
            </span>
          ) : null}
        </>
      );
    }
    const draw = (line: typeof v.main, otherwise: boolean, verb: string) =>
      line.map((seg, k) => {
        if (seg.t === "text") {
          let text = seg.text;
          if (k === 0 && verb && text.trimStart().startsWith(verb)) {
            const rest = text.trimStart().slice(verb.length);
            return (
              <span key={k}>
                <b>{verb}</b>
                {rest}
              </span>
            );
          }
          return <span key={k}>{text}</span>;
        }
        return chipEl(i, seg.slot, seg.value, seg.display, otherwise);
      });
    return (
      <>
        {draw(v.main, false, v.verb)}
        {v.tail ? <span className="tl">{draw(v.tail, pieceDef(s.piece!)?.tail?.stores === "otherwise", "")}</span> : null}
      </>
    );
  };

  const pieceEl = (s: DraftStep, i: number) => {
    const k = kindOfStep(s);
    const t = T[k] ?? T.free!;
    const isSel = sel === i && !R;
    const d = doers[i];
    const a: Actor | undefined = d?.key ? A[d.key] : undefined;
    const nr = s.nodeId ? p.nodeRun[s.nodeId] : undefined;
    const running = !R && live && nr?.lamp === "run";
    const gapLine = !R ? stepGapLine(gaps, gaps.find((g) => g.n === i + 1)?.id ?? "") : null;
    const res: ResLine[] = [...(R ? (R.res[i] ?? []) : live ? runLines(nr, claudeTook) : []), ...(gapLine ? [{ tone: "warn" as const, text: gapLine }] : [])];
    const bad = (!!d && (d.none || !!d.cutFrom)) || gaps.some((g) => g.n === i + 1 && g.kind !== "slot");
    const cls = ["pc", `f-${t.f}`, "hasfig", isSel ? "sel" : "", s.off ? "off" : "", fresh === i ? "snap" : "", running ? "now" : ""].filter(Boolean).join(" ");
    const mood: Mood = bad ? "bad" : nr?.lamp === "run" ? "work" : nr?.lamp === "wait" ? "wait" : "";
    const ownerKey = d?.key === OWNER_KEY;
    return (
      <div key={`${s.nodeId ?? "n"}-${i}`} ref={(el) => void (els.current[i] = el)} className={cls} data-p={i} onClick={() => !R && setSel(sel === i ? null : i)}>
        <span className="pc-ic">
          <AxIcon n={R && !R.busy ? (R.res[i]?.some((l) => l.tone === "warn") ? "warning" : t.ic) : t.ic} on={!!running} />
        </span>
        <div className="pc-tx">
          {sentence(s, i)}
          {res.length ? (
            <div className="pc-res">
              {res.map((l, j) => (
                <span key={j} className={`res${l.tone === "warn" ? " warnr" : ""}`}>
                  <Icon n={lineIc(l.tone)} />
                  {l.text}
                </span>
              ))}
            </div>
          ) : null}
          {isSel ? <StepSheet info={s.nodeId ? p.sheet[s.nodeId] : undefined} doer={a?.n ?? null} proof={nr?.proof ?? null} unconfirmed={!!nr?.unconfirmed} noProof={!!nr?.noProof} /> : null}
          {isSel && editable ? (
            <div className="pc-act" onClick={(e) => e.stopPropagation()}>
              {!ownerKey && a ? (
                <button type="button" onClick={() => setWhoAt(i)}>
                  <Icon n="robot" />
                  {a.n}
                </button>
              ) : null}
              <button type="button" aria-label="حرّكها لفوق" disabled={i === 0} onClick={() => { change(moveStep(steps, i, -1)); setSel(i - 1); focus(i - 1); }}>
                <Icon n="arrow-up" />
              </button>
              <button type="button" aria-label="حرّكها لتحت" disabled={i >= steps.length - 1} onClick={() => { change(moveStep(steps, i, 1)); setSel(i + 1); focus(i + 1); }}>
                <Icon n="arrow-down" />
              </button>
              <button type="button" disabled={steps.length >= MAX_STEPS} onClick={() => { change(duplicateStep(steps, i)); setSel(i + 1); setFresh(i + 1); buzz(); focus(i + 1); }}>
                <Icon n="copy" />
                نسخة
              </button>
              <button type="button" onClick={() => change(setStepOff(steps, i, !s.off))}>
                <Icon n={s.off ? "play" : "pause"} />
                {s.off ? "شغّلها" : "طفّيها"}
              </button>
              <button type="button" onClick={() => remove(i)}>
                <Icon n="trash" />
                شيلها
              </button>
            </div>
          ) : null}
        </div>
        {a ? (
          <button type="button" className={`fig${bad ? " bad" : ""}`} aria-label={`مين بينفّذها: ${a.n}`} onClick={(e) => { e.stopPropagation(); if (!editable) return; if (ownerKey) return toast("الموافقة إلك أنت دايماً"); if (s.piece) setWhoAt(i); }}>
            <Av a={a} mood={mood} />
          </button>
        ) : (
          <button type="button" className="fig bad" aria-label="ما حدا بينفّذها" onClick={(e) => { e.stopPropagation(); if (editable && s.piece) setWhoAt(i); }}>
            <Icon n="warning" />
          </button>
        )}
      </div>
    );
  };

  // ───────── «شو بعدها؟» ─────────
  const lastKey = (sel !== null ? steps[sel] : steps[steps.length - 1])?.piece ?? null;
  const sug = suggestNext(lastKey, { capabilities: caps });
  const trayKinds = PIECES.filter((d) => d.family === fam && (!d.cap || caps.has(d.cap)));
  const trigChips = (() => {
    const C = (s: string, t: string, cls = "chip") => (
      <button key={s} type="button" className={cls} aria-label={cls.includes("plus") ? "ضيف ساعة" : undefined} onClick={() => p.owner && setChip(s)}>
        {cls.includes("plus") ? <Icon n="plus" /> : t}
      </button>
    );
    const tm = (
      <>
        {/* the mockup's builder writes its chips with a space between them (trigH: `join(' ')` and ` <button class="chip plus">`): the gap before «+» is that space */}
        {trig.times.flatMap((t, i) => (i ? [" ", C(`t${i}`, t)] : [C(`t${i}`, t)]))}
        {trig.k !== "once" ? <> {C("tadd", "", "chip plus")}</> : null}
      </>
    );
    switch (trig.k) {
      case "daily":
        return <>{C("k", "كل يوم")} الساعة {tm}</>;
      case "days":
        return <>{C("k", "بأيام محددة")} {C("days", daysText(trig.days))} الساعة {tm}</>;
      case "every":
        return <>{C("k", "كل")} {C("every", trig.every)} من {C("from", trig.from)} لـ{C("to", trig.to)}</>;
      case "once":
        return <>{C("k", "مرة وحدة")} {C("date", trigText({ ...trig, k: "once" }, p.today).replace(/^مرة وحدة، /, "").replace(/ [0-9:]+$/, ""))} الساعة {C("t0", trig.times[0] ?? "—")}</>;
      case "event":
        return <>{C("k", "لما")} {C("ev", trig.ev || "…")}</>;
      default:
        return <>{C("k", "بكبسة مني")} بس لما أشغّلها بإيدي</>;
    }
  })();

  const doneRun = R && !R.busy;
  const top = (
    <>
      <Link href="/tasks" className="ib" aria-label="رجوع">
        <Icon n="arrow-right" />
      </Link>
      <button type="button" className="ttl" onClick={() => p.owner && setSheet("rename")}>
        <span className="tic">
          <Icon n={task.ic} />
        </span>
        <span>{task.n}</span>
      </button>
      <span className={`pill ${gaps.length ? "s-wait" : "s-ok"}`}>{readyWords(gaps)}</span>
      {p.sheetMissing ? <span className="pill s-wait" title={p.sheetMissing}>ورقة ناقصة</span> : null}
      <button type="button" className="ib" aria-label="خيارات المهمة" onClick={() => setSheet("menu")}>
        <Icon n="dots-three" />
      </button>
    </>
  );

  const dock = R ? (
    <div className="dock-r">
      <button type="button" className="btn w" onClick={() => setTryV(null)}>
        <Icon n="stop" />
        {doneRun ? "سكّر التجربة" : "وقّف التجربة"}
      </button>
    </div>
  ) : tray && editable ? (
    <div className="tray">
      <div className="fams">
        {FORD.map((k) => (
          <button key={k} type="button" className={`fam f-${k}${k === fam ? " on" : ""}`} onClick={() => setFam(k)}>
            <i>
              <Icon n={data.FAM[k].ic} />
            </i>
            {data.FAM[k].n}
          </button>
        ))}
      </div>
      <div className="tray-d">
        <span>{data.FAM[fam].d}</span>
        <button type="button" className="mini" onClick={() => { setTray(false); setSel(null); }}>
          <Icon n="check" />
          تم
        </button>
      </div>
      <div className="tray-g">
        {trayKinds.map((d: PieceDef) => (
          <button key={d.key} type="button" className={`tp f-${fam}`} disabled={steps.length >= MAX_STEPS} onClick={() => add(d.key)}>
            <Icon n={T[d.key]!.ic} />
            <span>
              <b>{T[d.key]!.v}</b>
              <small>{T[d.key]!.h}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  ) : (
    <div className="dock-r">
      {editable ? (
        <button type="button" className="btn" disabled={steps.length >= MAX_STEPS} onClick={() => setTray(true)}>
          <Icon n="plus" />
          قطعة
        </button>
      ) : null}
      <button type="button" className="btn go" disabled={!steps.length} onClick={() => void tryIt()}>
        <Icon n="play" />
        جرّبها
      </button>
      {dirty ? (
        <button type="button" className="btn" disabled={saving} onClick={() => void save()}>
          <Icon n="floppy-disk" />
          احفظ
        </button>
      ) : null}
    </div>
  );

  const def = slot ? (steps[slot.at]?.piece && isPieceKey(steps[slot.at]!.piece!) ? pieceDef(steps[slot.at]!.piece!)! : FREE_PIECE) : null;
  const slotAlt = (() => {
    const s = slot ? steps[slot.at] : undefined;
    const d = s?.piece ? pieceDef(s.piece) : undefined;
    if (!slot || !s || !d?.alt) return undefined;
    const firstKey = d.slots[0]!.key;
    if (slot.spec.key === firstKey) return { label: "لحد ساعة معينة", onPick: () => change(setPiece(steps, slot.at, { slots: { until: "09:00" } }, ctx)) };
    if (slot.spec.key === d.alt.when) return { label: "مدة بدل الساعة", onPick: () => change(setPiece(steps, slot.at, { slots: { [firstKey]: "1h" } }, ctx)) };
    return undefined;
  })();

  // who carries a piece out
  const whoStep = whoAt !== null ? steps[whoAt] : undefined;
  const whoRule = whoStep?.piece && isPieceKey(whoStep.piece) ? doerRuleOf(pieceDef(whoStep.piece)!) : "reach";
  const whoOpts = whoStep
    ? [
        ...(whoRule === "think" ? [] : [{ key: "site", kind: "site" as const }]),
        ...catalog.actors.filter((a) => a.key !== "site" && (whoRule !== "think" || (a.kind === "agent" && a.thinks))).map((a) => ({ key: a.key, kind: a.kind })),
      ]
    : [];
  const whoCut = (key: string, kind: "site" | "agent" | "person") => (kind === "agent" && whoStep?.slots?.sys && catalog.reach.some((r) => r.actorKey === key && r.system === whoStep.slots!.sys && r.state === "cut") ? whoStep.slots!.sys! : null);
  const rulesN = p.rules.length;

  return (
    <Frame top={top} dock={dock}>
      <div className="pg bld">
        <p className="tk-meta" aria-label="عن المهمة">
          {[x.trigText, p.meta.assignee, p.meta.place, p.meta.last ? `آخر تشغيل: ${STATE_WORDS[p.meta.last.state].word} ${dayWords(p.meta.last.at)}` : "ما اشتغلت لسا"].filter(Boolean).join(" · ")}
        </p>
        {hint && !R && editable ? (
          <div className="hint">
            <span>
              اكبس أي <b>كلمة بيضا</b> لتغيّرها
            </span>
            <button type="button" className="mini" onClick={() => { setHint(false); try { localStorage.setItem(HINT_KEY, "1"); } catch { /* the hint comes back next time */ } }}>
              فهمت
            </button>
          </div>
        ) : null}
        {!p.owner || p.recipe || p.notLine ? (
          <p className="note">{p.recipe ? "هاي وصفة جاهزة — الموقع بينفّذها لحاله وخطواتها ثابتة." : p.notLine ? `رسم هالمهمة مش خطوات فوق بعض (${p.notLine})، فهاي خطواتها كما هي، وما بتتعدّل كقطع.` : "بتقدر تشوف القطع وتجرّبها. التعديل للمالك."}</p>
        ) : null}
        <div className="chain snapd">
          <div className="pc f-trig">
            <span className="pc-ic">
              <Icon n="alarm" />
            </span>
            <div className="pc-tx">{trigChips}</div>
          </div>
          {steps.map((s, i) => pieceEl(s, i))}
        </div>
        {!steps.length ? <p className="note">ما في قطع لسا. اضغط «قطعة» وركّب مهمتك قطعة قطعة.</p> : null}
        {doneRun ? (
          <div className={`banner${R!.ok ? "" : " stop"}`}>
            <span>{tryBanner(R!.ok)}</span>
            <button type="button" className="mini" onClick={() => setTryV(null)}>
              تمام
            </button>
          </div>
        ) : null}
        {R?.busy ? <p className="note">عم نجرّب…</p> : null}
        {!R && editable ? (
          <div className="sug">
            <p>{steps.length ? "شو بعدها؟" : "ابدأ بأول قطعة"}</p>
            <div className="sug-r">
              {sug.map((k) => (
                <button key={k} type="button" className={`gh f-${T[k]!.f}`} disabled={steps.length >= MAX_STEPS} onClick={() => add(k, true)}>
                  <i>
                    <Icon n={T[k]!.ic} />
                  </i>
                  {T[k]!.v}
                </button>
              ))}
              <button type="button" className="gh all" onClick={() => setTray(true)}>
                <i>
                  <Icon n="plus" />
                </i>
                كل القطع
              </button>
            </div>
          </div>
        ) : null}
        {!R ? (
          <button type="button" className="lnk" onClick={() => setSheet("rules")}>
            <Icon n="shield-check" />
            {rulesN} قاعدة بتنطبق على هالمهمة
          </button>
        ) : null}
      </div>

      <SlotSheet target={slot} def={def} slots={slot ? (steps[slot.at]?.slots ?? {}) : {}} catalog={catalog} A={A} onClose={() => setSlot(null)} onSet={applySlot} alt={slotAlt} extraOptions={slot?.spec.key === "else" ? [{ value: "end", label: "النهاية (بتخلص المهمة)" }, ...steps.map((_, j) => ({ value: String(j), label: `الخطوة ${j + 1}` })).filter((_, j) => j > (slot?.at ?? 0) + 1)] : undefined} />

      <LegoSheet open={whoAt !== null && !!whoStep} title="مين بينفّذها؟" onClose={() => setWhoAt(null)}>
        <div className="opts">
          <button type="button" className={`opt${!whoStep?.doer ? " on" : ""}`} onClick={() => { if (whoAt !== null) change(setPiece(steps, whoAt, { doer: null }, ctx)); setWhoAt(null); }}>
            <span className="oi">
              <Icon n="magic-wand" />
            </span>
            <span>
              النظام يختار الأنسب
              <small>{whoAt !== null && doers[whoAt]?.key ? `هلق: ${actorName(doers[whoAt]!.key!)}` : "ما في حدا بيوصل"}</small>
            </span>
            {!whoStep?.doer ? <Icon n="check" /> : null}
          </button>
          {whoOpts.map((o) => {
            const cut = whoCut(o.key, o.kind);
            const ac = A[o.key];
            return (
              <button key={o.key} type="button" className={`opt${whoStep?.doer?.key === o.key ? " on" : ""}`} onClick={() => { if (whoAt !== null) change(setPiece(steps, whoAt, { doer: { key: o.key, kind: o.kind } }, ctx)); setWhoAt(null); }}>
                {ac ? <Av a={ac} mood={cut ? "bad" : ""} /> : null}
                <span>
                  {ac?.n ?? o.key}
                  <small>{cut ? `مقطوع عن ${systemName(cut)}` : (ac?.r ?? (o.kind === "agent" ? "وكيل" : o.kind === "site" ? "بلا موديل" : "شخص"))}</small>
                </span>
                {whoStep?.doer?.key === o.key ? <Icon n="check" /> : null}
              </button>
            );
          })}
        </div>
      </LegoSheet>

      <TrigSheet chip={chip} trig={trig} ev={p.event} today={p.today} onClose={() => setChip(null)} onCommit={(t, e) => void commitStart(t, e)} />
      <TaskSheets
        open={sheet}
        onClose={() => setSheet(null)}
        go={setSheet}
        jobKey={p.jobKey}
        name={task.n}
        enabled={p.enabled}
        startText={x.trigText}
        owner={p.owner}
        canControl={p.canControl}
        demo={p.demo}
        rules={p.rules}
        canEditDraft={editable}
        onTime={() => setChip(trig.k === "daily" || trig.k === "days" || trig.k === "once" ? "t0" : "k")}
        onLoadDraft={(g) => {
          const r = read(g);
          if (!r) return toast("النسخة هاي مش خط واحد — فما بتنفتح كقطع");
          setBase(g);
          change(r);
          toast("فتحتها كمسودة — اضغط «احفظ» لتعمل منها نسخة جديدة");
        }}
      />
    </Frame>
  );
}

/** D210 · و: one step on its own sheet, opened in place under its sentence — who carries it out, who starts it, to whom it hands, where the result is written, how long (expected · real), the proof of the run that is going. «—» for what nobody wrote. */
function StepSheet({ info, doer, proof, unconfirmed, noProof }: { info: StepSheetInfo | undefined; doer: string | null; proof: string | null; unconfirmed: boolean; noProof: boolean }) {
  const mins = (v: number | null) => (v === null ? "—" : `${Number.isInteger(v) ? v : v.toFixed(1)} دقيقة`);
  const rows: [string, string][] = [
    ["مين بينفّذها", doer ?? "—"],
    ["مين بيبلّشها", info?.by ?? "—"],
    ["لمين بتسلّم", info?.to ?? "—"],
    ["وين بتكتب النتيجة", info?.result ?? "—"],
    ["المدة المتوقعة", mins(info?.expectedMin ?? null)],
    ["الفعلي", mins(info?.actualMin ?? null)],
    ["الدليل", noProof ? "بلا دليل" : unconfirmed ? "ما وصل تأكيد" : proof?.trim() || "—"],
  ];
  return (
    <div className="pc-sheet" onClick={(e) => e.stopPropagation()}>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {info?.gap ? <p className="warnr">{info.gap}</p> : null}
    </div>
  );
}

/** D210 · و: «آخر التشغيلات» — folded (a fold is closed when nothing is going on, open while a run needs the owner); the run that is going with its buttons, the last runs each a link to its page, and the link to all of them. */
export function TaskRuns({ jobKey, runs, live, canControl, ps, T }: { jobKey: string; runs: JobRunLineData[]; live: { id: string; state: WordState; sentence: string; actions: CardAction[] } | null; canControl: boolean; ps: TasksMapped["tasks"][number]["p"]; T: TasksMapped["T"] }) {
  const router = useRouter();
  const toast = useLegoToast();
  return (
    <div className="pg bld tk-runs-pg">
      <details className="tk-fold" open={!!live}>
        <summary>
          آخر التشغيلات
          <small>{live ? STATE_WORDS[live.state].word : runs.length ? `${runs.length} تشغيلات` : "ما اشتغلت لسا"}</small>
        </summary>
        {live ? (
          <div className="note">
            <b>{STATE_WORDS[live.state].word}</b> — {live.sentence}
            <div className="askrow">
              {live.actions.map((a) =>
                a.key === "open" ? (
                  <Link key={a.key} href={`/tasks/${encodeURIComponent(jobKey)}/runs/${encodeURIComponent(live.id)}`} className="mini">
                    {a.label}
                  </Link>
                ) : canControl && a.key !== "run_now" ? (
                  <button key={a.key} type="button" className={`mini${a.variant === "primary" ? " ok" : ""}`} onClick={async () => { const r = await runAction(jobKey, live.id, a.key as "retry" | "skip" | "cancel" | "close" | "dismiss"); toast(r.message); if (r.refresh) router.refresh(); }}>
                    {a.label}
                  </button>
                ) : null,
              )}
            </div>
          </div>
        ) : null}
        {runs.length ? (
          <div className="opts tk-runs">
            {runs.map((r) => (
              <Link key={r.id} href={r.href} className="opt">
                <span className="oi">
                  <Icon n={r.state === "done" ? "check-circle" : r.state === "run" ? "play-circle" : r.state === "fail" || r.state === "lost" || r.state === "stuck" ? "warning" : "clock"} />
                </span>
                <span>
                  {STATE_WORDS[r.state].word}
                  <small>
                    {dayWords(r.startedAt)} · {timeOf(r.startedAt)}
                    {r.duration ? ` · ${r.duration}` : ""}
                  </small>
                  {r.line ? <small>{r.line}</small> : null}
                  <Mini ps={ps} T={T} />
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="note">ما اشتغلت لسا. أول ما تشتغل بتظهر تشغيلاتها هون.</p>
        )}
        <Link href={`/tasks/results?v=list&job=${encodeURIComponent(jobKey)}`} className="lnk">
          <Icon n="receipt" />
          كل التشغيلات والنتائج
        </Link>
      </details>
    </div>
  );
}
