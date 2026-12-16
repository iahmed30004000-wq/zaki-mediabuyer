"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AdsChartDialog } from "@/components/ads/groups/ads-chart-dialog";
import { AdsLogDialog } from "@/components/ads/groups/ads-log-dialog";
import { GroupCard, type GroupActions } from "@/components/ads/groups/group-card";
import { EmptyState } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import type { GroupView } from "@/core/ad-groups";
import { callJson } from "@/lib/call";

type Dialog = { kind: "log"; level: "adset" | "ad"; id: string; title: string } | { kind: "chart"; id: string; title: string } | null;

/**
 * The ad-set cards (D356). Closed by default, one open at a time is not forced (the owner may open several). «خبّي» and «ثبّت فوق» are saved for the person (the page remembers them); a stop, a start and a budget go through the change service like every change to Meta —
 * a raise waits for a yes on the site, a stop or a cut goes through after the button's own «متأكد؟». Nothing here is decided on the screen: the answer of the server is said in plain words.
 */
export function GroupsView({ groups, hidden: hiddenIds, days }: { groups: GroupView[]; hidden: string[]; days: number }) {
  const { toast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set(hiddenIds));
  const [pinned, setPinned] = useState<Set<string>>(new Set(groups.filter((g) => g.pinned).map((g) => g.id)));
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  async function guarded<T>(id: string, run: () => Promise<{ ok: boolean; error: string | null; data: T | null }>, done: (d: T | null) => string) {
    setBusy(id);
    try {
      const r = await run();
      if (!r.ok) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      toast(done(r.data), "success");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  const actions: GroupActions = {
    toggle: (level, id, running, label) =>
      void guarded<{ state?: string; demo?: boolean }>(id, () => callJson(running ? "/api/objects/pause" : "/api/objects/resume", { method: "POST", body: { objectType: level, objectId: id } }), (d) =>
        d?.demo ? "بالوضع التجريبي ما انغيّر شي" : running ? `وقفنا ${label}: انسجّل وبترجّعو من «المهام»` : `طلب تشغيل ${label} انفتح: بيستنى موافقتك من «بانتظارك»`,
      ),
    budget: (id, dailyBudget) =>
      void guarded<{ state?: string; before?: number; after?: number; demo?: boolean }>(id, () => callJson("/api/objects/budget", { method: "POST", body: { objectType: "adset", objectId: id, dailyBudget } }), (d) =>
        d?.demo ? "بالوضع التجريبي ما انغيّر شي" : d?.state === "executed" ? `انغيّرت الميزانية: ${d.before}$ ← ${d.after}$ باليوم` : `انضاف اقتراح: ${d?.before}$ ← ${d?.after}$ باليوم، بيستنى موافقتك بـ «المهام»`,
      ),
    hide: (id, hide) => {
      const next = new Set(hidden);
      if (hide) next.add(id);
      else next.delete(id);
      setHidden(next);
      void callJson("/api/ads/page-prefs", { method: "PUT", body: { hidden: [...next] } }).then((r) => {
        if (r.ok) router.refresh();
        else toast(r.error ?? "ما انحفظ", "error");
      });
    },
    pin: (id) => {
      const next = new Set(pinned);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setPinned(next);
      void callJson("/api/ads/page-prefs", { method: "PUT", body: { pinned: [...next] } }).then((r) => {
        if (r.ok) router.refresh();
        else toast(r.error ?? "ما انحفظ", "error");
      });
    },
    log: (level, id, title) => setDialog({ kind: "log", level, id, title }),
    chart: (id, title) => setDialog({ kind: "chart", id, title }),
    copy: (text) => {
      void navigator.clipboard.writeText(text).then(() => toast("اننسخ الاسم", "success"), () => toast("ما قدرنا ننسخ", "error"));
    },
  };

  if (groups.length === 0) return <EmptyState title="ما في مجموعات بهالفلاتر" hint="مسّح الفلاتر أو غيّر الفترة. الحملة بس فلتر: الصفحة بتعرض المجموعات." art="empty-creatives" />;
  return (
    <>
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {groups.map((g) => (
          <GroupCard key={g.id} g={{ ...g, pinned: pinned.has(g.id) }} days={days} open={open.has(g.id)} onOpen={() => setOpen((s) => { const n = new Set(s); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })} a={actions} hidden={hidden.has(g.id)} busy={busy === g.id} />
        ))}
      </ul>
      {dialog?.kind === "log" ? <AdsLogDialog level={dialog.level} id={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "chart" ? <AdsChartDialog id={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
    </>
  );
}
