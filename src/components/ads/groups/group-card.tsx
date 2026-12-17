"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Copy, ExternalLink, EyeOff, Eye, LineChart, Lock, MoreHorizontal, Pin, PinOff, ScrollText } from "lucide-react";
import { VideoRow } from "@/components/ads/groups/video-row";
import { Num } from "@/components/mb/num";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { FactsTable } from "@/components/ui/facts-table";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { Tap } from "@/components/ui/tap";
import { GROUP_VERDICT_AR, stepBudget, type GroupView, type VideoView } from "@/core/ad-groups";
import { dayWords } from "@/core/date-range";
import { readOnlyReason } from "@/core/account-permission";
import { cn } from "@/lib/utils";

export interface GroupActions {
  toggle: (level: "adset" | "ad", id: string, running: boolean, label: string) => void;
  budget: (id: string, dailyBudget: number) => void;
  hide: (id: string, hidden: boolean) => void;
  pin: (id: string) => void;
  log: (level: "adset" | "ad", id: string, title: string) => void;
  chart: (id: string, title: string) => void;
  copy: (text: string) => void;
  /** D363: build a replacement group for this stopped one */
  build: (id: string, title: string) => void;
  /** D364: put this group in (or take it out of) the comparison */
  compare: (id: string) => void;
  /** D365: rename this group (the name it has now) */
  rename: (id: string, current: string) => void;
  /** D368: say which product this group's campaign is (a group with no product) */
  setProduct: (campaignId: string, campaignName: string) => void;
}

const EDGE = { success: "border-s-ok", fail: "border-s-danger", none: "border-s-border" } as const;

/** the name the owner reads: product · page · AS number · start day, on two lines */
function Title({ g }: { g: GroupView }) {
  const l1 = [g.name.product ?? "بلا منتج", g.name.page ? `صفحة ${g.name.page}` : null].filter(Boolean).join(" · ");
  const l2 = [g.name.asNumber ? `AS${g.name.asNumber}` : g.rawName, g.name.startDay ? `بدأت ${dayWords(g.name.startDay)}` : null].filter(Boolean).join(" · ");
  return (
    <span className="min-w-0 space-y-0.5">
      <span className="line-clamp-2 block text-lg font-extrabold text-fg">{l1}</span>
      <span dir="auto" className="block truncate text-base text-fg-muted">{l2}</span>
    </span>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg bg-surface-2 p-3">
      <p className="text-sm text-fg-muted">{label}</p>
      {children}
    </div>
  );
}

/**
 * THE AD-SET CARD (D356, the owner's design): a coloured line on the side (green a success, red a failure by HIS rules), the name, the two badges (ناجحة / فاشلة · شغّالة / موقوفة), four numbers always in view — spent, the budget, brought, cost of an order — and a stop/start button.
 * An arrow opens the rest (closed by default): raise by % or by a fixed $ with the new budget SHOWN before the confirmation, go back to the budget before the last raise, the log, copy, the chart, hide, pin, more, the detail numbers and the videos. A stopped group is one short line.
 * Every button that writes is off for an account that is «قراءة» and says where the owner opens it; every one that changes Meta asks «متأكد؟» first.
 */
