"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import { PULL_DOERS, PULL_DOER_AR, type PullDoer } from "@/core/video-pull";

/**
 * «تسجيل الفيديوهات الجاهزة» (v7 · step 6, D260): the clock time of each doer's registration, three a day. Empty = that doer registers nothing. Owner only: for anybody else the panel asks, is refused and shows nothing.
 */
export function VideoPullPanel() {
  const { toast } = useToast();
  const [loaded, setLoaded] = useState(false);
  const [times, setTimes] = useState<Record<PullDoer, string>>({ muse: "", hermes: "", claude: "" });
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<{ day: string; doer: string; text: string }[]>([]);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/video-pull");
    if (!r.ok) return;
    const x = (await r.json()) as { times: Partial<Record<PullDoer, string>>; log?: { day: string; doer: string; text: string }[] };
    setLog(x.log ?? []);
    setTimes({ muse: x.times.muse ?? "", hermes: x.times.hermes ?? "", claude: x.times.claude ?? "" });
    setLoaded(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!loaded) return null;

  async function save() {
    const bad = PULL_DOERS.find((d) => times[d].trim() !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(times[d].trim()));
    if (bad) return toast(`وقت ${PULL_DOER_AR[bad]} لازم يكون بهالشكل ساعة:دقيقة (مثلاً 07:05)، أو فضّي الخانة`, "error");
    setBusy(true);
    try {
      const body = { times: Object.fromEntries(PULL_DOERS.map((d) => [d, times[d].trim() || null])) };
      const r = await safeFetch("/api/video-pull", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت أوقات التسجيل", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">تسجيل الفيديوهات الجاهزة</p>
      <p className="text-base text-fg-muted">مش كل ربع ساعة: الموقع بيسجّل اللي خلّصو كل واحد مرة باليوم، بوقت بتكتبو أنت (آخر دوام كل واحد). اترك الخانة فاضية وهداك الواحد ما بيسجّل شي. لحد ما ينفتح باب «المشهد» التسجيل بيمرّ بلا ما يسجّل، وبيحكي ليش.</p>
      <div className="flex flex-wrap items-end gap-3">
        {PULL_DOERS.map((d) => (
          <Field key={d} label={`وقت تسجيل ${PULL_DOER_AR[d]}`}>
            <Input dir="ltr" placeholder="HH:MM" value={times[d]} onChange={(e) => setTimes((t) => ({ ...t, [d]: e.target.value }))} />
          </Field>
        ))}
      </div>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
      <div className="space-y-2">
        <p className="text-base font-semibold text-fg">سجل شغل كل واحد (آخر دوام)</p>
        {log.length ? log.map((e) => <p key={`${e.day}-${e.doer}`} className="text-base text-fg-muted">{e.text}</p>) : <p className="text-base text-fg-muted">لسا ما انكتب سجل: بينكتب بوقت التسجيل اللي كتبتو فوق.</p>}
      </div>
    </Panel>
  );
}
