"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

interface DesktopBridge {
  version: () => Promise<string | null>;
  check: () => Promise<{ state: "latest" | "available" | "error" | "source"; current: string; latest: string | null } | null>;
}

/** what the program (windows/preload.js) gives the site's own pages, and only them: the version it runs and a check for an update */
const bridge = (): DesktopBridge | null => {
  const b = (typeof window === "undefined" ? undefined : (window as unknown as { zakiDesktop?: DesktopBridge }).zakiDesktop) ?? null;
  return b && typeof b.version === "function" && typeof b.check === "function" ? b : null;
};

/**
 * «برنامج الكمبيوتر»: shown ONLY inside the Windows program (a browser has no `zakiDesktop`, so nothing is drawn): the version it runs and a button that looks for a newer one. When there is one the program asks in its own
 * window («نزّل» · «ركّب»): nothing is downloaded or installed from here.
 */
export function DesktopApp() {
  const [version, setVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    const b = bridge();
    if (!b) return;
    let on = true;
    void b.version().then((v) => on && setVersion(v), () => undefined);
    return () => {
      on = false;
    };
  }, []);

  if (!version) return null;

  async function check() {
    const b = bridge();
    if (!b) return;
    setBusy(true);
    setSaid(null);
    try {
      const r = await b.check();
      setSaid(!r ? "ما قدرنا ندوّر" : r.state === "latest" ? "عندك آخر نسخة." : r.state === "available" ? `في نسخة أحدث (${r.latest ?? ""}): جاوب على السؤال اللي طلع بنافذة البرنامج.` : r.state === "source" ? "هاد تشغيل تجريبي من المصدر: ما في تحديث." : "ما قدرنا ندوّر هلق، جرّب كمان شوي.");
    } catch {
      setSaid("ما قدرنا ندوّر هلق، جرّب كمان شوي.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="برنامج الكمبيوتر" className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface-1 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-base font-extrabold text-fg">برنامج الكمبيوتر</p>
        <p className="text-sm text-fg-muted">
          النسخة <span dir="ltr" className="font-bold text-fg">{version}</span>
        </p>
        {said ? (
          <p className="text-sm text-fg" aria-live="polite">
            {said}
          </p>
        ) : null}
      </div>
      <Button variant="secondary" loading={busy} onClick={() => void check()}>
        شيّك على تحديث
      </Button>
    </section>
  );
}
