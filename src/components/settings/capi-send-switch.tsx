"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import type { CapiSendView } from "@/server/capi-switch";

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/**
 * «إرسال أحداث الشراء لميتا» (T6 · D150) on the Meta card. Off is the default: the OMS is the one that tells Meta about purchases, and two senders on one pixel count every
 * purchase twice. It opens only from here, after he confirms exactly that, with a Meta key and a dataset saved; it is saved with his name and the time. Off is one press.
 * The page never calls Meta.
 */
export function CapiSendSwitch() {
  const { toast } = useToast();
  const [view, setView] = useState<CapiSendView | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await safeFetch("/api/capi-send", { cache: "no-store" });
    if (!r.ok) return setFailed(true);
    setFailed(false);
    setView((await r.json()) as CapiSendView);
  }, []);
  useEffect(() => {
    load().catch(() => setFailed(true));
  }, [load]);

  async function send(on: boolean) {
    setBusy(true);
    try {
      const r = await safeFetch("/api/capi-send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(on ? { on, understood } : { on }) });
      const d = (await r.json().catch(() => ({}))) as CapiSendView & { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ، جرّب كمان مرة", "error");
      setView(d);
      setAsking(false);
      setUnderstood(false);
      toast(on ? "انفتح الإرسال لميتا" : "انطفى الإرسال", "success");
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="text-sm text-danger">ما قدرت أجيب حالة الإرسال — حدّث الصفحة.</p>;
  if (!view) return null;
  const missing = !view.hasToken ? "الصق مفتاح ميتا فوق أول." : !view.hasDataset ? "اكتب معرّف مجموعة بيانات الأحداث فوق أول." : null;
  return (
    <div className="space-y-2 border-t border-border pt-3" id="capi-send">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-base font-semibold text-fg">إرسال أحداث الشراء لميتا</p>
        <Pill tone={view.on ? "warn" : "ok"}>{view.on ? "شغّال" : "مطفي"}</Pill>
      </div>
      <p className={view.on ? "flex items-start gap-1.5 text-base text-warn" : "flex items-start gap-1.5 text-base text-fg-muted"} role="status">
        {view.on ? <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />}
        <span>
          {view.on ? "شغّال — الموقع بيبعت لميتا كل شراء مؤكّد." : "مطفي — الـOMS هو اللي بيبلّغ ميتا عن الشراء، والموقع ما بيبعت شي. هاد الوضع الأساسي."}
          {view.on && view.source === "env" ? " (جاي من إعدادات الخادم القديمة، مش من ضغطتك.)" : ""}
          {view.on && view.source === "app" && view.confirmedAt ? ` شغّلته${view.by ? ` (${view.by})` : ""} ${when(view.confirmedAt)}.` : ""}
        </span>
      </p>
      {view.on ? (
        <Button size="sm" variant="secondary" loading={busy} onClick={() => void send(false)}>
          طفّيه
        </Button>
      ) : (
        <>
          <Button size="sm" variant="secondary" disabled={!!missing} onClick={() => setAsking(true)}>
            شغّل الإرسال
          </Button>
          {missing ? <p className="text-sm text-fg-muted">{missing}</p> : null}
        </>
      )}
      <Modal open={asking} title="تشغيل إرسال الشراء لميتا" onClose={() => (busy ? undefined : setAsking(false))}>
        <div className="space-y-3">
          <p className="text-base leading-7 text-fg">بعد هيك الموقع بيبعت لميتا كل شراء مؤكّد (ومعه تسليم أو مرتجع). إذا الـOMS كمان بيبعت نفس الأحداث، ميتا رح تعدّ كل شراء مرتين.</p>
          <Checkbox label="فهمت: لازم الـOMS يوقّف إرسال الشراء لميتا قبل ما أشغّل هاد" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button size="md" loading={busy} disabled={!understood} onClick={() => void send(true)}>
              أيوه، شغّله
            </Button>
            <Button size="md" variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
              لا، خليه مطفي
            </Button>
          </div>
          <p className="text-sm text-fg-muted">بينحفظ باسمك ووقته، وبتقدر تطفّيه بضغطة. كود التجربة (إذا كتبته) بيخلّي الأحداث تطلع «تجربة» عند ميتا بس.</p>
        </div>
      </Modal>
    </div>
  );
}
