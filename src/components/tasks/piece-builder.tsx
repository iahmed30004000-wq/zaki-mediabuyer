"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, FlaskConical, Plus, Power, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Character, type CharacterKind } from "@/components/ui/character";
import { EmptyState } from "@/components/ui/card";
import { Piece, PieceChain, WordChip, type PieceFamily, type PieceState } from "@/components/ui/piece";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { PieceTray } from "@/components/ui/piece-tray";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SuggestRow } from "@/components/ui/suggest-row";
import { Tap } from "@/components/ui/tap";
import { SET_KEYS } from "@/core/numbers";
import { bestActor, cutFor, type DoerCtx } from "@/core/doer";
import {
  FREE_PIECE,
  capabilitiesOf,
  defaultSlots,
  doerRuleOf,
  isPieceKey,
  lineText,
  pieceContext,
  pieceDef,
  pieceVerb,
  pieceTitle,
  sentenceSegments,
  suggestNext,
  validatePiece,
  type Doer,
  type FamilyKey,
  type Line,
  type PieceDef,
  type SlotSpec,
} from "@/core/pieces";
import { MAX_STEPS, VERB_AR, VERB_HINT, duplicateStep, insertStep, moveStep, pieceStep, removeStep, setElse, setPiece, setStepOff, setStepText, type DraftStep } from "@/core/job-draft";
import { buzz } from "@/lib/haptic";
import { metricLabel } from "@/lib/glossary";
import { cn } from "@/lib/utils";
import type { PieceCatalog } from "@/server/lego";
import { sentenceNodes, toneOf } from "./piece-words";
import { SlotSheet, type SlotTarget } from "./slot-sheet";

/**
 * THE PIECE BUILDER (docs/lego/SPEC.md · L2): a task as a start piece and a chain of pieces snapped under each other. Adding is one tap in the tray (or on «شو بعدها؟»), and a new piece lands right
 * under the selected one, complete with its defaults. Every word that can change is a white chip; a tap on it opens a short list. A tap on the piece opens what can be done with it (who does it, up, down,
 * copy, switch off, remove — with «تراجع»); a long press picks it up to drag it. Old steps (written before pieces) show as «نص حر» pieces and stay editable, a condition's «وإلا» included.
 * It draws and reports: the list is the parent's (`steps` · `onChange`), and every change is a pure function of `src/core/job-draft.ts`.
 */
const METRIC_LABELS: Record<string, string> = Object.fromEntries(SET_KEYS.map((k) => [k, metricLabel(k)]));

