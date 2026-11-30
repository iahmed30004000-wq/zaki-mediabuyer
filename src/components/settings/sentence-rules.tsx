"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Ban, Clock, Copy, Gauge, Grab, OctagonX, Percent, Plus, Repeat, ShieldCheck, Trash2, UserX, CircleCheck, type LucideIcon } from "lucide-react";
import { SlotSheet, type SlotTarget } from "@/components/tasks/slot-sheet";
import { sentenceNodes } from "@/components/tasks/piece-words";
import { Button } from "@/components/ui/button";
import { MotionIcon, freshCatches } from "@/components/ui/motion";
import { Select } from "@/components/ui/input";
import { Piece, WordChip, type PieceFamily } from "@/components/ui/piece";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tap } from "@/components/ui/tap";
import { useToast } from "@/components/ui/toast";
import { BREAK_ACTIONS, FREE_PIECE, RULE_SHAPES, pieceContext, type RuleShape, type SlotSpec } from "@/core/pieces";
import { catchClock, caughtToday, type RuleCatchesLive } from "@/core/rule-catches";
import { findConflicts, renderRule, ruleSegments, toneOf, validateRule, type RuleLike } from "@/core/sentence-rules";
import { callJson } from "@/lib/call";
import { cn } from "@/lib/utils";
import { buzz } from "@/lib/haptic";
import type { PieceCatalog } from "@/server/lego";
import type { RuleView } from "@/server/sentence-rules";

const ICON: Record<string, LucideIcon> = { ban: Ban, banact: UserX, once: Repeat, halt: OctagonX, must: CircleCheck, mix: Percent, time: Clock, appr: ShieldCheck, limit: Gauge };
/** The icons that exist in the kit's own list (`MotionIcon` draws them by name): the rest stay the plain icon until the list has them. */
const MOTION_NAME: Record<string, string> = { ban: "Ban", banact: "UserX", once: "Repeat", halt: "OctagonX", must: "CircleCheck", mix: "Percent", time: "Clock", appr: "ShieldCheck", limit: "Gauge" };

/**
 * The icon of a rule as the piece draws it. A rule that is ON gets the scan sweep: a slow band of light that passes over the icon and rests (the icon's own move is `MotionIcon`'s).
 * Built once per kind and state, so the piece keeps the same component between renders.
 */
function ruleIcon(kind: string, Base: LucideIcon, on: boolean): LucideIcon {
  const name = MOTION_NAME[kind];
  const Inner = ({ className }: { className?: string }) => (
    <span className="absolute inset-0 grid place-items-center overflow-hidden rounded-xl">
      {name ? <MotionIcon icon={name} active={on} className={cn("rm-ic", className)} /> : <Base aria-hidden className={cn("rm-ic", className)} />}
      {on ? <i aria-hidden className="rm-sweep pointer-events-none absolute inset-y-0 left-0 w-2/5" /> : null}
    </span>
  );
  return Inner as unknown as LucideIcon;
}
const RULE_ICON: Record<string, { on: LucideIcon; off: LucideIcon }> = Object.fromEntries(Object.entries(ICON).map(([k, Base]) => [k, { on: ruleIcon(k, Base, true), off: ruleIcon(k, Base, false) }]));

const POLL_MS = 5_000;
const CHIP_MS = 2_600;
const CAUGHT_MS = 900;

async function fetchCatches(): Promise<RuleCatchesLive> {
  const r = await callJson<RuleCatchesLive>("/api/rules/catches", { cache: "no-store" });
  if (!r.ok || !r.data) throw new Error(r.error ?? "ما قدرنا نقرا سجل القواعد");
  return r.data;
}

/** «مسكت N اليوم»: the number rolls up when it changes. «—» when the count is not known (never a made-up zero). */
function Hits({ n, on }: { n: number | undefined; on: boolean }) {
  const prev = useRef<number | undefined>(n);
  const rolled = n !== undefined && prev.current !== undefined && prev.current !== n;
  useEffect(() => {
    prev.current = n;
  }, [n]);
  if (!on) return <>موقّفة</>;
  if (n === undefined) return <span title="الرقم من سجل التشغيل">—</span>;
  if (n === 0) return <>ما انكسرت اليوم</>;
  return (
    <span title="من سجل التشغيل، اليوم">
      مسكت{" "}
      <span key={n} className={cn("inline-block tabular-nums", rolled && "rm-roll")}>
        {n}
      </span>{" "}
      اليوم
    </span>
  );
}

