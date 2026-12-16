"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import { isUnprotected, PERMISSION_AR, UNPROTECTED_FIX, UNPROTECTED_WARNING } from "@/core/account-permission";
import type { AccountPermissionView } from "@/server/account-permission";

type Listing = { accounts: AccountPermissionView[]; siteLive: boolean };

/**
 * «إذن كل حساب إعلاني» on the Meta card (step 11). A new account starts «قراءة»: nothing is ever written to it. A write reaches Meta only when the site's switch is «حقيقي» AND the account is «قراءة وكتابة».
 * Changing it is the owner's, asks one confirmation, is logged, and is undone by pressing the other button. While real writing is still «تجريبي», the first press that makes an account writable asks in the same window to open it.
 */
export function AccountPermissions() {
  const { toast } = useToast();
  const [list, setList] = useState<Listing | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<AccountPermissionView | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await callJson<Listing>("/api/ad-accounts", { cache: "no-store" });
    if (!r.ok || !r.data) return setFailed(true);
    setFailed(false);
    setList(r.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function setHidden(a: AccountPermissionView, hidden: boolean) {
    setBusy(true);
    try {
      const r = await callJson("/api/ad-accounts/" + encodeURIComponent(a.metaId) + "/hidden", { method: "POST", body: { hidden } });
      if (!r.ok) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      toast(hidden ? "اتخبّى الحساب من صفحة الإعلانات" : "رجع الحساب لصفحة الإعلانات", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function change(a: AccountPermissionView) {
    const to = a.permission === "write" ? "read" : "write";
    setBusy(true);
    try {
      const r = await callJson("/api/ad-accounts/" + encodeURIComponent(a.metaId) + "/permission", { method: "POST", body: { permission: to, confirmed: true, openRealWriting: to === "write" && !list?.siteLive } });
      if (!r.ok) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      setAsking(null);
      toast(to === "write" ? "صار الحساب «قراءة وكتابة»" : "رجع الحساب «قراءة»", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="text-sm text-danger">ما قدرت أجيب أذونات الحسابات — حدّث الصفحة.</p>;
  if (!list || !list.accounts.length) return null;
  const goingWrite = asking?.permission === "read";
  return (
    <div className="space-y-2 border-t border-border pt-3" id="account-permissions">
      <p className="text-base font-semibold text-fg">إذن كل حساب إعلاني</p>
      <p className="text-base text-fg-muted">الكتابة على ميتا بتوصل بس للحسابات اللي إذنها «قراءة وكتابة» وكمان لما الكتابة الحقيقية تكون مفتوحة. الحساب الجديد بيبدأ «قراءة».</p>
      <ul className="space-y-2">
        {list.accounts.map((a) => (
          <li key={a.metaId} className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-base text-fg">{a.name}{a.hidden ? <span className="ms-2 text-sm text-fg-muted">(مخبّى)</span> : null}</span>
              <Pill tone={a.permission === "write" ? "warn" : "ok"}>{PERMISSION_AR[a.permission]}</Pill>
              <Button size="sm" variant="secondary" onClick={() => setAsking(a)}>
                {a.permission === "write" ? "رجّعه قراءة" : "خلّيه قراءة وكتابة"}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} confirm={a.hidden ? undefined : `خبّي «${a.name}» من صفحة الإعلانات ومن الأرقام (صرفه بيطلع من مجاميعك)؟`} onClick={() => void setHidden(a, !a.hidden)}>
                {a.hidden ? "رجّعو لصفحة الإعلانات" : "خبّيه من الإعلانات"}
              </Button>
            </div>
            {isUnprotected(a.permission, a.liveAds) ? (
              <p className="text-base leading-7 text-warn" role="status">
                {UNPROTECTED_WARNING} ({a.liveAds === 1 ? "إعلان واحد شغّال" : `${a.liveAds} إعلانات شغّالة`}). {UNPROTECTED_FIX}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <Modal open={asking !== null} title={goingWrite ? "السماح بالكتابة على الحساب" : "رجوع الحساب لقراءة بس"} onClose={() => (busy ? undefined : setAsking(null))}>
        {asking ? (
          <div className="space-y-3">
            <p className="text-base leading-7 text-fg">
              {goingWrite
                ? `الحساب «${asking.name}» بيصير «قراءة وكتابة»: القرارات الموافق عليها بتنكتب عليه على ميتا بجد. أول تغيير عليه بيتجرّب لحاله قبل ما ينبعت. زيادة الصرف والإنشاء بيضلوا بموافقتك.`
                : `الحساب «${asking.name}» بيرجع «قراءة»: ما بينكتب عليه شي، حتى الإيقاف الأوتوماتيكي.`}
            </p>
            {goingWrite && !list.siteLive ? <p className="text-base leading-7 text-warn">الكتابة الحقيقية لسا «تجريبي»: بنفس هالتأكيد بتنفتح للموقع كله (بتنحفظ باسمك ووقتها).</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button size="md" loading={busy} onClick={() => void change(asking)}>
                أيوه، أكّد
              </Button>
              <Button size="md" variant="secondary" disabled={busy} onClick={() => setAsking(null)}>
                لا
              </Button>
            </div>
            <p className="text-sm text-fg-muted">بينسجّل باسمك، وبتقدر ترجّعه بضغطة.</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
