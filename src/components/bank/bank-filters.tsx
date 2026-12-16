"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, Trash2 } from "lucide-react";
import { ViewSwitch } from "@/components/bank/bank-views";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select } from "@/components/ui/input";
import { Fold } from "@/components/ui/fold";
import { Modal } from "@/components/ui/modal";
import { Tap } from "@/components/ui/tap";
import { BANK_STATUSES } from "@/core/bank-flow";
import { COST_BANDS, COST_BAND_AR, PRESETS, PRESET_AR, RUN_AR, RUN_STATES, SECTIONS, SECTION_AR, SORTS, SORT_AR, STATUS_WORD, moreCount, type Filters, type Preset } from "@/core/bank-page";
import { COUNTRY_AR } from "@/core/bank-table";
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
  presetCounts: Record<Preset, number>;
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
    nav.set({ section: null, status: null, run: null, up: null, pg: null, grp: null, cost: null, sfrom: null, sto: null, ufrom: null, uto: null, hk: null, preset: null });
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
        <Field label="مين عمل الفيديو">
          <Select value={f.section} onChange={pick("section")}>
            {SECTIONS.map((s) => <option key={s} value={s}>{SECTION_AR[s]}</option>)}
          </Select>
        </Field>
        <Field label="الحكم">
          <Select value={f.status} onChange={pick("status")}>
            <option value="all">كل الأحكام</option>
            {BANK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_WORD[s]}</option>)}
          </Select>
        </Field>
        <Field label="الحالة هلق">
          <Select value={f.run} onChange={pick("run")}>
            <option value="all">كل الحالات</option>
            {RUN_STATES.map((s) => <option key={s} value={s}>{RUN_AR[s]}</option>)}
          </Select>
        </Field>
        <Field label="مرفوع">
          <Select value={f.up} onChange={pick("up")}>
            <option value="all">الكل</option>
            <option value="yes">مرفوع</option>
            <option value="no">مش مرفوع</option>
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
            {COST_BANDS.map((b) => <option key={b} value={b}>{COST_BAND_AR[b]}</option>)}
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
 * The filters of the bank in ONE tidy block (D347, the owner's order): a search and the view switch, then country · product · calendar · «فلاتر أكتر» (with how many are on) · sort — one line — and the ready filters with their counts.
 * Everything lives in the address (a shared link keeps it); the saved filters live on this device.
 */
export function BankFilters({ f, o, children }: { f: Filters; o: FilterOptions; /** the section chips under the ready filters (they fold with them) */ children?: React.ReactNode }) {
  const nav = useQueryNav();
  const [more, setMore] = useState(false);
  const n = moreCount(f);
  return (
    <div data-tour="bank-filters" className="space-y-3">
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
      <Fold id="bank.filters" title="الفلاتر" extra={n ? `(${n} شغّالة)` : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="البلد" value={f.country} onChange={(e) => nav.set({ bcountry: e.target.value === "all" ? null : e.target.value })} className="w-auto min-w-32">
          <option value="all">كل البلدان</option>
          {[...new Set([...Object.keys(COUNTRY_AR), ...o.countries])].map((c) => <option key={c} value={c}>{(COUNTRY_AR as Record<string, string>)[c] ?? c}</option>)}
        </Select>
        <Select aria-label="المنتج" value={f.product} onChange={(e) => nav.set({ product: e.target.value === "all" ? null : e.target.value })} className="w-auto min-w-32">
          <option value="all">كل المنتجات</option>
          {o.products.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
        </Select>
        <DateRangeFilter range={f.range} today={o.today} />
        <Button variant="secondary" onClick={() => setMore(true)} aria-label={`فلاتر أكتر${n ? `، ${n} شغّالة` : ""}`}>
          <SlidersHorizontal className="size-4" aria-hidden /> فلاتر أكتر{n ? <span className="tabular-nums"> ({n})</span> : null}
        </Button>
        <Select aria-label="الترتيب" value={f.sort} onChange={(e) => nav.set({ sort: e.target.value === "newest" ? null : e.target.value })} className="w-auto min-w-32">
          {SORTS.map((s) => <option key={s} value={s}>{SORT_AR[s]}</option>)}
        </Select>
      </div>
      <nav aria-label="فلاتر جاهزة" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {PRESETS.map((p) => (
          <Tap key={p} type="button" aria-pressed={f.preset === p} onClick={() => nav.set({ preset: f.preset === p ? null : p })} className={cn("flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-base font-semibold", f.preset === p ? "border-accent bg-accent/10 text-fg" : "border-border bg-surface-1 text-fg-muted hover:text-fg")}>
            {PRESET_AR[p]} <span className="tabular-nums text-sm">{o.presetCounts[p]}</span>
          </Tap>
        ))}
      </nav>
      {children}
      </Fold>
      <Modal open={more} title="فلاتر أكتر" onClose={() => setMore(false)}>
        <MoreFilters f={f} o={o} onClose={() => setMore(false)} />
      </Modal>
    </div>
  );
}