const FAMILY: Record<string, PieceFamily> = { red: "ruleRed", green: "ruleGreen", gold: "ruleGold" };
const THEN_SPEC: SlotSpec = { key: "then", type: "pick", label: "وإذا انكسرت؟", options: BREAK_ACTIONS, closed: true };

/** What a new rule of a shape starts as: the words that have a default filled in, the rest empty («…»). */
const startSegs = (shape: RuleShape): { slot: string; value: string }[] => shape.slots.flatMap((s) => (s.default !== undefined ? [{ slot: s.key, value: s.default }] : []));

const like = (r: RuleView): RuleLike => ({ id: r.id, key: r.key, kind: r.kind, segs: r.segs, then: r.then, scope: r.scope, enabled: r.enabled });

/**
 * THE RULES AS SENTENCES (docs/lego/SPEC.md · L7, D92), on top of «القواعد»: each rule is a piece — red for «ممنوع» and «وقّف», green for «لازم», orange for approval, time and limits — with its words as chips,
 * «وإذا انكسرت» under it, the switch inside it, and its scope (all tasks or one), copy and delete (with «تراجع») behind a tap. A word changed is checked as a whole: a rule that contradicts one that is on is
 * refused and the one it contradicts is named. The numbers of the campaigns (the cards below) are not these: they stay as they were.
 */
