"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { LINE_GENERAL, LINE_GENERAL_WORDS } from "@/core/business-lines";
import { callJson } from "@/lib/call";

export interface LinesPickProps {
  jobKey: string;
  /** the keys the task carries now (a hidden or merged one stays where it is) */
  lines: string[];
  /** the lines on offer (not hidden, not merged), in the owner's order */
  offered: { key: string; nameAr: string }[];
  /** the names of the lines it carries that are no longer on offer */
  kept: { key: string; nameAr: string }[];
}

/** «الخط»: the business lines the task works for, or «عام» where it serves them all. A line is a label: picking one starts, stops and changes nothing. A task with no line is never given one by the site. */
export function LinesPick({ jobKey, lines, offered, kept }: LinesPickProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [picked, setPicked] = useState<string[]>(lines);
  const [busy, setBusy] = useState(false);
  const general = picked.includes(LINE_GENERAL);
  const toggle = (k: string) => setPicked(picked.includes(k) ? picked.filter((x) => x !== k) : [...picked.filter((x) => x !== LINE_GENERAL), k]);
  const dirty = JSON.stringify([...picked].sort()) !== JSON.stringify([...lines].sort());

  async function save() {
    setBusy(true);
    const r = await callJson(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", body: { lines: picked } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    toast("انحفظ", "success");
    router.refresh();
  }

  return (
    <fieldset className="space-y-2 rounded-card border border-border bg-surface-1 p-4" data-tour="task-lines">
      <legend className="px-1 font-display text-base font-extrabold text-fg">الخط</legend>
      {offered.length || kept.length ? (
        <div className="flex flex-wrap gap-x-4">
          {[...offered, ...kept.filter((k) => !offered.some((o) => o.key === k.key))].map((l) => (
            <Checkbox key={l.key} label={l.nameAr} checked={picked.includes(l.key)} disabled={general} onChange={() => toggle(l.key)} />
          ))}
          <Checkbox label={LINE_GENERAL_WORDS} checked={general} onChange={() => setPicked(general ? [] : [LINE_GENERAL])} />
        </div>
      ) : (
        <p className="text-base text-fg-muted">ما في خطوط لسا. بتكتبها من الإعدادات ← متقدّم ← خطوط العمل.</p>
      )}
      <Button size="sm" loading={busy} disabled={!dirty} onClick={() => void save()}>
        احفظ
      </Button>
    </fieldset>
  );
}
