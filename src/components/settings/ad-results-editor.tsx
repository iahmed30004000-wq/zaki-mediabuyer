"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { ResultRules } from "@/core/ad-results";
import { safeFetch } from "@/lib/call";

/**
 * «نتيجة الفيديو والمجموعة» (D355): the four limits that give a video or a group its result on the ads page. They start at the owner's own numbers (3$ · 4$ · 10% · 3 days) and every one is his to change here; nothing about them is fixed in the code
 * except the starting value of an empty field.
 */
export function AdResultsEditor({ initial, canEdit }: { initial: ResultRules; canEdit: boolean }) {
  const { toast } = useToast();
  const [v, setV] = useState({ successBelow: String(initial.successBelow), failAbove: String(initial.failAbove), unfairShareBelowPct: String(initial.unfairShareBelowPct), recentDays: String(initial.recentDays) });
  const [busy, setBusy] = useState(false);
  async function save() {
    const value = { successBelow: Number(v.successBelow), failAbove: Number(v.failAbove), unfairShareBelowPct: Number(v.unfairShareBelowPct), recentDays: Number(v.recentDays) };
    if (Object.values(v).some((x) => x.trim() === "") || Object.values(value).some((n) => !Number.isFinite(n))) return toast("عبّي الحقول الأربعة بأرقام", "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/ads.results", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
      toast(!r.ok ? (d.error ?? "ما انحفظ") : d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", !r.ok ? "error" : d.demo ? "info" : "success");
    } finally {
      setBusy(false);
    }
  }
  const off = !canEdit || busy;
  return (
    <div className="space-y-3">
      <p className="text-base text-fg-muted">بتحدد «ناجح · متعادل · فاشل · مظلوم» للفيديو بصفحة الإعلانات (تكلفة الطلب الحقيقي). ناجحة/فاشلة للمجموعة بتيجي من هدفك ونقطة تعادلك بقواعد الحملات.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="ناجح لما التكلفة تحت ($)"><Input dir="ltr" inputMode="decimal" value={v.successBelow} disabled={off} onChange={(e) => setV({ ...v, successBelow: e.target.value })} /></Field>
        <Field label="فاشل لما التكلفة فوق ($)" hint="بين الرقمين = متعادل"><Input dir="ltr" inputMode="decimal" value={v.failAbove} disabled={off} onChange={(e) => setV({ ...v, failAbove: e.target.value })} /></Field>
        <Field label="مظلوم لما حصّته أقل من (%)" hint="من صرف مجموعته"><Input dir="ltr" inputMode="decimal" value={v.unfairShareBelowPct} disabled={off} onChange={(e) => setV({ ...v, unfairShareBelowPct: e.target.value })} /></Field>
        <Field label="آخر كم يوم" hint="للنتيجة التانية على الفيديو"><Input dir="ltr" inputMode="numeric" value={v.recentDays} disabled={off} onChange={(e) => setV({ ...v, recentDays: e.target.value })} /></Field>
      </div>
      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ الحدود</Button>
    </div>
  );
}