export function PieceBuilder({
  steps,
  onChange,
  catalog,
  trigger,
  jobDoerName,
  dockClass = "bottom-20 md:bottom-4",
}: {
  steps: readonly DraftStep[];
  onChange: (steps: DraftStep[]) => void;
  catalog: PieceCatalog;
  /** the start piece («إيمتى»): its words, and what a tap on it does */
  trigger?: { label: string; onTap?: () => void };
  /** who carries the job out, for a piece nobody was chosen for */
  jobDoerName?: string;
  /** where the dock sticks: above the bottom bar, and above the page's own save bar when it has one */
  dockClass?: string;
}) {
  const ctx = useMemo(() => pieceContext(catalog, METRIC_LABELS), [catalog]);
  const caps = useMemo(() => capabilitiesOf(catalog.systems), [catalog.systems]);
  const [selected, setSelected] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [tray, setTray] = useState(false);
  const [target, setTarget] = useState<(SlotTarget & { at: number }) | null>(null);
  const [actions, setActions] = useState<number | null>(null);
  const [doerFor, setDoerFor] = useState<number | null>(null);
  const [tryOpen, setTryOpen] = useState(false);
  const [undo, setUndo] = useState<{ steps: DraftStep[]; label: string } | null>(null);
  const [popped, setPopped] = useState<string | null>(null);
  const els = useRef<(HTMLDivElement | null)[]>([]);
  const list = steps as DraftStep[];

  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 9000);
    return () => window.clearTimeout(t);
  }, [undo]);

  const add = (key: string) => {
    if (list.length >= MAX_STEPS) return;
    const step = pieceStep(key, {}, ctx, defaultSlots(key, ctx));
    const at = selected !== null && selected < list.length ? selected + 1 : list.length;
    onChange(insertStep(list, at, step));
    setSelected(at);
    setFresh(at);
    setUndo(null);
    buzz();
    window.setTimeout(() => els.current[at]?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
  };

  const remove = (i: number) => {
    const gone = list[i];
    if (!gone) return;
    setUndo({ steps: list.map((s) => ({ ...s })), label: gone.text || VERB_AR[gone.verb] });
    onChange(removeStep(list, i));
    setSelected(null);
    setActions(null);
  };

  // long press to pick a piece up, move it, let go
  const drag = useRef<{ from: number; y0: number; timer: number | null; active: boolean; to: number } | null>(null);
  const swallow = useRef(false);
  const [dragging, setDragging] = useState<{ from: number; dy: number; to: number } | null>(null);
  const cancelDrag = () => {
    if (drag.current?.timer) window.clearTimeout(drag.current.timer);
    drag.current = null;
    setDragging(null);
  };
  const startPress = (e: React.PointerEvent, i: number) => {
    if ((e.target as HTMLElement).closest("button")) return;
    cancelDrag();
    const y0 = e.clientY;
    const state = { from: i, y0, timer: null as number | null, active: false, to: i };
    state.timer = window.setTimeout(() => {
      state.active = true;
      buzz(18);
      setDragging({ from: i, dy: 0, to: i });
    }, 450);
    drag.current = state;
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (!d.active) {
        if (Math.abs(ev.clientY - d.y0) > 10 && d.timer) {
          window.clearTimeout(d.timer);
          drag.current = null;
          cleanup();
        }
        return;
      }
      ev.preventDefault();
      let to = d.from;
      let best = Infinity;
      els.current.forEach((el, k) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dist = Math.abs(ev.clientY - (r.top + r.height / 2));
        if (dist < best) {
          best = dist;
          to = k;
        }
      });
      d.to = to;
      setDragging({ from: d.from, dy: ev.clientY - d.y0, to });
    };
    const noScroll = (ev: TouchEvent) => {
      if (drag.current?.active) ev.preventDefault();
    };
    const up = () => {
      const d = drag.current;
      cleanup();
      if (d?.active) {
        swallow.current = true;
        window.setTimeout(() => (swallow.current = false), 0);
      }
      if (d?.active && d.to !== d.from) {
        let next = list;
        const dir = d.to > d.from ? 1 : -1;
        for (let k = d.from; k !== d.to; k += dir) next = moveStep(next, k, dir as 1 | -1);
        onChange(next);
        setSelected(d.to);
        buzz();
      }
      cancelDrag();
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("touchmove", noScroll);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("touchmove", noScroll, { passive: false });
  };

  const openSlot = (at: number, spec: SlotSpec, value: string | null, otherwise = false) => setTarget({ at, spec, value, otherwise });

  const apply = (value: string) => {
    if (!target) return;
    const s = list[target.at];
    if (!s) return;
    const spec = target.spec;
    if (!s.piece) {
      // a legacy step: its words, or where its «no» goes
      if (spec.key === "else") onChange(setElse(list, target.at, value === "end" ? "end" : Number(value)));
      else onChange(setStepText(list, target.at, value));
    } else if (target.otherwise) onChange(setPiece(list, target.at, { otherwise: value }, ctx));
    else {
      const def = pieceDef(s.piece)!;
      const slots = { ...(s.slots ?? {}), [spec.key]: value };
      if (def.alt && spec.key === def.alt.when) delete slots[def.slots[0]!.key];
      if (def.alt && spec.key === def.slots[0]!.key) delete slots[def.alt.when];
      // a new system: what was picked inside the old one no longer belongs to it
      if (spec.type === "sys") for (const other of def.slots) if (other.type === "what" && other.of === spec.key && s.slots?.[spec.key] !== value) delete slots[other.key];
      onChange(setPiece(list, target.at, { slots }, ctx));
    }
    setPopped(`${target.at}:${spec.key}`);
    buzz(8);
    window.setTimeout(() => setPopped(null), 400);
  };

  // who carries a piece out: the owner's choice, or — when he chose nobody — the one the site would pick (the site first, then the agents in the order of their desks), and the system he cannot reach
  const doerCtx: DoerCtx = useMemo(() => ({ actors: catalog.actors.map((a) => ({ key: a.key, kind: a.kind, active: true, thinks: a.thinks, deskOrder: a.deskOrder })), reach: catalog.reach }), [catalog.actors, catalog.reach]);
  const systemName = (key: string) => catalog.systems.find((x) => x.key === key)?.name ?? key;
  const doerOf = (s: DraftStep): { doer: Doer | null; name: string; kind: CharacterKind; auto: boolean; cutFrom: string | null; none: boolean } | null => {
    const def = s.piece ? pieceDef(s.piece) : undefined;
    if (!def) return null;
    const pick = bestActor({ key: def.key, slots: s.slots }, doerCtx, s.doer ?? null);
    const d = pick.doer;
    if (!d) return pick.skipped.length ? { doer: null, name: "ما في حدا بيوصل", kind: "agent", auto: true, cutFrom: pick.skipped.find((k) => k.reason === "cut")?.system ?? null, none: true } : null;
    const known = catalog.actors.find((a) => a.key === d.key);
    return { doer: d, name: d.key === "site" ? "الموقع" : d.key === "owner" ? "المالك" : (known?.name ?? d.key), kind: d.key === "owner" ? "owner" : d.kind === "person" ? "person" : "agent", auto: !s.doer, cutFrom: cutFor(d, { slots: s.slots }, catalog.reach), none: false };
  };

  const suggestions = useMemo(() => {
    const prev = (selected !== null ? list[selected] : list[list.length - 1])?.piece ?? null;
    return suggestNext(prev, { capabilities: caps }).map((key) => {
      const d = pieceDef(key)!;
      return { key, family: d.family as FamilyKey, icon: PIECE_ICONS[d.icon]!, verb: pieceTitle(key) };
    });
  }, [list, selected, caps]);

  const doerChoices = (i: number) => {
    const s = list[i];
    const def = s?.piece ? pieceDef(s.piece) : undefined;
    const rule = def ? doerRuleOf(def) : "reach";
    const actors = catalog.actors.filter((a) => (rule === "think" ? a.kind === "agent" && a.thinks : true));
    return { rule, actors };
  };

  return (
    <div className="space-y-4 pb-[var(--zk-tray-h,0px)]">
      <PieceChain socket="surface-1" className="gap-5" >
        {trigger ? (
          <Piece family="start" icon={PIECE_ICONS.Sun!} verb="إيمتى" joint={list.length ? "bottom" : "none"} onTap={trigger.onTap} label={`إيمتى: ${trigger.label}`}>
            <WordChip onClick={trigger.onTap}>{trigger.label || "…"}</WordChip>
          </Piece>
        ) : null}
        {list.map((s, i) => {
          const def: PieceDef = (s.piece && isPieceKey(s.piece) ? pieceDef(s.piece) : undefined) ?? FREE_PIECE;
          const legacy = def.key === "free";
          const off = !!s.off;
          const state: PieceState = off ? "off" : selected === i ? "selected" : "resting";
          const family: PieceFamily = legacy ? "legacy" : (def.family as PieceFamily);
          const icon = PIECE_ICONS[def.icon] ?? PIECE_ICONS.Type!;
          const who = doerOf(s);
          const joint = (trigger || i > 0 ? (i < list.length - 1 ? "both" : "top") : i < list.length - 1 ? "bottom" : "none") as "none" | "top" | "bottom" | "both";
          const isDrag = dragging?.from === i;
          let verb: string;
          let children: React.ReactNode;
          let tail: React.ReactNode = undefined;
          if (legacy) {
            verb = VERB_AR[s.verb];
            children = (
              <>
                <WordChip empty={!s.text.trim()} onClick={() => openSlot(i, { key: "text", type: "text", label: VERB_HINT[s.verb] }, s.text)} label={`نص الخطوة ${i + 1}`}>
                  {s.text.trim() || "…"}
                </WordChip>
              </>
            );
            if (s.verb === "decide")
              tail = (
                <>
                  وإلا روح لـ
                  <WordChip onClick={() => setTarget({ at: i, spec: { key: "else", type: "pick", label: "وإلا (لو لأ) روح لـ", options: [], closed: true }, value: typeof s.elseGoto === "number" ? String(s.elseGoto) : "end" })}>
                    {typeof s.elseGoto === "number" ? `الخطوة ${s.elseGoto + 1}` : "النهاية"}
                  </WordChip>
                </>
              );
          } else {
            verb = pieceVerb(def.key);
            const { main, tail: tl } = sentenceSegments({ key: def.key, slots: s.slots, otherwise: s.otherwise }, ctx);
            // a function that draws one chip (not a component: it is called by `sentenceNodes`)
            const chip = (otherwise: boolean) => function drawChip(slot: SlotSpec, value: string | null, display: string) {
              return (
              <WordChip key={slot.key} empty={!value} pop={popped === `${i}:${slot.key}`} onClick={() => openSlot(i, slot, otherwise ? (s.otherwise ?? null) : (value ?? null), otherwise)} label={`${slot.label}: ${display}`}>
                {display}
              </WordChip>
              );
            };
            children = sentenceNodes(main, verb, chip(false));
            if (tl) tail = sentenceNodes(tl, "", chip(def.tail?.stores === "otherwise"));
          }
          return (
            <div
              key={i}
              ref={(el) => {
                els.current[i] = el;
              }}
              onPointerDown={(e) => startPress(e, i)}
              onContextMenu={(e) => e.preventDefault()}
              onClickCapture={(e) => {
                if (swallow.current) e.stopPropagation();
              }}
              data-piece-index={i}
              className={cn("relative scroll-mb-[calc(var(--zk-tray-h,0px)+1rem)] select-none", isDrag && "z-30 opacity-90", dragging && !isDrag && dragging.to === i && "translate-y-1")}
              style={isDrag ? { transform: `translateY(${dragging!.dy}px) scale(1.02)`, touchAction: "none" } : undefined}
            >
              <Piece
                family={family}
                icon={icon}
                verb={verb}
                state={state}
                joint={joint}
                fresh={fresh === i}
                tail={tail}
                onTap={() => {
                  setSelected(i);
                  setActions(i);
                }}
                doer={who ? <Character kind={who.kind} tone={toneOf(who.doer?.key ?? "none")} state={who.cutFrom ? "cut" : "ready"} size={32} /> : undefined}
                doerCut={!!who?.cutFrom}
                doerLabel={who ? (who.none ? `${who.name}${who.cutFrom ? ` — مقطوعين عن ${systemName(who.cutFrom)}` : ""} — اختار منفّذ` : `${who.auto ? "الأنسب: " : ""}${who.name}${who.cutFrom ? ` — مقطوع عن ${systemName(who.cutFrom)}` : ""} — بدّل المنفّذ`) : "بدّل المنفّذ"}
                onDoerTap={() => setDoerFor(i)}
                label={`${i + 1}. ${lineText(sentenceSegments({ key: def.key, slots: s.slots, otherwise: s.otherwise }, ctx).main)}`}
              >
                {children}
              </Piece>
            </div>
          );
        })}
      </PieceChain>

      {!list.length ? <EmptyState title="ما في قطع لسا" hint="اضغط «＋ قطعة» وركّب مهمتك قطعة قطعة." /> : null}
      {list.length >= MAX_STEPS ? <p className="text-sm text-fg-muted">وصلت لأقصى عدد قطع ({MAX_STEPS}).</p> : null}

      {!tray && list.length < MAX_STEPS ? <SuggestRow suggestions={suggestions} onPick={add} onAll={() => setTray(true)} /> : null}

      {undo ? (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-1 px-3 py-2 text-base">
          <span className="min-w-0 truncate">انحذفت: {undo.label}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onChange(undo.steps);
              setUndo(null);
            }}
          >
            تراجع
          </Button>
        </div>
      ) : null}

      {/* the dock: above the bottom bar, in reach of a thumb */}
      {!tray ? (
        <div className={cn("sticky z-20 flex gap-2 rounded-2xl border border-border bg-surface-1/95 p-2 backdrop-blur", dockClass)}>
          <Button className="flex-1" size="lg" disabled={list.length >= MAX_STEPS} onClick={() => setTray(true)}>
            <Plus className="size-5" aria-hidden /> قطعة
          </Button>
          <Button variant="secondary" size="lg" disabled={!list.length} onClick={() => setTryOpen(true)}>
            <FlaskConical className="size-5" aria-hidden /> جرّبها
          </Button>
        </div>
      ) : null}

      <PieceTray open={tray} onClose={() => setTray(false)} onAdd={add} capabilities={caps} />

      <SlotSheet
        target={target}
        def={target ? (list[target.at]?.piece ? (pieceDef(list[target.at]!.piece!) ?? FREE_PIECE) : FREE_PIECE) : null}
        slots={target ? (list[target.at]?.slots ?? {}) : {}}
        catalog={catalog}
        onClose={() => setTarget(null)}
        onSet={apply}
        extraOptions={target?.spec.key === "else" ? [{ value: "end", label: "النهاية (بتخلص المهمة)" }, ...list.map((_, j) => ({ value: String(j), label: `الخطوة ${j + 1}` })).filter((_, j) => j > (target?.at ?? 0) + 1)] : undefined}
        alt={(() => {
          const s = target ? list[target.at] : undefined;
          const def = s?.piece ? pieceDef(s.piece) : undefined;
          if (!target || !s || !def?.alt) return undefined;
          const first = def.slots[0]!.key;
          if (target.spec.key === first) return { label: "لحد ساعة معينة", onPick: () => onChange(setPiece(list, target.at, { slots: { until: "09:00" } }, ctx)) };
          if (target.spec.key === def.alt.when) return { label: "مدة بدل الساعة", onPick: () => onChange(setPiece(list, target.at, { slots: { [first]: "1h" } }, ctx)) };
          return undefined;
        })()}
      />

      <Sheet open={actions !== null} onOpenChange={(o) => !o && setActions(null)}>
        <SheetContent>
          {actions !== null && list[actions] ? (
            <>
              <SheetHeader>
                <SheetTitle className="text-base leading-7">{list[actions]!.text || VERB_AR[list[actions]!.verb]}</SheetTitle>
                <SheetDescription className="sr-only">شو بدك تعمل بهالقطعة</SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-2">
                <Button variant="secondary" block onClick={() => { setDoerFor(actions); setActions(null); }}>
                  <UserRound className="size-5" aria-hidden /> مين بينفّذها؟
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" disabled={actions === 0} onClick={() => { onChange(moveStep(list, actions, -1)); setSelected(actions - 1); setActions(null); }}>
                    <ArrowUp className="size-5" aria-hidden /> فوق
                  </Button>
                  <Button variant="secondary" disabled={actions >= list.length - 1} onClick={() => { onChange(moveStep(list, actions, 1)); setSelected(actions + 1); setActions(null); }}>
                    <ArrowDown className="size-5" aria-hidden /> تحت
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" disabled={list.length >= MAX_STEPS} onClick={() => { onChange(duplicateStep(list, actions)); setSelected(actions + 1); setFresh(actions + 1); setActions(null); buzz(); }}>
                    <Copy className="size-5" aria-hidden /> انسخها
                  </Button>
                  <Button variant="secondary" onClick={() => { onChange(setStepOff(list, actions, !list[actions]!.off)); setActions(null); }}>
                    <Power className="size-5" aria-hidden /> {list[actions]!.off ? "شغّلها" : "طفّيها"}
                  </Button>
                </div>
              </SheetBody>
              <SheetFooter className="justify-stretch">
                <Button variant="danger" block onClick={() => remove(actions)}>
                  <Trash2 className="size-5" aria-hidden /> احذفها
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Sheet open={doerFor !== null} onOpenChange={(o) => !o && setDoerFor(null)}>
        <SheetContent>
          {doerFor !== null && list[doerFor] ? (
            <>
              <SheetHeader>
                <SheetTitle>مين بينفّذها؟</SheetTitle>
                <SheetDescription>{doerChoices(doerFor).rule === "think" ? "هاي بدها وكيل بيفكّر." : "اختار مين بيعمل هالقطعة."}</SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-2">
                {[
                  ...(doerChoices(doerFor).rule === "think" ? [] : [{ key: "site", name: "الموقع", kind: "site" as const, hint: "بلا موديل" }]),
                  ...doerChoices(doerFor).actors.filter((a) => a.key !== "site").map((a) => ({ key: a.key, name: a.name, kind: a.kind === "agent" ? ("agent" as const) : ("person" as const), hint: a.kind === "agent" ? "وكيل" : "شخص" })),
                ].map((o) => (
                  <Tap
                    key={o.key}
                    onClick={() => {
                      onChange(setPiece(list, doerFor, { doer: { key: o.key, kind: o.kind } }, ctx));
                      setDoerFor(null);
                    }}
                    className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-surface-1 px-3 text-start text-base font-semibold active:bg-surface-2", list[doerFor]!.doer?.key === o.key && "border-fg bg-surface-2")}
                  >
                    <Character kind={o.key === "site" ? "agent" : o.kind === "person" ? "person" : "agent"} tone={toneOf(o.key)} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{o.name}</span>
                      <span className={cn("block text-sm font-normal", cutFor({ key: o.key, kind: o.kind }, { slots: list[doerFor]?.slots }, catalog.reach) ? "font-semibold text-danger" : "text-fg-muted")}>
                        {(() => {
                          const c = cutFor({ key: o.key, kind: o.kind }, { slots: list[doerFor]?.slots }, catalog.reach);
                          return c ? `مقطوع عن ${systemName(c)}` : o.hint;
                        })()}
                      </span>
                    </span>
                  </Tap>
                ))}
                <Button variant="ghost" block onClick={() => { onChange(setPiece(list, doerFor, { doer: null }, ctx)); setDoerFor(null); }}>
                  {jobDoerName ? `اللي عنده المهمة (${jobDoerName})` : "اللي عنده المهمة"}
                </Button>
              </SheetBody>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Sheet open={tryOpen} onOpenChange={setTryOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>جرّبها: شو رح يصير</SheetTitle>
            <SheetDescription>معاينة بس: ما بينفّذ شي ولا بيلمس شي.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-2">
            {list.map((s, i) => {
              const def = s.piece ? pieceDef(s.piece) : undefined;
              const who = doerOf(s);
              const check = s.piece ? validatePiece({ key: s.piece, slots: s.slots, otherwise: s.otherwise }, ctx) : null;
              const sysKey = s.slots?.sys;
              const sys = sysKey ? catalog.systems.find((x) => x.key === sysKey) : undefined;
              return (
                <div key={i} className={cn("rounded-xl border bg-surface-1 p-3", check && !check.ok ? "border-warn" : "border-border")}>
                  <p className="text-base font-semibold">
                    {i + 1}. {s.text || VERB_AR[s.verb]}
                    {s.off ? " (مطفية)" : ""}
                  </p>
                  <p className="text-sm text-fg-muted">
                    {who ? `${who.auto ? "الأنسب: " : ""}${who.name}` : (jobDoerName ?? "اللي عنده المهمة")}
                    {sys ? ` · من ${sys.name}` : ""}
                    {def?.family === "flow" && def.node === "approval" ? " · بتوقف لحد ما توافق" : ""}
                  </p>
                  {who?.cutFrom ? <p className="text-sm font-semibold text-danger">{who.none ? "كل الوكلاء المتاحين مقطوعين عن " : `${who.name} مقطوع عن `}{systemName(who.cutFrom)} — اختار منفّذ تاني</p> : null}
                  {check && !check.ok ? <p className="text-sm font-semibold text-warn">{check.errors[0]}</p> : null}
                </div>
              );
            })}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}

