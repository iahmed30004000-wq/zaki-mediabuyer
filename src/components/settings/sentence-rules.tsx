"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Clock, Copy, Gauge, OctagonX, Percent, Plus, Repeat, ShieldCheck, Trash2, UserX, CircleCheck, type LucideIcon } from "lucide-react";
import { SlotSheet, type SlotTarget } from "@/components/tasks/slot-sheet";
import { sentenceNodes } from "@/components/tasks/piece-words";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Piece, WordChip, type PieceFamily } from "@/components/ui/piece";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tap } from "@/components/ui/tap";
import { useToast } from "@/components/ui/toast";
import { BREAK_ACTIONS, FREE_PIECE, RULE_SHAPES, pieceContext, type RuleShape, type SlotSpec } from "@/core/pieces";
import { findConflicts, renderRule, ruleSegments, toneOf, validateRule, type RuleLike } from "@/core/sentence-rules";
import { callJson } from "@/lib/call";
import { buzz } from "@/lib/haptic";
import type { PieceCatalog } from "@/server/lego";
import type { RuleView } from "@/server/sentence-rules";

const ICON: Record<string, LucideIcon> = { ban: Ban, banact: UserX, once: Repeat, halt: OctagonX, must: CircleCheck, mix: Percent, time: Clock, appr: ShieldCheck, limit: Gauge };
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
      {rules.length ? (
        <div className="space-y-5">
          {rules.map((r) => {
            const { verb, children, tail } = chipsFor(r.kind, r.segs, r.then, r.id);
            const Icon = ICON[r.kind] ?? Ban;
            return (
              <Piece
                key={r.id}
                family={FAMILY[toneOf(r.kind)] ?? "ruleGold"}
                icon={Icon}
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
