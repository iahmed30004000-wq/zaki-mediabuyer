"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, Trash2 } from "lucide-react";
import { ViewSwitch } from "@/components/bank/bank-views";
import { FilterBar, type BarRow } from "@/components/ui/filter-bar";
import { RememberFilters } from "@/components/ads/remember-filters";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select } from "@/components/ui/input";
import { Fold } from "@/components/ui/fold";
import { Modal } from "@/components/ui/modal";
import { Tap } from "@/components/ui/tap";
import { BADGE_WORD } from "@/core/bank-link";
import { BADGE_KEYS, COST_BANDS, costBandWords, PRESET_AR, SECTIONS, SECTION_AR, SORTS, SORT_AR, VERDICTS, VERDICT_AR, VERDICT_TONE, activeCount, moreCount, type Filters, type Preset, type barCountsOf } from "@/core/bank-page";
import { useQueryNav } from "@/lib/use-query-nav";
import { useSaved } from "@/lib/use-saved";
import { cn } from "@/lib/utils";

interface Saved {
  name: string;
  /** the address's query, without `limit` */
  qs: string;
}
const SAVED_KEY = "bank.filters";
const parseSaved = (raw: string | null): Saved[] => {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is Saved => !!x && typeof x.name === "string" && typeof x.qs === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
};

export interface FilterOptions {
  countries: string[];
  products: { code: string; name: string }[];
  pages: string[];
  adsets: string[];
  today: string;
}

/** the numbers a pair of boxes stands for: «من» and «لـ» */
/** the two boxes are typed freely and written to the address when the person leaves them (not at every key: each write draws the page again) */
function Pair({ label, from, to, onFrom, onTo, onCommit }: { label: string; from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void; onCommit: () => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-base font-semibold text-fg">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <Input type="number" inputMode="numeric" min={0} dir="ltr" placeholder="من" aria-label={`${label} من`} value={from} onChange={(e) => onFrom(e.target.value)} onBlur={onCommit} />
        <Input type="number" inputMode="numeric" min={0} dir="ltr" placeholder="لـ" aria-label={`${label} لـ`} value={to} onChange={(e) => onTo(e.target.value)} onBlur={onCommit} />
      </div>
    </div>
  );
}

