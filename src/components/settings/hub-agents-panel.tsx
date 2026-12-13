"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/**
 * «كل وكيل بشوف مهامو بس» (v7 · H1, D261): off = the agents read and move everything, as always. On = each one reads only what is assigned to it, can't move another's, and says «بلّشت» / «خلصت» (with a proof).
 * Owner only: for anybody else the panel asks, is refused and shows nothing.
 */
export function HubAgentsPanel() {
  const { toast } = useToast();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/hub-agents");
    if (!r.ok) return;
    setOn(((await r.json()) as { on: boolean }).on);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (on === null) return null;

  async function flip(next: boolean) {
    setBusy(true);
    try {
      const r = await safeFetch("/api/hub-agents", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: next }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast(next ? "اشتغل: كل وكيل بيشوف مهامو بس" : "انطفى", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-3">
      <p className="text-base font-bold text-fg">كل وكيل بيشوف مهامو بس</p>
      <p className="text-base text-fg-muted">لما تشغّلو: كل وكيل (كلود · هيرمز · ميوز) بيشوف المهام والقرارات اللي إلو بس، وما بيقدر يحرّك مهمة غيرو ولا يغيّر مسؤولها. وبيكتب «بلّشت» ولما يخلّص لازم يكتب إثبات بجملة بسيطة. طافي لحد ما تشغّلو: وهو طافي كل شي زي ما كان.</p>
      <Checkbox label="شغّل" checked={on} disabled={busy} onChange={(e) => void flip(e.target.checked)} />
    </Panel>
  );
}
