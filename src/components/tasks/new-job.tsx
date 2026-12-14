"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChoiceTile } from "@/components/ui/choice-tile";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { EVENTS, eventDef, type EventSpec } from "@/core/triggers";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { ammanKey } from "@/core/dates";
import {
  HOURLY_EVERY,
  NOTIFY_PRESETS,
  WEEKDAY_AR,
  defaultWhen,
  draftSentence,
  emptyDraft,
  isPersonTask,
  joinInstant,
  normalizeDraft,
  presetOf,
  whenWords,
  setElse,
  setStepText,
  splitInstant,
  suggestName,
  validateDraft,
  SITE_KEY,
  type JobDraft,
  type When,
  type WhenKind,
} from "@/core/job-draft";
import { MiniChain } from "@/components/ui/mini-chain";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { Tap } from "@/components/ui/tap";
import { pieceContext, pieceDef, starterCatalog, type FamilyKey } from "@/core/pieces";
import { SHAPE_TEMPLATES, shapeDraft, shortVerb } from "@/core/piece-templates";
import { JOB_TEMPLATES, templateDraft } from "@/core/job-templates";
import { TASK_TYPES, taskType, typeDraft, typeMinutesWords, typeResultWords } from "@/core/task-types";
import { RECIPE_DOMAIN, suggestRecipeName } from "@/core/recipes";
import { callJson } from "@/lib/call";
import type { PieceCatalog } from "@/server/lego";
import { LINE_GENERAL, LINE_GENERAL_WORDS } from "@/core/business-lines";
import { takeJobDraft } from "@/lib/job-draft-handoff";
import { RecipeFields, defaultRecipe, type RecipeProduct, type RecipeValue } from "./recipe-fields";
import { PieceBuilder } from "./piece-builder";
import { WriteIt } from "./write-it";

/** Somebody the job can be given to: an agent or a person from the team directory, or the site itself (`site`: its jobs are the four recipes). */
export interface DoerOption {
  key: string;
  name: string;
  kind: "agent" | "person";
  hint: string;
}

interface Saved {
  ok?: boolean;
  demo?: boolean;
  kind?: "job" | "task";
  href?: string;
  number?: number | null;
  asked?: boolean | null;
  field?: string;
}

const WHEN_TILES: { kind: WhenKind; title: string; hint: string }[] = [
  { kind: "now", title: "هلق", hint: "مرة وحدة فوراً" },
  { kind: "once", title: "مرة وحدة", hint: "بيوم وساعة" },
  { kind: "daily", title: "كل يوم", hint: "بنفس الساعة" },
  { kind: "hourly", title: "كل ساعة", hint: "بوقت الدوام" },
  { kind: "weekly", title: "كل أسبوع", hint: "بيوم محدد" },
  { kind: "window", title: "لفترة", hint: "وبتخلص لحالها" },
  { kind: "event", title: "لما يصير شي", hint: "ملف، رسالة، رقم، هدف…" },
];
const EVERY_AR: Record<number, string> = { 1: "كل ساعة", 2: "كل ساعتين", 3: "كل 3 ساعات", 4: "كل 4 ساعات", 6: "كل 6 ساعات" };
const DOMAINS = [
  { value: "ads", label: "إعلانات" },
  { value: "ops", label: "فريق وتشغيل" },
] as const;

const LINE_ASK = "اختار خط للمهمة، أو «عام» إذا بتخدمهم كلهم";

/** The panel a message about a field belongs to (the screen scrolls to it). */
const PANEL_OF = (field: string | undefined): string => (!field ? "q-save" : field.startsWith("assignee") ? "q-who" : field.startsWith("when") ? "q-when" : field.startsWith("steps") || field === "recipe" ? "q-steps" : field.startsWith("notify") ? "q-tell" : "q-name");

function Question({ n, title, id, tour, children }: { n: number | null; title: string; id: string; tour?: string; children: React.ReactNode }) {
  return (
    <section id={id} data-tour={tour} className="space-y-3 rounded-2xl border border-border bg-surface-1 p-4" style={{ scrollMarginTop: 80 }}>
      <div className="flex items-center gap-3">
        {n !== null ? (
          <span aria-hidden className="inline-grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface-2 font-display text-base font-extrabold tabular-nums">
            {n}
          </span>
        ) : null}
        <h2 className="font-display text-lg font-extrabold text-fg">{title}</h2>
      </div>
      {children}
    </section>
  );
}

