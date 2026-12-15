"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { SELF_RUN_CAP_MAX, SELF_RUN_CAP_MIN, checkSelfRunCap } from "@/core/job-card";
import { callJson } from "@/lib/call";

/**
 * «حد الشغلات اللي بتشتغل لحالها» (step 17): the most a job the assistant plans may cost the model in a day before it asks you first. Higher = more jobs run without asking; the site never runs one by itself because of this number, it only decides when the card says «بدّو موافقتك».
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
    <div className="space-y-3">
      <p className="text-base leading-7 text-fg-muted">لما المساعد يجهّز شغلة بتتكرر، بيحسب كم رح تكلّف الموديل باليوم. إذا طلعت أكتر من هالحد بتستنى موافقتك قبل ما تشتغل لحالها. الشغلة اللي مرة وحدة ما بتتأثّر. الحد بين {SELF_RUN_CAP_MIN} و{SELF_RUN_CAP_MAX}.</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="الحد باليوم">
          <Input dir="ltr" inputMode="numeric" value={text} disabled={demo} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Button size="sm" loading={busy} disabled={demo || !dirty || !check.ok} onClick={() => void save()}>
          احفظ
        </Button>
      </div>
      {check.ok ? null : <p className="text-base text-danger">{check.message}</p>}
    </div>
  );
}