export function SentenceRules({ initial, catalog, tasks, canEdit }: { initial: RuleView[]; catalog: PieceCatalog; tasks: { key: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const ctx = useMemo(() => pieceContext(catalog), [catalog]);
  const [rules, setRules] = useState(initial);
  const [target, setTarget] = useState<{ id: string | null; spec: SlotSpec; value: string | null } | null>(null);
  const [open, setOpen] = useState<RuleView | null>(null);
  const [adding, setAdding] = useState<{ shape: RuleShape | null; segs: { slot: string; value: string }[]; then: string | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [undo, setUndo] = useState<RuleView | null>(null);
  const [busy, setBusy] = useState(false);

  // THE RULES AT WORK — the run log, not a show: the rules that really caught something (asked every 5 s, only while the tab is on screen)
  const anyOn = rules.some((r) => r.enabled);
  const live = useQuery({ queryKey: ["rule-catches"], queryFn: fetchCatches, enabled: anyOn, staleTime: 4_000, refetchInterval: POLL_MS, refetchIntervalInBackground: false });
  const played = useRef(new Set<string>());
  const timers = useRef(new Set<number>());
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const [chips, setChips] = useState<Record<string, { id: string; message: string }>>({});
  const [caught, setCaught] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<string | null>(null);
  useEffect(() => {
    const d = live.data;
    if (!d) return;
    const fresh = freshCatches(d.catches, Date.parse(d.now), played.current);
    if (!fresh.length) return;
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        timers.current.delete(t);
        fn();
      }, ms);
      timers.current.add(t);
    };
    const without = <T,>(m: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(m).filter(([k]) => k !== key));
    for (const c of fresh) {
      played.current.add(c.id);
      const rule = rulesRef.current.find((r) => r.id === c.rule || (!!r.key && r.key === c.rule));
      if (!rule) continue;
      setChips((m) => ({ ...m, [rule.id]: { id: c.id, message: c.message } }));
      setCaught((m) => ({ ...m, [rule.id]: c.id }));
      later(() => setChips((m) => (m[rule.id]?.id === c.id ? without(m, rule.id) : m)), CHIP_MS);
      later(() => setCaught((m) => (m[rule.id] === c.id ? without(m, rule.id) : m)), CAUGHT_MS);
    }
    setTicked(fresh[fresh.length - 1]!.id);
  }, [live.data]);
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => window.clearTimeout(t));
  }, []);
  const newest = live.data?.catches[0] ?? null;
  const tickNew = !!newest && ticked === newest.id;

  const scopeName = (scope: string) => (scope === "all" ? "كل المهام" : (tasks.find((t) => t.key === scope)?.name ?? scope));

  const patch = async (id: string, body: object, then?: (r: RuleView) => void) => {
    const r = await callJson<{ rule?: RuleView; demo?: boolean; conflicts?: { reason: string }[] }>(`/api/rules/sentences/${id}`, { method: "PATCH", body });
    if (!r.ok) {
      setProblem(r.error ?? "صار خطأ");
      return false;
    }
    if (r.data?.demo) {
      toast("بالوضع التجريبي ما تغيّر شي", "info");
      return false;
    }
    setProblem(null);
    if (r.data?.rule) {
      const rule = r.data.rule;
      setRules((rs) => rs.map((x) => (x.id === id ? rule : x)));
      then?.(rule);
    }
    return true;
  };

  const setWord = (value: string) => {
    if (!target) return;
    if (adding && target.id === null) {
      if (target.spec.key === "then") setAdding({ ...adding, then: value });
      else setAdding({ ...adding, segs: [...adding.segs.filter((s) => s.slot !== target.spec.key), { slot: target.spec.key, value }] });
      buzz(8);
      return;
    }
    const rule = rules.find((r) => r.id === target.id);
    if (!rule) return;
    if (target.spec.key === "then") void patch(rule.id, { then: value });
    else void patch(rule.id, { segs: [...rule.segs.filter((s) => s.slot !== target.spec.key), { slot: target.spec.key, value }] });
    buzz(8);
  };

  const remove = async (rule: RuleView) => {
    setBusy(true);
    try {
      const r = await callJson<{ demo?: boolean }>(`/api/rules/sentences/${rule.id}`, { method: "DELETE" });
      if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
      setRules((rs) => rs.filter((x) => x.id !== rule.id));
      setUndo(rule);
      setOpen(null);
      window.setTimeout(() => setUndo((u) => (u?.id === rule.id ? null : u)), 9000);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (rule: RuleView) => {
    const r = await callJson<{ rule?: RuleView }>("/api/rules/sentences", { method: "POST", body: { kind: rule.kind, segs: rule.segs, then: rule.then, scope: rule.scope, enabled: rule.enabled } });
    if (!r.ok) return toast(r.error ?? "ما قدرت أرجّعها", "error");
    if (r.data?.rule) setRules((rs) => [...rs, r.data!.rule!]);
    setUndo(null);
  };

  const copy = async (rule: RuleView) => {
    const r = await callJson<{ rule?: RuleView }>(`/api/rules/sentences/${rule.id}`, { method: "POST" });
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    if (r.data?.rule) setRules((rs) => [...rs, r.data!.rule!]);
    toast("انعملت نسخة مطفية — غيّر كلمة وشغّلها", "success");
    setOpen(null);
  };

  const create = async () => {
    if (!adding?.shape) return;
    setBusy(true);
    try {
      const r = await callJson<{ rule?: RuleView; demo?: boolean }>("/api/rules/sentences", { method: "POST", body: { kind: adding.shape.key, segs: adding.segs, then: adding.then, scope: "all", enabled: true } });
      if (!r.ok) return setProblem(r.error ?? "صار خطأ");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
      if (r.data?.rule) setRules((rs) => [...rs, r.data!.rule!]);
      setAdding(null);
      setProblem(null);
      buzz();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const chipsFor = (kind: string, segs: { slot: string; value: string }[], thenValue: string | null, id: string | null) => {
    const { verb, main, tail } = ruleSegments(kind, segs, thenValue, ctx);
    const chip = (slot: SlotSpec, value: string | null, display: string) => (
      <WordChip key={slot.key} empty={!value} onClick={canEdit ? () => setTarget({ id, spec: slot, value }) : undefined} label={`${slot.label}: ${display}`}>
        {display}
      </WordChip>
    );
    return { verb, children: sentenceNodes(main, verb, chip), tail: sentenceNodes(tail, "", chip) };
  };

  const draftLike: RuleLike | null = adding?.shape ? { kind: adding.shape.key, segs: adding.segs, then: adding.then, scope: "all", enabled: true } : null;
  const draftProblem = draftLike ? validateRule(draftLike) : null;
  const draftConflict = draftLike && !draftProblem ? findConflicts(draftLike, rules.map(like), ctx)[0] : null;

  return (
    <section aria-label="قواعد بجمل" className="space-y-3" data-tour="sentences">
      {anyOn ? (
        <div role="status" aria-live="polite" className="relative flex items-center gap-2.5 overflow-hidden rounded-xl border border-border bg-surface-1 px-3.5 py-2.5 text-sm font-bold">
          <ShieldCheck className="size-5 shrink-0 text-ok" aria-hidden />
          <span key={tickNew ? newest.id : "idle"} className={cn("min-w-0 flex-1 truncate", tickNew && "rm-tick")}>
            {newest ? `${catchClock(newest.at)} · ${newest.message}` : "القواعد بتحرس كل تشغيل"}
          </span>
          {tickNew ? <span key={`ring-${newest.id}`} aria-hidden className="rm-ring pointer-events-none absolute inset-0 rounded-xl ring-2 ring-inset ring-ok" /> : null}
        </div>
      ) : null}
      {rules.length ? (
        <div className="space-y-5">
          {rules.map((r, i) => {
            const { verb, children, tail } = chipsFor(r.kind, r.segs, r.then, r.id);
            const icons = RULE_ICON[r.kind] ?? RULE_ICON.ban!;
            const chip = chips[r.id];
            return (
              <div key={r.id} className={cn("rm-rule relative rounded-2xl", caught[r.id] && "caught")} style={{ ["--rm-delay" as string]: `${((i * 1.4) % 5.5).toFixed(1)}s` }}>
                {chip ? (
                  <span key={chip.id} className="rm-grab absolute start-3 -top-4 z-20 flex max-w-[80%] items-center gap-1.5 rounded-full bg-fg px-3 py-0.5 text-sm font-bold text-surface shadow-key">
                    <Grab className="size-4 shrink-0 text-warn" aria-hidden />
                    <span className="truncate">{chip.message}</span>
                  </span>
                ) : null}
                {caught[r.id] ? <span key={caught[r.id]} aria-hidden className="rm-ring pointer-events-none absolute inset-0 z-10 rounded-2xl ring-[3px] ring-warn" /> : null}
                <Piece
                  family={FAMILY[toneOf(r.kind)] ?? "ruleGold"}
                  icon={r.enabled ? icons.on : icons.off}
                  verb={verb}
                  state={r.enabled ? "resting" : "off"}
                  tail={
                    <>
                      {tail}
                      {r.scope !== "all" ? <span className="ms-2 text-sm opacity-90">· على «{scopeName(r.scope)}» بس</span> : null}
                    </>
                  }
                  onTap={canEdit ? () => setOpen(r) : undefined}
                  aside={canEdit ? <Switch checked={r.enabled} label={r.enabled ? "طفّي القاعدة" : "شغّل القاعدة"} onCheckedChange={(on) => void patch(r.id, { enabled: on })} /> : undefined}
                  label={renderRule(r.kind, r.segs, ctx)}
                >
                  {children}
                </Piece>
                <span className="absolute -bottom-2.5 end-16 z-10 rounded-full bg-surface-1 px-2 text-sm font-extrabold text-fg ring-1 ring-border">
                  <Hits n={caughtToday(live.data?.today, r)} on={r.enabled} />
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-border bg-surface-1 p-4 text-base text-fg-muted">ما في قواعد بجمل لسا. اضغط «＋ قاعدة» واكتب أول واحدة: مثلاً «ممنوع الرسائل والمنشورات اللي فيها …».</p>
      )}

      {problem ? (
        <p role="alert" className="rounded-xl border border-danger p-3 text-base font-semibold text-danger">
          {problem}
        </p>
      ) : null}
      {undo ? (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-1 px-3 py-2 text-base">
          <span className="min-w-0 truncate">انحذفت: {renderRule(undo.kind, undo.segs, ctx)}</span>
          <Button variant="secondary" size="sm" onClick={() => void restore(undo)}>
            تراجع
          </Button>
        </div>
      ) : null}
      {canEdit ? (
        <Button variant="secondary" onClick={() => setAdding({ shape: null, segs: [], then: null })}>
          <Plus className="size-5" aria-hidden /> قاعدة
        </Button>
      ) : null}

      <SlotSheet target={target} def={FREE_PIECE} slots={{}} catalog={catalog} onClose={() => setTarget(null)} onSet={setWord} />

      {/* a rule: its scope, copy, delete */}
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent>
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle className="text-base leading-7">{renderRule(open.kind, open.segs, ctx)}</SheetTitle>
                <SheetDescription>{open.then ? `وإذا انكسرت: ${open.then}` : "ما إلها «وإذا انكسرت» — اضغط الكلمة اللي بالقاعدة وحدّدها."}</SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4">
                <label className="block space-y-1.5">
                  <span className="block text-sm font-bold text-fg-muted">على أي مهمة؟</span>
                  <Select
                    value={open.scope}
                    onChange={(e) => {
                      const scope = e.target.value;
                      void patch(open.id, { scope }, (rule) => setOpen(rule));
                    }}
                  >
                    <option value="all">كل المهام</option>
                    {tasks.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <Tap onClick={() => setTarget({ id: open.id, spec: THEN_SPEC, value: open.then })} className="flex min-h-12 w-full items-center justify-between rounded-xl border border-border bg-surface-1 px-3 text-start text-base font-semibold">
                  <span>وإذا انكسرت</span>
                  <span className="text-fg-muted">{open.then ?? "—"}</span>
                </Tap>
                <Button variant="secondary" block onClick={() => void copy(open)}>
                  <Copy className="size-5" aria-hidden /> انسخها
                </Button>
              </SheetBody>
              <SheetFooter className="justify-stretch">
                <Button variant="danger" block loading={busy} onClick={() => void remove(open)}>
                  <Trash2 className="size-5" aria-hidden /> احذفها
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* a new rule: a shape, then its words */}
      <Sheet open={adding !== null} onOpenChange={(o) => !o && (setAdding(null), setProblem(null))}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>قاعدة جديدة</SheetTitle>
            <SheetDescription>{adding?.shape ? "كمّل كلمات الجملة واحفظها." : "اختار شكل القاعدة."}</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {!adding?.shape ? (
              <ul className="m-0 grid list-none gap-2 p-0">
                {RULE_SHAPES.map((s) => {
                  const Icon = ICON[s.key] ?? Ban;
                  return (
                    <li key={s.key}>
                      <Tap onClick={() => setAdding({ shape: s, segs: startSegs(s), then: null })} className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-surface-1 px-3 py-2 text-start text-base font-semibold active:bg-surface-2">
                        <Icon className={s.tone === "red" ? "size-5 text-danger" : s.tone === "green" ? "size-5 text-ok" : "size-5 text-warn"} aria-hidden />
                        <span className="min-w-0 flex-1">{renderRule(s.key, startSegs(s), ctx)}</span>
                      </Tap>
                    </li>
                  );
                })}
              </ul>
            ) : (
              (() => {
                const { verb, children, tail } = chipsFor(adding.shape!.key, adding.segs, adding.then, null);
                return (
                  <>
                    <Piece family={FAMILY[adding.shape!.tone] ?? "ruleGold"} icon={ICON[adding.shape!.key] ?? Ban} verb={verb} tail={tail}>
                      {children}
                    </Piece>
                    {draftProblem ? <p className="text-sm text-fg-muted">{draftProblem}</p> : null}
                    {draftConflict ? <p role="alert" className="rounded-xl border border-danger p-3 text-base font-semibold text-danger">{draftConflict.reason}</p> : null}
                    {problem ? <p role="alert" className="text-base font-semibold text-danger">{problem}</p> : null}
                  </>
                );
              })()
            )}
          </SheetBody>
          {adding?.shape ? (
            <SheetFooter className="justify-stretch">
              <Button variant="secondary" onClick={() => setAdding({ shape: null, segs: [], then: null })}>
                رجوع
              </Button>
              <Button className="flex-1" loading={busy} disabled={!!draftProblem || !!draftConflict} onClick={() => void create()}>
                احفظ القاعدة
              </Button>
            </SheetFooter>
          ) : null}
        </SheetContent>
      </Sheet>
    </section>
  );
}
