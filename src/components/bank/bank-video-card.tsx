"use client";

import { useState } from "react";
import { ExternalLink, FileText, Play } from "lucide-react";
import { Num } from "@/components/mb/num";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Tap } from "@/components/ui/tap";
import { MAKER_AR, dayWords, type BankCard, type Tone } from "@/core/bank-page";
import { COUNTRY_AR } from "@/core/bank-table";
import { cn } from "@/lib/utils";

const PILL: Record<Tone, PillTone> = { ok: "ok", warn: "warn", danger: "danger", plain: "neutral" };
/** the side line of a card carries the status colour too (green · orange · red); a plain card has none */
const EDGE: Record<Tone, string> = { ok: "border-s-ok", warn: "border-s-warn", danger: "border-s-danger", plain: "border-s-border" };

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="text-base font-bold text-fg">{children}</dd>
    </div>
  );
}

/**
 * One video of the bank, said plainly (D338): its number and name, the product, the day, who made it, the status in colour, how many times it ran, its sales and what an order cost it over its whole life.
 * «شغّله» plays it from Drive inside the page; «السيناريو» opens its text under it. A number the bank has not counted yet is «—», never zero.
 */
export function BankVideoCard({ c }: { c: BankCard }) {
  const [peek, setPeek] = useState(false);
  const [script, setScript] = useState(false);
  const day = dayWords(c.day);
  const country = c.country ? (COUNTRY_AR as Record<string, string>)[c.country] ?? c.country : null;
  return (
    <li className={cn("min-w-0 space-y-3 rounded-card border border-s-4 border-border bg-surface-1 p-4", EDGE[c.tone])}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="flex flex-wrap items-center gap-2">
            {c.number ? <span dir="ltr" className="text-lg font-extrabold tabular-nums text-fg">{c.number}</span> : null}
            <Pill tone={PILL[c.tone]}>{c.statusWord}</Pill>
          </p>
          <p dir="ltr" className="truncate text-start text-sm text-fg-muted">{c.name}</p>
        </div>
        <p className="text-base font-semibold text-fg">{c.productName}</p>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-base text-fg-muted">
        {country ? <span>{country}</span> : <span>بلا بلد</span>}
        {day ? <span dir="ltr" className="tabular-nums">{day}</span> : null}
        <span>{c.maker ? `عمله ${MAKER_AR[c.maker]}` : "ما انعرف مين عمله"}</span>
      </p>
      <dl className="grid grid-cols-3 gap-3">
        <Cell label="انستعمل"><Num value={c.uses} term="bankUses" /></Cell>
        <Cell label="مبيعاته"><Num value={c.orders === null ? null : Math.round(c.orders)} term="bankOrders" /></Cell>
        <Cell label="تكلفة الطلب"><Num value={c.costPerOrder} unit="$" term="bankCost" /></Cell>
      </dl>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-base">
        {c.previewUrl ? (
          <Tap type="button" onClick={() => setPeek((o) => !o)} aria-expanded={peek} className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent hover:underline">
            <Play className="size-4" aria-hidden /> {peek ? "سكّر الفيديو" : "شغّله"}
          </Tap>
        ) : (
          <span className="text-fg-muted">ما في فيديو مربوط</span>
        )}
        {c.script ? (
          <Tap type="button" onClick={() => setScript((o) => !o)} aria-expanded={script} className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent hover:underline">
            <FileText className="size-4" aria-hidden /> {script ? "سكّر السيناريو" : "السيناريو"}
          </Tap>
        ) : null}
        {c.openUrl ? (
          <a href={c.openUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent hover:underline">
            افتحه بالدرايف <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
      {peek && c.previewUrl ? <iframe src={c.previewUrl} title={`فيديو ${c.number ?? c.name}`} loading="lazy" allow="autoplay" sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="no-referrer" className="aspect-[9/16] max-h-[28rem] w-full max-w-xs rounded-lg border border-border bg-surface-2" /> : null}
      {script && c.script ? <p className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-base leading-7 text-fg">{c.script}</p> : null}
    </li>
  );
}
