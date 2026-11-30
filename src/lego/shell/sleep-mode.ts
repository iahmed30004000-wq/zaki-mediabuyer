"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { callJson } from "@/lib/call";

interface ModeAnswer {
  mode?: "awake" | "asleep";
  schedule?: { enabled?: boolean };
  demo?: boolean;
  error?: string;
}

/**
 * صاحي / نايم, in the «⋯» of the header (v6 · P5). One line that says which one he is now and flips to the other. Awake: jobs run and urgent decisions ring. Asleep: nothing rings, what needs him waits for
 * the morning card, and only the jobs he whitelisted run. The state is read when the menu opens (one small request; until it answers the line is not drawn). Flipping while a schedule is on switches the
 * schedule off (the switch is his last word), and says so.
 */
export function useSleepMode(active: boolean, say: (message: string) => void) {
  const [mode, setMode] = useState<"awake" | "asleep" | null>(null);
  const [scheduled, setScheduled] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    let alive = true;
    void callJson<ModeAnswer>("/api/mode", { cache: "no-store" }).then((r) => {
      if (!alive || !r.ok || !r.data?.mode) return;
      setMode(r.data.mode);
      setScheduled(!!r.data.schedule?.enabled);
    });
    return () => {
      alive = false;
    };
  }, [active]);

  async function flip() {
    if (!mode) return;
    const next = mode === "awake" ? "asleep" : "awake";
    const r = await callJson<ModeAnswer>("/api/mode", { method: "PUT", body: { mode: next, ...(scheduled ? { schedule: { enabled: false } } : {}) } });
    if (!r.ok) return say(r.error ?? "صار خطأ");
    if (r.data?.demo) return say("بالوضع التجريبي: الزر ما بيغيّر شي");
    say(next === "awake" ? "صاحي — الشغل بيمشي والقرارات المهمة بترنّ" : "نايم — ما في رنين، والمهم بيستنى للصبح");
    router.refresh();
  }

  return { mode, flip };
}
