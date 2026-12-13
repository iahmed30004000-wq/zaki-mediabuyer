"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Loaded {
  agents: { key: string; name: string }[];
  hours: Record<string, { from: string; to: string }>;
}

/**
 * «ساعات نوم الوكلاء» (v7 · step 3-A): the hours the owner marks as an agent's sleep — the laptop's doer, mostly. Inside them the agent reads «نايم» on the tasks screen and his tasks wait
 * («مستنية الوكيل») instead of being written «فاتت». Both boxes empty = he never sleeps, which is how it was. Owner only: for anybody else the panel is refused and shows nothing.
 */
export function AgentAsleepHours() {
  const { toast } = useToast();
  const [d, setD] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/agents/asleep-hours");
    if (r.ok) setD((await r.json()) as Loaded);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!d || d.agents.length === 0) return null;

  const set = (key: string, f: "from" | "to", v: string) => setD({ ...d, hours: { ...d.hours, [key]: { from: d.hours[key]?.from ?? "", to: d.hours[key]?.to ?? "", [f]: v } } });

  async function save() {
    if (!d) return;
    const hours: Record<string, { from: string; to: string } | null> = {};
    for (const a of d.agents) {
      const h = d.hours[a.key];
      if (!h || (!h.from && !h.to)) {
        hours[a.key] = null;
        continue;
      }
      if (!h.from || !h.to) return toast(`${a.name}: اكتب بداية النوم ونهايته، أو فضّي الاتنين`, "error");
      if (h.from === h.to) return toast(`${a.name}: بداية النوم ونهايته مش نفس الوقت`, "error");
      hours[a.key] = h;
    }
    setBusy(true);
    try {
      const r = await safeFetch("/api/agents/asleep-hours", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ hours }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت ساعات النوم", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">ساعات نوم الوكلاء</p>
      <p className="text-base text-fg-muted">
        الوكيل اللي بيشتغل من اللابتوب بينام ساعات. بهالساعات مهامه بتستنى ({"«مستنية الوكيل»"}) وما بتنكتب «فاتت»، وشاشة المهام بتقول إنه نايم. بتحسب على توقيت عمّان. اترك الخانتين فاضيتين لو ما بينام.
      </p>
      {d.agents.map((a) => (
        <div key={a.key} className="space-y-2">
          <p className="text-base font-semibold text-fg">{a.name}</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="بينام من">
              <Input type="time" dir="ltr" value={d.hours[a.key]?.from ?? ""} onChange={(e) => set(a.key, "from", e.target.value)} />
            </Field>
            <Field label="بيصحى عند">
              <Input type="time" dir="ltr" value={d.hours[a.key]?.to ?? ""} onChange={(e) => set(a.key, "to", e.target.value)} />
            </Field>
          </div>
        </div>
      ))}
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
