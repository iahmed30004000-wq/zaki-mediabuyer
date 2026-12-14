"use client";

import { useCallback, useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import type { WorkerJobView } from "@/server/worker-jobs";

/**
 * «شغل الموقع اللي بيمشي لحاله». Each job the site runs by the clock with no task behind it, with the owner's on/off switch. All on unless he turns one off; the site never turns one off by itself.
 */
export function WorkerJobs() {
  const { toast } = useToast();
  const [jobs, setJobs] = useState<WorkerJobView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await callJson<{ jobs: WorkerJobView[] }>("/api/worker-jobs", { cache: "no-store" });
    if (!r.ok || !r.data) return setFailed(true);
    setFailed(false);
    setJobs(r.data.jobs);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function change(job: WorkerJobView, on: boolean) {
    setBusy(job.key);
    try {
      const r = await callJson<{ jobs: WorkerJobView[] }>("/api/worker-jobs", { method: "POST", body: { key: job.key, on } });
      if (!r.ok || !r.data) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      setJobs(r.data.jobs);
      toast(on ? `«${job.title}» رجعت تشتغل` : `«${job.title}» انطفت`, "success");
    } finally {
      setBusy(null);
    }
  }

  if (failed) return <p className="text-base text-danger">ما قدرت أجيب القائمة — حدّث الصفحة.</p>;
  if (!jobs) return null;
  return (
    <div className="space-y-2">
    <p className="text-base text-fg-muted">كلها شغّالة إلا اللي بتطفّيها إنت. لمّا ترجّع وحدة بتشتغل بالدورة الجاية أو اللي بعدها.</p>
    <ul className="divide-y divide-border">
      {jobs.map((j) => (
        <li key={j.key} className="flex items-center gap-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-fg">{j.title}</span>
            <span className="block text-sm text-fg-muted">{j.on ? j.line : "مطفية من عندك — ما بتشتغل لحد ما ترجّعها"}</span>
          </span>
          <Switch checked={j.on} onCheckedChange={(v) => void change(j, v)} label={j.title} disabled={busy !== null} />
        </li>
      ))}
    </ul>
    </div>
  );
}
