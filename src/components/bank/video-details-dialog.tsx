"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FactsTable } from "@/components/ui/facts-table";
import { Num } from "@/components/mb/num";
import { dayWords, type BankCard } from "@/core/bank-page";
import { callJson } from "@/lib/call";
import type { VideoDetails } from "@/server/bank-details";

/** «تفاصيل الأرقام» (D347): read when it opens (not with the page), every number real or «—» with its reason. The orders of the order system are not per ad, so they are said as not here. */
export function VideoDetailsDialog({ open, onClose, c }: { open: boolean; onClose: () => void; c: BankCard }) {
  const [d, setD] = useState<VideoDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open || d) return;
    let alive = true;
    void callJson<{ details?: VideoDetails }>(`/api/bank/video?id=${encodeURIComponent(c.id)}`).then((r) => {
      if (!alive) return;
      if (r.ok && r.data?.details) setD(r.data.details);
      else setError(r.error ?? "ما قدرنا نقرا الأرقام");
    });
    return () => {
      alive = false;
    };
  }, [open, d, c.id]);
  const none = "ما في إعلان بهالفيديو لسا (أو اسمو ما فيه رقم V)";
  return (
    <Modal open={open} title={`أرقام ${c.number ?? c.name}`} onClose={onClose}>
      {error ? <p className="text-base text-danger">{error}</p> : null}
      {!d && !error ? <p className="text-base text-fg-muted">عم نقرا الأرقام…</p> : null}
      {d ? (
        <FactsTable
          showEmpty
          facts={[
            { label: "الصرف", value: d.spendUsd === null ? null : <Num value={d.spendUsd} unit="$" term="bankSpend" />, why: none },
            { label: "الظهور", value: d.impressions === null ? null : <Num value={d.impressions} term="bankImpressions" />, why: none },
            { label: "النقرات", value: d.linkClicks === null ? null : <Num value={d.linkClicks} term="bankClicks" />, why: none },
            { label: "نسبة النقر", value: d.ctr === null ? null : <Num value={d.ctr} unit="%" term="ctr" />, why: "ما في ظهور" },
            { label: "تكلفة النقرة", value: d.cpc === null ? null : <Num value={d.cpc} unit="$" term="bankCpc" />, why: "ما في نقرات" },
            { label: "أول 3 ثواني", value: d.hold3s === null ? null : <Num value={d.hold3s} unit="%" term="hook" />, why: "ما في ظهور" },
            { label: "كمّلوا للآخر", value: d.completion === null ? null : <Num value={d.completion} unit="%" term="bankFinish" />, why: "ما في ظهور" },
            { label: "طلبات ميتا", value: d.metaPurchases === null ? null : <Num value={d.metaPurchases} term="bankMetaOrders" />, why: none },
            { label: "المؤكد بنظام الطلبات", value: null, why: "نظام الطلبات بيعد المؤكد على المنتج مش على الإعلان الواحد" },
            { label: "حصّته من صرف المجموعة", value: d.shareOfAdset === null ? null : <Num value={d.shareOfAdset} unit="%" term="bankShare" />, why: "ما في صرف بالدولار" },
            { label: "كم مرة انستعمل", value: <Num value={c.uses} term="bankUses" />, why: "ما انحسبت لسا" },
            { label: "اشتغل من متى", value: d.firstRunDay ? dayWords(d.firstRunDay) : null, why: "ما في إعلان" },
            { label: "إعلانو بمدير الإعلانات", value: d.adsManagerUrl ? <a href={d.adsManagerUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">افتحه</a> : null, why: "ما في إعلان" },
          ]}
        />
      ) : null}
    </Modal>
  );
}