export function GroupCard({ g, days, open, onOpen, a, hidden, busy, compared = false }: { g: GroupView; days: number; open: boolean; onOpen: () => void; a: GroupActions; hidden: boolean; busy: boolean; /** this group is in the comparison */ compared?: boolean }) {
  const [mode, setMode] = useState<"pct" | "usd">("pct");
  const [step, setStep] = useState("");
  const next = stepBudget(g.budget, mode, Number(step));
  const verdict = g.verdict ?? "none";
  const compact = !g.running && !open;
  const off = !!g.readOnly || busy;
  const title = `${g.name.product ?? ""} ${g.name.asNumber ? `AS${g.name.asNumber}` : g.rawName}`.trim();
  return (
    <li className={cn("min-w-0 rounded-card border border-s-4 border-border bg-surface-1", EDGE[verdict], hidden && "opacity-70")}>
      <div className={cn("space-y-3 p-4", compact && "py-3")}>
        <div className="flex items-start justify-between gap-2">
          <Title g={g} />
          <Tap type="button" onClick={onOpen} aria-expanded={open} aria-label={open ? "سكّر التفاصيل" : "افتح التفاصيل"} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-2">
            <ChevronDown className={cn("size-5 transition-transform", open && "rotate-180")} aria-hidden />
          </Tap>
        </div>
        <p className="flex flex-wrap items-center gap-2">
          {g.verdict ? <Pill tone={g.verdict === "success" ? "ok" : "danger"}>{GROUP_VERDICT_AR[g.verdict]}</Pill> : null}
          <Pill tone={g.running ? "ok" : "neutral"}>{g.running ? "شغّالة" : "موقوفة"}</Pill>
          {hidden ? <Pill>مخفية</Pill> : null}
          <Checkbox label="قارن" aria-label={`قارن ${title}`} checked={compared} onChange={() => a.compare(g.id)} />
        </p>
        {compact ? (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-fg-muted">
            <span>صرفت <Num value={g.spend} unit="$" term="spend" /></span>
            <span>جابت <Num value={g.orders} term="orders" /></span>
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Stat label="صرفت"><Num value={g.spend} unit="$" term="spend" big /></Stat>
            <Stat label="الميزانية"><Num value={g.budget} unit="$" term="spend" big /></Stat>
            <Stat label="جابت"><Num value={g.orders} term="orders" big /></Stat>
            <Stat label="تكلفة الطلب"><Num value={g.costPerOrder} unit="$" term="costPerOrder" big /></Stat>
          </div>
        )}
        {g.running || g.canResume ? (
          !compact ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={g.running ? "secondary" : "primary"} disabled={off} confirm={`${g.running ? "وقّف" : "شغّل"} هالمجموعة؟`} onClick={() => a.toggle("adset", g.id, g.running, title)}>
                {g.running ? "وقّف" : "شغّل"}
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="secondary" disabled={off} confirm="شغّل هالمجموعة؟" onClick={() => a.toggle("adset", g.id, false, title)}>شغّل</Button>
          )
        ) : (
          // stopped somewhere else (in Meta, or by a stop of several things): the site can only undo ITS OWN one-item stop. The sentence is said once above the list (D366); the card keeps a small icon that opens the group in Meta
          g.metaUrl ? (
            <a href={g.metaUrl} target="_blank" rel="noreferrer" aria-label="موقوفة من برّا الموقع: افتحها بميتا" title="موقوفة من برّا الموقع: افتحها بميتا" className="inline-flex size-11 items-center justify-center rounded-lg text-info hover:bg-surface-2"><ExternalLink className="size-5" aria-hidden /></a>
          ) : (
            <span aria-label="موقوفة من برّا الموقع" title="موقوفة من برّا الموقع" className="inline-flex size-11 items-center justify-center text-fg-muted"><ExternalLink className="size-5" aria-hidden /></span>
          )
        )}
        {g.readOnly ? (
          <Link href="/settings/connections#account-permissions" aria-label={readOnlyReason(g.readOnly)} title={readOnlyReason(g.readOnly)} className="inline-flex size-11 items-center justify-center rounded-lg text-warn hover:bg-surface-2"><Lock className="size-5" aria-hidden /></Link>
        ) : null}
      </div>

      {open ? (
        <div className="space-y-4 border-t border-border p-4">
          {g.canScale ? (
            <div className="space-y-2">
              <p className="text-base font-bold text-fg">كبّر الميزانية</p>
              <div className="flex flex-wrap items-center gap-2">
                <span role="group" aria-label="نوع الزيادة" className="inline-flex gap-1 rounded-lg border border-border bg-surface-1 p-1">
                  {(["pct", "usd"] as const).map((m) => (
                    <Tap key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={cn("min-h-10 rounded-md px-3 text-base font-bold", mode === m ? "bg-accent text-accent-fg" : "text-fg-muted")}>
                      {m === "pct" ? "%" : "$"}
                    </Tap>
                  ))}
                </span>
                <Input type="number" inputMode="decimal" min={1} dir="ltr" value={step} disabled={off} placeholder={mode === "pct" ? "كم %" : "كم $"} aria-label="مقدار الزيادة" onChange={(e) => setStep(e.target.value)} className="w-28" />
                <Button variant="secondary" disabled={off || next === null} confirm={`الميزانية الجديدة ${next}$ باليوم، متأكد؟`} onClick={() => next !== null && a.budget(g.id, next)}>
                  كبّر
                </Button>
              </div>
              <p className="text-base text-fg-muted">{next !== null ? `الميزانية الجديدة: ${next}$ باليوم (هلق ${g.budget}$)` : g.budget !== null ? `الميزانية هلق ${g.budget}$ باليوم` : "ما في ميزانية يومية على المجموعة"}</p>
              {g.lastRaiseBefore !== null ? (
                <Button variant="ghost" size="sm" disabled={off} confirm={`ترجّع الميزانية لـ${g.lastRaiseBefore}$؟`} onClick={() => a.budget(g.id, g.lastRaiseBefore as number)}>
                  رجّع للميزانية قبل آخر تكبير ({g.lastRaiseBefore}$)
                </Button>
              ) : null}
            </div>
          ) : (
            <p className="text-base text-fg-muted">{g.dollars ? "الميزانية مش على هالمجموعة (على حملتها): غيّرها من الحملة بميتا." : "حساب بعملة تانية: الميزانية بتتغيّر من ميتا مش من هون."}</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => a.log("adset", g.id, title)}><ScrollText className="size-4" aria-hidden /> السجل</Button>
            <Button size="sm" variant="secondary" onClick={() => a.chart(g.id, title)}><LineChart className="size-4" aria-hidden /> رسم</Button>
            <Button size="sm" variant="secondary" onClick={() => a.copy(g.rawName)}><Copy className="size-4" aria-hidden /> نسخ الاسم</Button>
            <Button size="sm" variant="secondary" disabled={off} onClick={() => a.rename(g.id, g.rawName)}>غيّر الاسم</Button>
            {g.productCode ? null : <Button size="sm" variant="secondary" onClick={() => a.setProduct(g.campaignId, g.campaignName)}>حدّد المنتج</Button>}
            {g.running ? null : <Button size="sm" variant="secondary" disabled={off} onClick={() => a.build(g.id, title)}>ابنِ مجموعة بديلة</Button>}
            <Button size="sm" variant="secondary" onClick={() => a.hide(g.id, !hidden)}>{hidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />} {hidden ? "أظهر" : "خبّي"}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton aria-label="المزيد"><MoreHorizontal className="size-5" aria-hidden /></IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => a.pin(g.id)}>{g.pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />} {g.pinned ? "شيل التثبيت" : "ثبّت فوق"}</DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/rules#group-rules">القواعد عليها</Link></DropdownMenuItem>
                {g.metaUrl ? (
                  <DropdownMenuItem asChild>
                    <a href={g.metaUrl} target="_blank" rel="noreferrer">افتحها بميتا <ExternalLink className="size-3.5" aria-hidden /></a>
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <FactsTable
            showEmpty
            facts={[
              { label: "كليكات", value: g.clicks === null ? null : <Num value={g.clicks} />, why: "ما في أرقام للفترة" },
              { label: "ظهور", value: g.impressions === null ? null : <Num value={g.impressions} />, why: "ما في أرقام للفترة" },
              { label: "مؤكد", value: g.confirmed === null ? null : <Num value={g.confirmed} term="confirmedOrdersDay" />, why: "ما في طلبات من نظام الطلبات" },
              { label: "مسلّم", value: g.delivered === null ? null : <Num value={g.delivered} />, why: "ما في طلبات من نظام الطلبات" },
            ]}
          />

          <div className="space-y-2">
            <p className="text-base font-bold text-fg">الفيديوهات ({g.videos.length})</p>
            {g.videos.length === 0 ? <p className="text-base text-fg-muted">ما في فيديوهات بالمجموعة.</p> : null}
            <ul className="space-y-2">
              {g.videos.map((v) => (
                <VideoRow key={v.id} v={v} days={days} readOnly={g.readOnly} busy={busy} onToggle={(x: VideoView) => a.toggle("ad", x.id, x.running, x.label)} onLog={(x: VideoView) => a.log("ad", x.id, x.label)} />
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </li>
  );
}