/** A time box: the clock the way it is typed (24 hours), left to right inside a right-to-left page. */
function TimeField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: boolean }) {
  return (
    <Field label={label} className="min-w-36 flex-1">
      <Input type="time" dir="ltr" value={value} aria-invalid={error || undefined} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

const asEvery = (v: number): 1 | 2 | 3 | 4 | 6 => ((HOURLY_EVERY as readonly number[]).includes(v) ? (v as 1 | 2 | 3 | 4 | 6) : 2);

function EverySelect({ value, onPick }: { value: number; onPick: (v: 1 | 2 | 3 | 4 | 6) => void }) {
  return (
    <Field label="كل قديش" className="min-w-36 flex-1">
      <Select value={String(value)} onChange={(e) => onPick(asEvery(Number(e.target.value)))}>
        {HOURLY_EVERY.map((h) => (
          <option key={h} value={h}>
            {EVERY_AR[h]}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** «لما …»: what starts the job, and the one word it needs (a folder, a word, a task, a condition, a goal). */
export function EventFields({ value, onChange }: { value: EventSpec; onChange: (v: EventSpec) => void }) {
  const def = eventDef(value.on);
  return (
    <div className="space-y-3">
      <Field label="لما شو؟">
        <Select value={value.on} onChange={(e) => onChange({ on: e.target.value })}>
          {EVENTS.map((e) => (
            <option key={e.key} value={e.key}>
              {e.words}
            </option>
          ))}
        </Select>
      </Field>
      {def?.detail ? (
        <Field label={def.detail.label}>
          <Input value={value.detail ?? ""} maxLength={80} placeholder={def.detail.example} onChange={(e) => onChange({ ...value, detail: e.target.value })} />
        </Field>
      ) : null}
      {def ? <p className="text-sm text-fg-muted">المصدر: {def.from}.{def.needs ? " لازم يكون مربوط من «الإعدادات ← الربط»." : ""}</p> : null}
    </div>
  );
}

export function WhenFields({ when, onChange, today }: { when: When; onChange: (w: When) => void; today: string }) {
  switch (when.kind) {
    case "now":
      return <p className="text-base text-fg-muted">بتنطلب بنفس اللحظة اللي بتعتمدها فيها.</p>;
    case "once":
      return (
        <div className="flex flex-wrap gap-3">
          <Field label="اليوم" className="min-w-44 flex-1">
            <Input type="date" dir="ltr" min={today} value={when.date} onChange={(e) => onChange({ ...when, date: e.target.value })} />
          </Field>
          <TimeField label="الساعة" value={when.time} onChange={(time) => onChange({ ...when, time })} />
        </div>
      );
    case "daily":
      return (
        <div className="flex flex-wrap gap-3">
          <TimeField label="الساعة" value={when.time} onChange={(time) => onChange({ ...when, time })} />
        </div>
      );
    case "hourly":
      return (
        <div className="flex flex-wrap gap-3">
          <TimeField label="من الساعة" value={when.from} onChange={(from) => onChange({ ...when, from })} />
          <TimeField label="لحد الساعة" value={when.to} onChange={(to) => onChange({ ...when, to })} />
          <EverySelect value={when.everyHours} onPick={(everyHours) => onChange({ ...when, everyHours })} />
        </div>
      );
    case "weekly":
      return (
        <div className="space-y-3">
          <div role="group" aria-label="أيام الأسبوع" className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {WEEKDAY_AR.map((d, i) => {
              const on = when.days.includes(i);
              return <ChoiceTile key={d} title={d} className="min-h-12 items-center px-2 py-2 text-center" pressed={on} onClick={() => onChange({ ...when, days: on ? when.days.filter((x) => x !== i) : [...when.days, i].sort((a, b) => a - b) })} />;
            })}
          </div>
          <div className="flex flex-wrap gap-3">
            <TimeField label="الساعة" value={when.time} onChange={(time) => onChange({ ...when, time })} />
          </div>
        </div>
      );
    case "event":
      return <EventFields value={{ on: when.on, ...(when.detail ? { detail: when.detail } : {}) }} onChange={(v) => onChange({ kind: "event", on: v.on, ...(v.detail ? { detail: v.detail } : {}) })} />;
    case "window": {
      const until = splitInstant(when.until) ?? { date: today, time: "23:59" };
      const set = (date: string, time: string) => onChange({ ...when, until: joinInstant(date, time) ?? "" });
      return (
        <div className="flex flex-wrap gap-3">
          <EverySelect value={when.everyHours} onPick={(everyHours) => onChange({ ...when, everyHours })} />
          <Field label="لحد يوم" className="min-w-44 flex-1">
            <Input type="date" dir="ltr" min={today} value={until.date} onChange={(e) => set(e.target.value, until.time)} />
          </Field>
          <TimeField label="والساعة" value={until.time} onChange={(time) => set(until.date, time)} />
        </div>
      );
    }
  }
}

/**
 * «مهمة جديدة» (docs/rebuild-v6/02-screens.md §3.7): a switch between «ركّبها» (four questions on top of each other, each with big keys) and «من قالب» (six drafts half built) — both fill the
 * same draft. Under it a bar that stays: the draft in one sentence and «اعتمد المهمة». Nothing is saved before that press; the site checks the draft again and answers with a sentence the
 * screen puts next to the question it is about. The times are on the Amman clock. «اكتبها بجملة» (P4-2) is the third way: a sentence the assistant turns into a draft, shown as «هيك فهمتها — صح؟»;
 * it needs the assistant's key, and without one the tab says so (the other two ways do not). When the owner picks «الموقع لحاله», the third question is the four recipes and their fields, not blocks.
 */
export function NewJob({ people, products = [], assistant = { on: false, message: "" }, catalog = starterCatalog(), lines = [] }: { people: DoerOption[]; /** v7 · 9-C: the owner's lines on offer (null: they could not be read) */ lines?: { key: string; nameAr: string }[] | null; products?: RecipeProduct[]; assistant?: { on: boolean; message: string }; catalog?: PieceCatalog }) {
  const router = useRouter();
  const { toast } = useToast();
  const [mode, setMode] = useState<"build" | "write" | "tpl">("build");
  const [draft, setDraft] = useState<JobDraft>(() => emptyDraft());
  const [nameTouched, setNameTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [today] = useState(() => ammanKey(new Date()));
  const names: Record<string, string> = { ...Object.fromEntries(products.map((p) => [p.code, p.name])), ...Object.fromEntries(people.map((p) => [p.key, p.name])) };
  const persons = people.filter((p) => p.kind === "person");
  // the owner's own blocks, kept while he looks at the site's recipes (switching back brings them back)
  const stash = useRef<JobDraft["steps"]>([]);
  /** the task type the draft started from, for the note of what is left for the owner to fill in */
  const [typeKey, setTypeKey] = useState<string | null>(null);

  // a draft the assistant's card left in the panel: filled in once, for the owner to look at and approve
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("from")) return;
    const d = takeJobDraft();
    if (!d) return;
    setDraft(d);
    setNameTouched(true);
    toast("جهّزها المساعد — راجعها واعتمدها", "info");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const edit = (patch: Partial<JobDraft>) => {
    setError(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const pickDoer = (key: string) => {
    setError(null);
    if (key === SITE_KEY) {
      const recipe: RecipeValue = draft.recipe ?? defaultRecipe("stock_alert", persons);
      if (draft.steps.length) stash.current = draft.steps;
      setDraft((d) => ({ ...d, assigneeKey: key, steps: [], recipe, domain: RECIPE_DOMAIN[recipe.name], ...(nameTouched ? {} : { name: suggestRecipeName(recipe.name, recipe.params, names) }) }));
    } else {
      const steps = draft.steps.length ? draft.steps : stash.current;
      setDraft((d) => {
        const { recipe: _recipe, ...rest } = d;
        void _recipe;
        return { ...rest, assigneeKey: key, steps, ...(draft.recipe && !nameTouched ? { name: suggestName(steps) } : {}) };
      });
    }
  };
  const setRecipe = (v: RecipeValue) => {
    setError(null);
    setDraft((d) => ({ ...d, recipe: v, ...(d.recipe?.name !== v.name ? { domain: RECIPE_DOMAIN[v.name] } : {}), ...(nameTouched ? {} : { name: suggestRecipeName(v.name, v.params, names) }) }));
  };
  const setSteps = (steps: JobDraft["steps"]) => {
    setError(null);
    setDraft((d) => ({ ...d, steps, ...(nameTouched ? {} : { name: suggestName(steps) }) }));
  };
  /** one of the eight shapes: the pieces in their order, no name, nobody chosen to do it */
  const pickShape = (key: string) => {
    const t = shapeDraft(key, pieceContext(catalog));
    if (!t) return;
    setError(null);
    setTypeKey(null);
    setNameTouched(false);
    setDraft(t);
    setMode("build");
    window.scrollTo({ top: 0 });
  };
  /** a task type (T10): the steps with their sheet defaults — who starts, who hands over, the minutes; the rules stay empty and the owner fills what the note says */
  const pickType = (key: string) => {
    const t = typeDraft(key, new Date());
    if (!t) return;
    setError(null);
    setNameTouched(false);
    setTypeKey(key);
    setDraft({ ...t, assigneeKey: people.some((p) => p.key === t.assigneeKey) ? t.assigneeKey : "" });
    setMode("build");
    window.scrollTo({ top: 0 });
  };
  const pickTemplate = (key: string) => {
    const t = templateDraft(key, new Date());
    if (!t) return;
    setError(null);
    setTypeKey(null);
    setNameTouched(false);
    // a person the template does not know is not guessed: the owner picks one
    setDraft({ ...t, assigneeKey: people.some((p) => p.key === t.assigneeKey) ? t.assigneeKey : "" });
    setMode("build");
    window.scrollTo({ top: 0 });
  };

  const fail = (message: string, field?: string) => {
    setError({ message, field });
    document.getElementById(PANEL_OF(field))?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  /** «عدّلها بإيدي»: the assistant's draft opens in «ركّبها», filled in */
  const openForEdit = (d: JobDraft) => {
    setError(null);
    setTypeKey(null);
    setNameTouched(true);
    setDraft(d);
    setMode("build");
    window.scrollTo({ top: 0 });
  };

  /** `from` is the draft to save: the one on the screen, or the one the assistant made and the owner approved («اعتمدها») */
  const save = async (from: JobDraft = draft) => {
    const d = normalizeDraft(from);
    const check = validateDraft(d, new Date());
    if (!check.ok) {
      // a draft that came from the sentence and is not sound opens in «ركّبها», where the field it is about is
      if (from !== draft) {
        openForEdit(from);
        return toast(check.message, "error");
      }
      return fail(check.message, check.field);
    }
    // v7 · 9-C: a job made here carries a line (or «عام»); a person's one-time task carries none (the server says the same)
    const who = people.find((p) => p.key === d.assigneeKey);
    if (!d.lines?.length && !(who && isPersonTask(d, who.kind === "person" ? "person" : "agent"))) {
      if (from !== draft) {
        openForEdit(from);
        return toast(LINE_ASK, "error");
      }
      return fail(LINE_ASK, "lines");
    }
    setSaving(true);
    try {
      const r = await callJson<Saved>("/api/jobs", { method: "POST", body: { draft: d } });
      if (!r.ok) {
        if (from !== draft) {
          openForEdit(from);
          return toast(r.error ?? "صار خطأ", "error");
        }
        return fail(r.error ?? "صار خطأ", r.data?.field);
      }
      if (r.data?.demo) return toast("بالوضع التجريبي ما انحفظ شي", "info");
      const out = r.data;
      if (out?.kind === "task") toast("تمّت ✓ — انحفظت كمهمة على لوحة الفريق بموعدها", "success");
      else toast(`تمّت ✓ — انحفظت المهمة${out?.number ? ` رقم ${out.number}` : ""}${out?.asked === true ? " وانطلب تشغيلها هلق" : out?.asked === false ? " (ما انطلب تشغيلها — اضغط «شغّلها هلق» من صفحتها)" : ""}`, "success");
      router.push(out?.href ?? "/tasks/all");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-2">
      <div>
        <Segmented
          label="كيف بدك تعملها"
          value={mode}
          onChange={setMode}
          options={[
            { value: "write", label: "احكيها بكلامك" },
            { value: "tpl", label: "من قالب" },
            { value: "build", label: "ابدأ فاضي" },
          ]}
        />
      </div>

      {mode === "write" ? (
        <Question n={null} id="q-write" title="احكيها بكلامك">
          <WriteIt on={assistant.on} needsKey={assistant.message} catalog={catalog} names={names} saving={saving} onApprove={(d) => void save(d)} onEdit={openForEdit} />
        </Question>
      ) : mode === "tpl" ? (
        <Question n={null} id="q-templates" title="من قالب">
          <p className="text-base text-fg-muted">اختار واحد، وبيفتحلك الخطوات معبّاية وبتعدّل اللي بدك بلمسة.</p>
          <h3 className="pt-1 text-base font-bold text-fg">أشكال جاهزة</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SHAPE_TEMPLATES.map((t) => (
              <Tap key={t.key} onClick={() => pickShape(t.key)} className="flex min-h-12 flex-col items-start gap-2 rounded-2xl border border-border bg-surface-1 p-3 text-start shadow-key-line active:translate-y-0.5">
                <span className="text-base font-bold text-fg">{t.title}</span>
                <MiniChain
                  pieces={t.pieces.map((k) => {
                    const d = pieceDef(k)!;
                    return { family: d.family as FamilyKey, icon: PIECE_ICONS[d.icon]!, label: shortVerb(k) };
                  })}
                />
                <span className="text-sm text-fg-muted">{t.hint}</span>
              </Tap>
            ))}
          </div>
          <h3 className="pt-3 text-base font-bold text-fg">أنواع المهام</h3>
          <p className="text-base text-fg-muted">الهيكل بس: الموعد والخطوات ومين بيبلّش ومين بيسلّم. القواعد وأسماء الأماكن بتعبّيها إنت.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {TASK_TYPES.map((t) => (
              <ChoiceTile key={t.key} title={t.title} hint={`${t.hint} · نحو ${typeMinutesWords(t)}`} onClick={() => pickType(t.key)} />
            ))}
          </div>
          <h3 className="pt-3 text-base font-bold text-fg">قوالب جاهزة من شغلك</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {JOB_TEMPLATES.map((t) => (
              <ChoiceTile key={t.key} title={t.title} hint={t.hint} onClick={() => pickTemplate(t.key)} />
            ))}
          </div>
        </Question>
      ) : (
        <>
          {typeKey && taskType(typeKey) ? (
            <Card className="space-y-1 p-3">
              <p className="text-base font-bold text-fg">نوع «{taskType(typeKey)!.title}»: الهيكل جاهز</p>
              <p className="text-base text-fg-muted">النتيجة بتنكتب بـ{typeResultWords(taskType(typeKey)!)} (بتسمّيه من ورقة المهمة). لازم تعبّي: {taskType(typeKey)!.needs.join(" · ")}.</p>
            </Card>
          ) : null}
          <Question n={1} id="q-who" tour="who" title="مين بدّه يعملها؟">
            {people.length ? (
              <div role="group" aria-label="مين بدّه يعملها" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {people.map((p) => (
                  <ChoiceTile key={p.key} title={p.name} hint={p.hint} pressed={draft.assigneeKey === p.key} onClick={() => pickDoer(p.key)} />
                ))}
              </div>
            ) : (
              <p className="text-base text-fg-muted">ما في حدا بدليل الفريق لسا. ضيف وكيل أو شخص من الإعدادات ← الفريق.</p>
            )}
          </Question>

          <Question n={2} id="q-when" tour="when" title="إيمتى؟">
            <div role="group" aria-label="إيمتى" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {WHEN_TILES.map((t) => (
                <ChoiceTile key={t.kind} title={t.title} hint={t.hint} pressed={draft.when.kind === t.kind} onClick={() => edit({ when: draft.when.kind === t.kind ? draft.when : defaultWhen(t.kind, new Date(), draft.when) })} />
              ))}
            </div>
            <WhenFields when={draft.when} onChange={(when) => edit({ when })} today={today} />
            <p className="text-sm text-fg-muted">الأوقات كلها بتوقيت عمّان.</p>
          </Question>

          {draft.assigneeKey === SITE_KEY && draft.recipe ? (
            <Question n={3} id="q-steps" tour="steps" title="شو تعمل؟ وصفة جاهزة">
              <RecipeFields value={draft.recipe} onChange={setRecipe} products={products} people={persons.map((p) => ({ key: p.key, name: p.name }))} />
            </Question>
          ) : (
            <Question n={3} id="q-steps" tour="steps" title="شو تعمل؟ خطوة خطوة">
              <PieceBuilder
                steps={draft.steps}
                onChange={setSteps}
                catalog={catalog}
                trigger={{ label: whenWords(draft.when), onTap: () => document.getElementById("q-when")?.scrollIntoView({ block: "start", behavior: "smooth" }) }}
                jobDoerName={names[draft.assigneeKey]}
                dockClass="bottom-44 md:bottom-28"
              />
            </Question>
          )}

          <Question n={4} id="q-tell" tour="tell" title="إيمتى أخبّرك؟">
            <div role="group" aria-label="إيمتى أخبّرك" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {NOTIFY_PRESETS.map((p) => (
                <ChoiceTile key={p.key} title={p.label} pressed={presetOf(draft.notifyOn) === p.key} onClick={() => edit({ notifyOn: [...p.on] })} />
              ))}
            </div>
          </Question>

          <Question n={null} id="q-name" title="شو نسمّيها؟">
            <Field label="اسم المهمة" hint="بينقترح من أول خطوة (أو من الوصفة)، وبتعدّله براحتك">
              <Input
                value={draft.name}
                maxLength={140}
                onChange={(e) => {
                  setNameTouched(true);
                  edit({ name: e.target.value });
                }}
              />
            </Field>
            <div className="space-y-1.5">
              <span className="block text-base font-semibold text-fg">نوعها</span>
              <Segmented label="نوع المهمة" value={draft.domain} onChange={(domain) => edit({ domain })} options={DOMAINS} />
            </div>
            {/* v7 · 9-C: the line of the task — one, several, or «عام»; a person's one-time task has none */}
            {isPersonTask(draft, people.find((p) => p.key === draft.assigneeKey)?.kind === "person" ? "person" : "agent") ? null : (
              <div className="space-y-1.5" data-tour="new-line">
                <span className="block text-base font-semibold text-fg">الخط</span>
                {lines === null ? (
                  <p className="text-base text-fg-muted">ما قدرت أقرا خطوطك هلق. حدّث الصفحة.</p>
                ) : (
                  <div role="group" aria-label="الخط" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[...lines, { key: LINE_GENERAL, nameAr: LINE_GENERAL_WORDS }].map((l) => {
                      const on = !!draft.lines?.includes(l.key);
                      const general = !!draft.lines?.includes(LINE_GENERAL);
                      return (
                        <ChoiceTile
                          key={l.key}
                          title={l.nameAr}
                          pressed={on}
                          disabled={general && l.key !== LINE_GENERAL}
                          onClick={() => edit({ lines: on ? (draft.lines ?? []).filter((x) => x !== l.key) : l.key === LINE_GENERAL ? [LINE_GENERAL] : [...(draft.lines ?? []).filter((x) => x !== LINE_GENERAL), l.key] })}
                        />
                      );
                    })}
                  </div>
                )}
                {lines?.length === 0 ? <p className="text-base text-fg-muted">ما في خطوط لسا: ضيفها من الإعدادات ← متقدّم ← خطوط العمل، أو اختار «عام».</p> : <p className="text-base text-fg-muted">الخط عنوان وفلتر بس: ما بيغيّر شي بشغل المهمة.</p>}
              </div>
            )}
          </Question>
        </>
      )}

      {mode === "build" ? (
        <div id="q-save" data-tour="save" className="sticky bottom-20 z-10 space-y-2 rounded-2xl border border-border bg-surface-1/95 p-3 backdrop-blur md:bottom-4">
          {error ? (
            <p role="alert" className="text-base font-semibold text-danger">
              {error.message}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-base text-fg" aria-live="polite">
              {draftSentence(draft, names)}
            </p>
            <Button size="lg" loading={saving} onClick={() => void save()}>
              اعتمد المهمة
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
