"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { ResultRules } from "@/core/ad-results";
import { safeFetch } from "@/lib/call";

/**
 * «حدود الحكم» (D355 · D372): the limits that give a video or a group its result on the ads page AND in the bank — success under · fail over · «مظلوم» under a share · the last days · the least spend before a video with no sale fails.
 * Every one is the owner's to change here and the ads page and the bank read them from here; no number of them is written in the code (the starting values are the setting's own).
 */
export function AdResultsEditor({ initial, canEdit }: { initial: ResultRules; canEdit: boolean }) {
  const { toast } = useToast();
  const text = (n: number | null) => (n === null ? "" : String(n));
  const [v, setV] = useState({ successBelow: text(initial.successBelow), failAbove: text(initial.failAbove), unfairShareBelowPct: text(initial.unfairShareBelowPct), recentDays: text(initial.recentDays), failNoOrderSpend: text(initial.failNoOrderSpend) });
  const [busy, setBusy] = useState(false);
  async function save() {
    // «least spend» may stay empty (= the fail limit itself); the four limits are numbers
    const value = { successBelow: Number(v.successBelow), failAbove: Number(v.failAbove), unfairShareBelowPct: Number(v.unfairShareBelowPct), recentDays: Number(v.recentDays), failNoOrderSpend: v.failNoOrderSpend.trim() === "" ? null : Number(v.failNoOrderSpend) };
    const four = [v.successBelow, v.failAbove, v.unfairShareBelowPct, v.recentDays];
    if (four.some((x) => x.trim() === "") || [value.successBelow, value.failAbove, value.unfairShareBelowPct, value.recentDays].some((n) => !Number.isFinite(n)) || (value.failNoOrderSpend !== null && !Number.isFinite(value.failNoOrderSpend))) return toast("عبّي الحقول الأربعة الأولى بأرقام (أقل صرف ممكن يضل فاضي)", "error");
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
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="ناجح لما التكلفة تحت ($)"><Input dir="ltr" inputMode="decimal" value={v.successBelow} disabled={off} onChange={(e) => setV({ ...v, successBelow: e.target.value })} /></Field>
        <Field label="فاشل لما التكلفة فوق ($)" hint="بين الرقمين = متعادل"><Input dir="ltr" inputMode="decimal" value={v.failAbove} disabled={off} onChange={(e) => setV({ ...v, failAbove: e.target.value })} /></Field>
        <Field label="مظلوم لما حصّته أقل من (%)" hint="من صرف مجموعته"><Input dir="ltr" inputMode="decimal" value={v.unfairShareBelowPct} disabled={off} onChange={(e) => setV({ ...v, unfairShareBelowPct: e.target.value })} /></Field>
        <Field label="آخر كم يوم" hint="للنتيجة التانية على الفيديو"><Input dir="ltr" inputMode="numeric" value={v.recentDays} disabled={off} onChange={(e) => setV({ ...v, recentDays: e.target.value })} /></Field>
        <Field label="أقل صرف قبل ما يصير فاشل بلا طلبات ($)" hint="فاضي = نفس حد الفاشل: لما صرفو بيعدّي الحد بلا ولا طلب، تكلفة الطلب صارت فوقو"><Input dir="ltr" inputMode="decimal" value={v.failNoOrderSpend} disabled={off} onChange={(e) => setV({ ...v, failNoOrderSpend: e.target.value })} /></Field>
      </div>
      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ الحدود</Button>
    </div>
  );
}
