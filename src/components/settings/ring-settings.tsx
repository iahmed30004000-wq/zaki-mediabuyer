"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { RING_TONES, vibrateFrom, vibrateText, type RingSettings, type RingTone } from "@/core/ring";
import { callJson } from "@/lib/call";

const TONE_AR: Record<RingTone, string> = { default: "نغمة الجوال", none: "بلا نغمة (اهتزاز بس)" };

/** «الرنّة الأحمر»: how a red decision rings on the phone and how long it keeps ringing until it is opened. The owner's numbers — nothing of them is fixed in the code. */
export function RingSettingsCard({ initial, demo }: { initial: RingSettings; demo: boolean }) {
  const { toast } = useToast();
  const [every, setEvery] = useState(String(initial.everyMin));
  const [times, setTimes] = useState(String(initial.times));
  const [tone, setTone] = useState<RingTone>(initial.tone);
  const [vibrate, setVibrate] = useState(vibrateText(initial.vibrate));
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const r = await callJson<{ ring?: RingSettings; demo?: boolean }>("/api/push/ring", { method: "PUT", body: { everyMin: Number(every), times: Number(times), tone, vibrate: vibrateFrom(vibrate) } });
      if (!r.ok) return toast(r.error ?? "ما انحفظ", "error");
      if (r.data?.ring) {
        setEvery(String(r.data.ring.everyMin));
        setTimes(String(r.data.ring.times));
        setVibrate(vibrateText(r.data.ring.vibrate));
      }
      toast(r.data?.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظت إعدادات الرنين", r.data?.demo ? "info" : "success");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">القرار الأحمر بيضل ظاهر عالشاشة وبيهتز. إذا ما فتحته بيرجع يرنّ لحاله لحد ما تفتحه أو يخلص عدد المرات. وإنت نايم بيضل متل ما هو.</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="كل كم دقيقة">
          <Input type="number" min={1} step="1" dir="ltr" value={every} onChange={(e) => setEvery(e.target.value)} />
        </Field>
        <Field label="كم مرة بيرجع يرنّ">
          <Input type="number" min={0} step="1" dir="ltr" value={times} onChange={(e) => setTimes(e.target.value)} />
        </Field>
        <Field label="النغمة">
          <Select value={tone} onChange={(e) => setTone(e.target.value as RingTone)}>
            {RING_TONES.map((t) => (
              <option key={t} value={t}>
                {TONE_AR[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="الاهتزاز (ملّي ثانية: هزّة، وقفة، هزّة…)">
          <Input dir="ltr" value={vibrate} onChange={(e) => setVibrate(e.target.value)} />
        </Field>
        <Button size="sm" loading={busy} disabled={demo} onClick={() => void save()}>
          احفظ
        </Button>
      </div>
    </div>
  );
}
