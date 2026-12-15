"use client";

import { useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { SELF_RUN_CAP_MAX, SELF_RUN_CAP_MIN, checkSelfRunCap, estimateDailyTokens } from "@/core/job-card";
import { callJson } from "@/lib/call";

const HOURLY_ESTIMATE = estimateDailyTokens("job_draft", "repeat");

/**
 * «حد الشغلات اللي بتشتغل لحالها» (step 17): the most a job the assistant plans may cost the model in a day before it asks you first. The number only decides when the job's card warns «بدّو موافقتك»; it gates and runs nothing, and a repeating job is only ever a draft the owner approves himself.
 */
export function SelfRunCap({ cap, demo }: { cap: number; demo: boolean }) {
  const { toast } = useToast();
  const [saved, setSaved] = useState(cap);
  const [text, setText] = useState(String(cap));
  const [busy, setBusy] = useState(false);
  const value = text.trim() === "" ? NaN : Number(text);
  const check = checkSelfRunCap(value);
  const dirty = check.ok ? check.cap !== saved : true;

  async function save() {
    if (!check.ok) return toast(check.message, "error");
    setBusy(true);
    const r = await callJson("/api/assistant/self-run-cap", { method: "PUT", body: { cap: check.cap } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "ما انحفظ", "error");
    const body = r.data as { demo?: boolean; cap?: number } | null;
    if (body?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
    if (typeof body?.cap === "number") {
      setSaved(body.cap);
      setText(String(body.cap));
    }
    toast("انحفظ الحد", "success");
  }

  return (
    <Panel className="space-y-3">
      <p className="text-base font-bold text-fg">حد الشغلات اللي بتشتغل لحالها</p>
      <p className="text-base leading-7 text-fg-muted">لما المساعد يجهّز شغلة بتتكرر، بيحسب كم وحدة رح تاخد من الموديل باليوم (وحدة الحساب اللي بيحسب فيها الموديل). إذا طلعت أكتر من هالحد، بطاقة الشغلة بتنبّهك إنها بدّها موافقتك. هاد تنبيه بالبطاقة بس: ما في شغلة بتشتغل لحالها قبل ما توافق إنت. الشغلة المتكررة كل ساعة بتحسب ما يقارب {HOURLY_ESTIMATE} باليوم، يعني دايماً أكتر من أي رقم بتكتبو هون. الحد بين {SELF_RUN_CAP_MIN} و{SELF_RUN_CAP_MAX}.</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="الحد باليوم">
          <Input dir="ltr" inputMode="numeric" value={text} disabled={demo} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Button size="sm" loading={busy} disabled={demo || !dirty || !check.ok} onClick={() => void save()}>
          احفظ
        </Button>
      </div>
      {check.ok ? null : <p className="text-base text-danger">{check.message}</p>}
    </Panel>
  );
}
