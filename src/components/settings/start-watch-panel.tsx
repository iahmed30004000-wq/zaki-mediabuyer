"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import { MINUTES_RANGE } from "@/core/start-watch";

/**
 * «حارس البدء» (v7 · H2, D262): N minutes after a task's time without «بلّشت» → one notice and the work is offered to the next one; the same for «بلّشت» without «خلصت» by its time. N is empty until the owner types it (empty = off);
 * it works only while «كل وكيل بيشوف مهامو بس» is on. Owner only: for anybody else the panel asks, is refused and shows nothing.
 */
export function StartWatchPanel() {
  const { toast } = useToast();
  const [loaded, setLoaded] = useState(false);
  const [minutes, setMinutes] = useState("");
  const [order, setOrder] = useState("");
  const [busy, setBusy] = useState(false);
  const [hubOn, setHubOn] = useState(true);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/start-watch");
    if (!r.ok) return;
    const x = (await r.json()) as { minutes: number | null; order: string[] };
    setMinutes(x.minutes === null ? "" : String(x.minutes));
    setOrder(x.order.join(", "));
    const hub = await safeFetch("/api/hub-agents");
    if (hub.ok) setHubOn(((await hub.json()) as { on: boolean }).on);
    setLoaded(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!loaded) return null;

  async function save() {
    const m = minutes.trim();
    const n = m === "" ? null : Number(m);
    if (n !== null && (!Number.isInteger(n) || n < MINUTES_RANGE.min || n > MINUTES_RANGE.max)) return toast(`الدقائق من ${MINUTES_RANGE.min} لـ${MINUTES_RANGE.max}، أو فضّي الخانة`, "error");
    setBusy(true);
    try {
      const body = { minutes: n, order: order.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean) };
      const r = await safeFetch("/api/start-watch", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast(n === null ? "حارس البدء طافي" : "انحفظ حارس البدء", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">حارس البدء</p>
      <p className="text-base text-fg-muted">لو مهمة الوكيل إلها موعد وما بلّش فيها بعد الدقائق اللي بتكتبها، بيجيك إشعار واحد وبتنعرض على الوكيل اللي بعدو بالترتيب. ونفس الشي لو بلّش وعدّى موعدها وما خلّص. هو ما بيغيّر مين بينفّذ المهمة ولا حالتها. شغّال بس لما تشغّل «كل وكيل بيشوف مهامو بس». الخانة فاضية = طافي.</p>
      {!hubOn && <p className="text-base text-fg">طافي هلأ لأنو «كل وكيل بيشوف مهامو بس» طافي.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="دقائق بعد الموعد">
          <Input dir="ltr" inputMode="numeric" placeholder="—" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        <Field label="ترتيب العرض (كلود آخر واحد)">
          <Input dir="ltr" placeholder="hermes, muse, claude" value={order} onChange={(e) => setOrder(e.target.value)} />
        </Field>
      </div>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
