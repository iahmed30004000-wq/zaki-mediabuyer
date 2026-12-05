"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { DEFAULT_REJECTION_RULES, REASON_ORDER, REJECTION_SOURCES, SOURCE_AR, SOURCE_MEANING, reasonWords, type RejectionRules, type RejectionSource } from "@/core/rejection";
import { callJson } from "@/lib/call";

/**
 * «أسباب الرفض» (D218): why an order was refused → which of the four sources it points at. This table is the owner's rule, not a constant of the code: the starting values are only where it begins. Saved as a new version of the setting
 * (it can be taken back), and every number that splits the refused orders reads it at once.
 */
export function RejectionRulesEditor({ rules, readOnly, seen = [] }: { rules: RejectionRules; readOnly: boolean; seen?: string[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [table, setTable] = useState<RejectionRules>(rules);
  const [busy, setBusy] = useState(false);
  // the codes of the starting list, then any other code the owner's table brought, then the ones the OMS really sent that the table does not know yet (they sit in «غير محدد» until the owner picks)
  const known = [...REASON_ORDER, ...Object.keys(table).filter((c) => !REASON_ORDER.includes(c))];
  const codes = [...known, ...seen.filter((c) => !known.includes(c))];
  const changed = JSON.stringify(table) !== JSON.stringify(rules);

  const save = async (value: RejectionRules) => {
    setBusy(true);
    const r = await callJson("/api/settings/rejection.rules", { method: "POST", body: { value } });
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      return;
    }
    toast("انحفظ تصنيف أسباب الرفض", "success");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-1 text-sm text-fg-muted">
        {REJECTION_SOURCES.map((s) => (
          <li key={s}>
            <b className="text-fg">{SOURCE_AR[s]}:</b> {SOURCE_MEANING[s]}
          </li>
        ))}
      </ul>
      <ul className="divide-y divide-border">
        {codes.map((code) => (
          <li key={code} className="flex min-h-12 items-center gap-3 py-1">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold text-fg">{reasonWords(code)}</span>
              <span dir="ltr" className="block text-start text-sm text-fg-muted">{code}</span>
            </span>
            <Select className="w-44" aria-label={`مصدر: ${reasonWords(code)}`} disabled={readOnly || busy} value={table[code] ?? "unspecified"} onChange={(e) => setTable({ ...table, [code]: e.target.value as RejectionSource })}>
              {REJECTION_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_AR[s]}
                </option>
              ))}
            </Select>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={busy} disabled={readOnly || !changed} onClick={() => void save(table)}>
          احفظ
        </Button>
        <Button size="sm" variant="secondary" disabled={readOnly || busy} onClick={() => setTable({ ...DEFAULT_REJECTION_RULES })}>
          رجّع التصنيف الأصلي
        </Button>
      </div>
    </div>
  );
}
