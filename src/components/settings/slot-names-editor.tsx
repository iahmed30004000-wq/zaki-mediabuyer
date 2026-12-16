"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { FAMILIES } from "@/core/task-slots";
import { docOfRows, type SlotRow } from "@/core/task-slots-form";
import { safeFetch } from "@/lib/call";

/** The names, families and links of the task slots (D323): the owner renames a slot, moves it to another family, links it to a task by its number or its key. A slot he does not touch stays as the catalogue has it. Nothing is created or switched on from here. */
export function SlotNamesEditor({ initial, canEdit }: { initial: SlotRow[]; canEdit: boolean }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<SlotRow[]>(initial);
  const [busy, setBusy] = useState(false);
  const set = (id: string, patch: Partial<SlotRow>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  async function save() {
    const out = docOfRows(rows);
    if (!out.ok) return toast(out.reason, "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/tasks.slots", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value: out.doc }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
      if (!r.ok) return toast(d.error ?? "ما انحفظ", "error");
      toast(d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", d.demo ? "info" : "success");
    } finally {
      setBusy(false);
    }
  }

  const off = !canEdit || busy;
  return (
    <div className="space-y-4">
      <p className="text-sm text-fg-muted">كل خانة بتاخد اسمها وعيلتها من هون. بتربطها بمهمة بالرقم أو بمفتاح المهمة (فاضي = متل الأصل). تغيير الاسم أو الربط ما بيعمل مهمة ولا بيشغّل شي.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
          <fieldset className="grid gap-3 rounded-card border border-border p-3 md:grid-cols-4">
            <legend className="sr-only">{r.defaultName}</legend>
            <Field label="الاسم" hint={`الأصل: ${r.defaultName}`} className="md:col-span-2">
              <Input value={r.name} maxLength={60} disabled={off} onChange={(e) => set(r.id, { name: e.target.value })} />
            </Field>
            {r.ads ? (
              <p className="self-end pb-2 text-sm text-fg-muted">جولة إعلانات</p>
            ) : (
              <Field label="العيلة">
                <Select value={r.family} disabled={off} onChange={(e) => set(r.id, { family: e.target.value as SlotRow["family"] })}>
                  {FAMILIES.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="رقم المهمة">
              <Input dir="ltr" inputMode="numeric" value={r.number} disabled={off} onChange={(e) => set(r.id, { number: e.target.value })} />
            </Field>
            <Field label="مفتاح المهمة (اختياري)" hint="بيربطها بمهمة بعينها وبيتقدّم على الرقم" className="md:col-span-2">
              <Input dir="ltr" value={r.key} disabled={off} onChange={(e) => set(r.id, { key: e.target.value })} />
            </Field>
          </fieldset>
          </li>
        ))}
      </ul>
      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ أسماء الخانات</Button>
    </div>
  );
}
