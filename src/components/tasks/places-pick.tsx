"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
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
  const [cs, setCs] = useState(countries);
  const [store, setStore] = useState(storeKey ?? "");
  const [pages, setPages] = useState(pageKeys);
  const [busy, setBusy] = useState(false);
  const toggle = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const shown = book.countries.filter((c) => c.active || cs.includes(c.key));
  const dirty = JSON.stringify([...cs].sort()) !== JSON.stringify([...countries].sort()) || store !== (storeKey ?? "") || JSON.stringify([...pages].sort()) !== JSON.stringify([...pageKeys].sort());

  async function save() {
    setBusy(true);
    const r = await callJson(API + encodeURIComponent(jobKey), { method: "PATCH", body: { countries: cs, storeKey: store || null, pageKeys: pages } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    toast("انحفظ", "success");
    router.refresh();
  }

  return (
    <div className="space-y-3 rounded-card border border-border bg-surface-1 p-4">
      <h3 className="font-display text-base font-extrabold text-fg">وين بتشتغل</h3>
      <fieldset className="space-y-1">
        <legend className="text-base font-semibold text-fg">البلدان</legend>
        <div className="flex flex-wrap gap-x-4">
          {shown.map((c) => (
            <Checkbox key={c.key} label={c.nameAr} checked={cs.includes(c.key)} onChange={() => setCs(toggle(cs, c.key))} />
          ))}
        </div>
      </fieldset>
      <Field label="المتجر">
        <Select value={store} onChange={(e) => setStore(e.target.value)}>
          <option value="">بلا متجر</option>
          {book.stores.map((s) => (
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
            {book.pages.map((p) => (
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
