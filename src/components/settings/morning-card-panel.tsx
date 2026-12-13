"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/**
 * «بطاقة أرقام أمس» (v7 · step 6 part 2): the task whose results page carries the card. Empty = the card is not posted. Owner only: for anybody else the panel asks, is refused and shows nothing.
 */
export function MorningCardPanel() {
  const { toast } = useToast();
  const [loaded, setLoaded] = useState(false);
  const [task, setTask] = useState("");
  const [tasks, setTasks] = useState<{ key: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/cards/morning");
    if (!r.ok) return;
    const x = (await r.json()) as { taskKey: string | null; tasks: { key: string; name: string }[] };
    setTasks(x.tasks);
    setTask(x.taskKey ?? "");
    setLoaded(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!loaded) return null;

  async function save() {
    setBusy(true);
    try {
      const r = await safeFetch("/api/cards/morning", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ taskKey: task.trim() || null }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت إعدادات بطاقة أرقام أمس", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">بطاقة أرقام أمس</p>
      <p className="text-base text-fg-muted">الموقع بيبني بطاقة أرقام أمس كل يوم بعد 9:30: الصرف، كم طلب مؤكد، وكم كلّف المؤكد، بنفس أرقام تقرير الصبح. اختار مهمة بتنزل البطاقة بنتايجها (الأفضل مهمة لحالها مش مهمة وكيل شغّالة). لو تركت الخانة فاضية البطاقة ما بتنزل.</p>
      <Field label="المهمة اللي بتنزل عليها البطاقة">
        <Select value={task} onChange={(e) => setTask(e.target.value)}>
          <option value="">ما تنزّل</option>
          {[...(task && !tasks.some((t) => t.key === task) ? [{ key: task, name: task }] : []), ...tasks].map((t) => (
            <option key={t.key} value={t.key}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
