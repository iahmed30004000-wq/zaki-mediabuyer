"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Num } from "@/components/mb/num";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

const SOURCE_WORD = { typed: "كتبتها إنت", length: "حسب طول المهمة", start: "رقم المنفّذ" } as const;

/**
 * «المهلة» of a task (v7 · step 2): the minutes after its time before «فاتت», and the minutes of silence before «انقطعت». The grace starts from the kind of who carries it out (the settings); the silence
 * follows the task's length once the site has measured it, or is the number he types here (empty = it follows the length). Anybody sees them; the owner changes them, or sends them back to the start.
 */
export function WindowEdit({ jobKey, graceMin, silenceMin, typedSilence, silenceSource, canEdit }: { jobKey: string; graceMin: number; silenceMin: number; typedSilence: number | null; silenceSource: keyof typeof SOURCE_WORD; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [grace, setGrace] = useState(String(graceMin));
  const [silence, setSilence] = useState(typedSilence === null ? "" : String(typedSilence));
  const [busy, setBusy] = useState<"save" | "reset" | null>(null);

  async function send(body: Record<string, unknown>, which: "save" | "reset") {
    setBusy(which);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت المهلة", "success");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function save() {
    const g = Number(grace);
    const s = silence.trim() === "" ? null : Number(silence);
    if (!Number.isInteger(g) || g < 1 || g > 360) return toast("مهلة التأخير من 1 لـ360 دقيقة", "error");
    if (s !== null && (!Number.isInteger(s) || s < 5 || s > 1440)) return toast("حد السكوت من 5 لـ1440 دقيقة، أو فاضي", "error");
    void send({ graceMin: g, silenceMin: s }, "save");
  }

  const read = (
    <div className="flex flex-wrap gap-x-6 gap-y-1 text-base text-fg">
      <span className="inline-flex items-baseline gap-1.5">
        مهلة التأخير: <Num value={graceMin} term="taskGrace" digits={0} /> <span className="text-sm text-fg-muted">دقيقة</span>
      </span>
      <span className="inline-flex items-baseline gap-1.5">
        حد السكوت: <Num value={silenceMin} term="taskSilence" digits={0} /> <span className="text-sm text-fg-muted">دقيقة ({SOURCE_WORD[silenceSource]})</span>
      </span>
    </div>
  );
  if (!canEdit) return read;

  return (
    <div className="space-y-3">
      {read}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="مهلة التأخير (دقيقة)">
          <Input type="number" min={1} max={360} step="1" dir="ltr" value={grace} onChange={(e) => setGrace(e.target.value)} />
        </Field>
        <Field label="حد السكوت (دقيقة، فاضي = حسب طول المهمة)">
          <Input type="number" min={5} max={1440} step="1" dir="ltr" value={silence} onChange={(e) => setSilence(e.target.value)} />
        </Field>
        <Button size="sm" loading={busy === "save"} disabled={busy !== null} onClick={save}>
          احفظ المهلة
        </Button>
        <Button size="sm" variant="secondary" loading={busy === "reset"} disabled={busy !== null} confirm="ترجّعها لمهلة نوع المنفّذ؟" onClick={() => void send({ windowReset: true }, "reset")}>
          رجّعها لبداية المنفّذ
        </Button>
      </div>
    </div>
  );
}
