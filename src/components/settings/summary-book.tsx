"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/** «قوائم الملخصات» (v7 · step 4-C): the names of the summaries a task may publish and the sources their numbers may come from — one per line. Owner only. */
export function SummaryBook() {
  const { toast } = useToast();
  const [names, setNames] = useState<string | null>(null);
  const [sources, setSources] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/summaries/book");
    if (!r.ok) return;
    const b = (await r.json()) as { names: string[]; sources: string[] };
    setNames(b.names.join("\n"));
    setSources(b.sources.join("\n"));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (names === null) return null;
  const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);

  async function save() {
    setBusy(true);
    try {
      const r = await safeFetch("/api/summaries/book", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ names: lines(names ?? ""), sources: lines(sources) }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">قوائم الملخصات</p>
      <p className="text-base text-fg-muted">المهمة اللي بتنشر ملخص بتختار اسمه ومصدر أرقامه من هالقوائم (من صفحتها). اسم أو مصدر بكل سطر.</p>
      <Field label="أسماء الملخصات">
        <Textarea value={names} onChange={(e) => setNames(e.target.value)} />
      </Field>
      <Field label="المصادر">
        <Textarea value={sources} onChange={(e) => setSources(e.target.value)} />
      </Field>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ القوائم
      </Button>
    </Panel>
  );
}
