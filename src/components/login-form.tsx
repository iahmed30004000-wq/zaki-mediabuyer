"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { safeNext } from "@/core/auth-guards";
import { safeFetch } from "@/lib/call";
import { Input } from "@/components/ui/input";

/** what the program (windows/preload.js) gives the site's own pages: «ادخل من المتصفح» (D337). A browser has no `zakiDesktop`, so the button is not drawn there. */
interface DesktopSignIn {
  signInWithBrowser: () => Promise<{ state: "ok" | "cancelled" | "denied" | "error"; message?: string }>;
  cancelBrowserSignIn: () => Promise<boolean>;
}
const desktopBridge = (): DesktopSignIn | null => {
  const b = (typeof window === "undefined" ? undefined : (window as unknown as { zakiDesktop?: Partial<DesktopSignIn> }).zakiDesktop) ?? null;
  return b && typeof b.signInWithBrowser === "function" && typeof b.cancelBrowserSignIn === "function" ? (b as DesktopSignIn) : null;
};

/** The sign-in card. On a brand-new system it says so, and the first sign-in creates the owner. */
export function LoginForm({ next }: { next: string }) {
  const [first, setFirst] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inProgram, setInProgram] = useState(false);
  const [waiting, setWaiting] = useState(false);
  // the first look at «is there any account» has answered (the browser button is drawn after it, so it never flashes on a first run)
  const [ready, setReady] = useState(false);

  useEffect(() => setInProgram(desktopBridge() !== null), []);

  async function viaBrowser() {
    const b = desktopBridge();
    if (!b) return;
    setWaiting(true);
    setError(null);
    const r = await b.signInWithBrowser().catch(() => ({ state: "error" as const, message: "ما قدرنا نفتح المتصفح" }));
    setWaiting(false);
    if (r.state === "ok") location.href = safeNext(next);
    else if (r.state === "denied") setError("ما انربط شي (قلت «لا»). بتقدر تجرّب من جديد أو تدخل بالإيميل.");
    else if (r.state === "error") setError(r.message ?? "صار خطأ، جرّب كمان مرة");
  }

  useEffect(() => {
    fetch("/api/auth/login").then((r) => r.json()).then((d: { hasUsers: boolean }) => setFirst(!d.hasUsers))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  return (
    <form
      className="space-y-3 rounded-card border border-border bg-surface-1 p-5 shadow-card"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await safeFetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, ...(invite ? { invite } : {}) }) });
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setBusy(false);
        if (r.ok) location.href = safeNext(next);
        else setError(d.error ?? "صار خطأ");
      }}
    >
      {inProgram && ready && !first && invite === null ? (
        <div className="space-y-2">
          <Button type="button" block size="lg" disabled={waiting || busy} onClick={() => void viaBrowser()}>
            {waiting ? "عم ننتظر المتصفح…" : "ادخل من المتصفح"}
          </Button>
          {waiting ? (
            <>
              <p className="text-sm text-fg-muted">فتحنا المتصفح: اضغط «افتح البرنامج» هناك وارجع هون. لو ما انفتح، اضغط «لا، خلّيني بالإيميل» وجرّب من جديد.</p>
              <Button type="button" variant="ghost" size="sm" block onClick={() => void desktopBridge()?.cancelBrowserSignIn()}>
                لا، خلّيني بالإيميل
              </Button>
            </>
          ) : (
            <p className="text-sm text-fg-muted">بيفتح المتصفح اللي عندك، وبتدخل منو بدون ما تكتب كلمة سر هون.</p>
          )}
          {/* the e-mail and password stay, under it, as the other way in */}
          <p className="border-t border-border pt-3 text-sm font-semibold text-fg-muted">أو بالإيميل وكلمة السر:</p>
        </div>
      ) : null}
      <div>
        <h1 className="text-base font-bold text-fg">{first ? "اعمل حساب المالك" : invite !== null ? "أول دخول بدعوة" : "أهلين"}</h1>
        <p className="text-sm text-fg-muted">{first ? "أول مرة: الإيميل وكلمة السر اللي بتكتبهم هلأ بيصيروا حساب المالك." : invite !== null ? "اكتب الرمز اللي أعطاك ياه المالك، واختار كلمة سرك (8 أحرف على الأقل). الرمز بينفع مرة وحدة." : "سجّل دخول لتكمّل."}</p>
      </div>
      <label className="block space-y-1">
        <span className="text-sm font-medium text-fg-muted">الإيميل</span>
        <Input type="email" dir="ltr" autoComplete="username" required disabled={waiting} value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium text-fg-muted">{invite !== null ? "كلمة سرك الجديدة" : "كلمة السر"} {first || invite !== null ? "(8 أحرف على الأقل)" : ""}</span>
        <Input type="password" dir="ltr" disabled={waiting} autoComplete={first || invite !== null ? "new-password" : "current-password"} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {invite !== null ? (
        <label className="block space-y-1">
          <span className="text-sm font-medium text-fg-muted">رمز الدعوة</span>
          <Input dir="ltr" autoComplete="one-time-code" required placeholder="XXXX-XXXX-XXXX-XXXX" value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())} className="tabular-nums tracking-wider" />
        </label>
      ) : null}
      {error ? <p className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{error}</p> : null}
      <Button type="submit" disabled={busy || waiting} block variant={inProgram && ready && !first && invite === null ? "secondary" : "primary"}>
        {first ? "اعمل الحساب وادخل" : invite !== null ? "ثبّت كلمة السر وادخل" : "ادخل"}
      </Button>
      {!first ? (
        <Button variant="ghost" size="sm" block onClick={() => setInvite(invite === null ? "" : null)}>
          {invite === null ? "عندي رمز دعوة من المالك" : "عندي كلمة سر — رجّعني"}
        </Button>
      ) : null}
    </form>
  );
}
