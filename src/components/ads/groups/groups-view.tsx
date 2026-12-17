"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AdsChartDialog } from "@/components/ads/groups/ads-chart-dialog";
import { AdsLogDialog } from "@/components/ads/groups/ads-log-dialog";
import { BuildGroupDialog } from "@/components/ads/groups/build-group-dialog";
import { RenameGroupDialog } from "@/components/ads/groups/rename-group-dialog";
import { SetProductDialog } from "@/components/ads/groups/set-product-dialog";
import { NoticeBars, Pager, StoppedToggle } from "@/components/ads/groups/group-list-bars";
import { CompareGroupsDialog } from "@/components/ads/groups/compare-groups-dialog";
import { Button } from "@/components/ui/button";
import { MIN_COMPARE, toggleCompare } from "@/core/group-compare";
import { GroupCard, type GroupActions } from "@/components/ads/groups/group-card";
import { Coverflow } from "@/components/ui/coverflow";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/mb/num";
import { Pill } from "@/components/ui/pill";
import { Tap } from "@/components/ui/tap";
import { GROUP_VERDICT_AR } from "@/core/ad-groups";
import { useQueryNav } from "@/lib/use-query-nav";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import type { GroupView } from "@/core/ad-groups";
import { callJson } from "@/lib/call";

type Dialog = { kind: "log"; level: "adset" | "ad"; id: string; title: string } | { kind: "chart"; id: string; title: string } | { kind: "build"; id: string; title: string } | { kind: "compare" } | { kind: "rename"; id: string; current: string } | { kind: "product"; campaignId: string; campaignName: string } | null;

/**
 * The ad-set cards (D356). Closed by default, one open at a time is not forced (the owner may open several). «خبّي» and «ثبّت فوق» are saved for the person (the page remembers them); a stop, a start and a budget go through the change service like every change to Meta —
 * a raise waits for a yes on the site, a stop or a cut goes through after the button's own «متأكد؟». Nothing here is decided on the screen: the answer of the server is said in plain words.
 */
