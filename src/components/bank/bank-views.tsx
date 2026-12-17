"use client";

import { useState } from "react";
import Link from "next/link";
import { Columns3, GalleryHorizontal, Grid2x2, Image as ImageIcon, LayoutGrid, List, Play, Table2 } from "lucide-react";
import { Coverflow } from "@/components/ui/coverflow";
import { BankVideoCard, CardMenu, VERDICT_EDGE } from "@/components/bank/bank-video-card";
import { LedFrame } from "@/components/bank/led";
import { VideoPlayer } from "@/components/bank/video-player";
import { VideoDetailsDialog } from "@/components/bank/video-details-dialog";
import { VideoHistoryDialog } from "@/components/bank/video-history-dialog";
import { Num } from "@/components/mb/num";
import { IconButton } from "@/components/ui/icon-button";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Table } from "@/components/ui/table";
import { Tap } from "@/components/ui/tap";
import { badgeOf } from "@/core/bank-link";
import { BANK_VIEWS, BANK_VIEW_AR, BANK_VIEW_KEY, viewOf, type BankView } from "@/core/bank-views";
import { MAKER_AR, STATUS_WORD, VERDICT_AR, dayWords, verdictOf, type BankCard, type Sort, type Tone } from "@/core/bank-page";
import { BANK_STATUSES } from "@/core/bank-flow";
import { useQueryNav } from "@/lib/use-query-nav";
import { useSaved } from "@/lib/use-saved";
import { cn } from "@/lib/utils";

const ICON: Record<BankView, typeof List> = { big: LayoutGrid, small: Grid2x2, gallery: ImageIcon, list: List, table: Table2, board: Columns3, wheel: GalleryHorizontal };
const PILL: Record<Tone, PillTone> = { ok: "ok", warn: "warn", danger: "danger", plain: "neutral" };

/** the one switch of the six views; the choice is kept on this device */
export function useBankView() {
  return useSaved(BANK_VIEW_KEY);
}
export function ViewSwitch() {
  const [saved, set] = useBankView();
  const view = viewOf(saved);
  return (
    <div role="group" aria-label="طريقة العرض" className="inline-flex gap-1 rounded-lg border border-border bg-surface-1 p-1">
      {BANK_VIEWS.map((v) => {
        const I = ICON[v];
        return (
          <IconButton key={v} aria-label={BANK_VIEW_AR[v]} aria-pressed={view === v} title={BANK_VIEW_AR[v]} onClick={() => set(v)} className={cn("size-11", view === v && "bg-accent text-accent-fg hover:bg-accent hover:text-accent-fg")}>
            <I className="size-5" aria-hidden />
          </IconButton>
        );
      })}
    </div>
  );
}

/** «عجل دوّار» (D357): the videos on a ring that turns under the finger; a tap on the centre one plays it */
function Wheel({ cards, open }: { cards: BankCard[]; open: (c: BankCard) => void }) {
  return (
    <Coverflow
      label="فيديوهات البنك"
      onOpen={(i) => cards[i] && open(cards[i]!)}
      items={cards.map((c) => ({
        key: c.id,
        title: `${c.productName} ${c.number ?? c.name}`,
        node: (
          <div className="flex h-full flex-col items-center justify-between bg-surface-2 p-4">
            <span className="self-start text-base font-bold text-fg-muted">{c.productName}</span>
            <span className="flex flex-col items-center gap-2">
              <Play className="size-10 text-accent" aria-hidden />
              <span dir="ltr" className="text-3xl font-extrabold tabular-nums text-fg">{c.number ?? "—"}</span>
            </span>
            <span className="flex flex-col items-center gap-1">
              <Pill tone={PILL[badgeOf(c).tone]}>{badgeOf(c).word}</Pill>
              <span className="text-base text-fg-muted"><Num value={c.costPerOrder} unit="$" term="bankCost" /></span>
            </span>
          </div>
        ),
      }))}
    />
  );
}

