"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Sparkline } from "@/components/ui/sparkline";
import { Num } from "@/components/mb/num";
import type { SeriesDay } from "@/core/ads-series";
import { callJson } from "@/lib/call";

/** «رسم بياني» of an ad set (D356): its last 14 days' spend and the pixel's purchases, as two small lines; a day with no row is a gap. Read when it opens. */
export function AdsChartDialog({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const [days, setDays] = useState<SeriesDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void callJson<{ days?: SeriesDay[] }>(`/api/ads/series?id=${encodeURIComponent(id)}`).then((r) => {
      if (!alive) return;
      if (r.ok && r.data?.days) setDays(r.data.days);
      else setError(r.error ?? "ما قدرنا نقرا الأرقام");
    });
    return () => {
      alive = false;
    };
  }, [id]);
  const spend = days?.map((d) => d.spend) ?? [];
  const buys = days?.map((d) => d.purchases) ?? [];
  const total = (v: (number | null)[]) => (v.every((x) => x === null) ? null : v.reduce<number>((t, x) => t + (x ?? 0), 0));
  return (
    <Modal open title={`رسم ${title}`} onClose={onClose}>
      {error ? <p className="text-base text-danger">{error}</p> : null}
      {!days && !error ? <p className="text-base text-fg-muted">عم نقرا الأرقام…</p> : null}
      {days ? (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-base font-bold text-fg">الصرف باليوم (آخر 14 يوم) <Num value={total(spend)} unit="$" term="metaSpendRaw" /></p>
            <Sparkline values={spend} label="الصرف باليوم" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-bold text-fg">شراء البكسل باليوم <Num value={total(buys)} term="pixelOrders" /></p>
            <Sparkline values={buys} label="شراء البكسل باليوم" />
          </div>
          <p className="text-sm text-fg-muted">اليوم الفاضي (بلا رقم) فجوة بالخط، مش صفر.</p>
        </div>
      ) : null}
    </Modal>
  );
}
