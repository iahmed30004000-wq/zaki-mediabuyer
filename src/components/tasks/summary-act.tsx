"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/** The owner's presses on a summary flag (v7 · step 4-C): name THE one source («اعتمد …»), or point a task at the named source («حوّلها للمصدر المعتمد»). Nothing else changes. */
export function SummaryAct({ approve, follow }: { approve?: { summary: string; sources: string[] }; follow?: { jobKey: string; source: string } }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  async function send(id: string, url: string, init: RequestInit) {
    setBusy(id);
    try {
      const r = await safeFetch(url, { ...init, headers: { "content-type": "application/json" } });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {approve?.sources.map((s) => (
        <Button key={s} size="sm" loading={busy === s} onClick={() => void send(s, "/api/summaries/approved", { method: "PUT", body: JSON.stringify({ summary: approve.summary, source: s }) })}>
          اعتمد: {s}
        </Button>
      ))}
      {follow ? (
        <Button size="sm" variant="secondary" loading={busy === "follow"} onClick={() => void send("follow", `/api/workflow/${encodeURIComponent(follow.jobKey)}`, { method: "PATCH", body: JSON.stringify({ summarySource: follow.source }) })}>
          حوّلها للمصدر المعتمد
        </Button>
      ) : null}
    </div>
  );
}
