"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { BRAINS, BRAIN_AR, brainOf, type Brain } from "@/core/brain";
import { safeFetch } from "@/lib/call";

const DOERS = [
  { key: "site", label: "الموقع — سيرفري (DeepSeek)", executor: "system" },
  { key: "claude", label: "Claude — بدها متصفح أحمد", executor: "claude_mcp" },
  { key: "muse", label: "ميوز — بدها متصفح", executor: "muse" },
  { key: "hermes", label: "هيرميز — سيرفرك", executor: "hermes" },
  { key: "n8n", label: "n8n — أتمتة ثابتة", executor: "n8n" },
] as const;

const LATE = [5, 15, 30, 60];

export interface Timing {
  flexible: boolean;
  lateMin: number | null;
  fallbackKey: string | null;
  priority: string;
  brain: string;
}

/** «مين ينفّذ» (A16) and how its time bends: each choice saves the task at once. */
export function DoerPick({ jobKey, doer, timing }: { jobKey: string; doer: string | null; timing: Timing }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const known = DOERS.some((d) => d.key === doer);

  async function pick(key: string) {
    const d = DOERS.find((x) => x.key === key);
    if (!d || key === doer) return;
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ assigneeKey: d.key, executor: d.executor }) });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast(`صارت عند: ${d.label}`, "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const brain: Brain | null = brainOf({ assigneeKey: doer, brain: timing.brain });

  /** «Claude باشتراكك» is a change of executor; the two others are the site's, with or without a question to Claude */
  async function think(next: Brain) {
    if (next === brain) return;
    if (next === "claude_sub") return pick("claude");
    if (doer !== "site") await pick("site");
    await save({ brain: next });
  }

  async function save(patch: Partial<Timing>) {
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(body.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-4">
      <Field label="مين ينفّذ">
        <Select value={known ? (doer as string) : ""} disabled={busy} onChange={(e) => void pick(e.target.value)}>
          {known ? null : <option value="">غيرهم</option>}
          {DOERS.map((d) => (
            <option key={d.key} value={d.key}>
              {d.label}
            </option>
          ))}
        </Select>
      </Field>
      {brain ? (
        <Field label="العقل">
          <Select value={brain} disabled={busy} onChange={(e) => void think(e.target.value as Brain)}>
            {BRAINS.map((b) => (
              <option key={b} value={b}>
                {BRAIN_AR[b]}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label="مرونة الوقت">
        <Select value={timing.flexible ? "flex" : String(timing.lateMin ?? 15)} disabled={busy} onChange={(e) => void save(e.target.value === "flex" ? { flexible: true, lateMin: null } : { flexible: false, lateMin: Number(e.target.value) })}>
          <option value="flex">مرنة — بتستنى دورها بنفس اليوم</option>
          {LATE.map((n) => (
            <option key={n} value={n}>{`بوقتها — لازم تبلّش خلال ${n} دقيقة`}</option>
          ))}
        </Select>
      </Field>
      {timing.flexible ? null : (
        <Field label="البديل">
          <Select value={timing.fallbackKey ?? ""} disabled={busy} onChange={(e) => void save({ fallbackKey: e.target.value || null })}>
            <option value="">بلا بديل — بتفوت</option>
            {DOERS.filter((d) => d.key !== doer && d.key !== "site").map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="الأولوية بالدور">
        <Select value={timing.priority} disabled={busy} onChange={(e) => void save({ priority: e.target.value })}>
          <option value="high">مستعجلة — قبل غيرها</option>
          <option value="normal">عادية</option>
          <option value="low">بتستنى</option>
        </Select>
      </Field>
    </div>
  );
}
