"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { APPROVAL_ENDS, APPROVAL_ENDS_AR, isApprovalEnds } from "@/core/approval-end";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/**
 * «طلب القرار بينتهي متى؟» (v7 · 1-B): how long the request for his decision lives, when a slot of this task opened it. The default is his word for a task that runs every day (it ends with its day);
 * he changes it here, per task. Saved through the same door as the other task fields.
 */
export function RequestEndPick({ jobKey, value }: { jobKey: string; value: string | null }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const current = isApprovalEnds(value) ? value : "";

  async function pick(next: string) {
    if (next === current) return;
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ approvalEnds: next || null }) });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label="طلب القرار بينتهي متى؟">
      <Select value={current} disabled={busy} onChange={(e) => void pick(e.target.value)}>
        <option value="">{APPROVAL_ENDS_AR.default}</option>
        {APPROVAL_ENDS.map((k) => (
          <option key={k} value={k}>
            {APPROVAL_ENDS_AR[k]}
          </option>
        ))}
      </Select>
    </Field>
  );
}
