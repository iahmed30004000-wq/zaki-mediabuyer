"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { countryName, type CountryRow, type StoreRow } from "@/core/places";
import { callJson } from "@/lib/call";
import { PLACES_URL } from "@/lib/places-urls";

const COUNTRY_ADDED = "انضاف البلد";
const STORE_ADDED = "انضاف المتجر";

export interface PlacesPanelProps {
  countries: CountryRow[];
  stores: StoreRow[];
  pages: { metaId: string; name: string; code: string | null; storeKey: string | null }[];
  /** the demo or a caller who is not the owner: nothing can be changed */
  readOnly: boolean;
}

/**
 * «البلدان والمتاجر» (T10 · D173): the countries the site works in (Syria and Jordan are on, the rest wait), the stores of each (with the id the orders system knows it by), and which store each Facebook page belongs to.
 * Every change is saved at once and the page reads again; nothing is deleted — a country or a store is switched off.
 */
export function PlacesPanel({ countries, stores, pages, readOnly }: PlacesPanelProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [c, setC] = useState({ key: "", nameAr: "", currency: "" });
  const [s, setS] = useState({ key: "", name: "", countryKey: countries.find((x) => x.active)?.key ?? "", omsStoreId: "", currency: "" });

  const send = async (id: string, url: string, method: string, body: unknown, done: string): Promise<boolean> => {
    setBusy(id);
    const r = await callJson(url, { method, body });
    setBusy(null);
    if (!r.ok) {
      toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      return false;
    }
    toast(done, "success");
    router.refresh();
    return true;
  };

  const addCountry = async () => {
    if (await send("add-country", PLACES_URL.countries, "POST", { key: c.key, nameAr: c.nameAr, currency: c.currency }, COUNTRY_ADDED)) setC({ key: "", nameAr: "", currency: "" });
  };
  const addStore = async () => {
    const body = { key: s.key, name: s.name, countryKey: s.countryKey, ...(s.omsStoreId.trim() ? { omsStoreId: s.omsStoreId.trim() } : {}), ...(s.currency.trim() ? { currency: s.currency } : {}) };
    if (await send("add-store", PLACES_URL.stores, "POST", body, STORE_ADDED)) setS({ ...s, key: "", name: "", omsStoreId: "", currency: "" });
  };

  return (
    <div className="space-y-5">
      <Panel className="space-y-3" id="countries">
        <div>
          <h2 className="text-base font-bold text-fg">البلدان</h2>
          <p className="text-sm text-fg-muted">سوريا والأردن شغّالين، والباقي مطفي لحد ما تفتحه. البلد ما بينحذف، بينطفي.</p>
        </div>
        <ul className="divide-y divide-border">
          {countries.map((x) => (
            <li key={x.key} className="flex min-h-12 items-center gap-3 py-1">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-fg">{x.nameAr}</span>
                <span dir="ltr" className="block text-start text-sm text-fg-muted">
                  {x.key} · {x.currency}
                </span>
              </span>
              <Pill tone={x.active ? "ok" : "neutral"}>{x.active ? "شغّال" : "مطفي"}</Pill>
              <Switch label={`${x.nameAr}: شغّال`} checked={x.active} disabled={readOnly || busy === "c-" + x.key} onCheckedChange={(on) => void send("c-" + x.key, PLACES_URL.country(x.key), "PATCH", { active: on }, on ? "انفتح البلد" : "انطفى البلد")} />
            </li>
          ))}
        </ul>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="رمز البلد" hint="حرفين إنجليزي مثل AE">
            <Input dir="ltr" value={c.key} maxLength={2} onChange={(e) => setC({ ...c, key: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="اسم البلد">
            <Input value={c.nameAr} maxLength={40} onChange={(e) => setC({ ...c, nameAr: e.target.value })} />
          </Field>
          <Field label="العملة" hint="ثلاث حروف مثل AED">
            <Input dir="ltr" value={c.currency} maxLength={3} onChange={(e) => setC({ ...c, currency: e.target.value.toUpperCase() })} />
          </Field>
        </div>
        <Button size="sm" loading={busy === "add-country"} disabled={readOnly || !c.key || !c.nameAr || !c.currency} onClick={() => void addCountry()}>
          ضيف بلد
        </Button>
      </Panel>

      <Panel className="space-y-3" id="stores">
        <div>
          <h2 className="text-base font-bold text-fg">المتاجر</h2>
          <p className="text-sm text-fg-muted">كل متجر إله بلد، ورقمه بنظام الطلبات (بيتعبّى هون مش بالكود).</p>
        </div>
        {stores.length ? (
          <ul className="divide-y divide-border">
            {stores.map((x) => (
              <li key={x.key} className="flex min-h-12 items-center gap-3 py-1">
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold text-fg">{x.name}</span>
                  <span className="block text-sm text-fg-muted">
                    {countryName(x.countryKey, countries)} · {x.currency} · {x.omsStoreId ? `رقمه بنظام الطلبات ${x.omsStoreId}` : "رقمه بنظام الطلبات —"}
                  </span>
                </span>
                <Pill tone={x.active ? "ok" : "neutral"}>{x.active ? "شغّال" : "مطفي"}</Pill>
                <Switch label={`${x.name}: شغّال`} checked={x.active} disabled={readOnly || busy === "s-" + x.key} onCheckedChange={(on) => void send("s-" + x.key, PLACES_URL.store(x.key), "PATCH", { active: on }, on ? "انفتح المتجر" : "انطفى المتجر")} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-fg-muted">ما في متاجر لسا — ضيف أول متجر من تحت.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="اسم المتجر">
            <Input value={s.name} maxLength={60} onChange={(e) => setS({ ...s, name: e.target.value })} />
          </Field>
          <Field label="رمز المتجر" hint="اسم قصير بالإنجليزي، حروف صغيرة وأرقام وشرطة">
            <Input dir="ltr" value={s.key} maxLength={40} onChange={(e) => setS({ ...s, key: e.target.value.toLowerCase() })} />
          </Field>
          <Field label="البلد">
            <Select value={s.countryKey} onChange={(e) => setS({ ...s, countryKey: e.target.value })}>
              {countries.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.nameAr}
                  {x.active ? "" : " (مطفي)"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="رقم المتجر بنظام الطلبات" hint="اختياري">
            <Input dir="ltr" value={s.omsStoreId} maxLength={60} onChange={(e) => setS({ ...s, omsStoreId: e.target.value })} />
          </Field>
          <Field label="العملة" hint="إذا تركتها فاضية بتاخد عملة البلد">
            <Input dir="ltr" value={s.currency} maxLength={3} onChange={(e) => setS({ ...s, currency: e.target.value.toUpperCase() })} />
          </Field>
        </div>
        <Button size="sm" loading={busy === "add-store"} disabled={readOnly || !s.key || !s.name || !s.countryKey} onClick={() => void addStore()}>
          ضيف متجر
        </Button>
      </Panel>

      <Panel className="space-y-3" id="pages">
        <div>
          <h2 className="text-base font-bold text-fg">صفحات فيسبوك</h2>
          <p className="text-sm text-fg-muted">اربط كل صفحة بمتجرها. الصفحات بتجي من ربط ميتا.</p>
        </div>
        {pages.length ? (
          <ul className="divide-y divide-border">
            {pages.map((p) => (
              <li key={p.metaId} className="flex min-h-12 flex-wrap items-center gap-3 py-2">
                <span className="min-w-0 flex-1 text-base font-bold text-fg">
                  {p.name}
                  {p.code ? <span dir="ltr" className="ms-2 text-sm font-normal text-fg-muted">{p.code}</span> : null}
                </span>
                <Select aria-label={`متجر ${p.name}`} className="w-full sm:w-56" value={p.storeKey ?? ""} disabled={readOnly || busy === "p-" + p.metaId} onChange={(e) => void send("p-" + p.metaId, PLACES_URL.page(p.metaId), "PUT", { storeKey: e.target.value || null }, "انربطت الصفحة")}>
                  <option value="">بلا متجر</option>
                  {stores.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-fg-muted">ما في صفحات لسا — بتطلع لما ينربط حساب ميتا.</p>
        )}
      </Panel>
    </div>
  );
}
