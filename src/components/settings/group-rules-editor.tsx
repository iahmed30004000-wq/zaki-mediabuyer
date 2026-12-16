"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { docOfGroupForm, NO_GROUP_ROW, type GroupCountryRow, type GroupForm, type GroupRow, type GroupSeasonForm } from "@/core/group-rules-form";
import { DEFAULT_GROUP } from "@/core/group-rules";
import { safeFetch } from "@/lib/call";

/** the same bounds the door keeps (a country has at most 50 rows per layer, a year at most 24 seasons) */
const MAX_COUNTRY_ROWS = 50;
const MAX_SEASON_ROWS = 24;

function Numbers({ row, onChange, disabled, layer }: { row: GroupRow; onChange: (r: GroupRow) => void; disabled: boolean; layer: boolean }) {
  const hint = "فاضي = متل الأساس · — = ما انكتب هون (هالحركة مطفية)";
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Field label="القواعد" hint={layer ? "فاضي = متل الأساس" : "مطفية لحد ما تشغّلها"}>
        <Select value={row.enabled} disabled={disabled} onChange={(e) => onChange({ ...row, enabled: e.target.value as GroupRow["enabled"] })}>
          {layer ? <option value="">متل الأساس</option> : null}
          <option value="on">شغّالة</option>
          <option value="off">مطفية</option>
        </Select>
      </Field>
      <Field label="كل كم يوم بنحكم" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.windowDays}: على تكلفة الطلب الحقيقي`}>
        <Input dir="ltr" inputMode="numeric" value={row.days} disabled={disabled} onChange={(e) => onChange({ ...row, days: e.target.value })} />
      </Field>
      <Field label="تحت هالتكلفة: زيادة" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.raiseBelow}$`}>
        <Input dir="ltr" inputMode="decimal" value={row.below} disabled={disabled} onChange={(e) => onChange({ ...row, below: e.target.value })} />
      </Field>
      <Field label="نسبة الزيادة (%)" hint={layer ? hint : `الديفولت ${Math.round((DEFAULT_GROUP.raiseBy ?? 0) * 1e6) / 1e4}`}>
        <Input dir="ltr" inputMode="decimal" value={row.raise} disabled={disabled} onChange={(e) => onChange({ ...row, raise: e.target.value })} />
      </Field>
      <Field label="فوق هالتكلفة: وقف ومجموعة جديدة" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.stopAbove}$: بين الحدّين ما بيتغيّر شي`}>
        <Input dir="ltr" inputMode="decimal" value={row.stop} disabled={disabled} onChange={(e) => onChange({ ...row, stop: e.target.value })} />
      </Field>
      <Field label="مجموعة كبّرناها وفوق هالتكلفة: ترجع" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.revertAbove}$: لميزانيتها قبل الزيادة`}>
        <Input dir="ltr" inputMode="decimal" value={row.revert} disabled={disabled} onChange={(e) => onChange({ ...row, revert: e.target.value })} />
      </Field>
    </div>
  );
}

function CountryRows({ rows, onChange, disabled }: { rows: GroupCountryRow[]; onChange: (r: GroupCountryRow[]) => void; disabled: boolean }) {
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
      <Button variant="secondary" size="sm" disabled={disabled || rows.length >= MAX_COUNTRY_ROWS} onClick={() => onChange([...rows, { country: "", ...NO_GROUP_ROW }])}><Plus className="size-4" aria-hidden /> بلد جديد</Button>
    </div>
  );
}

/** The group rules per country and season on one screen. They are OFF until a country is switched on; every number is the owner's, and the starting ones are only what the fields show first. */
export function GroupRulesEditor({ initial, canEdit }: { initial: GroupForm; canEdit: boolean }) {
  const { toast } = useToast();
  const [f, setF] = useState<GroupForm>(initial);
  const [busy, setBusy] = useState(false);
  const off = !canEdit || busy;
  const setSeason = (i: number, patch: Partial<GroupSeasonForm>) => setF({ ...f, seasons: f.seasons.map((s, k) => (k === i ? { ...s, ...patch } : s)) });

  async function save() {
    const out = docOfGroupForm(f);
    if (!out.ok) return toast(out.reason, "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/group.rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value: out.doc }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
      if (!r.ok) return toast(d.error ?? "ما انحفظ", "error");
      toast(d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", d.demo ? "info" : "success");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm font-bold text-warn">التنفيذ لسا ما اشتغل: هاد حفظ أرقام بس، حتى لو شغّلت بلد.</p>
      <p className="text-sm text-fg-muted">كل كم يوم بنحكم على كل مجموعة إعلانية من تكلفة الطلب الحقيقي: تحت حدّ بنزيد ميزانيتها بنسبة، بين الحدّين بتضل متل ما هي، فوق الحد التاني بتوقف وبتنعمل مجموعة جديدة مكانها (نفس المنتج والصفحة والميزانية، وبتنعمل موقوفة). مجموعة كبّرناها وصارت فوق حدّ الرجوع بترجع لميزانيتها قبل الزيادة وبعد المدة بتنحكم من جديد. هالقواعد مطفية لحد ما تشغّل بلد، وأي تنفيذ بيجي كاقتراح بموافقتك.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">الأساس</h3>
        <Numbers row={f.base} layer={false} disabled={off} onChange={(n) => setF({ ...f, base: { ...f.base, ...n } })} />
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">لبلد معيّن (هون بتشغّل سوريا)</h3>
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
            <h4 className="text-base font-bold text-fg">أرقام بلد معيّن بهالموسم</h4>
            <CountryRows rows={s.countries} disabled={off} onChange={(countries) => setSeason(i, { countries })} />
          </div>
        ))}
        <Button variant="secondary" size="sm" disabled={off || f.seasons.length >= MAX_SEASON_ROWS} onClick={() => setF({ ...f, seasons: [...f.seasons, { name: "", from: "", to: "", ...NO_GROUP_ROW, countries: [] }] })}><Plus className="size-4" aria-hidden /> موسم جديد</Button>
      </section>

      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ قواعد المجموعات</Button>
    </div>
  );
}
