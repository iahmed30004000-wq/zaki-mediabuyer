"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";

/**
 * «حدّد المنتج» (D368): a group whose name says no product stays «بلا منتج» until the owner says which one it is. The word is kept for the whole CAMPAIGN (the products of the numbers follow it). Only the site's own copy changes — nothing is written to Meta — so one «متأكد؟» is the whole check.
 */
export function SetProductDialog({ campaignId, campaignName, products, onClose }: { campaignId: string; campaignName: string; products: { code: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const r = await callJson<{ demo?: boolean }>(`/api/campaigns/${encodeURIComponent(campaignId)}/product`, { method: "POST", body: { productCode: code } });
      if (!r.ok) return setError(r.error ?? "صار خطأ، جرّب كمان مرة");
      toast(r.data?.demo ? "بالوضع التجريبي ما انغيّر شي" : "انحفظ المنتج: الأرقام بتتحدّث", "success");
      onClose();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title="حدّد المنتج" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-base text-fg-muted">الموقع ما عرف منتج هالحملة من اسمها. اختار المنتج وبينحسب عليه كل مجموعات الحملة. ما بيتغيّر شي بميتا.</p>
        <Field label="الحملة">
          <p dir="auto" className="break-words text-base text-fg-muted">{campaignName}</p>
        </Field>
        <Field label="المنتج">
          <Select aria-label="المنتج" value={code} onChange={(e) => { setCode(e.target.value); setError(null); }}>
            <option value="">اختار المنتج</option>
            {products.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </Select>
        </Field>
        {error ? <p className="rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg" role="status">{error}</p> : null}
        <Button loading={busy} disabled={busy || !code} confirm="تثبّت هالمنتج للحملة كلها؟" onClick={() => void send()}>حفظ</Button>
      </div>
    </Modal>
  );
}
