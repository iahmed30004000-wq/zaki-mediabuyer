"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/**
 * «ممكن تنعاد بأمان» per step (v7 · step 3-B): the owner marks a step that can be done twice with no harm. Only then, and only on a task that is green, may Claude do the step again when it stops. Off for every step until he
 * ticks it; the mark is his alone (an agent cannot set it).
 */
export function SafeTwice({ jobKey, steps, marked, canEdit, green }: { jobKey: string; steps: { id: string; label: string }[]; marked: string[]; canEdit: boolean; green: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [on, setOn] = useState<string[]>(marked);
  if (!steps.length) return null;

  async function flip(id: string, next: boolean) {
    const r = await safeFetch("/api/tasks/safe-twice", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ job: jobKey, node: id, on: next }) });
    const b = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
    setOn(next ? [...on, id] : on.filter((x) => x !== id));
    router.refresh();
  }

  return (
    <div className="space-y-1">
      <p className="text-base font-semibold text-fg">خطوات ممكن تنعاد بأمان</p>
      <p className="text-base text-fg-muted">{green ? "لو وقفت خطوة منهم، Claude ممكن ينفّذها من جديد. الباقي بيدوّر على السبب بس وبيستنى قرارك." : "المهمة هاي مش خضرا: ولا خطوة منها بتنعاد لحالها."}</p>
      {steps.map((s) => (
        <div key={s.id}>
          <Checkbox label={s.label} checked={on.includes(s.id)} disabled={!canEdit || !green} onChange={(e) => void flip(s.id, e.target.checked)} />
        </div>
      ))}
    </div>
  );
}
