"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/mb/section";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import { MODE_AR, MODE_HINT, NEEDS_TRY, TRY_OLD, TRY_WORD, canSwitchTo, normalizeReport, type JobMode, type TryStep } from "@/core/job-mode";

export interface JobModeBarProps {
  jobKey: string;
  mode: JobMode;
  enabled: boolean;
  /** the steps' version now, and the last try-run (all null: none yet) */
  version: number;
  tryAt: string | null;
  tryOk: boolean | null;
  tryVersion: number | null;
  tryReport: unknown;
  /** the person may change the job (otherwise the bar only shows) */
  canControl: boolean;
}

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const TONE: Record<TryStep["kind"], string> = { read: "text-ok", failed: "text-danger", missing: "text-danger", would: "text-fg-muted", queue: "text-fg-muted", approval: "text-warn", after: "text-fg-muted" };

/**
 * At the top of a job's screen (T4 · D145): «عارض / منفّذ» in one tap, «جرّب» (the real reads, every write only shown — not a run), and «شغّل هلق». Going to «منفّذ» is refused with its reason until a try passed for these very steps.
 */
export function JobModeBar(p: JobModeBarProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<"mode" | "try" | "run" | null>(null);
  const [steps, setSteps] = useState<TryStep[]>(() => normalizeReport(p.tryReport));
  const [blocked, setBlocked] = useState<string | null>(null);
  const check = canSwitchTo("executor", { tryOk: p.tryOk, tryVersion: p.tryVersion, version: p.version });
  const stale = p.tryAt !== null && p.tryVersion !== null && p.tryVersion !== p.version;

  async function setMode(to: JobMode) {
    if (to === p.mode) return;
    setBusy("mode");
    setBlocked(null);
    const r = await callJson(`/api/jobs/${encodeURIComponent(p.jobKey)}/mode`, { method: "POST", body: { mode: to } });
    setBusy(null);
    if (!r.ok) return r.status === 409 ? setBlocked(r.error) : toast(r.error ?? "صار خطأ", "error");
    toast(`صارت ${MODE_AR[to]}`, "success");
    router.refresh();
  }

  async function tryIt() {
    setBusy("try");
    const r = await callJson<{ ok: boolean; summary: string; steps: TryStep[] }>(`/api/jobs/${encodeURIComponent(p.jobKey)}/try`, { method: "POST" });
    setBusy(null);
    if (!r.ok || !r.data) return toast(r.error ?? "صار خطأ", "error");
    setSteps(r.data.steps ?? []);
    setBlocked(null);
    toast(r.data.summary, r.data.ok ? "success" : "error");
    router.refresh();
  }

  async function runNow() {
    setBusy("run");
    const r = await callJson<{ routine?: string | null; created?: boolean; site?: boolean; status?: string }>(`/api/workflow/${encodeURIComponent(p.jobKey)}/run`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    toast(r.data?.site ? "الموقع عم ينفّذها هلق" : (r.data?.routine ?? (r.data?.created === false ? "في تشغيل منطلب من قبل" : "انطلب التشغيل")), "success");
    router.refresh();
  }

  return (
    <Panel className="space-y-3" id="job-mode">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-base font-bold text-fg">الوضع:</p>
        <Button size="sm" variant={p.mode === "viewer" ? "primary" : "secondary"} aria-pressed={p.mode === "viewer"} disabled={!p.canControl || busy !== null} onClick={() => void setMode("viewer")}>
          {MODE_AR.viewer}
        </Button>
        <Button size="sm" variant={p.mode === "confirm" ? "primary" : "secondary"} aria-pressed={p.mode === "confirm"} disabled={!p.canControl || busy !== null} onClick={() => void setMode("confirm")}>
          {MODE_AR.confirm}
        </Button>
        <Button size="sm" variant={p.mode === "executor" ? "primary" : "secondary"} aria-pressed={p.mode === "executor"} disabled={!p.canControl || busy !== null} onClick={() => void setMode("executor")}>
          {MODE_AR.executor}
        </Button>
        {p.canControl ? (
          <>
            <Button size="sm" variant="secondary" loading={busy === "try"} disabled={busy !== null} onClick={() => void tryIt()}>
              جرّب
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "run"} disabled={busy !== null || !p.enabled} onClick={() => void runNow()}>
              شغّل هلق
            </Button>
          </>
        ) : null}
      </div>
      <p className="text-sm leading-6 text-fg-muted">{MODE_HINT[p.mode]}</p>
      {blocked ? (
        <p role="alert" className="text-base font-semibold text-warn">
          {blocked}
        </p>
      ) : p.mode === "viewer" && !check.ok ? (
        <p className="text-sm text-fg-muted">{p.tryAt === null ? NEEDS_TRY : stale ? TRY_OLD : check.why}</p>
      ) : null}
      {p.tryAt ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface-2 p-3">
          <p className="text-base font-semibold text-fg">
            <span className="rounded-md border border-border px-1.5 text-sm text-fg-muted">تجربة</span> آخر تجربة {when(p.tryAt)}: {p.tryOk ? "نجحت" : "ما نجحت"}
            {stale ? " (المهمة تغيّرت بعدها)" : ""}
          </p>
          <ul className="space-y-1.5">
            {steps.map((s) => (
              <li key={s.id} className="text-sm leading-6">
                <span className={`font-semibold ${TONE[s.kind]}`}>{TRY_WORD[s.kind]}</span> — {s.label}
                <span className="block text-fg-muted">{s.note}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-fg-muted">التجربة بتقرا بس: ما بتكتب ولا بتبعت ولا بتنحسب بجدول التشغيلات.</p>
        </div>
      ) : (
        <p className="text-sm text-fg-muted">لسا ما جرّبتها. «جرّب» بتقرا بجد وبتورّيك شو كان رح ينعمل، بدون ما تنفّذ.</p>
      )}
    </Panel>
  );
}
