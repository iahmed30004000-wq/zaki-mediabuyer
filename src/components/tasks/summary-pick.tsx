"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/**
 * «الملخص اللي بتنشره» (v7 · step 4-C): the summary a task publishes (a name from the list the site keeps) and where its numbers come from (a source from the other list). Both or none. Only the owner picks; an agent
 * that pushes its task sheet cannot change either. Two tasks that publish the same summary from different sources raise ONE flag.
 */
export function SummaryPick({ jobKey, name, source, names, sources, canEdit }: { jobKey: string; name: string | null; source: string | null; names: string[]; sources: string[]; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [n, setN] = useState(name ?? "");
  const [s, setS] = useState(source ?? "");
  const [busy, setBusy] = useState(false);
  const same = n === (name ?? "") && s === (source ?? "");

  async function save() {
    if ((n === "") !== (s === "")) return toast("اختار الملخص ومصدره مع بعض، أو شيل الاتنين", "error");
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ summaryName: n || null, summarySource: s || null }) });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-4">
      <Field label="الملخص اللي بتنشره">
        <Select value={n} disabled={busy || !canEdit} onChange={(e) => setN(e.target.value)}>
          <option value="">ما بتنشر ملخص</option>
          {[...new Set([...(name ? [name] : []), ...names])].map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="من وين أرقامه؟">
        <Select value={s} disabled={busy || !canEdit} onChange={(e) => setS(e.target.value)}>
          <option value="">—</option>
          {[...new Set([...(source ? [source] : []), ...sources])].map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </Select>
      </Field>
      {canEdit ? (
        <Button size="sm" loading={busy} disabled={same} onClick={() => void save()}>
          احفظ الملخص
        </Button>
      ) : null}
    </div>
  );
}
