"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

export interface TopicChoice {
  key: string;
  name: string;
  groupName: string;
  /** both numbers are written in the settings: a message can go there now */
  ready: boolean;
}

/** «نتيجتها بتروح لتوبيك»: the Telegram topic this task's results go to. A topic that is not set up yet says so beside its name — nothing goes to another group meanwhile. */
export function ResultTopicPick({ jobKey, value, topics }: { jobKey: string; value: string | null; topics: TopicChoice[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const known = !value || topics.some((t) => t.key === value);

  async function pick(key: string) {
    if ((key || null) === value) return;
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ resultTopic: key || null }) });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast(key ? "انحفظ التوبيك" : "شلنا التوبيك", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label="نتيجتها بتروح لتوبيك">
      <Select value={value ?? ""} disabled={busy} onChange={(e) => void pick(e.target.value)}>
        <option value="">لسا ما اخترت — ناقص</option>
        {known ? null : <option value={value ?? ""}>توبيك مش بالقائمة</option>}
        {topics.map((t) => (
          <option key={t.key} value={t.key}>
            {`${t.name} — ${t.groupName}${t.ready ? "" : " (ناقص رقمه)"}`}
          </option>
        ))}
      </Select>
    </Field>
  );
}