function Gallery({ cards, play }: { cards: BankCard[]; play: (c: BankCard) => void }) {
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((c) => (
          <li key={c.id} className="min-w-0 list-none">
            <LedFrame run={c.run}>
              <Tap type="button" onClick={() => play(c)} disabled={!c.previewUrl} aria-label={`شغّل الفيديو ${c.number ?? c.name}`} className="relative flex aspect-[9/16] w-full flex-col items-center justify-between overflow-hidden rounded-[1.5rem] border border-border bg-surface-2 p-3">
                <span className="self-start text-sm font-bold text-fg-muted">{c.productName}</span>
                <span className="flex flex-col items-center gap-2">
                  <Play className="size-8 text-accent" aria-hidden />
                  <span dir="ltr" className="text-xl font-extrabold tabular-nums text-fg">{c.number ?? "—"}</span>
                </span>
                <span className="text-sm text-fg-muted">{badgeOf(c).word}</span>
              </Tap>
            </LedFrame>
          </li>
        ))}
      </ul>
    </>
  );
}

/** the products of the cards, in the order they first appear, each with its videos and how many of them succeeded (D370: the head of a product) */
export function groupByProduct(cards: readonly BankCard[]): { code: string; name: string; cards: BankCard[]; success: number }[] {
  const by = new Map<string, { code: string; name: string; cards: BankCard[]; success: number }>();
  for (const c of cards) {
    const g = by.get(c.product) ?? { code: c.product, name: c.productName, cards: [], success: 0 };
    g.cards.push(c);
    if (c.status === "success") g.success++;
    by.set(c.product, g);
  }
  return [...by.values()];
}

/**
 * THE DEFAULT VIEW (D370, the owner 17/12): compact rows grouped by product — a head per product with how many videos it has and how many succeeded — and in each row the little play button, the V number, a coloured line for the verdict, the cost of a sale,
 * the sales and the spend in big type, the ONE state word and who made it. A part with nothing in it is not drawn; the rest (numbers window, record, Drive, hooks) is in the «⋮» of the row.
 */
