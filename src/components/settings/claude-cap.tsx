"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/** «سقف Claude للمهام»: the monthly limit of the paid questions a run may ask Claude, and what was spent this month. 0 = no question at all. */
export function ClaudeCap() {
  const { toast } = useToast();
  const [state, setState] = useState<{ cap: number; spent: number } | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/tasks/claude-cap");
    if (!r.ok) return;
    const d = (await r.json()) as { cap: number; spent: number };
    setState(d);
    setValue(String(d.cap));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    const cap = Number(value);
    if (!value.trim() || !Number.isFinite(cap) || cap < 0) return toast("اكتب رقم من 0 وطالع", "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/tasks/claude-cap", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ cap }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      toast("انحفظ السقف", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-3">
      <p className="text-base font-bold text-fg">سقف Claude للمهام</p>
      <p className="text-sm text-fg-muted">
        للمهام اللي «العقل» فيها «ومعه حكم قصير من Claude». بيوقف عند السقف وبينبّهك. 0 = ولا سؤال.
        {state ? ` انصرف هالشهر: ${state.spent.toFixed(2)}$.` : ""}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="بالدولار بالشهر">
          <Input type="number" min={0} step="1" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Button size="sm" loading={busy} disabled={!state} onClick={() => void save()}>
          احفظ السقف
        </Button>
      </div>
    </Panel>
  );
}
