"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import type { CountryOption } from "@/core/country-scope";
import { callJson } from "@/lib/call";
import { COUNTRY_URL } from "@/lib/country-urls";

export interface SuggestItem {
  type: "campaign" | "product";
  key: string;
  name: string;
  /** one line under the name */
  detail: string;
  suggestion: { market: string; source: "name" | "account" } | null;
}

interface Answer {
  done?: number;
  failed?: { key: string; error: string }[];
}

const idOf = (i: { type: string; key: string }) => `${i.type}:${i.key}`;
const SOURCE: Record<"name" | "account", string> = { name: "من الاسم", account: "من حساب الإعلان" };

/**
 * «بدها تحديد بلد» for campaigns and products with no market (T11 · D188). Beside each row the site shows what it SUGGESTS (a token in the name, else the ad account's market) with one confirm button for that row, and «أكّد المقترحات» for
 * all the rows that have one. Nothing is written until a button is pressed. A row with no suggestion stays manual: the owner picks the country. Anybody else reads the list.
 */
export function MarketSuggestList({ items, options, canConfirm }: { items: SuggestItem[]; options: CountryOption[]; canConfirm: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const label = (key: string) => options.find((o) => o.key === key)?.label ?? key;
  // a market is a country: «عام» is not one
  const countries = options.filter((o) => o.key !== "all");
  const suggested = items.filter((i) => i.suggestion);

  async function send(list: { type: string; key: string; market: string }[]) {
    if (!list.length) return;
    setBusy(true);
    const r = await callJson<Answer>(COUNTRY_URL.market, { method: "POST", body: { items: list.map((i) => ({ type: i.type, key: i.key, market: i.market })) } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    const failed = r.data?.failed ?? [];
    if (failed.length) toast(`${failed.length} ما انحدّدت: ${failed[0]!.error}`, "error");
    else toast(`انحدّد السوق لـ ${r.data?.done ?? list.length}`, "success");
    router.refresh();
  }

  if (!items.length) return <EmptyState title="كل واحد إله سوق" hint="ما في شي بدها تحديد." />;
  return (
    <section className="space-y-3" aria-label="بدها تحديد بلد" data-tour="suggestions">
      <p className="text-base text-fg-muted">هدول ما إلهم سوق معروف، فما بيطلعوا تحت أي بلد. جنب كل واحد اللي بنقترحه (من اسمه أو من حساب الإعلان): ما بينكتب شي إلا لما تضغط «أكّد». اللي ما إله اقتراح اختار بلده بإيدك.</p>
      {canConfirm && suggested.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" loading={busy} onClick={() => void send(suggested.map((i) => ({ type: i.type, key: i.key, market: i.suggestion!.market })))}>
            أكّد المقترحات ({suggested.length})
          </Button>
        </div>
      ) : null}
      <ul className="divide-y divide-border rounded-card border border-border bg-surface-1">
        {items.map((i) => (
          <li key={idOf(i)} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold text-fg">{i.name}</div>
              {i.detail ? <div className="truncate text-base text-fg-muted">{i.detail}</div> : null}
            </div>
            {i.suggestion ? (
              <>
                <Pill tone="info">
                  مقترح: {label(i.suggestion.market)} · {SOURCE[i.suggestion.source]}
                </Pill>
                {canConfirm ? (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void send([{ type: i.type, key: i.key, market: i.suggestion!.market }])}>
                    أكّد
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <Pill tone="neutral">ما في اقتراح</Pill>
                {canConfirm ? (
                  <Select aria-label={`بلد ${i.name}`} value="" disabled={busy} onChange={(e) => void send([{ type: i.type, key: i.key, market: e.target.value }])} className="w-40">
                    <option value="">اختار البلد</option>
                    {countries.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