function Rows({ cards, canAsk, totals, onPlay, onDetails, onHistory }: { cards: BankCard[]; canAsk: boolean; totals?: Record<string, { n: number; success: number }> } & Handlers) {
  return (
    <div className="space-y-4">
      {groupByProduct(cards).map((g) => (
        <section key={g.code} aria-label={g.name} className="space-y-1">
          <h3 className="flex items-center justify-between gap-2 px-1 text-base font-extrabold text-fg">
            <span className="min-w-0 truncate">{g.name}</span>
            <span className="shrink-0 text-sm font-semibold text-fg-muted"><span className="tabular-nums">{totals?.[g.code]?.n ?? g.cards.length}</span> فيديو · <span className="tabular-nums text-ok">{totals?.[g.code]?.success ?? g.success}</span> ناجح</span>
          </h3>
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
            {g.cards.map((c) => {
              const badge = badgeOf(c);
              const who = c.maker ? MAKER_AR[c.maker] : null;
              return (
                <li key={c.id} className={cn("flex min-h-12 items-center gap-2 border-s-4 px-2 py-2", VERDICT_EDGE[verdictOf(c)])}>
                  <Tap type="button" onClick={() => onPlay(c)} disabled={!c.previewUrl} aria-label={`شغّل الفيديو ${c.number ?? c.name}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-accent disabled:text-fg-muted">
                    <Play className="size-5" aria-hidden />
                  </Tap>
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span dir="ltr" className="max-w-full truncate text-base font-extrabold tabular-nums text-fg">{c.number ?? c.name}</span>
                      <Pill tone={PILL[badge.tone]}>{badge.word}</Pill>
                      {badge.key === "running" ? <span className="sr-only">{VERDICT_AR[verdictOf(c)]}</span> : null}
                      {who ? <span className="text-sm text-fg-muted">{who}</span> : null}
                    </span>
                    {c.costPerOrder !== null || c.orders !== null || c.spendUsd !== null ? (
                      <span className="grid grid-cols-3 gap-2 pt-0.5">
                        {c.costPerOrder !== null ? <span className="min-w-0"><span className="block text-sm text-fg-muted">تكلفة المبيعة</span><span className="text-lg font-extrabold"><Num value={c.costPerOrder} unit="$" term="bankCost" /></span></span> : <span />}
                        {c.orders !== null ? <span className="min-w-0"><span className="block text-sm text-fg-muted">مبيعات</span><span className="text-lg font-extrabold"><Num value={Math.round(c.orders)} term="bankOrders" /></span></span> : <span />}
                        {c.spendUsd !== null ? <span className="min-w-0"><span className="block text-sm text-fg-muted">صرف</span><span className="text-base"><Num value={c.spendUsd} unit="$" term="bankSpend" /></span></span> : <span />}
                      </span>
                    ) : null}
                  </span>
                  <CardMenu c={c} canAsk={canAsk} onDetails={onDetails} onHistory={onHistory} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const COLS: { sort: Sort | null; header: string }[] = [
  { sort: null, header: "الفيديو" },
  { sort: null, header: "المنتج" },
  { sort: null, header: "البلد" },
  { sort: "newest", header: "التاريخ" },
  { sort: null, header: "الحالة" },
  { sort: "cheapest", header: "تكلفة المبيعة" },
  { sort: "sales", header: "المبيعات" },
  { sort: "spend", header: "الصرف" },
];

function SortHeader({ col, current }: { col: (typeof COLS)[number]; current: Sort }) {
  const nav = useQueryNav();
  if (!col.sort) return <th scope="col" className="h-11 whitespace-nowrap px-3 text-start text-sm font-bold">{col.header}</th>;
  const q = new URLSearchParams(nav.query.toString());
  q.delete("limit");
  q.set("sort", col.sort);
  return (
    <th scope="col" aria-sort={current === col.sort ? (col.sort === "cheapest" ? "ascending" : "descending") : "none"} className="h-11 whitespace-nowrap px-3 text-start text-sm font-bold">
      <Link href={`${nav.pathname}?${q}`} scroll={false} className={cn("inline-flex min-h-11 items-center gap-1 hover:text-fg", current === col.sort ? "text-fg" : "text-fg-muted")}>
        {col.header} {current === col.sort ? <span aria-hidden>↓</span> : null}
      </Link>
    </th>
  );
}

function Grid({ cards, sort, play }: { cards: BankCard[]; sort: Sort; play: (c: BankCard) => void }) {
  return (
    <>
      <div className="overflow-x-auto rounded-card border border-border bg-surface-1">
        <Table aria-label="فيديوهات البنك">
          <thead>
            <tr className="bg-surface-2 text-fg-muted">
              {COLS.map((c) => (
                <SortHeader key={c.header} col={c} current={sort} />
              ))}
            </tr>
          </thead>
          <tbody>
            {cards.map((c) => (
              <tr key={c.id} className="h-12 border-t border-border hover:bg-surface-2/60">
                <td className="px-3">
                  <Tap type="button" onClick={() => play(c)} disabled={!c.previewUrl} className="inline-flex min-h-11 items-center gap-2 font-bold text-accent disabled:text-fg-muted">
                    <Play className="size-4" aria-hidden /> <span dir="ltr" className="tabular-nums">{c.number ?? c.name}</span>
                  </Tap>
                </td>
                <td className="px-3 text-base">{c.productName}</td>
                <td className="px-3 text-base">{c.country ?? "—"}</td>
                <td dir="ltr" className="px-3 text-start text-base tabular-nums">{dayWords(c.day) ?? "—"}</td>
                <td className="px-3"><Pill tone={PILL[badgeOf(c).tone]}>{badgeOf(c).word}</Pill></td>
                <td className="px-3 text-end tabular-nums [direction:ltr]"><Num value={c.costPerOrder} unit="$" term="bankCost" /></td>
                <td className="px-3 text-end tabular-nums [direction:ltr]"><Num value={c.orders === null ? null : Math.round(c.orders)} term="bankOrders" /></td>
                <td className="px-3 text-end tabular-nums [direction:ltr]"><Num value={c.spendUsd} unit="$" term="bankSpend" /></td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </>
  );
}

interface Handlers {
  onPlay: (c: BankCard) => void;
  onDetails: (c: BankCard) => void;
  onHistory: (c: BankCard) => void;
}

function Board({ cards, canAsk, onPlay, onDetails, onHistory }: { cards: BankCard[]; canAsk: boolean } & Handlers) {
  const old = cards.filter((c) => c.status === null);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {BANK_STATUSES.map((s) => {
          const mine = cards.filter((c) => c.status === s);
          return (
            <section key={s} aria-label={STATUS_WORD[s]} className="min-w-0 space-y-3">
              <h3 className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-base font-extrabold text-fg">
                {STATUS_WORD[s]} <span className="tabular-nums text-fg-muted">{mine.length}</span>
              </h3>
              <ul className="space-y-3">
                {mine.map((c) => (
                  <BankVideoCard key={c.id} c={c} size="small" canAsk={canAsk} onPlay={onPlay} onDetails={onDetails} onHistory={onHistory} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {old.length ? (
        <section aria-label="بلا حالة" className="space-y-3">
          <h3 className="rounded-lg bg-surface-2 px-3 py-2 text-base font-extrabold text-fg">فيديوهات قديمة بلا حالة <span className="tabular-nums text-fg-muted">{old.length}</span></h3>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {old.map((c) => (
              <BankVideoCard key={c.id} c={c} size="small" canAsk={canAsk} onPlay={onPlay} onDetails={onDetails} onHistory={onHistory} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** the cards in the view the person chose (kept on his device); ONE player and ONE numbers window serve every card */
export function BankViews({ cards, sort, canAsk, totals }: { cards: BankCard[]; sort: Sort; canAsk: boolean; /** the real number of videos and successes of each product on the whole list (the rows drawn are only the first part of it) */ totals?: Record<string, { n: number; success: number }> }) {
  const [saved] = useBankView();
  const view = viewOf(saved);
  const [playing, setPlaying] = useState<BankCard | null>(null);
  const [detailsOf, setDetailsOf] = useState<BankCard | null>(null);
  const [recordOf, setRecordOf] = useState<BankCard | null>(null);
  const h: Handlers = { onPlay: setPlaying, onDetails: setDetailsOf, onHistory: setRecordOf };
  const body =
    view === "wheel" ? (
      <Wheel cards={cards} open={setPlaying} />
    ) : view === "gallery" ? (
      <Gallery cards={cards} play={setPlaying} />
    ) : view === "list" ? (
      <Rows cards={cards} canAsk={canAsk} totals={totals} {...h} />
    ) : view === "table" ? (
      <Grid cards={cards} sort={sort} play={setPlaying} />
    ) : view === "board" ? (
      <Board cards={cards} canAsk={canAsk} {...h} />
    ) : (
      <ul className={cn("grid gap-3", view === "big" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3")}>
        {cards.map((c) => (
          <BankVideoCard key={c.id} c={c} size={view === "big" ? "big" : "small"} canAsk={canAsk} {...h} />
        ))}
      </ul>
    );
  return (
    <>
      {body}
      <VideoPlayer open={playing !== null} onClose={() => setPlaying(null)} title={playing ? `فيديو ${playing.number ?? playing.name}` : "فيديو"} previewUrl={playing?.previewUrl ?? null} openUrl={playing?.openUrl ?? null} />
      {detailsOf ? <VideoDetailsDialog open onClose={() => setDetailsOf(null)} c={detailsOf} /> : null}
      {recordOf ? <VideoHistoryDialog open onClose={() => setRecordOf(null)} c={recordOf} /> : null}
    </>
  );
}
