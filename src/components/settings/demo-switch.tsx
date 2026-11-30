"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/** «وضع التجربة» — the one switch for the sample numbers and examples. Off unless the owner turns it on; the site never turns it on by itself (D115). */
export function DemoSwitch({ initial }: { initial: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function change(next: boolean) {
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/demo.enabled", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value: next }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      setOn(next);
      toast(next ? "وضع التجربة شغّال" : "وضع التجربة انطفى — الموقع على أرقامك الحقيقية", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-card border border-border bg-surface-1 px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-base font-extrabold text-fg">وضع التجربة</span>
        <span className="block text-sm text-fg-muted">بيعرض أرقام وأمثلة مش حقيقية — خليه مطفي.</span>
      </span>
      <Switch checked={on} onCheckedChange={(v) => void change(v)} label="وضع التجربة" disabled={busy} />
    </div>
  );
}
