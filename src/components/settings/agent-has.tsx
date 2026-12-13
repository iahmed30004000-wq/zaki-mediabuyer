"use client";

import { useCallback, useEffect, useState } from "react";
import { NEEDS, NEED_WORD, type Need } from "@/core/needs";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Loaded {
  agents: { key: string; name: string; has: Need[]; builtIn: boolean }[];
}

const REAL = NEEDS.filter((n) => n !== "nothing");

/**
 * «شو عند كل منفّذ» (v7 · step 4-A): what each agent can reach — the laptop's browser, Muse's browser, the server. The site knows its own (the server, Hermes, n8n, Muse); only the owner can say which agent works from the
 * laptop, so until he ticks it nobody has the laptop's browser and a task that needs it waits «مستنية اللابتوب». Owner only.
 */
export function AgentHas() {
  const { toast } = useToast();
  const [d, setD] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  // only the agents the owner changed are saved: the others keep following what the site knows
  const [changed, setChanged] = useState<string[]>([]);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/agents/has");
    if (r.ok) setD((await r.json()) as Loaded);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!d || d.agents.length === 0) return null;

  const flip = (key: string, need: Need, on: boolean) => {
    setChanged((c) => (c.includes(key) ? c : [...c, key]));
    setD({ agents: d.agents.map((a) => (a.key === key ? { ...a, builtIn: false, has: on ? [...a.has, need] : a.has.filter((n) => n !== need) } : a)) });
  };

  async function save() {
    if (!d) return;
    setBusy(true);
    try {
      const has: Record<string, Need[]> = {};
      for (const a of d.agents) if (changed.includes(a.key)) has[a.key] = a.has;
      if (!Object.keys(has).length) {
        toast("ما في تعديل لتحفظه", "info");
        return;
      }
      const r = await safeFetch("/api/agents/has", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ has }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      setChanged([]);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">شو عند كل منفّذ</p>
      <p className="text-base text-fg-muted">
        الموقع بيقارن شو بدها المهمة بشو عند منفّذها. المهمة اللي بدها متصفح اللابتوب ما بتنبعت للروتين: بتستنى {"«مستنية اللابتوب»"} لحد ما منفّذ اللابتوب ياخدها. علّم مين منفّذ اللابتوب هون.
      </p>
      {d.agents.map((a) => (
        <div key={a.key} className="space-y-1">
          <p className="text-base font-semibold text-fg">
            {a.name}
            {a.builtIn ? " (الموقع عارف)" : ""}
          </p>
          <div className="flex flex-wrap gap-4">
            {REAL.map((n) => (
              <Checkbox key={n} label={NEED_WORD[n]} checked={a.has.includes(n)} onChange={(e) => flip(a.key, n, e.target.checked)} />
            ))}
          </div>
        </div>
      ))}
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
