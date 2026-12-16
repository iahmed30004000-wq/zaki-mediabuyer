"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { copyGap, groupCopySchema, payloadOfText, textOfPayload, type GroupCopy } from "@/core/group-replace";
import { safeFetch } from "@/lib/call";

/** The template of the replacement group (B7d): when a group is stopped by the rules, a PAUSED copy of it is planned from this template. The endpoint and the fields are typed here after the owner (or whoever) checked Meta's documentation of the version in use: the site writes none of them itself. Off and unverified at first: a template that is not verified is a trial that never reaches Meta. */
export function GroupCopyEditor({ initial, canEdit }: { initial: GroupCopy; canEdit: boolean }) {
  const { toast } = useToast();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [verified, setVerified] = useState(initial.verified);
  const [endpoint, setEndpoint] = useState(initial.endpoint ?? "");
  const [statusField, setStatusField] = useState(initial.statusField ?? "");
  const [idField, setIdField] = useState(initial.idField ?? "");
  const [payload, setPayload] = useState(textOfPayload(initial.payload));
  const [busy, setBusy] = useState(false);
  const off = !canEdit || busy;

  async function save() {
    const p = payloadOfText(payload);
    if (!p.ok) return toast(p.reason, "error");
    const doc = { enabled, verified, endpoint: endpoint.trim() || null, statusField: statusField.trim() || null, idField: idField.trim() || null, payload: p.payload };
    const checked = groupCopySchema.safeParse(doc);
    if (!checked.success) return toast(checked.error.issues[0]?.message ?? "فيه حقل مش صح", "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/group.copy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value: doc }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
      if (!r.ok) return toast(d.error ?? "ما انحفظ", "error");
      toast(d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", d.demo ? "info" : "success");
    } finally {
      setBusy(false);
    }
  }

  const gap = copyGap({ enabled, verified, endpoint: endpoint.trim() || null, statusField: statusField.trim() || null, idField: idField.trim() || null, payload: payloadOfText(payload).ok ? (payloadOfText(payload) as { ok: true; payload: GroupCopy["payload"] }).payload : {} });
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <h3 className="text-base font-extrabold text-fg">المجموعة البديلة لما تتوقّف مجموعة</h3>
      <p className="text-sm text-fg-muted">لما القواعد تقترح وقف مجموعة، بيتقترح معها مجموعة بديلة: نسخة بنفس المنتج والصفحة والميزانية، بتنعمل <b>موقوفة</b> دايماً. الموقع ما بيكتب نقطة نسخ ميتا من عندو: اكتبها هون بعد ما تتأكد من توثيق ميتا للإصدار اللي بنشتغل عليه. وإذا ما علّمت «تأكدت» بتضل <b>تجربة بلا إرسال</b>: بتنسجّل شو كان رح ينبعت وما بيوصل لميتا أبداً.</p>
      <Checkbox label="شغّل المجموعة البديلة (مطفية لحد ما تشغّلها)" checked={enabled} disabled={off} onChange={(e) => setEnabled(e.target.checked)} />
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="نقطة النسخ" hint="مسار فيه {id} مرة وحدة (بيتبدّل برقم المجموعة)">
          <Input dir="ltr" value={endpoint} disabled={off} onChange={(e) => setEndpoint(e.target.value)} />
        </Field>
        <Field label="اسم حقل الحالة" hint="واحد من status أو status_option (حسب التوثيق): بيكتبو الموقع «موقوفة» دايماً">
          <Input dir="ltr" value={statusField} disabled={off} onChange={(e) => setStatusField(e.target.value)} />
        </Field>
      </div>
      <Field label="حقل رقم الجديد بالرد" hint="اسم الحقل اللي بيرجّع فيه ميتا رقم المجموعة الجديدة (فاضي = id)">
        <Input dir="ltr" value={idField} disabled={off} onChange={(e) => setIdField(e.target.value)} />
      </Field>
      <Field label="باقي حقول الطلب" hint="سطر لكل حقل: اسم=قيمة (true وfalse وأرقام بتنفهم)">
        <Textarea dir="ltr" rows={4} value={payload} disabled={off} onChange={(e) => setPayload(e.target.value)} />
      </Field>
      <Checkbox label="تأكدت من نقطة النسخ وحقولها بتوثيق ميتا (بدونها بتصير تجربة بلا إرسال)" checked={verified} disabled={off} onChange={(e) => setVerified(e.target.checked)} />
      {gap ? <p className="text-sm text-fg-muted">هلق: {gap}.</p> : <p className="text-sm text-fg-muted">جاهزة: {verified ? "بتنعمل فعلاً (موقوفة) حسب مستوى الثقة والموافقة" : "تجربة بلا إرسال"}.</p>}
      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ قالب المجموعة البديلة</Button>
    </section>
  );
}
