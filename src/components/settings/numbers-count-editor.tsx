"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { REASON_ORDER, reasonWords } from "@/core/rejection";
import { callJson } from "@/lib/call";

/**
 * «شو بنعدّ طلب جديد؟» (D359): which cancelled orders are NOT a new customer (a copy of another order, for a start), so they stay out of «طلبات جديدة» and the confirmation rate; and the campaigns the owner said are not his, each with a way back.
 * Saved as a new version of the setting (it can be taken back); every number reads it at once.
 */
export function NumbersCountEditor({ notCounted, seen = [], hiddenCampaigns, readOnly }: { notCounted: string[]; seen?: string[]; hiddenCampaigns: { id: string; name: string }[]; readOnly: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [chosen, setChosen] = useState<string[]>(notCounted);
  const [busy, setBusy] = useState(false);
  const codes = [...new Set([...REASON_ORDER, ...notCounted, ...seen])];
  const changed = JSON.stringify([...chosen].sort()) !== JSON.stringify([...notCounted].sort());

  const save = async () => {
    setBusy(true);
    const r = await callJson("/api/settings/numbers.not_counted", { method: "POST", body: { value: chosen } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
    toast("انحفظ", "success");
    router.refresh();
  };
  const putBack = async (id: string) => {
    setBusy(true);
    const r = await callJson("/api/campaigns/" + encodeURIComponent(id) + "/hidden", { method: "POST", body: { hidden: false } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
    toast("رجعت الحملة لأرقامك", "success");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-base text-fg-muted">الطلب الملغي بهالأسباب ما بيتعدّ طلب جديد (مثلاً نفس الزبون طلب مرتين): بيطلع من «طلبات جديدة» ومن نسبة التأكيد. شيل العلامة وبيرجع يتعدّ. انتبه: السبب اللي بتعلّمو بيطلع كمان من نسبة التأكيد.</p>
        <ul className="grid gap-1 sm:grid-cols-2">
          {codes.map((code) => (
            <li key={code}>
              <Checkbox label={reasonWords(code)} disabled={readOnly || busy} checked={chosen.includes(code)} onChange={(e) => setChosen(e.target.checked ? [...chosen, code] : chosen.filter((c) => c !== code))} />
            </li>
          ))}
        </ul>
        {!readOnly ? (
          <Button size="sm" disabled={!changed || busy} onClick={() => void save()}>
            احفظ
          </Button>
        ) : null}
      </div>
      <div className="space-y-2">
        <h3 className="text-base font-extrabold text-fg">حملات مش إلنا</h3>
        {hiddenCampaigns.length ? (
          <ul className="divide-y divide-border">
            {hiddenCampaigns.map((c) => (
              <li key={c.id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-1">
                <span className="min-w-0 break-words text-base text-fg">{c.name}</span>
                {!readOnly ? (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void putBack(c.id)}>
                    رجّعها
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-fg-muted">ما في حملة مشالة من أرقامك. بتشيل حملة بزر «مش إلنا» جنب «صرف بلا منتج» بصفحة الأرقام.</p>
        )}
      </div>
    </div>
  );
}
