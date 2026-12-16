"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { safeFetch } from "@/lib/call";
import type { AppSignInAsk } from "@/lib/app-sign-in";

/** The one question of «ادخل من المتصفح»: the program that opened this page is asking to be signed in as this person. */
export function AppSignInConsent({ name, ask, demo }: { name: string | null; ask: AppSignInAsk | null; demo: boolean }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | "yes" | "no">(null);
  const [error, setError] = useState<string | null>(null);

  if (demo) return <p className="rounded-card border border-border bg-surface-1 p-5 text-sm text-fg-muted shadow-card">الموقع بلا تسجيل دخول، فما في شي نربطو.</p>;
  if (!ask) {
    return (
      <div className="space-y-2 rounded-card border border-border bg-surface-1 p-5 shadow-card">
        <h1 className="text-base font-bold text-fg">الطلب مش صالح</h1>
        <p className="text-sm text-fg-muted">هالصفحة بتنفتح من زر «ادخل من المتصفح» ببرنامج Zaki Tasks. ما صار شي. ارجع للبرنامج واضغط الزر من جديد.</p>
      </div>
    );
  }

  async function answer(allow: boolean) {
    if (!ask) return;
    setBusy(true);
    setError(null);
    const r = await safeFetch("/api/auth/app-sign-in/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...ask, allow }) });
    const d = (await r.json().catch(() => ({}))) as { redirectTo?: string; error?: string };
    if (!r.ok || !d.redirectTo) {
      setBusy(false);
      setError(d.error ?? "صار خطأ، جرّب كمان مرة");
      return;
    }
    setDone(allow ? "yes" : "no");
    // the browser goes to the program's own address on this machine; the program takes it from there
    location.href = d.redirectTo;
  }

  if (done) {
    return (
      <div className="space-y-2 rounded-card border border-border bg-surface-1 p-5 shadow-card">
        <h1 className="text-base font-bold text-fg">{done === "yes" ? "تمام، رجّعناك للبرنامج" : "ما صار شي"}</h1>
        <p className="text-sm text-fg-muted">{done === "yes" ? "إذا ما انفتح البرنامج لحالو، ارجع إلو وبتلاقيه مسجّل دخول. بتقدر تسكّر هالصفحة." : "ما انربط شي. بتقدر تسكّر هالصفحة."}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-card border border-border bg-surface-1 p-5 shadow-card">
      <div>
        <h1 className="text-base font-bold text-fg">برنامج Zaki Tasks بدّه يدخل{name ? ` باسم ${name}` : ""}</h1>
        <p className="text-sm text-fg-muted">اضغط «افتح البرنامج» إذا إنت اللي فتحتو هلق على الكمبيوتر. ما بيحتاج كلمة سر، وبتقدر تسحب هالجهاز بأي وقت من الإعدادات ← الأجهزة.</p>
      </div>
      {error ? <p className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{error}</p> : null}
      <Button block disabled={busy} onClick={() => void answer(true)}>
        افتح البرنامج
      </Button>
      <Button variant="ghost" size="sm" block disabled={busy} onClick={() => void answer(false)}>
        لا، مش أنا
      </Button>
    </div>
  );
}
