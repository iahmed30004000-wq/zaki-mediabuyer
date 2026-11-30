"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

const DOERS = [
  { key: "site", label: "الموقع — سيرفري (DeepSeek)", executor: "system" },
  { key: "claude", label: "Claude — بدها متصفح أحمد", executor: "claude_mcp" },
  { key: "muse", label: "ميوز — بدها متصفح", executor: "muse" },
] as const;

/** «مين ينفّذ» (A16): the site itself, or an outside agent for work that needs a browser. Changing it saves the task at once. */
export function DoerPick({ jobKey, doer }: { jobKey: string; doer: string | null }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const known = DOERS.some((d) => d.key === doer);

  async function pick(key: string) {
    const d = DOERS.find((x) => x.key === key);
    if (!d || key === doer) return;
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ assigneeKey: d.key, executor: d.executor }) });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast(`صارت عند: ${d.label}`, "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label="مين ينفّذ">
      <Select value={known ? (doer as string) : ""} disabled={busy} onChange={(e) => void pick(e.target.value)}>
        {known ? null : <option value="">غيرهم</option>}
        {DOERS.map((d) => (
          <option key={d.key} value={d.key}>
            {d.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
