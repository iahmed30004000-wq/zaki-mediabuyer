"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { docOfForm, type CountryRow, type FlowForm, type NumbersRow, type SeasonForm, type SlotRow } from "@/core/bank-flow-form";
import { DEFAULT_FLOW } from "@/core/bank-flow";
import { MAKERS, MAKER_AR } from "@/core/bank-intake";
import { safeFetch } from "@/lib/call";

const NO_NUMBERS: NumbersRow = { share: "", wronged: "", times: "" };

/** One save to the settings door: say what happened, refresh the numbers. */
async function post(key: string, value: unknown, toast: (m: string, k?: "success" | "error" | "info") => void, refresh: () => void): Promise<boolean> {
  const r = await safeFetch(`/api/settings/${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }) });
  const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
  if (!r.ok) {
    toast(d.error ?? "ما انحفظ", "error");
    return false;
  }
  toast(d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", d.demo ? "info" : "success");
  refresh();
  return !d.demo;
}

function Slots({ rows, onChange, disabled }: { rows: SlotRow[]; onChange: (r: SlotRow[]) => void; disabled: boolean }) {
  const set = (i: number, patch: Partial<SlotRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.length === 0 ? <p className="text-sm text-fg-muted">ما في خانات لسا: كل منتج وبلد بتكتب إلو عدد الخانات (مثلاً 100 أو 200).</p> : null}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[4.5rem_1fr_6rem_auto] items-end gap-2">
          <Field label="البلد"><Input dir="ltr" maxLength={2} placeholder="SY" value={r.country} disabled={disabled} onChange={(e) => set(i, { country: e.target.value })} /></Field>
          <Field label="المنتج"><Input dir="ltr" placeholder="رمز المنتج" value={r.product} disabled={disabled} onChange={(e) => set(i, { product: e.target.value })} /></Field>
          <Field label="الخانات"><Input dir="ltr" inputMode="numeric" value={r.n} disabled={disabled} onChange={(e) => set(i, { n: e.target.value })} /></Field>
          <IconButton aria-label="احذف السطر" disabled={disabled} onClick={() => onChange(rows.filter((_, k) => k !== i))}><Trash2 className="size-5" aria-hidden /></IconButton>
        </div>
      ))}
      <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onChange([...rows, { country: rows.at(-1)?.country ?? "", product: "", n: "" }])}><Plus className="size-4" aria-hidden /> سطر جديد</Button>
    </div>
  );
}

function Numbers({ row, onChange, disabled, layer }: { row: NumbersRow; onChange: (r: NumbersRow) => void; disabled: boolean; layer: boolean }) {
  const hint = "فاضي = متل الأساس · — = ما انكتب لهالبلد/الموسم";
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Field label="الدفعة الأولى للإعلانات (%)" hint={layer ? hint : `الديفولت ${(DEFAULT_FLOW.firstWaveShare ?? 0) * 100}: هالنسبة من البنك بتطلع أول`}>
        <Input dir="ltr" inputMode="decimal" value={row.share} disabled={disabled} onChange={(e) => onChange({ ...row, share: e.target.value })} />
      </Field>
      <Field label="خانات المظلوم" hint={layer ? hint : "كم فيديو مظلوم بينحفظ لفرصة تانية. فاضي = ما بيرجع ولا واحد"}>
        <Input dir="ltr" inputMode="numeric" value={row.wronged} disabled={disabled} onChange={(e) => onChange({ ...row, wronged: e.target.value })} />
      </Field>
      <Field label="كم مرة بينظلم الفيديو" hint={layer ? hint : `الديفولت ${DEFAULT_FLOW.maxWrongedTimes}: بعد هالعدد بيصير فاشل للأبد`}>
        <Input dir="ltr" inputMode="numeric" value={row.times} disabled={disabled} onChange={(e) => onChange({ ...row, times: e.target.value })} />
      </Field>
    </div>
  );
}

function CountryRows({ rows, onChange, disabled }: { rows: CountryRow[]; onChange: (r: CountryRow[]) => void; disabled: boolean }) {
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="space-y-2 rounded-card border border-border p-3">
          <div className="flex items-end gap-2">
            <Field label="البلد" className="w-24"><Input dir="ltr" maxLength={2} placeholder="SY" value={r.country} disabled={disabled} onChange={(e) => onChange(rows.map((x, k) => (k === i ? { ...x, country: e.target.value } : x)))} /></Field>
            <IconButton aria-label="احذف البلد" disabled={disabled} onClick={() => onChange(rows.filter((_, k) => k !== i))}><Trash2 className="size-5" aria-hidden /></IconButton>
          </div>
          <Numbers row={r} layer disabled={disabled} onChange={(n) => onChange(rows.map((x, k) => (k === i ? { ...x, ...n } : x)))} />
        </div>
      ))}
      <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onChange([...rows, { country: "", ...NO_NUMBERS }])}><Plus className="size-4" aria-hidden /> بلد جديد</Button>
    </div>
  );
}

/** The bank's numbers per country and season, on one screen. The owner's starting values are in the fields at first; every one is his to change, and nothing here is a fixed rule. */
export function BankFlowEditor({ initial, tags: savedTags, intakeSaved, canEdit }: { initial: FlowForm; tags: Record<string, string>; intakeSaved: Record<string, unknown> | null; canEdit: boolean }) {
  const { toast } = useToast();
  const [f, setF] = useState<FlowForm>(initial);
  const [tags, setTags] = useState<Record<string, string>>({ ...savedTags });
  const [intakeDoc, setIntakeDoc] = useState<Record<string, unknown> | null>(intakeSaved);
  const [busy, setBusy] = useState(false);
  const off = !canEdit || busy;
  const setSeason = (i: number, patch: Partial<SeasonForm>) => setF({ ...f, seasons: f.seasons.map((s, k) => (k === i ? { ...s, ...patch } : s)) });

  async function saveFlow() {
    const out = docOfForm(f);
    if (!out.ok) return toast(out.reason, "error");
    setBusy(true);
    try {
      await post("bank.flow", out.doc, toast, () => undefined);
    } finally {
      setBusy(false);
    }
  }
  async function saveTags() {
    setBusy(true);
    try {
      const next = { ...(intakeDoc ?? {}), tags };
      if (await post("bank.intake", next, toast, () => undefined)) setIntakeDoc(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted">أرقامك للبنك. الأساس لكل البلدان، وتحته بتغيّر لبلد معيّن أو لموسم. اللي بتتركه فاضي بالبلد أو الموسم بيمشي متل الأساس. ولا رقم من عندنا غير اللي كتبتو.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">الأساس</h3>
        <Numbers row={f.base} layer={false} disabled={off} onChange={(n) => setF({ ...f, base: { ...f.base, ...n } })} />
        <h4 className="text-base font-bold text-fg">خانات كل منتج بكل بلد</h4>
        <Slots rows={f.base.slots} disabled={off} onChange={(slots) => setF({ ...f, base: { ...f.base, slots } })} />
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">لبلد معيّن</h3>
        <CountryRows rows={f.countries} disabled={off} onChange={(countries) => setF({ ...f, countries })} />
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">المواسم</h3>
        {f.seasons.map((s, i) => (
          <div key={i} className="space-y-3 rounded-card border border-border p-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="اسم الموسم" className="min-w-40 flex-1"><Input value={s.name} disabled={off} onChange={(e) => setSeason(i, { name: e.target.value })} /></Field>
              <Field label="من (شهر-يوم)" className="w-32"><Input dir="ltr" placeholder="03-01" value={s.from} disabled={off} onChange={(e) => setSeason(i, { from: e.target.value })} /></Field>
              <Field label="إلى (شهر-يوم)" className="w-32"><Input dir="ltr" placeholder="04-05" value={s.to} disabled={off} onChange={(e) => setSeason(i, { to: e.target.value })} /></Field>
              <IconButton aria-label="احذف الموسم" disabled={off} onClick={() => setF({ ...f, seasons: f.seasons.filter((_, k) => k !== i) })}><Trash2 className="size-5" aria-hidden /></IconButton>
            </div>
            <Numbers row={s} layer disabled={off} onChange={(n) => setSeason(i, n)} />
            <h4 className="text-base font-bold text-fg">خانات بهالموسم (بتغيّر بس اللي بتكتبو)</h4>
            <Slots rows={s.slots} disabled={off} onChange={(slots) => setSeason(i, { slots })} />
            <h4 className="text-base font-bold text-fg">أرقام بلد معيّن بهالموسم</h4>
            <CountryRows rows={s.countries} disabled={off} onChange={(countries) => setSeason(i, { countries })} />
          </div>
        ))}
        <Button variant="secondary" size="sm" disabled={off} onClick={() => setF({ ...f, seasons: [...f.seasons, { name: "", from: "", to: "", ...NO_NUMBERS, slots: [], countries: [] }] })}><Plus className="size-4" aria-hidden /> موسم جديد</Button>
      </section>

      <Button loading={busy} disabled={!canEdit} onClick={() => void saveFlow()}>احفظ أرقام البنك</Button>

      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-base font-extrabold text-fg">علامة كل صانع بآخر اسم الفيديو</h3>
        <p className="text-sm text-fg-muted">اسم الملف: المنتج_رقم الفيديو_التاريخ_العلامة. حروف إنجليزي وأرقام، وما بتتكرر.</p>
        <div className="grid gap-3 md:grid-cols-3">
          {MAKERS.map((m) => (
            <Field key={m} label={MAKER_AR[m]}><Input dir="ltr" value={tags[m] ?? ""} disabled={off} onChange={(e) => setTags({ ...tags, [m]: e.target.value })} /></Field>
          ))}
        </div>
        <Button variant="secondary" loading={busy} disabled={!canEdit} onClick={() => void saveTags()}>احفظ العلامات</Button>
      </section>
    </div>
  );
}
