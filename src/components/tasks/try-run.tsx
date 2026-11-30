"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/** «جرّب تشغيل واحد» (A16): asks for one run now — the same request «شغّلها هلق» makes — and opens that run, which follows itself while it goes. */
export function TryRun({ jobKey, enabled }: { jobKey: string; enabled: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}/run`, { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean; created?: boolean; runId?: string | null; routine?: string | null };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      if (d.demo) return toast("بالوضع التجريبي ما بيشتغل شي", "error");
      toast(d.routine ?? (d.created === false ? "في تشغيل منطلب من قبل" : "انطلب التشغيل"), "success");
      if (d.runId) router.push(`/tasks/${encodeURIComponent(jobKey)}/runs/${encodeURIComponent(d.runId)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" loading={busy} disabled={!enabled} onClick={() => void go()}>
        جرّب تشغيل واحد
      </Button>
      {enabled ? null : <p className="text-sm text-fg-muted">المهمة مطفية — شغّلها أول.</p>}
    </div>
  );
}
