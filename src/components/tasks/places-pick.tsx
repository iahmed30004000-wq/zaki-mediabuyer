"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { GENERAL, GENERAL_WORDS, countriesOfPlacement, placementOf } from "@/core/country-scope";
import type { CountryRow, PageRow, StoreRow } from "@/core/places";
import { callJson } from "@/lib/call";

export interface PlacesPickProps {
  jobKey: string;
  countries: string[];
  storeKey: string | null;
  pageKeys: string[];
  /** what the settings hold */
  book: { countries: CountryRow[]; stores: StoreRow[]; pages: Pick<PageRow, "metaId" | "name" | "storeKey">[] };
}

const API = "/api/workflow/";

/** «وين بتشتغل»: the countries, the store and the pages of this task (the owner's). What is not in «البلدان والمتاجر» cannot be picked: it is added there first. */
export function PlacesPick({ jobKey, countries, storeKey, pageKeys, book }: PlacesPickProps) {
  const router = useRouter();
  const { toast } = useToast();
  // T11 · D179 / D222: ONE country, two countries («سوريا + الأردن»: the value `SY+JO`) or «عام». A task with «عام» mixed with a country (or none) starts on «بدها تحديد بلد» and keeps what it says until the owner picks
  const written = placementOf(countries);
  const writtenValue = written.kind === "general" ? GENERAL : countriesOfPlacement(written).join("+");
  const [country, setCountry] = useState(writtenValue);
  const [store, setStore] = useState(storeKey ?? "");
  const [pages, setPages] = useState(pageKeys);
  const [busy, setBusy] = useState(false);
  const toggle = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const shown = book.countries.filter((c) => c.active || country.split("+").includes(c.key));
  const bothValue = written.kind === "countries" ? writtenValue : shown.some((c) => c.key === "SY") && shown.some((c) => c.key === "JO") ? "JO+SY" : null;
  const countryDirty = country !== writtenValue;
  const dirty = countryDirty || store !== (storeKey ?? "") || JSON.stringify([...pages].sort()) !== JSON.stringify([...pageKeys].sort());

  async function save() {
    setBusy(true);
    const r = await callJson(API + encodeURIComponent(jobKey), { method: "PATCH", body: { ...(countryDirty && country ? { countries: country.split("+") } : {}), storeKey: store || null, pageKeys: pages } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    toast("انحفظ", "success");
    router.refresh();
  }

  return (
    <div className="space-y-3 rounded-card border border-border bg-surface-1 p-4">
      <h3 className="font-display text-base font-extrabold text-fg">وين بتشتغل</h3>
      <Field label="البلد">
        <Select value={country} onChange={(e) => setCountry(e.target.value)}>
          {written.kind === "unset" ? <option value="">{written.why === "many" ? "مكتوب إلها أكتر من بلد — اختار واحد" : "بدها تحديد بلد"}</option> : null}
          {shown.map((c) => (
            <option key={c.key} value={c.key}>
              {c.nameAr}
            </option>
          ))}
          {bothValue ? <option value={bothValue}>{bothValue.split("+").map((k) => book.countries.find((c) => c.key === k)?.nameAr ?? k).join(" + ")}</option> : null}
          <option value={GENERAL}>{GENERAL_WORDS}</option>
        </Select>
      </Field>
      <Field label="المتجر">
        <Select value={store} onChange={(e) => setStore(e.target.value)}>
          <option value="">بلا متجر</option>
          {/* T11 · D182: the stores of the chosen country (every store while the country is «عام» or not chosen yet); the saved one stays in the list */}
          {book.stores.filter((s) => !country || country === GENERAL || country.split("+").includes(s.countryKey) || s.key === store).map((s) => (
            <option key={s.key} value={s.key}>
              {s.name}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="space-y-1">
        <legend className="text-base font-semibold text-fg">الصفحات</legend>
        {book.pages.length ? (
          <div className="flex flex-wrap gap-x-4">
            {book.pages.filter((p) => !store || !p.storeKey || p.storeKey === store || pages.includes(p.metaId)).map((p) => (
              <Checkbox key={p.metaId} label={p.name} checked={pages.includes(p.metaId)} onChange={() => setPages(toggle(pages, p.metaId))} />
            ))}
          </div>
        ) : (
          <p className="text-base text-fg-muted">ما في صفحات لسا.</p>
        )}
      </fieldset>
      <Button size="sm" loading={busy} disabled={!dirty} onClick={() => void save()}>
        احفظ
      </Button>
    </div>
  );
}
