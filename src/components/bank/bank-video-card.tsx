"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, FileText, MoreVertical, Play } from "lucide-react";
import { LedFrame } from "@/components/bank/led";
import { Num } from "@/components/mb/num";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Sparkline } from "@/components/ui/sparkline";
import { Tap } from "@/components/ui/tap";
import { useToast } from "@/components/ui/toast";
import { MAKER_AR, VERDICT_AR, dayWords, verdictOf, type BankCard, type Tone, type Verdict } from "@/core/bank-page";
import { badgeOf } from "@/core/bank-link";
import { COUNTRY_AR } from "@/core/bank-table";
import { callJson } from "@/lib/call";
import { cn } from "@/lib/utils";

const PILL: Record<Tone, PillTone> = { ok: "ok", warn: "warn", danger: "danger", plain: "neutral" };

export type CardSize = "big" | "small";
/** the verdict as a coloured line on the side of a card or a row (the word is always beside it) */
export const VERDICT_EDGE: Record<Verdict, string> = { success: "border-s-ok", even: "border-s-border", wronged: "border-s-warn", failed: "border-s-danger", pending: "border-s-border" };

/** «⋮» of a card: ask for hooks (a request to Hermes through the board's own door), open it in Drive, copy its link. Turning an ad on or off is done from the campaigns page, behind its own confirmation. */
export function CardMenu({ c, canAsk, onDetails, onHistory }: { c: BankCard; canAsk: boolean; onDetails?: (c: BankCard) => void; onHistory?: (c: BankCard) => void }) {
  const { toast } = useToast();
  async function askHooks() {
    const r = await callJson<{ created?: boolean }>("/api/videos/request", { method: "POST", body: { key: `bank|${c.name}`, kind: "new_hooks" } });
    toast(r.ok ? (r.data?.created === false ? "في طلب هوكات مفتوح لهالفيديو" : "انبعت طلب الهوكات") : (r.error ?? "ما انبعت الطلب"), r.ok ? "success" : "error");
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(c.openUrl ?? "");
      toast("اننسخ الرابط", "success");
    } catch {
      toast("ما قدرنا ننسخ، افتحه وانسخ من هناك", "error");
    }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton aria-label="خيارات الفيديو">
          <MoreVertical className="size-5" aria-hidden />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onDetails ? <DropdownMenuItem onSelect={() => onDetails(c)}>تفاصيل الأرقام</DropdownMenuItem> : null}
        {onHistory ? <DropdownMenuItem onSelect={() => onHistory(c)}>السجل</DropdownMenuItem> : null}
        {canAsk ? <DropdownMenuItem onSelect={() => void askHooks()}>اطلب هوكات (لليث)</DropdownMenuItem> : null}
        {c.openUrl ? (
          <DropdownMenuItem asChild>
            <a href={c.openUrl} target="_blank" rel="noreferrer">افتح بالدرايف</a>
          </DropdownMenuItem>
        ) : null}
        {c.openUrl ? (
          <DropdownMenuItem onSelect={() => void copyLink()}>
            <Copy className="size-4" aria-hidden /> انسخ الرابط
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href="/ads">شغّل أو وقّف من الحملات</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** the small line of the last seven days' cost per order, with an arrow and the «تعبان» word when it rose three days in a row */
function Trend({ c }: { c: BankCard }) {
  if (c.trend.every((v) => v === null)) return null;
  const first = c.trend.find((v) => v !== null) ?? null;
  const last = [...c.trend].reverse().find((v) => v !== null) ?? null;
  const up = first !== null && last !== null && last > first;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-sm text-fg-muted">
        <span>تكلفة آخر 7 أيام</span>
        <span aria-hidden className={cn("font-bold", up ? "text-danger" : "text-ok")}>{up ? "↑" : "↓"}</span>
        {c.tired ? <Pill tone="danger">تعبان</Pill> : null}
      </div>
      <Sparkline values={c.trend} label={`تكلفة الطلب بآخر 7 أيام: ${up ? "عم تطلع" : "عم تنزل"}`} className={up ? "text-danger" : "text-ok"} />
    </div>
  );
}

/** the badge of a card (D369): ONE word for what the video is doing now (src/core/bank-link.ts › badgeOf), plus the hooks mark */
export function CardBadges({ c }: { c: BankCard }) {
  const b = badgeOf(c);
  return (
    <p className="flex flex-wrap items-center gap-1.5">
      <Pill tone={PILL[b.tone]}>{b.word}</Pill>
      {b.key === "running" ? <span className="sr-only">{VERDICT_AR[verdictOf(c)]}</span> : null}
      {c.hooksAsked ? <Pill tone="info">أخد هوكات</Pill> : null}
    </p>
  );
}

/**
 * One video of the bank (D338 · D347). The picture of the video plays INSIDE the site on a press; the badges say whether it was uploaded, where it stands now and its verdict; the two big numbers are the cost per order from the first day and the sales;
 * a small line shows the last seven days. The player and the numbers window are ONE each for the whole list (the page keeps them), not one pair per card. «تفاصيل الأرقام» reads the rest only when pressed. A number the bank has not counted is «—», never zero. The frame is the LED of the video's state.
 */
export function BankVideoCard({ c, size = "big", canAsk = false, onPlay, onDetails, onHistory }: { c: BankCard; size?: CardSize; canAsk?: boolean; onPlay: (c: BankCard) => void; onDetails: (c: BankCard) => void; onHistory: (c: BankCard) => void }) {
  const [script, setScript] = useState(false);
  const day = dayWords(c.day);
  const country = c.country ? ((COUNTRY_AR as Record<string, string>)[c.country] ?? c.country) : null;
  const big = size === "big";
  return (
    <li className="min-w-0 list-none">
      <LedFrame run={c.run}>
        <div className={cn("min-w-0 space-y-3 rounded-[1.5rem] border border-s-4 border-border bg-surface-1 p-4", VERDICT_EDGE[verdictOf(c)])}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap items-center gap-2">
                {c.number ? <span dir="ltr" className="text-lg font-extrabold tabular-nums text-fg">{c.number}</span> : null}
                <span className="text-base font-semibold text-fg">{c.productName}</span>
              </p>
              <p dir="ltr" className="truncate text-start text-sm text-fg-muted">{c.name}</p>
            </div>
            <CardMenu c={c} canAsk={canAsk} onDetails={onDetails} onHistory={onHistory} />
          </div>
          <CardBadges c={c} />
          <Tap type="button" onClick={() => onPlay(c)} disabled={!c.previewUrl} aria-label={`شغّل الفيديو ${c.number ?? c.name}`} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-surface-2 py-3 text-base font-semibold text-accent disabled:text-fg-muted">
            <Play className="size-5" aria-hidden /> {c.previewUrl ? "شغّل الفيديو" : "ما في فيديو مربوط"}
          </Tap>
          {/* a blank part is not drawn (the owner 17/12): no «بلا بلد», no «ما انعرف مين عمله» */}
          {country || day || c.maker || c.adset || c.page ? (
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-fg-muted">
              {country ? <span>{country}</span> : null}
              {day ? <span dir="ltr" className="tabular-nums">{day}</span> : null}
              {c.maker ? <span>عمله {MAKER_AR[c.maker]}</span> : null}
              {c.adset ? <span>مجموعة: {c.adset}</span> : null}
              {c.page ? <span>صفحة: {c.page}</span> : null}
            </p>
          ) : null}
          {/* a number nobody counted is not drawn (the owner 17/12): no «—» block */}
          {c.costPerOrder !== null || c.orders !== null ? (
            <div className="grid grid-cols-2 gap-3">
              {c.costPerOrder !== null ? (
                <div>
                  <p className="text-sm text-fg-muted">تكلفة المبيعة من أول يوم</p>
                  <Num value={c.costPerOrder} unit="$" term="bankCost" big />
                </div>
              ) : <div />}
              {c.orders !== null ? (
                <div>
                  <p className="text-sm text-fg-muted">المبيعات المؤكدة</p>
                  <Num value={Math.round(c.orders)} term="bankOrders" big />
                </div>
              ) : <div />}
            </div>
          ) : null}
          {big ? <Trend c={c} /> : null}
          {big && c.hook ? <p className="rounded-lg bg-surface-2 p-2 text-base text-fg">«{c.hook}»</p> : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base">
            {c.script ? (
              <Tap type="button" onClick={() => setScript((o) => !o)} aria-expanded={script} className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent hover:underline">
                <FileText className="size-4" aria-hidden /> {script ? "سكّر السيناريو" : "السيناريو"}
              </Tap>
            ) : null}
          </div>
          {script && c.script ? <p className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-base leading-7 text-fg">{c.script}</p> : null}
        </div>
      </LedFrame>
    </li>
  );
}
