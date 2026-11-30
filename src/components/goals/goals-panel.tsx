"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Target, Trash2 } from "lucide-react";
import { SlotSheet, type SlotTarget } from "@/components/tasks/slot-sheet";
import { sentenceNodes } from "@/components/tasks/piece-words";
import { Button } from "@/components/ui/button";
import { DecisionCard } from "@/components/ui/decision-card";
import { GoalBar, goalNumber } from "@/components/ui/goal-bar";
import { Input } from "@/components/ui/input";
import { Piece, WordChip } from "@/components/ui/piece";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tap } from "@/components/ui/tap";
import { useToast } from "@/components/ui/toast";
import { GOAL_SOURCE_AR, IF_BEHIND_AR, PERIOD_AR, PERIOD_THIS, goalSource, goalWhy, paceLine, validateGoal } from "@/core/goals";
import { FREE_PIECE, renderSentence, type SlotSpec } from "@/core/pieces";
import { SET_KEYS } from "@/core/numbers";
import type { InboxItem } from "@/core/inbox";
import { callJson } from "@/lib/call";
import { buzz } from "@/lib/haptic";
import { metricLabel } from "@/lib/glossary";
import { cn } from "@/lib/utils";
import type { PieceCatalog } from "@/server/lego";
import type { Proposal } from "@/server/goal-plan";
import type { GoalView } from "@/server/goals";

const PERIODS = Object.entries(PERIOD_AR) as [string, string][];
const IFS = Object.entries(IF_BEHIND_AR) as [string, string][];
const label = (m: [string, string][], key: string) => m.find(([k]) => k === key)?.[1] ?? "";
const keyOf = (m: [string, string][], text: string) => m.find(([, v]) => v === text)?.[0] ?? "";

/** The tiny «ليش؟» of a goal's number: where it comes from, what it adds up, how the pace is judged. */
function GoalWhy({ g }: { g: GoalView }) {
  const [open, setOpen] = useState(false);
  const src = goalSource(g.counts);
  const w = goalWhy(g.counts, g.period);
  return (
    <span className="relative inline-flex">
      <Tap aria-expanded={open} onClick={() => setOpen((o) => !o)} className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm font-semibold text-fg-muted underline decoration-dotted underline-offset-4">
        <span className="rounded-md border border-border bg-surface-2 px-1.5">{GOAL_SOURCE_AR[src]}</span>
        ليش؟
      </Tap>
      {open ? (
        <span role="dialog" className="absolute end-0 top-full z-40 mt-1 w-64 rounded-xl border border-border bg-surface-1 p-3 text-start shadow-card">
          <span className="block text-sm font-semibold text-fg">{g.name}</span>
          <span className="mt-1 block rounded-md bg-surface-2 px-2 py-1 text-sm text-fg-muted">{w.formula}</span>
          <span className="mt-2 block text-sm text-fg">{w.meaning}</span>
        </span>
      ) : null}
    </span>
  );
}

/** The plan the site or the assistant proposed, as the one decision card of the site. */
function planItem(g: GoalView, p: Proposal): InboxItem {
  return {
    id: `goal:${g.key}`,
    kind: "advice",
    domain: "ads",
    title: p.why || g.plan?.why || `خطة لهدف «${g.name}»`,
    why: `${p.note ? `${p.note} ` : ""}إذا وافقت بنعمل مهمة بتتابع الهدف كل 6 ساعات لحد ما تخلص المدّة. ما بتشتغل قبل ما توافق، وأي قطعة بتغيّر أو بتبعت بتسبقها موافقتك.`,
    effect: null,
    preview: p.lines,
    from: { label: p.source === "assistant" ? "المساعد" : "الموقع" },
    at: new Date(0).toISOString(),
    urgency: "yellow",
    expiresAt: null,
    actions: [
      { key: "approve", label: "اعملها مهمة", variant: "primary", capability: "owner_only" },
      { key: "reject", label: "مش هلق", variant: "ghost", capability: "owner_only" },
    ],
  };
}

interface Draft {
  key: string | null;
  period: string;
  target: string;
  counts: string;
  name: string;
  nameTouched: boolean;
  unit: string;
  ifBehind: string;
  ifBehindTask: string;
  enabled: boolean;
}
const blank = (): Draft => ({ key: null, period: "week", target: "", counts: "", name: "", nameTouched: false, unit: "", ifBehind: "plan", ifBehindTask: "", enabled: true });

