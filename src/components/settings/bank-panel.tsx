"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import type { BankSettings } from "@/core/bank-table";

const list = (s: string): string[] => s.split(/[\n,،]/).map((w) => w.trim()).filter(Boolean);
/** «AA: 1-40, 90-95» per line → ranges per product; a line that does not read is reported, never skipped silently */
function ranges(text: string): { out: Record<string, [number, number][]>; bad: string | null } {
  const out: Record<string, [number, number][]> = {};
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = /^([A-Za-z0-9]{1,12})\s*[:：]\s*(.+)$/.exec(line);
    if (!m) return { out, bad: line };
    const parts = m[2]!.split(/[,،]/).map((p) => p.trim()).filter(Boolean);
    const rs: [number, number][] = [];
    for (const p of parts) {
      const r = /^(\d{1,6})\s*[-–]\s*(\d{1,6})$/.exec(p) ?? /^(\d{1,6})$/.exec(p);
      if (!r) return { out, bad: line };
      rs.push([Number(r[1]), Number(r[2] ?? r[1])]);
    }
    out[m[1]!.toUpperCase()] = rs;
  }
  return { out, bad: null };
}
const rangesText = (a: BankSettings["archived"]) => Object.entries(a).map(([k, v]) => `${k}: ${v.map(([x, y]) => (x === y ? String(x) : `${x}-${y}`)).join(", ")}`).join("\n");
const numOrNull = (s: string): number | null | "bad" => (s.trim() === "" ? null : Number.isFinite(Number(s)) && Number(s) > 0 ? Number(s) : "bad");

/**
 * «جدول البنك» (owner request 13/12, D270): the two sheets, the words the sheet uses for a video's state, the limits (wronged · success · the pixel's factor) and the archived ranges. Every number stays EMPTY until
 * the owner types it: the rows that need one say «—». Owner only: for anybody else the panel asks, is refused and shows nothing.
 */
