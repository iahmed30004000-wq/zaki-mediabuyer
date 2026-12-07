"use client";

import { useState } from "react";
import { Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";

export interface KindRow {
  id: string;
  name: string;
  /** Meta's objective as stored (null = never read) */
  objective: string | null;
  /** the owner's mark, if any */
  mark: "sales" | "other" | null;
  /** what it is now: sales or not */
  sales: boolean;
}

type Choice = "auto" | "sales" | "other";
const OPTIONS: { value: Choice; label: string }[] = [
  { value: "auto", label: "حسب هدف ميتا" },
  { value: "sales", label: "مبيعات" },
  { value: "other", label: "مش مبيعات (توظيف، متابعين…)" },
];

/** «الحملات: مبيعات أو لا»: a campaign that is not for sales is not judged by orders. Meta's objective decides unless the owner marks it here — either way, any time. */
export function CampaignKinds({ rows: initial, demo }: { rows: KindRow[]; demo: boolean }) {
  const { toast } = useToast();
  const [rows, setRows] = useState(initial);

  async function choose(id: string, value: Choice) {
    const before = rows;
    const mark = value === "auto" ? null : value;
    setRows(rows.map((r) => (r.id === id ? { ...r, mark } : r)));
    const r = await callJson("/api/campaigns/kind", { method: "PUT", body: { campaign: id, kind: mark } });
    if (!r.ok) {
      setRows(before);
      toast(r.error ?? "ما انحفظ", "error");
    } else if ((r.data as { demo?: boolean } | null)?.demo) toast("بالوضع التجريبي ما تغيّر شي", "info");
  }

  if (!rows.length) return <p className="text-base text-fg-muted">ما في حملات لسا.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">الحملة اللي مش مبيعات ما بتنحكم بالطلبات (ولا بتطلع «صرفت وما إلها طلب» ولا اقتراح توقيف). من غير ما تحدد، هدف الحملة عند ميتا هو اللي بيقرر: أي هدف غير «مبيعات» = مش مبيعات.</p>
      <ul className="m-0 list-none divide-y divide-border p-0">
        {rows.map((r) => {
          const sales = r.mark ? r.mark === "sales" : r.sales;
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <span className="min-w-0 flex-1">
                <span className="block break-all text-base font-bold text-fg" dir="ltr">{r.name}</span>
                <span className="block text-sm text-fg-muted">
                  هدفها عند ميتا: <span dir="ltr">{r.objective ?? "مش معروف"}</span> {sales ? null : <Pill tone="neutral">مش مبيعات</Pill>}
                </span>
              </span>
              <span className="w-64 max-w-full">
                <Select value={r.mark ?? "auto"} onChange={(e) => void choose(r.id, e.target.value as Choice)} disabled={demo} aria-label={`نوع الحملة ${r.name}`}>
                  {OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
