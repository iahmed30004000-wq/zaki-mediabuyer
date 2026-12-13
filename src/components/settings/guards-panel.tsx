"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Loaded {
  hours: { from: string; until: string } | null;
  messages: { maxSpendUsd: number | null; maxUnanswered: number | null; maxFirstReplyMin: number | null };
  pulls: { quietMin: number };
}

const text = (n: number | null) => (n === null ? "" : String(n));

/**
 * «الحرّاس الساكتين» (v7 · step 5): the working hours and the limits of the two guards that speak only when a number crosses its limit. An empty box = not typed: that number is not judged (never a zero).
 * Owner only: for anybody else the panel asks, is refused and shows nothing.
 */
export function GuardsPanel() {
  const { toast } = useToast();
  const [d, setD] = useState<Loaded | null>(null);
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [spend, setSpend] = useState("");
  const [waiting, setWaiting] = useState("");
  const [reply, setReply] = useState("");
  const [quiet, setQuiet] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/guards");
    if (!r.ok) return;
    const x = (await r.json()) as Loaded;
    setD(x);
    setFrom(x.hours?.from ?? "");
    setUntil(x.hours?.until ?? "");
    setSpend(text(x.messages.maxSpendUsd));
    setWaiting(text(x.messages.maxUnanswered));
    setReply(text(x.messages.maxFirstReplyMin));
    setQuiet(String(x.pulls.quietMin));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!d) return null;

  const num = (v: string): number | null | "bad" => {
    if (v.trim() === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : "bad";
  };

  async function save() {
    const s = num(spend);
    const w = num(waiting);
    const r2 = num(reply);
    const q = num(quiet);
    if (s === "bad" || w === "bad" || r2 === "bad" || q === "bad" || q === null) return toast("اكتب أرقام أكبر من صفر، أو فضّي الخانة", "error");
    if ((from === "") !== (until === "")) return toast("اكتب بداية الدوام ونهايته، أو فضّي الاتنين", "error");
    if (from && until && from >= until) return toast("بداية الدوام لازم تكون قبل نهايته", "error");
    setBusy(true);
    try {
      const body = { hours: from ? { from, until } : null, messages: { maxSpendUsd: s, maxUnanswered: w, maxFirstReplyMin: r2 }, pulls: { quietMin: Math.round(q) } };
      const res = await safeFetch("/api/guards", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت إعدادات الحرّاس", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">الحرّاس الساكتين</p>
      <p className="text-base text-fg-muted">
        حارس حملات الرسائل وحارس سحب البنات بيراقبوا بالكود وما بيحكوا إلا لما رقم يتخطّى حدّك، ومرة لما يرجع. بيشتغلوا بساعات الدوام بس (توقيت عمّان). بدون ساعات دوام مكتوبة ما بيشتغلوا، والرقم اللي ما كتبت حدّه ما بينحكم عليه.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="الدوام من">
          <Input type="time" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="لحد">
          <Input type="time" dir="ltr" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
      </div>
      <p className="text-base font-semibold text-fg">حملات الرسائل</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="أعلى صرف باليوم (دولار)">
          <Input inputMode="decimal" dir="ltr" value={spend} onChange={(e) => setSpend(e.target.value)} />
        </Field>
        <Field label="أعلى عدد منتظرين رد">
          <Input inputMode="numeric" dir="ltr" value={waiting} onChange={(e) => setWaiting(e.target.value)} />
        </Field>
        <Field label="أطول وقت لأول رد (دقيقة)">
          <Input inputMode="numeric" dir="ltr" value={reply} onChange={(e) => setReply(e.target.value)} />
        </Field>
      </div>
      <p className="text-base font-semibold text-fg">سحب البنات</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="بنت ما سحبت من (دقيقة)">
          <Input inputMode="numeric" dir="ltr" value={quiet} onChange={(e) => setQuiet(e.target.value)} />
        </Field>
      </div>
      <p className="text-base text-fg-muted">حارس سحب البنات بيستنى باب عدّادات السحب من نظام الطلبات؛ لحد ما يجي، بيضل ساكت وبيقول السبب بسجل التشغيل.</p>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
