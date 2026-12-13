"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Loaded {
  starts: Record<"site" | "agent", { graceMin: number; silenceMin: number }>;
  rule: { factor: number; floorMin: number; ceilMin: number };
}

const KINDS = [
  { key: "site", label: "مهام بينفّذها الموقع بكوده" },
  { key: "agent", label: "مهام بينفّذها وكيل" },
] as const;

/**
 * «مهلة المهام حسب المنفّذ» (v7 · step 2): the window a NEW task starts with — minutes after its time before «فاتت», and minutes of silence before «انقطعت» — by the kind of who carries it out,
 * and how the silence follows a task's length. A task that already exists keeps its own numbers (he changes them on its page). Today's numbers until he writes his own.
 */
export function TaskWindowStart() {
  const { toast } = useToast();
  const [d, setD] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/tasks/window-start");
    if (r.ok) setD((await r.json()) as Loaded);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!d) return null;

  const setStart = (k: "site" | "agent", f: "graceMin" | "silenceMin", v: string) => setD({ ...d, starts: { ...d.starts, [k]: { ...d.starts[k], [f]: Number(v) } } });
  const setRule = (f: "factor" | "floorMin" | "ceilMin", v: string) => setD({ ...d, rule: { ...d.rule, [f]: Number(v) } });

  async function save() {
    if (!d) return;
    const inside = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
    for (const k of KINDS) {
      if (!inside(d.starts[k.key].graceMin, 1, 360)) return toast("مهلة التأخير من 1 لـ360 دقيقة", "error");
      if (!inside(d.starts[k.key].silenceMin, 5, 1440)) return toast("حد السكوت من 5 لـ1440 دقيقة", "error");
    }
    if (!(d.rule.factor >= 1 && d.rule.factor <= 20) || !inside(d.rule.floorMin, 5, 1440) || !inside(d.rule.ceilMin, 5, 1440) || d.rule.ceilMin < d.rule.floorMin) return toast("مضروب بكم من 1 لـ20، والأعلى مش أقل من الأدنى (5 لـ1440 دقيقة)", "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/tasks/window-start", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(d) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت المهلة", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">مهلة المهام حسب المنفّذ</p>
      <p className="text-base text-fg-muted">
        هاي نقطة البداية للمهمة الجديدة بس. «مهلة التأخير»: كم دقيقة بعد موعد المهمة قبل ما تنكتب «فاتت». «حد السكوت»: كم دقيقة بدون أي خبر من تشغيل بدأ قبل ما يصير «انقطع». كل مهمة بتتعدّل مهلتها من صفحتها.
      </p>
      {KINDS.map((k) => (
        <div key={k.key} className="space-y-2">
          <p className="text-base font-semibold text-fg">{k.label}</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="مهلة التأخير (دقيقة)">
              <Input type="number" min={1} max={360} step="1" dir="ltr" value={String(d.starts[k.key].graceMin)} onChange={(e) => setStart(k.key, "graceMin", e.target.value)} />
            </Field>
            <Field label="حد السكوت (دقيقة)">
              <Input type="number" min={5} max={1440} step="1" dir="ltr" value={String(d.starts[k.key].silenceMin)} onChange={(e) => setStart(k.key, "silenceMin", e.target.value)} />
            </Field>
          </div>
        </div>
      ))}
      <div className="space-y-2">
        <p className="text-base font-semibold text-fg">حد السكوت بيتبع طول المهمة</p>
        <p className="text-base text-fg-muted">لما الموقع يعرف كم بتاخد المهمة فعلاً، حد السكوت بيصير طولها مضروب بالرقم هاد، بين أدنى وأعلى.</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="مضروب بكم">
            <Input type="number" min={1} max={20} step="0.5" dir="ltr" value={String(d.rule.factor)} onChange={(e) => setRule("factor", e.target.value)} />
          </Field>
          <Field label="أدنى (دقيقة)">
            <Input type="number" min={5} max={1440} step="1" dir="ltr" value={String(d.rule.floorMin)} onChange={(e) => setRule("floorMin", e.target.value)} />
          </Field>
          <Field label="أعلى (دقيقة)">
            <Input type="number" min={5} max={1440} step="1" dir="ltr" value={String(d.rule.ceilMin)} onChange={(e) => setRule("ceilMin", e.target.value)} />
          </Field>
        </div>
      </div>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
