"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { countryName, type CountryRow } from "@/core/places";
import { callJson } from "@/lib/call";

export interface LinkAccount {
  metaId: string;
  name: string;
}

export interface MarketLinksPanelProps {
  countries: CountryRow[];
  accounts: LinkAccount[];
  links: { accounts: Record<string, string>; prefixes: Record<string, string> };
  /** the campaigns no signal placed (a name each), so the owner knows what to write */
  unplaced: string[];
  unplacedTotal: number;
  readOnly: boolean;
}

/**
 * «ربط الصرف بالبلد» (D218): a country the owner adds gets its spend by itself when a campaign says it (the name, the ad sets' countries, a page linked to its store). When a campaign says nothing, he links what it belongs to here — its ad account, or the
 * first words of its name — and every campaign under it is placed at once. What no link places is listed, never dropped and never given to a country by a guess.
 */
export function MarketLinksPanel({ countries, accounts, links, unplaced, unplacedTotal, readOnly }: MarketLinksPanelProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [prefix, setPrefix] = useState({ text: "", country: countries.find((c) => c.active)?.key ?? "" });

  const save = async (next: MarketLinksPanelProps["links"]): Promise<boolean> => {
    setBusy(true);
    const r = await callJson("/api/settings/country.links", { method: "POST", body: { value: next } });
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      return false;
    }
    toast("انحفظ الربط، والحملات انوزّعت من جديد", "success");
    router.refresh();
    return true;
  };

  const setAccount = (metaId: string, country: string) => {
    const next = { ...links.accounts };
    if (country) next[metaId] = country;
    else delete next[metaId];
    void save({ ...links, accounts: next });
  };
  const addPrefix = async () => {
    if (await save({ ...links, prefixes: { ...links.prefixes, [prefix.text.trim()]: prefix.country } })) setPrefix({ ...prefix, text: "" });
  };
  const dropPrefix = (p: string) => {
    const next = { ...links.prefixes };
    delete next[p];
    void save({ ...links, prefixes: next });
  };

  return (
    <Panel className="space-y-4" id="links">
      <div>
        <h2 className="text-base font-bold text-fg">ربط الصرف بالبلد</h2>
        <p className="text-sm text-fg-muted">
          الحملة اللي اسمها أو مجموعاتها بتحكي بلدها بتنربط لحالها. اللي ما بتحكي، اربطها من هون: بحسابها الإعلاني، أو بأول كلمات اسمها.
        </p>
      </div>

      <div className="space-y-2">
        <h3 className="text-base font-bold text-fg">حسب الحساب الإعلاني</h3>
        {accounts.length ? (
          <ul className="divide-y divide-border">
            {accounts.map((a) => (
              <li key={a.metaId} className="flex min-h-12 items-center gap-3 py-1">
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold text-fg">{a.name}</span>
                  <span dir="ltr" className="block text-start text-sm text-fg-muted">{a.metaId}</span>
                </span>
                <Select className="w-44" aria-label={`بلد: ${a.name}`} disabled={readOnly || busy} value={links.accounts[a.metaId] ?? ""} onChange={(e) => setAccount(a.metaId, e.target.value)}>
                  <option value="">حسب الحملات</option>
                  {countries.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.nameAr}
                    </option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-fg-muted">ما في حسابات مربوطة لسا.</p>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-base font-bold text-fg">حسب أول اسم الحملة</h3>
        {Object.keys(links.prefixes).length ? (
          <ul className="divide-y divide-border">
            {Object.entries(links.prefixes).map(([p, c]) => (
              <li key={p} className="flex min-h-12 items-center gap-3 py-1">
                <span dir="ltr" className="min-w-0 flex-1 text-start text-base font-bold text-fg">{p}…</span>
                <span className="text-base text-fg-muted">{countryName(c, countries)}</span>
                <Button size="sm" variant="secondary" disabled={readOnly || busy} onClick={() => dropPrefix(p)}>
                  شيل
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="أول كلمات الاسم" hint="مثل AlMubarak">
            <Input dir="ltr" value={prefix.text} maxLength={40} onChange={(e) => setPrefix({ ...prefix, text: e.target.value })} />
          </Field>
          <Field label="البلد">
            <Select value={prefix.country} onChange={(e) => setPrefix({ ...prefix, country: e.target.value })}>
              {countries.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.nameAr}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Button size="sm" loading={busy} disabled={readOnly || prefix.text.trim().length < 2 || !prefix.country} onClick={() => void addPrefix()}>
          ضيف الربط
        </Button>
      </div>

      <div className="space-y-1">
        <h3 className="text-base font-bold text-fg">حملات لسا غير مربوطة ببلد</h3>
        {unplacedTotal ? (
          <>
            <p className="text-sm text-fg-muted">{unplacedTotal} حملة. صرفها بيطلع بسطر «غير مربوط» باللوحة لحد ما تنربط.</p>
            <ul className="list-disc ps-5 text-base text-fg">
              {unplaced.map((n) => (
                <li key={n} dir="ltr" className="text-start">{n}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-base text-fg-muted">كل الحملات مربوطة ببلد.</p>
        )}
      </div>
    </Panel>
  );
}
