"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { VerdictLayers } from "@/components/videos/verdict-layers";
import { safeFetch } from "@/lib/call";
import type { GroupVerdictRow } from "@/server/video-verdict-plan";

export interface VerdictAnswer {
  gate: string | null;
  stale: boolean;
  capped: boolean;
  total: number;
  counts: {
    success: number;
    wronged: number;
    failed: number;
    none: number;
    stop: number;
    stopHeld: number;
  };
  groups: GroupVerdictRow[];
}

const nf = new Intl.NumberFormat("en-US");

/** asks the read-only door for the verdicts of the real numbers; `null` when it failed (the reason is already told) */
export async function askVerdicts(
  toast: (m: string, t: "error" | "info" | "success") => void,
): Promise<VerdictAnswer | null> {
  const r = await safeFetch("/api/videos/verdict/try", { method: "POST" });
  const d = (await r.json().catch(() => ({}))) as Partial<VerdictAnswer> & {
    error?: string;
  };
  if (!r.ok) {
    toast(d.error ?? "ما قدرنا نجيب الحكم", "error");
    return null;
  }
  return {
    gate: d.gate ?? null,
    stale: !!d.stale,
    capped: !!d.capped,
    total: d.total ?? 0,
    counts: d.counts ?? {
      success: 0,
      wronged: 0,
      failed: 0,
      none: 0,
      stop: 0,
      stopHeld: 0,
    },
    groups: d.groups ?? [],
  };
}

/** the counts in one line, then the two layers */
export function VerdictAnswerView({ answer }: { answer: VerdictAnswer }) {
  return (
    <div className="space-y-3">
      <div aria-live="polite" className="space-y-3">
        {answer.gate ? (
          <p className="text-base text-warn">{answer.gate}</p>
        ) : null}
        {answer.stale ? (
          <p className="text-sm text-warn">
            أرقام ميتا قديمة: الحكم تقريبي، وجولة الليل ما بتنفّذ عليها.
          </p>
        ) : null}
        {!answer.gate ? (
          <p className="text-base text-fg">
            {nf.format(answer.total)} مجموعة · ناجح{" "}
            {nf.format(answer.counts.success)} · مظلوم{" "}
            {nf.format(answer.counts.wronged)} · فاشل{" "}
            {nf.format(answer.counts.failed)} · بلا حكم{" "}
            {nf.format(answer.counts.none)}
            {answer.counts.stop
              ? ` · رح ينوقّف ${nf.format(answer.counts.stop)}`
              : ""}
            {answer.counts.stopHeld
              ? ` · ${nf.format(answer.counts.stopHeld)} ضلّوا لأنو المجموعة بدها تبقى فيها فيديوهات`
              : ""}
          </p>
        ) : null}
      </div>
      {answer.capped ? (
        <p className="text-sm text-fg-muted">
          فيه مجموعات أكتر من اللي انعرض: أول {nf.format(answer.groups.length)}.
        </p>
      ) : null}
      <VerdictLayers groups={answer.groups} />
    </div>
  );
}

/**
 * «الحكم بالألوان» (الإعلانات ← الفيديوهات): the two layers on the real numbers, by the owner's rules. A press reads (the read is heavy, so it is never drawn with the page); it changes nothing and stops nothing.
 * Groups on top (running green · stopped red), the videos of a pressed group under it (success green · wronged orange · failed red), each with its «why».
 */
export function VerdictPanel({ canRun }: { canRun: boolean }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<VerdictAnswer | null>(null);
  async function load() {
    setBusy(true);
    try {
      setAnswer(await askVerdicts(toast));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <p className="text-base text-fg-muted">
        المجموعة الشغّالة ناجحة (أخضر) والموقّفة فاشلة (أحمر). جوّا كل مجموعة
        فيديوهاتها: ناجح أخضر، مظلوم برتقالي، فاشل أحمر، وتحت كل واحد «ليش؟»
        بأرقامو. الحكم من قواعدك (القواعد ← حكم الفيديوهات) وهون بس بيتعرض: ما
        بيوقّف شي.
      </p>
      {canRun ? (
        <Button loading={busy} onClick={() => void load()}>
          {answer ? "حدّث الحكم" : "اعرض الحكم"}
        </Button>
      ) : (
        <p className="text-sm text-fg-muted">الحكم بيطلع للمالك.</p>
      )}
      {answer ? <VerdictAnswerView answer={answer} /> : null}
    </div>
  );
}