export function BankPanel() {
  const { toast } = useToast();
  const [loaded, setLoaded] = useState(false);
  const [v, setV] = useState({ sy: "", jo: "", number: "", product: "", status: "", fresh: "", running: "", done: "", ignore: "", wronged: "", hours: "", success: "", factor: "", times: "", archived: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/bank");
    if (!r.ok) return;
    const s = (await r.json()) as BankSettings;
    setV({ sy: s.sheets.SY ?? "", jo: s.sheets.JO ?? "", number: s.columns.number, product: s.columns.product, status: s.columns.status, fresh: s.words.fresh.join("، "), running: s.words.running.join("، "), done: s.words.done.join("، "), ignore: s.words.ignore.join("، "), wronged: s.wrongedLimit === null ? "" : String(s.wrongedLimit), hours: s.wrongedHours === null ? "" : String(s.wrongedHours), success: s.successLimit === null ? "" : String(s.successLimit), factor: s.pixelFactor === null ? "" : String(s.pixelFactor), times: s.wrongedTimes === null ? "" : String(s.wrongedTimes), archived: rangesText(s.archived) });
    setLoaded(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!loaded) return null;
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function save() {
    const w = numOrNull(v.wronged);
    const s = numOrNull(v.success);
    const f = numOrNull(v.factor);
    const h = numOrNull(v.hours);
    if (h !== null && h !== "bad" && h < 1) return toast("الساعات رقم 1 أو أكتر، أو فضّي الخانة", "error");
    if (w === "bad" || s === "bad" || f === "bad" || h === "bad") return toast("الحدود والمعامل أرقام أكبر من صفر، أو فضّي الخانة", "error");
    const t = v.times.trim() === "" ? null : Number(v.times);
    if (t !== null && (!Number.isInteger(t) || t < 1 || t > 10)) return toast("عدد مرات الظلم رقم صحيح من 1 لـ10، أو فضّي الخانة", "error");
    const a = ranges(v.archived);
    if (a.bad) return toast(`السطر «${a.bad}» مش مفهوم. اكتبو هيك: AA: 1-40, 90`, "error");
    setBusy(true);
    try {
      const body = { sheets: { SY: v.sy.trim() || null, JO: v.jo.trim() || null }, columns: { number: v.number.trim() || "الرقم", product: v.product.trim() || "المنتج", status: v.status.trim() || "الحالة" }, words: { fresh: list(v.fresh), running: list(v.running), done: list(v.done), ignore: list(v.ignore) }, archived: a.out, wrongedLimit: w, wrongedHours: h, successLimit: s, pixelFactor: f, wrongedTimes: t };
      const r = await safeFetch("/api/bank", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت إعدادات جدول البنك", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">جدول البنك</p>
      <p className="text-base text-fg-muted">الموقع بيقرا تبويب «بنك الفيديوهات» من شيت كل بلد (قراءة بس) كل 3 ساعات وبيربطو بأرقام الإعلانات حسب رقم الفيديو، وبيعرض لكل منتج وبلد: ينفع يطلع · شغّال هلأ · خلصت. للعرض والمرجع بس. كل خانة فاضية = «—» بالجدول، وما بنخمّن شي.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="شيت سوريا" hint="بالشكل: المعرّف!اسم التبويب"><Input dir="ltr" value={v.sy} onChange={set("sy")} /></Field>
        <Field label="شيت الأردن" hint="بالشكل: المعرّف!اسم التبويب"><Input dir="ltr" value={v.jo} onChange={set("jo")} /></Field>
        <Field label="عمود الرقم"><Input value={v.number} onChange={set("number")} /></Field>
        <Field label="عمود المنتج"><Input value={v.product} onChange={set("product")} /></Field>
        <Field label="عمود الحالة" hint="لو اسمو مختلف بين الشيتين اكتب الاسمين بفاصلة (كل اسم لحد 24 حرف)"><Input value={v.status} onChange={set("status")} /></Field>
        <Field label="عدد مرات الظلم اللي بيسكّر الفيديو"><Input inputMode="numeric" dir="ltr" value={v.times} onChange={set("times")} /></Field>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="كلمات «جديد» بالشيت" hint="افصل بفاصلة"><Input value={v.fresh} onChange={set("fresh")} /></Field>
        <Field label="كلمات «شغّال» بالشيت"><Input value={v.running} onChange={set("running")} /></Field>
        <Field label="كلمات «خلص التجربة» بالشيت"><Input value={v.done} onChange={set("done")} /></Field>
        <Field label="كلمات «ما بتنعدّ» بالشيت" hint="مرفوض، محذوف، مؤرشف…: بتطلع برا العدّ"><Input value={v.ignore} onChange={set("ignore")} /></Field>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="حد «المظلوم» (دولار)" hint="ميتا صرفت أقل منو على الفيديو = مظلوم"><Input inputMode="decimal" dir="ltr" value={v.wronged} onChange={set("wronged")} /></Field>
        <Field label="حد «المظلوم» (ساعات)" hint="الإعلان وقف قبل هالساعات = مظلوم (72 = تلات أيام كاملة). مع حد الدولار: واحد منهم يكفي. لو الاتنين فاضيين الحكم «—»"><Input inputMode="decimal" dir="ltr" value={v.hours} onChange={set("hours")} /></Field>
        <Field label="حد «النجاح» (دولار للطلب الحقيقي)" hint="تحتو أو عندو = نجح"><Input inputMode="decimal" dir="ltr" value={v.success} onChange={set("success")} /></Field>
        <Field label="معامل البكسل للطلب الحقيقي" hint="الطلب الحقيقي = طلبات البكسل ÷ هالرقم"><Input inputMode="decimal" dir="ltr" value={v.factor} onChange={set("factor")} /></Field>
      </div>
      <Field label="الفيديوهات القديمة المؤرشفة (ما بتنعدّ)" hint="سطر لكل منتج: AA: 1-40, 90"><Textarea rows={3} dir="ltr" value={v.archived} onChange={set("archived")} /></Field>
      <Button size="sm" loading={busy} onClick={() => void save()}>احفظ</Button>
    </Panel>
  );
}