function MoreFilters({ f, o, onClose }: { f: Filters; o: FilterOptions; onClose: () => void }) {
  const nav = useQueryNav();
  const router = useRouter();
  const [saved, setSaved] = useSaved(SAVED_KEY);
  const [name, setName] = useState("");
  const [v, setV] = useState({ sfrom: nav.get("sfrom") ?? "", sto: nav.get("sto") ?? "", ufrom: nav.get("ufrom") ?? "", uto: nav.get("uto") ?? "" });
  const list = parseSaved(saved);
  const pick = (key: string) => (e: React.ChangeEvent<HTMLSelectElement>) => nav.set({ [key]: e.target.value === "all" ? null : e.target.value });
  const clearAll = () => {
    nav.set({ pg: null, grp: null, cost: null, sfrom: null, sto: null, ufrom: null, uto: null, hk: null, preset: null });
    setV({ sfrom: "", sto: "", ufrom: "", uto: "" });
  };
  const save = () => {
    const q = new URLSearchParams(nav.query.toString());
    q.delete("limit");
    if (!name.trim() || !q.size) return;
    setSaved(JSON.stringify([...list.filter((s) => s.name !== name.trim()), { name: name.trim().slice(0, 40), qs: q.toString() }].slice(-20)));
    setName("");
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="فلاتر خاصة">
          <Select value={f.preset} onChange={pick("preset")}>
            <option value="all">بلا</option>
            {(["needHooks", "tired"] as const).map((p) => <option key={p} value={p}>{PRESET_AR[p]}</option>)}
          </Select>
        </Field>
        <Field label="الصفحة">
          <Select value={f.page} onChange={pick("pg")}>
            <option value="all">كل الصفحات</option>
            {o.pages.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="المجموعة الإعلانية">
          <Select value={f.adset} onChange={pick("grp")}>
            <option value="all">كل المجموعات</option>
            {o.adsets.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="التكلفة">
          <Select value={f.cost} onChange={pick("cost")}>
            <option value="all">أي تكلفة</option>
            {COST_BANDS.map((b) => <option key={b} value={b}>{costBandWords(f.edges)[b]}</option>)}
          </Select>
        </Field>
        <Field label="أخد هوكات">
          <Select value={f.hooks} onChange={pick("hk")}>
            <option value="all">الكل</option>
            <option value="asked">أخد هوكات</option>
            <option value="none">ما أخد</option>
          </Select>
        </Field>
        <Pair label="عدد المبيعات" from={v.sfrom} to={v.sto} onFrom={(x) => setV({ ...v, sfrom: x })} onTo={(x) => setV({ ...v, sto: x })} onCommit={() => nav.set({ sfrom: v.sfrom || null, sto: v.sto || null })} />
        <Pair label="كم مرة انستعمل" from={v.ufrom} to={v.uto} onFrom={(x) => setV({ ...v, ufrom: x })} onTo={(x) => setV({ ...v, uto: x })} onCommit={() => nav.set({ ufrom: v.ufrom || null, uto: v.uto || null })} />
      </div>
      <div className="space-y-2 border-t border-border pt-3">
        <p className="text-base font-extrabold text-fg">فلاتر محفوظة</p>
        {list.length === 0 ? <p className="text-base text-fg-muted">ما في فلتر محفوظ. اختار الفلاتر اللي بدك ياها واحفظها باسم.</p> : null}
        <ul className="flex flex-wrap gap-2">
          {list.map((s) => (
            <li key={s.name} className="inline-flex items-center rounded-xl border border-border bg-surface-1">
              <Tap type="button" onClick={() => { router.push(`${nav.pathname}?${s.qs}`, { scroll: false }); onClose(); }} className="min-h-11 px-3 text-base font-semibold text-fg">{s.name}</Tap>
              <IconButton aria-label={`احذف الفلتر ${s.name}`} onClick={() => setSaved(JSON.stringify(list.filter((x) => x.name !== s.name)))}><Trash2 className="size-4" aria-hidden /></IconButton>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input value={name} maxLength={40} placeholder="اسم الفلتر" aria-label="اسم الفلتر" onChange={(e) => setName(e.target.value)} />
          <Button variant="secondary" disabled={!name.trim()} onClick={save}>احفظ</Button>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={clearAll}>شيل الفلاتر</Button>
        <Button onClick={onClose}>تمام</Button>
      </div>
    </div>
  );
}

/**
 * The filters of the bank (D370, the owner 17/12): a search and the view switch, then the ONE bar of the three ads tabs (src/components/ui/filter-bar.tsx) — dropdowns (product · days · sort; the country is the header's), then «الحكم» · «الحالة» · «المصدر» as buttons with their counts
 * and colours, «110 فيديو» as a small line and «مسح الفلاتر» always there; «فلاتر أكتر» keeps only what the bar does not show. Everything lives in the address (a shared link keeps it); the saved filters live on this device.
 */
export function BankFilters({ f, o, bar, shown }: { f: Filters; o: FilterOptions; bar: ReturnType<typeof barCountsOf>; shown: number }) {
  const nav = useQueryNav();
  const [more, setMore] = useState(false);
  const n = moreCount(f);
  const pick = (key: string) => (v: string | null) => nav.set({ [key]: v });
  const rows: BarRow[] = [
    { key: "verdict", label: "الحكم", value: f.verdict, onPick: pick("vd"), choices: VERDICTS.map((v) => ({ value: v, label: VERDICT_AR[v], count: bar.verdict[v], tone: VERDICT_TONE[v] === "plain" ? "neutral" : VERDICT_TONE[v] })) },
    { key: "badge", label: "الحالة", value: f.badge, onPick: pick("bd"), choices: BADGE_KEYS.map((k) => ({ value: k, label: BADGE_WORD[k], count: bar.badge[k] })) },
    { key: "source", label: "المصدر", value: f.section, onPick: pick("section"), choices: SECTIONS.filter((s) => s !== "all").map((s) => ({ value: s, label: SECTION_AR[s], count: bar.section[s] })) },
  ];
  return (
    <div data-tour="bank-filters" className="space-y-3">
      <RememberFilters page="bank" />
      <div className="flex flex-wrap items-center gap-2">
        {/* keyed by the address's own search: «شيل الفلاتر», Back and a saved filter show what the address says */}
        <form
          key={f.q}
          className="min-w-48 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            nav.set({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() || null });
          }}
        >
          <Input type="search" name="q" defaultValue={f.q} placeholder="ابحث برقم الفيديو أو اسمو (مثل V183)" aria-label="بحث" onBlur={(e) => e.target.value.trim() !== f.q && nav.set({ q: e.target.value.trim() || null })} />
        </form>
        <ViewSwitch />
      </div>
      <Fold id="bank.filters" title="الفلاتر" extra={activeCount(f) ? `(${activeCount(f)} شغّالة)` : undefined}>
        <FilterBar
          selects={[
            { key: "product", label: "المنتج", value: f.product, options: [{ value: "all", label: "كل المنتجات" }, ...o.products.map((p) => ({ value: p.code, label: p.name }))], onChange: (v) => nav.set({ product: v === "all" ? null : v }) },
            { key: "sort", label: "الترتيب", value: f.sort, options: SORTS.map((s) => ({ value: s, label: SORT_AR[s] })), onChange: (v) => nav.set({ sort: v === "newest" ? null : v }) },
          ]}
          slot={<DateRangeFilter range={f.range} today={o.today} />}
          rows={rows}
          shown={shown}
          noun="فيديو"
          active={activeCount(f)}
          onClear={() => nav.set({ product: null, vd: null, bd: null, section: null, status: null, run: null, up: null, pg: null, grp: null, cost: null, sfrom: null, sto: null, ufrom: null, uto: null, hk: null, preset: null, q: null, from: null, to: null, sort: null, cl: "1" })}
          extra={
            <Button variant="secondary" size="sm" onClick={() => setMore(true)} aria-label={`فلاتر أكتر${n ? `، ${n} شغّالة` : ""}`}>
              <SlidersHorizontal className="size-4" aria-hidden /> فلاتر أكتر{n ? <span className="tabular-nums"> ({n})</span> : null}
            </Button>
          }
        />
      </Fold>
      <Modal open={more} title="فلاتر أكتر" onClose={() => setMore(false)}>
        <MoreFilters f={f} o={o} onClose={() => setMore(false)} />
      </Modal>
    </div>
  );
}
