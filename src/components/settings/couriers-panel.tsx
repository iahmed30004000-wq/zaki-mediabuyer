"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import { cn } from "@/lib/utils";

interface Courier {
  code: string;
  name: string;
  hasApi: boolean;
  baseUrl: string | null;
  companyId: string | null;
  fromOms: boolean;
  parcels: number;
  testOk: boolean | null;
  testNote: string | null;
}

function CourierRow({ c, defaultBase, onChanged }: { c: Courier; defaultBase: string; onChanged: () => Promise<void> }) {
  const { toast } = useToast();
  const [baseUrl, setBaseUrl] = useState(c.baseUrl ?? "");
  const [companyId, setCompanyId] = useState(c.companyId ?? "");
  const [busy, setBusy] = useState<"save" | "test" | null>(null);

  async function send(kind: "save" | "test") {
    setBusy(kind);
    try {
      const r = await safeFetch(`/api/couriers/${encodeURIComponent(c.code)}${kind === "test" ? "/test" : ""}`, {
        method: kind === "test" ? "POST" : "PUT",
        headers: { "content-type": "application/json" },
        body: kind === "save" ? JSON.stringify({ baseUrl: baseUrl || null, companyId: companyId || null }) : undefined,
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ، جرّب كمان مرة", "error");
      if (kind === "save") toast("انحفظ ✓", "success");
      await onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-base font-bold text-fg">{c.name}</p>
        <Pill tone={!c.hasApi ? "warn" : c.testOk === false ? "danger" : c.testOk ? "ok" : "warn"}>{!c.hasApi ? "بلا ربط مباشر" : c.testOk === false ? "مفصول" : c.testOk ? "مربوط" : "ما تجرّب"}</Pill>
      </div>
      <p className="text-sm text-fg-muted">{c.parcels} طلب من نظام الطلبات{c.hasApi ? "" : " — أرقامها من حالات نظام الطلبات"}</p>
      {c.hasApi ? (
        <>
          <Field label="عنوان الربط المباشر" hint="إذا تركته فاضي بنستعمل عنوان LogesTechs العام.">
            <Input dir="ltr" value={baseUrl} placeholder={defaultBase} onChange={(e) => setBaseUrl(e.target.value)} />
          </Field>
          <Field label="رقم الشركة" hint="رقم شركة الشحن على LogesTechs، نفس اللي بإعدادات الشركة بالـOMS. بلاه ما منفحص طرودها.">
            <Input dir="ltr" inputMode="numeric" value={companyId} onChange={(e) => setCompanyId(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={busy === "save"} onClick={() => void send("save")}>
              احفظ
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "test"} onClick={() => void send("test")}>
              اختبر الربط
            </Button>
          </div>
          <p role="status" className={cn("text-sm", c.testOk === false ? "text-danger" : c.testOk ? "text-ok" : "text-fg-muted")}>{c.testNote ?? "الفحص قراءة حالة طرد واحد — ما بينشئ ولا بيلغي ولا بيطبع."}</p>
        </>
      ) : null}
    </Panel>
  );
}

/** «شركات الشحن»: one card per courier the OMS named. Only a courier with an API has fields. */
export function CouriersPanel() {
  const [view, setView] = useState<{ defaultBase: string; couriers: Courier[] } | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const r = await safeFetch("/api/couriers", { cache: "no-store" });
    if (!r.ok) return setFailed(true);
    setFailed(false);
    setView((await r.json()) as { defaultBase: string; couriers: Courier[] });
  }, []);

  useEffect(() => {
    load().catch(() => setFailed(true));
  }, [load]);

  if (failed) return <p className="text-sm text-danger">ما قدرت أجيب شركات الشحن — حدّث الصفحة.</p>;
  if (!view) return <p className="text-sm text-fg-muted">…</p>;
  if (!view.couriers.length) return <p className="text-sm text-fg-muted">ما في شركات شحن لسا — بتطلع لحالها لما نظام الطلبات يبعتها مع الطلبات.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {view.couriers.map((c) => (
        <CourierRow key={c.code} c={c} defaultBase={view.defaultBase} onChanged={load} />
      ))}
    </div>
  );
}