export function GroupsView({ groups, hidden: hiddenIds, pinnedAll, days, wheel = false, page = 1, pages = 1, total = groups.length, stoppedKept = 0, showAll = false, readOnlyNames = [], productOptions = [] }: { /** the products the site knows (for «حدّد المنتج») */ productOptions?: { code: string; name: string }[]; /** the read-only accounts of the WHOLE list (not only this page), so the bar does not come and go while paging */ readOnlyNames?: string[]; /** the page of the list (D366) */ page?: number; pages?: number; total?: number; /** how many groups the default view keeps behind «اعرض الموقوفة» */ stoppedKept?: number; showAll?: boolean; groups: GroupView[]; hidden: string[]; /** every card this person pinned (also the ones a filter hides) */ pinnedAll: string[]; days: number; wheel?: boolean }) {
  const nav = useQueryNav();
  const [focused, setFocused] = useState<string | null>(null);
  const { toast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set(hiddenIds));
  const [pinned, setPinned] = useState<Set<string>>(new Set(pinnedAll));
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [compared, setCompared] = useState<string[]>([]);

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
        d?.demo ? "بالوضع التجريبي ما انغيّر شي" : d?.state === "executed" ? `انغيّرت الميزانية: ${d.before}$ ← ${d.after}$ باليوم` : d?.state === "pending_approval" ? `انضاف اقتراح: ${d.before}$ ← ${d.after}$ باليوم، بيستنى موافقتك بـ «المهام»` : `انسجّل اقتراح: ${d?.before}$ ← ${d?.after}$ باليوم (الحساب «مستشار»: ما بيتنفّذ)`,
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
    build: (id, title) => setDialog({ kind: "build", id, title }),
    rename: (id, current) => setDialog({ kind: "rename", id, current }),
    setProduct: (campaignId, campaignName) => setDialog({ kind: "product", campaignId, campaignName }),
    compare: (id) => {
      // only groups really on the page count (a selected one a filter took away is not)
      const r = toggleCompare(compared.filter((x) => groups.some((g) => g.id === x)), id);
      setCompared(r.picked);
      if (r.full) toast("بتقدر تقارن 3 مجموعات بالكتير", "info");
    },
    copy: (text) => {
      const clip = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
      if (!clip) return toast("المتصفح ما بيسمح بالنسخ هون", "error");
      void clip.writeText(text).then(() => toast("اننسخ الاسم", "success"), () => toast("ما قدرنا ننسخ", "error"));
    },
  };

  if (groups.length === 0) return (
    <div className="space-y-3">
      <NoticeBars groups={groups} readOnlyNames={readOnlyNames} />
      <EmptyState title="ما في مجموعات بهالفلاتر" hint="مسّح الفلاتر أو غيّر الفترة. الحملة بس فلتر: الصفحة بتعرض المجموعات." art="empty-creatives" />
      <StoppedToggle kept={stoppedKept} showAll={showAll} />
    </div>
  );
  const switcher = (
    <div role="group" aria-label="طريقة العرض" className="inline-flex gap-1 rounded-lg border border-border bg-surface-1 p-1">
      {([["cards", "بطاقات"], ["wheel", "عجل دوّار"]] as const).map(([k, label]) => (
        <Tap key={k} type="button" aria-pressed={(k === "wheel") === wheel} onClick={() => nav.set({ vw: k === "wheel" ? "wheel" : null })} className={cn("min-h-10 rounded-md px-3 text-base font-bold", (k === "wheel") === wheel ? "bg-accent text-accent-fg" : "text-fg-muted")}>
          {label}
        </Tap>
      ))}
    </div>
  );
  const picked = groups.filter((g) => compared.includes(g.id));
  // the bar follows the groups that are really on the page: a selected group a refresh or a filter took away is not counted (and never leaves a bar reading «0»)
  const compareBar = picked.length ? (
    <div className="sticky bottom-[calc(92px+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface-1 p-3 shadow-card md:bottom-4" role="status">
      <span className="text-base font-semibold text-fg">قارن: {picked.length} {picked.length === 1 ? "مجموعة" : "مجموعات"}{picked.length < MIN_COMPARE ? " — اختار كمان وحدة" : ""} <span className="text-sm font-normal text-fg-muted">(المقارنة بين مجموعات نفس الصفحة)</span></span>
      <span className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => setCompared([])}>امسح</Button>
        <Button size="sm" disabled={picked.length < MIN_COMPARE} onClick={() => setDialog({ kind: "compare" })}>قارن</Button>
      </span>
    </div>
  ) : null;
  const tail = (
    <>
      <Pager page={page} pages={pages} total={total} />
      <StoppedToggle kept={stoppedKept} showAll={showAll} />
    </>
  );
  const one = focused ? groups.find((g) => g.id === focused) : null;
  if (wheel) {
    return (
      <>
        {switcher}
        <NoticeBars groups={groups} readOnlyNames={readOnlyNames} />
        <Coverflow
          label="مجموعات الإعلانات"
          onOpen={(i) => setFocused(groups[i]?.id ?? null)}
          items={groups.map((g) => ({
            key: g.id,
            title: `${g.name.product ?? ""} ${g.name.asNumber ? `AS${g.name.asNumber}` : g.rawName}`.trim(),
            node: (
              <div className={cn("flex h-full flex-col justify-between gap-2 border-s-4 p-4", g.verdict === "success" ? "border-s-ok" : g.verdict === "fail" ? "border-s-danger" : "border-s-border")}>
                <span className="space-y-1">
                  <span className="line-clamp-2 block text-lg font-extrabold text-fg">{g.name.product ?? "بلا منتج"}{g.name.page ? ` · صفحة ${g.name.page}` : ""}</span>
                  <span dir="auto" className="block truncate text-base text-fg-muted">{g.name.asNumber ? `AS${g.name.asNumber}` : g.rawName}</span>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {g.verdict ? <Pill tone={g.verdict === "success" ? "ok" : "danger"}>{GROUP_VERDICT_AR[g.verdict]}</Pill> : null}
                  <Pill tone={g.running ? "ok" : "neutral"}>{g.running ? "شغّالة" : "موقوفة"}</Pill>
                </span>
                <span className="grid grid-cols-2 gap-2 text-sm text-fg-muted">
                  <span>صرفت <Num value={g.spend} unit="$" term="spend" /></span>
                  <span>الميزانية <Num value={g.budget} unit="$" term="spend" /></span>
                  <span>جابت <Num value={g.orders} term="orders" /></span>
                  <span>تكلفة الطلب <Num value={g.costPerOrder} unit="$" term="costPerOrder" /></span>
                </span>
              </div>
            ),
          }))}
        />
        <p className="text-center text-sm text-fg-muted">ضغطة على البطاقة اللي بالنص بتفتحها بكل أزرارها.</p>
        {tail}
        {one ? (
          <Modal open title="المجموعة" onClose={() => setFocused(null)}>
            <ul>
              <GroupCard g={{ ...one, pinned: pinned.has(one.id) }} days={days} open onOpen={() => undefined} a={actions} hidden={hidden.has(one.id)} busy={busy === one.id} compared={compared.includes(one.id)} />
            </ul>
            {compareBar}
          </Modal>
        ) : null}
        {dialog?.kind === "log" ? <AdsLogDialog level={dialog.level} id={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
        {dialog?.kind === "chart" ? <AdsChartDialog id={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
        {dialog?.kind === "build" ? <BuildGroupDialog adSetId={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "rename" ? <RenameGroupDialog adSetId={dialog.id} current={dialog.current} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "product" ? <SetProductDialog campaignId={dialog.campaignId} campaignName={dialog.campaignName} products={productOptions} onClose={() => setDialog(null)} /> : null}
        {compareBar}
        {dialog?.kind === "compare" && picked.length >= MIN_COMPARE ? <CompareGroupsDialog groups={picked} onClose={() => setDialog(null)} /> : null}
      </>
    );
  }
  return (
    <>
      {switcher}
      <NoticeBars groups={groups} readOnlyNames={readOnlyNames} />
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {groups.map((g) => (
          <GroupCard key={g.id} g={{ ...g, pinned: pinned.has(g.id) }} days={days} open={open.has(g.id)} onOpen={() => setOpen((s) => { const n = new Set(s); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })} a={actions} hidden={hidden.has(g.id)} busy={busy === g.id} compared={compared.includes(g.id)} />
        ))}
      </ul>
      {tail}
      {dialog?.kind === "log" ? <AdsLogDialog level={dialog.level} id={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "chart" ? <AdsChartDialog id={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "build" ? <BuildGroupDialog adSetId={dialog.id} title={dialog.title} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "rename" ? <RenameGroupDialog adSetId={dialog.id} current={dialog.current} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "product" ? <SetProductDialog campaignId={dialog.campaignId} campaignName={dialog.campaignName} products={productOptions} onClose={() => setDialog(null)} /> : null}
      {compareBar}
      {dialog?.kind === "compare" && picked.length >= MIN_COMPARE ? <CompareGroupsDialog groups={picked} onClose={() => setDialog(null)} /> : null}
    </>
  );
}
