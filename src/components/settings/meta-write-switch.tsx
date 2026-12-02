"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import type { WriteModeView } from "@/server/write-mode";

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/**
 * «الكتابة على ميتا · تجريبي / حقيقي» (T5 · D144) on the Meta card. The default is «تجريبي»: every decision is recorded and nothing reaches Meta. «حقيقي» opens only from here:
 * a confirmation window (a tick that he tried it on the test ad account), a Meta key saved, and then it is saved with his name and the time. Going back to «تجريبي» is one press.
 * The page never calls Meta.
 */
export function MetaWriteSwitch() {
  const { toast } = useToast();
  const [view, setView] = useState<WriteModeView | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [tested, setTested] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await safeFetch("/api/meta-write-mode", { cache: "no-store" });
    if (!r.ok) return setFailed(true);
    setFailed(false);
    setView((await r.json()) as WriteModeView);
  }, []);
  useEffect(() => {
    load().catch(() => setFailed(true));
  }, [load]);

  async function send(mode: "dry_run" | "live") {
    setBusy(true);
    try {
      const r = await safeFetch("/api/meta-write-mode", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(mode === "live" ? { mode, testedOnTestAccount: tested } : { mode }) });
      const d = (await r.json().catch(() => ({}))) as WriteModeView & { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ، جرّب كمان مرة", "error");
      setView(d);
      setAsking(false);
      setTested(false);
      toast(mode === "live" ? "انفتحت الكتابة الحقيقية" : "رجعت تجريبية", "success");
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="text-sm text-danger">ما قدرت أجيب وضع الكتابة — حدّث الصفحة.</p>;
  if (!view) return null;
  const live = view.mode === "live";
  return (
    <div className="space-y-2 border-t border-border pt-3" id="meta-write">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-base font-semibold text-fg">الكتابة على ميتا</p>
        <Pill tone={live ? "warn" : "ok"}>{live ? "حقيقي" : "تجريبي"}</Pill>
      </div>
      <p className={live ? "flex items-start gap-1.5 text-base text-warn" : "flex items-start gap-1.5 text-base text-fg-muted"} role="status">
        {live ? <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />}
        <span>
          {live ? "حقيقي — كل قرار موافق عليه بيوصل لميتا فعلاً." : "تجريبي — كل قرار بيتسجّل شو كان رح ينبعت، وما بيوصل لميتا. هاد الوضع الأساسي."}
          {live && view.confirmedAt ? ` فتحتها${view.by ? ` (${view.by})` : ""} ${when(view.confirmedAt)}.` : ""}
        </span>
      </p>
      {live ? (
        <Button size="sm" variant="secondary" loading={busy} onClick={() => void send("dry_run")}>
          رجّعها تجريبي
        </Button>
      ) : (
        <>
          <Button size="sm" variant="secondary" disabled={!view.hasToken} onClick={() => setAsking(true)}>
            افتح الكتابة الحقيقية
          </Button>
          {!view.hasToken ? <p className="text-sm text-fg-muted">الصق مفتاح ميتا فوق أول، وبعدين بتقدر تفتحها.</p> : null}
        </>
      )}
      <Modal open={asking} title="فتح الكتابة الحقيقية على ميتا" onClose={() => (busy ? undefined : setAsking(false))}>
        <div className="space-y-3">
          <p className="text-base leading-7 text-fg">بعد هيك القرارات اللي بتوافق عليها (إيقاف، تخفيض، زيادة، إنشاء حملة) بتنكتب على ميتا بجد. الإيقاف والتخفيض الأوتوماتيكي كمان. زيادة الصرف والإنشاء بيضلوا بموافقتك من الموقع.</p>
          <Checkbox label="جرّبت على الحساب التجريبي وشفت الكتابة اشتغلت" checked={tested} onChange={(e) => setTested(e.target.checked)} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button size="md" loading={busy} disabled={!tested} onClick={() => void send("live")}>
              أيوه، افتحها
            </Button>
            <Button size="md" variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
              لا، خليها تجريبي
            </Button>
          </div>
          <p className="text-sm text-fg-muted">بتنحفظ باسمك ووقتها، وبتقدر ترجّعها تجريبي بضغطة.</p>
        </div>
      </Modal>
    </div>
  );
}
