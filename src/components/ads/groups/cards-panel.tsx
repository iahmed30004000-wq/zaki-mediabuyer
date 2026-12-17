"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, SlidersHorizontal } from "lucide-react";
import { Num } from "@/components/mb/num";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { MAX_PER_PAGE, MIN_PER_PAGE } from "@/core/ad-groups-page";
import { useToast } from "@/components/ui/toast";
import { CARD_AR, CARD_KEYS, type CardKey, type Totals } from "@/core/ad-groups";
import { callJson } from "@/lib/call";

function Value({ k, t }: { k: CardKey; t: Totals }) {
  switch (k) {
    case "spend": return <Num value={t.spend} unit="$" term="spend" big />;
    case "orders": return <Num value={t.orders} term="confirmedOrdersDay" big />;
    case "costPerOrder": return <Num value={t.costPerOrder} unit="$" term="costPerOrder" big />;
    case "profit": return <Num value={t.profit} unit="$" term="profitEst" big tone={t.profit === null ? undefined : t.profit < 0 ? "danger" : "ok"} />;
    case "budget": return <Num value={t.budget} unit="$" term="spend" big />;
    case "clicks": return <Num value={t.clicks} big />;
    case "perProduct":
      return t.perProduct.length === 0 ? (
        <Num value={null} big />
      ) : (
        <ul className="space-y-1">
          {t.perProduct.slice(0, 5).map((p) => (
            <li key={p.code} className="flex items-center justify-between gap-2 text-base">
              <span className="min-w-0 flex-1 truncate text-fg" title={p.name}>{p.name}</span>
              <span className="shrink-0"><Num value={p.cost} unit="$" term="costPerOrder" /></span>
            </li>
          ))}
        </ul>
      );
  }
}

/**
 * The small cards on top of the ads page (D356): spent · confirmed orders · cost of an order · profit or loss · the cost of each product — and, with «عدّل البطاقات», each person adds, removes and orders them (saved for them). All are the numbers of the days chosen and of the
 * filtered groups; a number nobody knows is «—».
 */
export function CardsPanel({ cards, totals, perPage }: { cards: CardKey[]; totals: Totals; /** how many group cards on a page */ perPage: number }) {
  const { toast } = useToast();
  const router = useRouter();
  const [list, setList] = useState<CardKey[]>(cards);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [per, setPer] = useState(String(perPage));
  const move = (i: number, d: -1 | 1) => setList((l) => {
    const n = [...l];
    const j = i + d;
    if (j < 0 || j >= n.length) return l;
    [n[i], n[j]] = [n[j]!, n[i]!];
    return n;
  });
  async function save() {
    const n = Number(per);
    if (!Number.isInteger(n) || n < MIN_PER_PAGE || n > MAX_PER_PAGE) return toast(`عدد المجموعات بالصفحة من ${MIN_PER_PAGE} لـ ${MAX_PER_PAGE}`, "error");
    setBusy(true);
    const r = await callJson("/api/ads/page-prefs", { method: "PUT", body: { cards: list, perPage: n } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "ما انحفظ", "error");
    setOpen(false);
    toast("انحفظت البطاقات", "success");
    router.refresh();
  }
  return (
    <section data-tour="ads-cards" aria-label="بطاقات الأرقام" className="space-y-2">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {list.map((k) => (
          <div key={k} className={`min-w-0 rounded-card border border-border bg-surface-1 p-3 ${k === "perProduct" ? "col-span-2 lg:col-span-1" : ""}`}>
            <p className="text-sm text-fg-muted">{CARD_AR[k]}</p>
            <Value k={k} t={totals} />
          </div>
        ))}
      </div>
      <p className="text-sm text-fg-muted">الأرقام فوق على كل المجموعات حسب الفلاتر، حتى الموقوفة واللي ما صرفت.</p>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}><SlidersHorizontal className="size-4" aria-hidden /> عدّل البطاقات</Button>
      <Modal open={open} title="عدّل البطاقات" onClose={() => setOpen(false)}>
        <div className="space-y-3">
          <p className="text-base text-fg-muted">اختار شو يظهر فوق ورتّبو. بيتحفظ إلك بس.</p>
          <ul className="space-y-1">
            {CARD_KEYS.filter((k) => list.includes(k)).sort((a, b) => list.indexOf(a) - list.indexOf(b)).map((k) => (
              <li key={k} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1">
                <span className="min-w-0 flex-1 text-base text-fg">{CARD_AR[k]}</span>
                <Button size="sm" variant="ghost" aria-label={`فوق ${CARD_AR[k]}`} onClick={() => move(list.indexOf(k), -1)}><ArrowUp className="size-4" aria-hidden /></Button>
                <Button size="sm" variant="ghost" aria-label={`تحت ${CARD_AR[k]}`} onClick={() => move(list.indexOf(k), 1)}><ArrowDown className="size-4" aria-hidden /></Button>
                <Button size="sm" variant="ghost" onClick={() => setList((l) => (l.length > 1 ? l.filter((x) => x !== k) : l))}>شيل</Button>
              </li>
            ))}
          </ul>
          <p className="text-base font-bold text-fg">زيد</p>
          <ul className="space-y-1">
            {CARD_KEYS.filter((k) => !list.includes(k)).map((k) => (
              <li key={k}>
                <Checkbox checked={false} label={CARD_AR[k]} onChange={() => setList((l) => [...l, k])} />
              </li>
            ))}
          </ul>
          <Field label="كم مجموعة بالصفحة" hint={`من ${MIN_PER_PAGE} لـ ${MAX_PER_PAGE}`}>
            <Input dir="ltr" inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} className="w-28" />
          </Field>
          <Button loading={busy} onClick={() => void save()}>احفظ</Button>
        </div>
      </Modal>
    </section>
  );
}
