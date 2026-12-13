"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { NEEDS, NEED_WORD, isNeed } from "@/core/needs";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/**
 * «شو بدها المهمة؟» (v7 · step 4-A): what the task needs — the laptop's browser · Muse's browser · the server · nothing. The site compares it with what the task's doer has: a doer who cannot reach it does not get a
 * to-the-minute time (the save answers with the three ways out). Saved through the same door as the other task fields; only the owner changes it.
 */
export function NeedsPick({ jobKey, value, canEdit }: { jobKey: string; value: string | null; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const current = isNeed(value) ? value : "";

  async function pick(next: string) {
    if (next === current) return;
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ needs: next || null }) });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label="شو بدها المهمة؟">
      <Select value={current} disabled={busy || !canEdit} onChange={(e) => void pick(e.target.value)}>
        <option value="">ما انكتب</option>
        {NEEDS.map((k) => (
          <option key={k} value={k}>
            {NEED_WORD[k]}
          </option>
        ))}
      </Select>
    </Field>
  );
}
