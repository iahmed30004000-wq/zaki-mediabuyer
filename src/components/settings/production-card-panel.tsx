"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/**
 * «بطاقة الإنتاج» (v7 · step 6): the task whose results page carries the card, and the low-bank limit. Empty task = the card is not posted; empty limit = nobody is called low. Owner only: for anybody else the panel
 * asks, is refused and shows nothing.
 */
export function ProductionCardPanel() {
  const { toast } = useToast();
  const [loaded, setLoaded] = useState(false);
  const [task, setTask] = useState("");
  const [low, setLow] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/cards/production");
    if (!r.ok) return;
    const x = (await r.json()) as { taskKey: string | null; lowLimit: number | null };
    setTask(x.taskKey ?? "");
    setLow(x.lowLimit === null ? "" : String(x.lowLimit));
    setLoaded(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!loaded) return null;

  async function save() {
    const n = low.trim() === "" ? null : Number(low);
    if (n !== null && !(Number.isInteger(n) && n > 0)) return toast("الحد رقم صحيح أكبر من صفر، أو فضّي الخانة", "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/cards/production", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ taskKey: task.trim() || null, lowLimit: n }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت إعدادات بطاقة الإنتاج", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">بطاقة الإنتاج</p>
      <p className="text-base text-fg-muted">الموقع بيبني بطاقة الإنتاج كل يوم الساعة 9:30: كم فيديو جاهز لكل منتج. اكتب مفتاح المهمة اللي بتنزل البطاقة بنتايجها، وحد «البنك واطي». لو تركت الخانة فاضية البطاقة ما بتنزل، ولا بنسمّي حدا واطي.</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="مفتاح المهمة">
          <Input dir="ltr" value={task} onChange={(e) => setTask(e.target.value)} />
        </Field>
        <Field label="البنك واطي لما يقل عن">
          <Input inputMode="numeric" dir="ltr" value={low} onChange={(e) => setLow(e.target.value)} />
        </Field>
      </div>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
