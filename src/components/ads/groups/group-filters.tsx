"use client";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import type { GroupFilters } from "@/core/ad-groups";
import { COUNTRY_AR } from "@/core/bank-table";
import { useQueryNav } from "@/lib/use-query-nav";

export interface GroupFilterOptions {
  accounts: { metaId: string; name: string }[];
  countries: string[];
  products: { code: string; name: string }[];
  campaigns: { id: string; name: string }[];
}

/**
 * The filters of the ads page (D356, the owner's design): dropdowns in two tidy rows — the ad account (everyone and each of his accounts by name), the country, the product, the state (running · stopped · hidden), the verdict, the campaign — and one button to clear them.
 * The campaign is only a FILTER (a card is an ad set, never a campaign). Everything lives in the address, so Back and a shared link keep it.
 */
export function GroupFiltersBar({ f, o, count }: { f: GroupFilters; o: GroupFilterOptions; count: number }) {
  const nav = useQueryNav();
  const on = (key: string) => (e: React.ChangeEvent<HTMLSelectElement>) => nav.set({ [key]: e.target.value === "all" ? null : e.target.value });
  const active = [f.account, f.country, f.product, f.state, f.verdict, f.campaign].filter((v) => v !== "all").length;
  return (
    <div data-tour="ads-filters" className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Select aria-label="الحساب الإعلاني" value={f.account} onChange={on("acct")} className="col-span-2 md:col-span-1">
          <option value="all">كل الحسابات</option>
          {o.accounts.map((a) => <option key={a.metaId} value={a.metaId}>{a.name}</option>)}
        </Select>
        <Select aria-label="البلد" value={f.country} onChange={on("cn")}>
          <option value="all">كل البلدان</option>
          {o.countries.map((c) => <option key={c} value={c}>{(COUNTRY_AR as Record<string, string>)[c] ?? c}</option>)}
        </Select>
        <Select aria-label="المنتج" value={f.product} onChange={on("product")}>
          <option value="all">كل المنتجات</option>
          {o.products.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Select aria-label="الحالة" value={f.state} onChange={on("st")}>
          <option value="all">كل الحالات</option>
          <option value="running">شغّالة</option>
          <option value="stopped">موقوفة</option>
          <option value="hidden">مخفية</option>
          <option value="archive">أرشيف (حملات قديمة)</option>
        </Select>
        <Select aria-label="الحكم" value={f.verdict} onChange={on("vd")}>
          <option value="all">كل الأحكام</option>
          <option value="success">ناجحة</option>
          <option value="fail">فاشلة</option>
          <option value="none">بلا حكم</option>
        </Select>
        <Select aria-label="الحملة" value={f.campaign} onChange={on("camp")} className="col-span-2 md:col-span-1">
          <option value="all">كل الحملات</option>
          {o.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-fg-muted">{count} مجموعة</p>
        <Button variant="ghost" size="sm" disabled={active === 0} onClick={() => nav.set({ acct: null, cn: null, product: null, st: null, vd: null, camp: null })}>
          مسح الفلاتر{active ? <span className="tabular-nums"> ({active})</span> : null}
        </Button>
      </div>
    </div>
  );
}
