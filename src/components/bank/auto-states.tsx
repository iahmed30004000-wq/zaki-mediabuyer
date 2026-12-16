"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { callJson } from "@/lib/call";

const TRIED = "bank.states.tried";
const STALE_MS = 60 * 60_000;
const GAP_MS = 10 * 60_000;

/**
 * The bank's states count themselves (D347, the owner's order: not by pressing «حدّث الحالات»): when the owner opens the page and the last count is older than an hour (or never), the page asks the site to count once, then draws again.
 * Only the owner (the door is his), at most one try every ten minutes on this device; the site keeps its own ten-minute gap for these automatic asks (`?auto=1`, from any tab or device) and its own one-at-a-time lock; the owner's button is never held back. A failure is a quiet line, not an error page. Nothing runs when nobody opens the page.
 */
export function AutoStates({ canRun, livesAt, nowMs }: { canRun: boolean; livesAt: string | null; nowMs: number }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "counting" | "failed">("idle");
  const stale = livesAt === null || nowMs - Date.parse(livesAt) > STALE_MS;
  useEffect(() => {
    if (!canRun || !stale) return;
    try {
      const last = Number(window.sessionStorage.getItem(TRIED) ?? "0");
      if (Date.now() - last < GAP_MS) return;
      window.sessionStorage.setItem(TRIED, String(Date.now()));
    } catch {
      /* storage closed: one try per page load */
    }
    let alive = true;
    // a start that waits for the next tick keeps the draw above clean
    const t = setTimeout(() => {
      setState("counting");
      void callJson<{ skipped?: boolean }>("/api/bank/states?auto=1", { method: "POST" }).then((r) => {
        if (!alive) return;
        setState(r.ok ? "idle" : "failed");
        if (r.ok && !r.data?.skipped) router.refresh();
      });
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [canRun, stale, router]);
  if (state === "counting") return <p role="status" className="text-base text-fg-muted">عم نحسب حالات الفيديوهات…</p>;
  if (state === "failed") return <p className="text-base text-warn">ما قدرنا نحسب الحالات هلق (بنجرّب مرة تانية بعد شوي).</p>;
  return null;
}
