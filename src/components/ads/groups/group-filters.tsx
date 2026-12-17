"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Field } from "@/components/ui/field";
import { FilterBar, type BarRow } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { RememberFilters } from "@/components/ads/remember-filters";
import { GROUP_SORTS, GROUP_SORT_AR, activeGroupFilters, type GroupFilters, type GroupSort, type groupBarCounts } from "@/core/ad-groups";
import type { DateRange } from "@/core/date-range";
import { useQueryNav } from "@/lib/use-query-nav";

export interface GroupFilterOptions {
  accounts: { metaId: string; name: string }[];
  products: { code: string; name: string }[];
  campaigns: { id: string; name: string }[];
}

/**
 * The filters of the ads page (D356 · D370): the ONE bar of the three ads tabs — dropdowns (product · account · days · sort; the country is the header's), «الحكم» (ناجحة · فاشلة · لسا ما انحكمت) and «الحالة» (شغّالة · موقوفة · مخفية) as buttons with their counts,
 * «n مجموعة» and «مسح الفلاتر» always there; «فلاتر أكتر» holds the campaign and the old campaigns. The campaign is only a FILTER (a card is an ad set, never a campaign). Everything lives in the address, so Back and a shared link keep it.
 */
export function GroupFiltersBar({ f, o, count, bar, sort = "spend", range, today }: { f: GroupFilters; o: GroupFilterOptions; count: number; bar?: ReturnType<typeof groupBarCounts>; sort?: GroupSort; range?: DateRange; today?: string }) {
  const nav = useQueryNav();
  const [more, setMore] = useState(false);
  const set = (key: string) => (v: string | null) => nav.set({ [key]: v, pg: null });
  const sel = (key: string) => (v: string) => set(key)(v === "all" ? null : v);
  const active = activeGroupFilters(f) + (sort !== "spend" ? 1 : 0);
  const extras = [f.campaign !== "all", f.state === "archive"].filter(Boolean).length;
  const zero = { verdict: { success: 0, fail: 0, none: 0 }, state: { running: 0, stopped: 0, hidden: 0 } };
  const b = bar ?? zero;
  const rows: BarRow[] = [
    { key: "verdict", label: "الحكم", value: f.verdict, onPick: set("vd"), choices: [{ value: "success", label: "ناجحة", count: b.verdict.success, tone: "ok" }, { value: "fail", label: "فاشلة", count: b.verdict.fail, tone: "danger" }, { value: "none", label: "لسا ما انحكمت", count: b.verdict.none }] },
    { key: "state", label: "الحالة", value: f.state, onPick: set("st"), choices: [{ value: "running", label: "شغّالة", count: b.state.running }, { value: "stopped", label: "موقوفة", count: b.state.stopped }, { value: "hidden", label: "مخفية", count: b.state.hidden }] },
  ];
  return (
    <>
      <RememberFilters page="campaigns" />
      <FilterBar
        selects={[
          { key: "product", label: "المنتج", value: f.product, options: [{ value: "all", label: "كل المنتجات" }, ...o.products.map((p) => ({ value: p.code, label: p.name }))], onChange: sel("product") },
          { key: "account", label: "الحساب الإعلاني", value: f.account, options: [{ value: "all", label: "كل الحسابات" }, ...o.accounts.map((a) => ({ value: a.metaId, label: a.name }))], onChange: sel("acct") },
          { key: "sort", label: "الترتيب", value: sort, options: GROUP_SORTS.map((s) => ({ value: s, label: GROUP_SORT_AR[s] })), onChange: (v) => set("srt")(v === "spend" ? null : v) },
        ]}
        slot={range && today ? <DateRangeFilter range={range} today={today} label="الفترة" /> : undefined}
        rows={rows}
        shown={count}
        noun="مجموعة"
        active={active}
        onClear={() => nav.set({ acct: null, cn: null, product: null, st: null, vd: null, camp: null, srt: null, pg: null, from: null, to: null, d: null, cl: "1" })}
        extra={
          <Button variant="secondary" size="sm" onClick={() => setMore(true)} aria-label={`فلاتر أكتر${extras ? `، ${extras} شغّالة` : ""}`}>
            <SlidersHorizontal className="size-4" aria-hidden /> فلاتر أكتر{extras ? <span className="tabular-nums"> ({extras})</span> : null}
          </Button>
        }
      />
      <Modal open={more} title="فلاتر أكتر" onClose={() => setMore(false)}>
        <div className="space-y-4">
          <Field label="الحملة">
            <Select aria-label="الحملة" value={f.campaign} onChange={(e) => sel("camp")(e.target.value)}>
              <option value="all">كل الحملات</option>
              {o.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="الحملات القديمة">
            <Select aria-label="الحملات القديمة" value={f.state === "archive" ? "archive" : "no"} onChange={(e) => set("st")(e.target.value === "archive" ? "archive" : null)}>
              <option value="no">لا، الحالية بس</option>
              <option value="archive">أرشيف (حملات قديمة)</option>
            </Select>
          </Field>
          <Button onClick={() => setMore(false)}>تمام</Button>
        </div>
      </Modal>
    </>
  );
}
