"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { agoWords } from "@/core/bell";
import { callJson } from "@/lib/call";

export interface DeviceView {
  id: string;
  label: string;
  /** minutes since the program was last used */
  idleMin: number;
  /** days since it signed in */
  sinceDays: number;
  current: boolean;
}

/** «الأجهزة»: the programs of this person that are signed in through the browser, each with «سحب». Pulling asks twice (the kit's two-step button). */
export function AppDevices({ devices }: { devices: DeviceView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pull(id: string) {
    setBusy(id);
    setError(null);
    const r = await callJson(`/api/app-devices/${id}`, { method: "DELETE" });
    setBusy(null);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }

  if (devices.length === 0) return null;
  return (
    <section aria-label="الأجهزة" className="space-y-2 rounded-card border border-border bg-surface-1 px-4 py-3">
      <div>
        <p className="text-base font-extrabold text-fg">الأجهزة</p>
        <p className="text-sm text-fg-muted">البرامج اللي دخلت باسمك من المتصفح. «سحب» بيطلّع الجهاز فوراً وبيحتاج يدخل من جديد.</p>
      </div>
      <ul className="divide-y divide-border">
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold text-fg">
                {d.label}
                {d.current ? <span className="ms-2 text-sm font-medium text-fg-muted">(هاد الجهاز)</span> : null}
              </p>
              <p className="text-sm text-fg-muted">
                آخر استخدام: {agoWords(d.idleMin)} · دخل {d.sinceDays < 1 ? "اليوم" : agoWords(d.sinceDays * 1440)}
              </p>
            </div>
            <Button size="sm" variant="secondary" loading={busy === d.id} confirm={d.current ? "تسحب هاد الجهاز وتطلّع منو؟" : "تسحبو؟"} onClick={() => void pull(d.id)}>
              سحب
            </Button>
          </li>
        ))}
      </ul>
      {error ? <p className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{error}</p> : null}
    </section>
  );
}