/** The goal bars, and for the owner the sentence that makes or changes one. */
export function GoalsPanel({ goals, counters, tasks, catalog, canEdit, where }: { goals: GoalView[]; counters: string[]; tasks: { key: string; name: string }[]; catalog: PieceCatalog | null; canEdit: boolean; where: "home" | "numbers" }) {
  const router = useRouter();
  const { toast } = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [target, setTarget] = useState<SlotTarget | null>(null);
  const [typing, setTyping] = useState(false);
  const [plan, setPlan] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [asking, setAsking] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const countOptions = useMemo(() => [...SET_KEYS.map((k) => [k, metricLabel(k)] as [string, string]), ...counters.map((k) => [k, `عدّاد: ${k}`] as [string, string])], [counters]);
  const taskOptions = useMemo(() => tasks.map((t) => [t.key, t.name] as [string, string]), [tasks]);

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const pick = (spec: SlotSpec, value: string | null): SlotTarget => ({ spec, value });
  const specs = {
    period: { key: "period", type: "pick", label: "كل قديش؟", options: PERIODS.map(([, v]) => v), closed: true } as SlotSpec,
    counts: { key: "counts", type: "pick", label: "شو بدنا نعدّ؟", options: countOptions.map(([, v]) => v), closed: true } as SlotSpec,
    ifBehind: { key: "ifBehind", type: "pick", label: "وإذا تأخرنا؟", options: IFS.map(([, v]) => v), closed: true } as SlotSpec,
    task: { key: "task", type: "pick", label: "أي مهمة؟", options: taskOptions.map(([, v]) => v), closed: true } as SlotSpec,
  };

  const onSet = (value: string) => {
    if (!target || !draft) return;
    const s = target.spec.key;
    if (s === "period") set({ period: keyOf(PERIODS, value) || draft.period });
    else if (s === "ifBehind") set({ ifBehind: keyOf(IFS, value) || draft.ifBehind });
    else if (s === "task") set({ ifBehindTask: keyOf(taskOptions, value) });
    else if (s === "counts") {
      const k = keyOf(countOptions, value);
      set({ counts: k, ...(draft.nameTouched ? {} : { name: value.replace(/^عدّاد: /, "") }) });
    }
  };

  const edit = (g: GoalView) => setDraft({ key: g.key, period: g.period, target: String(g.target), counts: g.counts, name: g.name, nameTouched: true, unit: g.unit ?? "", ifBehind: g.ifBehind, ifBehindTask: g.ifBehindTask ?? "", enabled: g.enabled });

  const targetNum = Number(draft?.target.replace(",", ".") ?? "");
  const bad = draft ? validateGoal({ name: draft.name, counts: draft.counts, target: targetNum, period: draft.period, ifBehind: draft.ifBehind, ifBehindTask: draft.ifBehindTask || null }) : null;

  const save = async () => {
    if (!draft || bad) return;
    setBusy(true);
    try {
      const body = { name: draft.name.trim(), counts: draft.counts, unit: draft.unit.trim() || null, target: targetNum, period: draft.period, ifBehind: draft.ifBehind, ifBehindTask: draft.ifBehind === "task" ? draft.ifBehindTask : null, enabled: draft.enabled };
      const r = await callJson<{ demo?: boolean }>(draft.key ? `/api/goals/${draft.key}` : "/api/goals", { method: draft.key ? "PATCH" : "POST", body });
      if (!r.ok) return setProblem(r.error ?? "صار خطأ");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
      setDraft(null);
      setProblem(null);
      buzz();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft?.key) return;
    setBusy(true);
    try {
      const r = await callJson(`/api/goals/${draft.key}`, { method: "DELETE" });
      if (!r.ok) return setProblem(r.error ?? "صار خطأ");
      setDraft(null);
      toast("انحذف الهدف", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  // «كيف نوصل؟»: the plan is asked for (the assistant's when it is connected, else the ready one) and shown as a card; nothing is made before «اعملها مهمة»
  const ask = async (key: string) => {
    if (plan === key) return setPlan(null);
    setPlan(key);
    setProposal(null);
    setAsking(true);
    try {
      const r = await callJson<{ proposal?: Proposal; demo?: boolean }>(`/api/goals/${key}/propose`, { method: "POST" });
      if (!r.ok || !r.data?.proposal) {
        setPlan(null);
        return toast(r.error ?? (r.data?.demo ? "بالوضع التجريبي ما في خطة" : "ما قدرنا نجهّز الخطة"), r.data?.demo ? "info" : "error");
      }
      setProposal(r.data.proposal);
    } finally {
      setAsking(false);
    }
  };

  const accept = async (key: string) => {
    setBusy(true);
    try {
      const r = await callJson<{ href?: string; demo?: boolean }>(`/api/goals/${key}/plan`, { method: "POST", body: { draft: proposal?.draft } });
      if (!r.ok) return toast(r.error ?? "ما انعملت المهمة", "error");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
      buzz();
      toast("انعملت المهمة", "success");
      setPlan(null);
      if (r.data?.href) router.push(r.data.href);
    } finally {
      setBusy(false);
    }
  };

  const chip = (slot: SlotSpec, value: string | null, display: string) => (
    <WordChip key={slot.key} empty={!value} onClick={() => (slot.key === "target" ? setTyping(true) : setTarget(pick(slot, display)))} label={`${slot.label}: ${display}`}>
      {display}
    </WordChip>
  );
  const sentence = (d: Draft) => {
    const targetSpec: SlotSpec = { key: "target", type: "num", label: "كم الهدف؟" };
    const line = [
      { t: "text" as const, text: `هدف (` },
      { t: "slot" as const, slot: specs.period, value: d.period, display: label(PERIODS, d.period) || "…" },
      { t: "text" as const, text: `): نوصل ` },
      { t: "slot" as const, slot: targetSpec, value: d.target || null, display: d.target ? goalNumber(Number(d.target.replace(",", "."))) : "…" },
      { t: "slot" as const, slot: specs.counts, value: d.counts || null, display: d.counts ? (label(countOptions, d.counts) || d.counts).replace(/^عدّاد: /, "") : "…" },
    ];
    const tail = [
      { t: "text" as const, text: "وإذا تأخرنا " },
      { t: "slot" as const, slot: specs.ifBehind, value: d.ifBehind, display: label(IFS, d.ifBehind) || "…" },
      ...(d.ifBehind === "task" ? [{ t: "slot" as const, slot: specs.task, value: d.ifBehindTask || null, display: label(taskOptions, d.ifBehindTask) || "…" }] : []),
    ];
    return { main: sentenceNodes(line as never, "هدف", chip), tail: sentenceNodes(tail as never, "", chip) };
  };

  return (
    <section className="space-y-3" aria-label="أهدافنا" data-tour="goals" id="goals">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold">{where === "home" ? "أهدافنا" : "الأهداف"}</h2>
        {canEdit ? (
          <Button variant="secondary" size="sm" onClick={() => setDraft(blank())}>
            <Plus className="size-5" aria-hidden /> هدف
          </Button>
        ) : null}
      </div>
      {goals.length ? (
        <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
          {goals.map((g) => {
            const r = g.reading;
            const state = r.state === "ahead" || r.state === "reached" ? "ahead" : r.state === "pace" ? "onpace" : r.state === "behind" ? "behind" : null;
            const item = canEdit && plan === g.key && proposal ? planItem(g, proposal) : null;
            return (
              <li key={g.key} className={cn("space-y-2", !g.enabled && "opacity-60")}>
                <GoalBar
                  name={g.enabled ? g.name : `${g.name} (موقوف)`}
                  reached={r.reached}
                  target={g.target}
                  expected={r.expected}
                  unit={g.unit}
                  state={state}
                  pace={paceLine(r, g.unit, g.counts) || (r.reached !== null ? `الحالي ${goalNumber(r.reached, g.unit)}` : null)}
                  period={PERIOD_THIS[g.period as keyof typeof PERIOD_THIS]}
                  source={<GoalWhy g={g} />}
                />
                {canEdit || g.plan ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && g.plan && !dismissed.includes(g.key) ? (
                      <Button size="sm" loading={asking && plan === g.key} onClick={() => void ask(g.key)} aria-expanded={plan === g.key}>
                        <Target className="size-5" aria-hidden /> كيف نوصل؟
                      </Button>
                    ) : null}
                    {canEdit ? (
                      <Button variant="ghost" size="sm" onClick={() => edit(g)}>
                        <Pencil className="size-5" aria-hidden /> تعديل
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {item ? (
                  <DecisionCard
                    item={item}
                    busy={busy}
                    detailLink={false}
                    onAction={(k) => {
                      if (k === "approve") void accept(g.key);
                      else {
                        setDismissed((d) => [...d, g.key]);
                        setPlan(null);
                      }
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-border bg-surface-1 p-4 text-base text-fg-muted">ما في أهداف لسا. اضغط «＋ هدف» واكتب أول واحد، مثلاً: نوصل 700 طلب هالأسبوع.</p>
      )}

      {canEdit && catalog ? <SlotSheet target={target} def={FREE_PIECE} slots={{}} catalog={catalog} onClose={() => setTarget(null)} onSet={onSet} /> : null}

      <Sheet open={draft !== null} onOpenChange={(o) => !o && (setDraft(null), setProblem(null))}>
        <SheetContent>
          {draft ? (
            <>
              <SheetHeader>
                <SheetTitle>{draft.key ? "عدّل الهدف" : "هدف جديد"}</SheetTitle>
                <SheetDescription>اضغط الكلمات اللي بالجملة وغيّرها.</SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4">
                {(() => {
                  const s = sentence(draft);
                  return (
                    <Piece family="flow" icon={Target} verb="هدف" tail={s.tail}>
                      {s.main}
                    </Piece>
                  );
                })()}
                <label className="block space-y-1.5">
                  <span className="block text-sm font-bold text-fg-muted">اسم الهدف</span>
                  <Input value={draft.name} maxLength={80} onChange={(e) => set({ name: e.target.value, nameTouched: true })} />
                </label>
                {draft.counts && !(SET_KEYS as readonly string[]).includes(draft.counts) ? (
                  <label className="block space-y-1.5">
                    <span className="block text-sm font-bold text-fg-muted">وحدة العدّ (مثلاً: لايك)</span>
                    <Input value={draft.unit} maxLength={20} onChange={(e) => set({ unit: e.target.value })} />
                  </label>
                ) : null}
                {draft.key ? (
                  <div className="flex items-center justify-between gap-3 text-base font-semibold">
                    <span>الهدف شغّال</span>
                    <Switch checked={draft.enabled} label={draft.enabled ? "وقّف الهدف" : "شغّل الهدف"} onCheckedChange={(on) => set({ enabled: on })} />
                  </div>
                ) : null}
                {bad && (draft.name || draft.counts || draft.target) ? <p className="text-sm text-fg-muted">{bad}</p> : null}
                {problem ? (
                  <p role="alert" className="rounded-xl border border-danger p-3 text-base font-semibold text-danger">
                    {problem}
                  </p>
                ) : null}
              </SheetBody>
              <SheetFooter className="justify-stretch">
                {draft.key ? (
                  <Button variant="danger" loading={busy} onClick={() => void remove()}>
                    <Trash2 className="size-5" aria-hidden /> احذف
                  </Button>
                ) : null}
                <Button className="flex-1" loading={busy} disabled={!!bad} onClick={() => void save()}>
                  احفظ الهدف
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Sheet open={typing} onOpenChange={setTyping}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>كم الهدف؟</SheetTitle>
            <SheetDescription>رقم موجب. بتقدر تكتب كسر مثل 4.5.</SheetDescription>
          </SheetHeader>
          <SheetBody>
            <Input inputMode="decimal" autoFocus value={draft?.target ?? ""} onChange={(e) => set({ target: e.target.value.replace(/[^0-9.,]/g, "").slice(0, 14) })} aria-label="الهدف" className="text-center font-display text-xl font-extrabold" />
          </SheetBody>
          <SheetFooter className="justify-stretch">
            <Button block disabled={!(Number((draft?.target ?? "").replace(",", ".")) > 0)} onClick={() => setTyping(false)}>
              تم
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </section>
  );
}
