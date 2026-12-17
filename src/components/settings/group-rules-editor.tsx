"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { docOfGroupForm, NO_GROUP_ROW, type GroupCountryRow, type GroupForm, type GroupRow, type GroupSeasonForm } from "@/core/group-rules-form";
import { DEFAULT_GROUP } from "@/core/group-rules";
import { Checkbox } from "@/components/ui/checkbox";
import { callJson, safeFetch } from "@/lib/call";
import type { GroupDecision } from "@/core/group-rules";

interface TryRow {
  adSetId: string;
  name: string;
  country: string | null;
  productCode: string | null;
  decision: GroupDecision;
}
interface TryAnswer {
  gate: string | null;
  off: number;
  held: { targetId: string; why: string }[];
  heldMore: number;
  total: number;
  counts: Record<string, number>;
  rows: TryRow[];
}
const ACTION_AR: Record<GroupDecision["action"], string> = { raise: "زيادة", hold: "ثبات", revert: "رجوع", stop_replace: "وقف ومجموعة جديدة", wait: "انتظار" };
const nf = new Intl.NumberFormat("en-US");

/** the same bounds the door keeps (a country has at most 50 rows per layer, a year at most 24 seasons) */
const MAX_COUNTRY_ROWS = 50;
const MAX_SEASON_ROWS = 24;

function Numbers({ row, onChange, disabled, layer }: { row: GroupRow; onChange: (r: GroupRow) => void; disabled: boolean; layer: boolean }) {
  const hint = "فاضي = متل الأساس (وسوريا والأردن: رقم أحمد الافتراضي للبلد) · — = ما انكتب هون (هالحركة مطفية)";
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Field label="القواعد" hint={layer ? "فاضي = متل الأساس" : "مطفية لحد ما تشغّلها"}>
        <Select value={row.enabled} disabled={disabled} onChange={(e) => onChange({ ...row, enabled: e.target.value as GroupRow["enabled"] })}>
          {layer ? <option value="">متل الأساس</option> : null}
          <option value="on">شغّالة</option>
          <option value="off">مطفية</option>
        </Select>
      </Field>
      <Field label="كل كم يوم بنحكم" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.windowDays}: على تكلفة الطلب الحقيقي`}>
        <Input dir="ltr" inputMode="numeric" value={row.days} disabled={disabled} onChange={(e) => onChange({ ...row, days: e.target.value })} />
      </Field>
      <Field label="تحت هالتكلفة: زيادة" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.raiseBelow}$`}>
        <Input dir="ltr" inputMode="decimal" value={row.below} disabled={disabled} onChange={(e) => onChange({ ...row, below: e.target.value })} />
      </Field>
      <Field label="نسبة الزيادة (%)" hint={layer ? hint : `الديفولت ${Math.round((DEFAULT_GROUP.raiseBy ?? 0) * 1e6) / 1e4}`}>
        <Input dir="ltr" inputMode="decimal" value={row.raise} disabled={disabled} onChange={(e) => onChange({ ...row, raise: e.target.value })} />
      </Field>
      <Field label="فوق هالتكلفة: وقف ومجموعة جديدة" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.stopAbove}$: بين الحدّين ما بيتغيّر شي`}>
        <Input dir="ltr" inputMode="decimal" value={row.stop} disabled={disabled} onChange={(e) => onChange({ ...row, stop: e.target.value })} />
      </Field>
      <Field label="مجموعة كبّرناها وفوق هالتكلفة: ترجع" hint={layer ? hint : `الديفولت ${DEFAULT_GROUP.revertAbove}$: لميزانيتها قبل الزيادة`}>
        <Input dir="ltr" inputMode="decimal" value={row.revert} disabled={disabled} onChange={(e) => onChange({ ...row, revert: e.target.value })} />
      </Field>
    </div>
  );
}

function CountryRows({ rows, onChange, disabled }: { rows: GroupCountryRow[]; onChange: (r: GroupCountryRow[]) => void; disabled: boolean }) {
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="space-y-2 rounded-card border border-border p-3">
          <div className="flex items-end gap-2">
            <Field label="البلد" className="w-24"><Input dir="ltr" maxLength={2} placeholder="SY" value={r.country} disabled={disabled} onChange={(e) => onChange(rows.map((x, k) => (k === i ? { ...x, country: e.target.value } : x)))} /></Field>
            <IconButton aria-label="احذف البلد" disabled={disabled} onClick={() => onChange(rows.filter((_, k) => k !== i))}><Trash2 className="size-5" aria-hidden /></IconButton>
          </div>
          <Numbers row={r} layer disabled={disabled} onChange={(n) => onChange(rows.map((x, k) => (k === i ? { ...x, ...n } : x)))} />
        </div>
      ))}
      <Button variant="secondary" size="sm" disabled={disabled || rows.length >= MAX_COUNTRY_ROWS} onClick={() => onChange([...rows, { country: "", ...NO_GROUP_ROW }])}><Plus className="size-4" aria-hidden /> بلد جديد</Button>
    </div>
  );
}

/** The group rules per country and season on one screen. They are OFF until a country is switched on; every number is the owner's, and the starting ones are only what the fields show first. */
export function GroupRulesEditor({ initial, canEdit, inRound = false }: { initial: GroupForm; canEdit: boolean; inRound?: boolean }) {
  const { toast } = useToast();
  const [round, setRound] = useState(inRound);
  const [flipping, setFlipping] = useState(false);
  async function flipRound(next: boolean) {
    if (flipping) return;
    setFlipping(true);
    const r = await callJson("/api/settings/group.round", { method: "POST", body: { value: next } });
    setFlipping(false);
    if (!r.ok) return toast(r.error ?? "ما انحفظ", "error");
    if ((r.data as { demo?: boolean } | null)?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
    setRound(next);
    toast(next ? "القواعد صارت بجولة الليل كمان" : "القواعد صارت بزرّ «اقترح التغييرات» بس", "success");
  }
  const [f, setF] = useState<GroupForm>(initial);
  const [busy, setBusy] = useState(false);
  const [trying, setTrying] = useState(false);
  const [answer, setAnswer] = useState<TryAnswer | null>(null);
  const [proposing, setProposing] = useState(false);
  const [proposed, setProposed] = useState<string | null>(null);
  const off = !canEdit || busy;
  const setSeason = (i: number, patch: Partial<GroupSeasonForm>) => setF({ ...f, seasons: f.seasons.map((s, k) => (k === i ? { ...s, ...patch } : s)) });

  async function save() {
    const out = docOfGroupForm(f);
    if (!out.ok) return toast(out.reason, "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/group.rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value: out.doc }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
      if (!r.ok) return toast(d.error ?? "ما انحفظ", "error");
      toast(d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", d.demo ? "info" : "success");
    } finally {
      setBusy(false);
    }
  }

  async function tryNow() {
    setTrying(true);
    setAnswer(null);
    try {
      const r = await safeFetch("/api/groups/try", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as Partial<TryAnswer> & { error?: string };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نجرّب", "error");
      setAnswer({ gate: d.gate ?? null, off: d.off ?? 0, held: d.held ?? [], heldMore: d.heldMore ?? 0, total: d.total ?? 0, counts: d.counts ?? {}, rows: d.rows ?? [] });
    } finally {
      setTrying(false);
    }
  }

  async function proposeNow() {
    setProposing(true);
    setProposed(null);
    try {
      const r = await safeFetch("/api/groups/propose", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as { error?: string; gate?: string | null; judged?: number; raised?: number; waiting?: number; reverted?: number; stopRequests?: number; skipped?: number; left?: number; replaced?: number; replacedTrial?: number; replaceNote?: string | null };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نقترح", "error");
      if (d.gate) return setProposed(d.gate);
      const parts = [`حكمنا على ${nf.format(d.judged ?? 0)} مجموعة`, `زيادات بانتظار قرارك ${nf.format(d.waiting ?? 0)}`, `زيادات تنفّذت ${nf.format(d.raised ?? 0)}`, `ترجيعات ${nf.format(d.reverted ?? 0)}`, `طلبات توقيف إلك ${nf.format(d.stopRequests ?? 0)}`, `ما انقترح (انقترح قبل أو ما انفع) ${nf.format(d.skipped ?? 0)}`];
      if (d.replaced) parts.push(`مجموعات بديلة ${nf.format(d.replaced)}${d.replacedTrial ? ` (منها ${nf.format(d.replacedTrial)} تجربة بلا إرسال)` : ""}`);
      else if (d.replaceNote) parts.push(`المجموعة البديلة: ${d.replaceNote}`);
      if (d.left) parts.push(`باقي ${nf.format(d.left)}: اضغط تاني`);
      setProposed(parts.join(" · "));
    } finally {
      setProposing(false);
    }
  }

  const counts = answer?.counts ?? {};

  return (
    <div className="space-y-5">
      <p className="text-sm font-bold text-warn">لما تشغّل بلد: تكبير مجموعاتو بيصير بهالقواعد بدل سلّم التكبير، وأمان الليل (توقيف فوق التعادل وترجيع الزيادة) بيضل شغّال متل ما هو. ولا شي بيتنفّذ لحالو: بتضغط «اقترح التغييرات».</p>
      <p className="text-sm text-fg-muted">كل كم يوم بنحكم على كل مجموعة إعلانية من تكلفة الطلب الحقيقي: تحت حدّ بنزيد ميزانيتها بنسبة، بين الحدّين بتضل متل ما هي، فوق الحد التاني بتوقف وبتنعمل مجموعة جديدة مكانها (نفس المنتج والصفحة والميزانية، وبتنعمل موقوفة). مجموعة كبّرناها وصارت فوق حدّ الرجوع بترجع لميزانيتها قبل الزيادة وبعد المدة بتنحكم من جديد. هالقواعد مطفية لحد ما تشغّل بلد، وأي تنفيذ بيجي كاقتراح بموافقتك.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}
      <div className="space-y-1">
        <Checkbox label="شغّلها كمان بجولة الليل" checked={round} disabled={!canEdit || flipping} onChange={(e) => void flipRound(e.target.checked)} />
        <p className="text-sm text-fg-muted">مطفية لحد ما تشغّلها: بتعمل بالليل نفس اقتراحات «اقترح التغييرات»، وبنفس مستوى ثقتك (الزيادة والمجموعة الجديدة بموافقتك إلا لو أنت حاطها «لحالها»، والتوقيف طلب إلك).</p>
      </div>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">الأساس</h3>
        <Numbers row={f.base} layer={false} disabled={off} onChange={(n) => setF({ ...f, base: { ...f.base, ...n } })} />
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">لبلد معيّن (هون بتشغّل سوريا)</h3>
        <CountryRows rows={f.countries} disabled={off} onChange={(countries) => setF({ ...f, countries })} />
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">المواسم</h3>
        {f.seasons.map((s, i) => (
          <div key={i} className="space-y-3 rounded-card border border-border p-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="اسم الموسم" className="min-w-40 flex-1"><Input value={s.name} disabled={off} onChange={(e) => setSeason(i, { name: e.target.value })} /></Field>
              <Field label="من (شهر-يوم)" className="w-32"><Input dir="ltr" placeholder="03-01" value={s.from} disabled={off} onChange={(e) => setSeason(i, { from: e.target.value })} /></Field>
              <Field label="إلى (شهر-يوم)" className="w-32"><Input dir="ltr" placeholder="04-05" value={s.to} disabled={off} onChange={(e) => setSeason(i, { to: e.target.value })} /></Field>
              <IconButton aria-label="احذف الموسم" disabled={off} onClick={() => setF({ ...f, seasons: f.seasons.filter((_, k) => k !== i) })}><Trash2 className="size-5" aria-hidden /></IconButton>
            </div>
            <Numbers row={s} layer disabled={off} onChange={(n) => setSeason(i, n)} />
            <h4 className="text-base font-bold text-fg">أرقام بلد معيّن بهالموسم</h4>
            <CountryRows rows={s.countries} disabled={off} onChange={(countries) => setSeason(i, { countries })} />
          </div>
        ))}
        <Button variant="secondary" size="sm" disabled={off || f.seasons.length >= MAX_SEASON_ROWS} onClick={() => setF({ ...f, seasons: [...f.seasons, { name: "", from: "", to: "", ...NO_GROUP_ROW, countries: [] }] })}><Plus className="size-4" aria-hidden /> موسم جديد</Button>
      </section>

      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ قواعد المجموعات</Button>

      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-base font-extrabold text-fg">جرّب على بياناتك</h3>
        <p className="text-sm text-fg-muted">بيقرا أرقام مجموعاتك الحقيقية وبيقولك شو كانت رح تعمل القواعد لكل مجموعة. بس بيقرا: ما بيقترح ولا بيغيّر ولا بيبعت شي. احفظ الأرقام أول قبل ما تجرّب.</p>
        <Button variant="secondary" loading={trying} disabled={!canEdit} onClick={() => void tryNow()}>جرّب على بياناتي</Button>
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm text-fg-muted">«اقترح التغييرات» بيحوّل قرارات القواعد لاقتراحات: الزيادة بتنزل لـ«بانتظار قرارك» حسب مستوى ثقتك، والترجيع بيمشي متل ترجيع الليل، والتوقيف طلب إلك (الموقع ما بيوقف مجموعة كاملة لحالو). بيشتغل بضغطتك بس، مرة لكل مجموعة باليوم. المجموعة الجديدة مكان الموقوفة بتنعمل يدوي لحد ما تنتأكد نقطة النسخ على ميتا.</p>
          <Button loading={proposing} disabled={!canEdit} onClick={() => void proposeNow()}>اقترح التغييرات</Button>
          {proposed ? <p className="text-base text-fg" aria-live="polite">{proposed}</p> : null}
        </div>
        {answer ? (
          <div className="space-y-2 rounded-card border border-border p-3" aria-live="polite">
            {answer.gate ? <p className="text-base font-bold text-warn">{answer.gate}</p> : null}
            {!answer.gate ? (
              <p className="text-base font-bold text-fg">
                {answer.total === 0 ? "ما في مجموعة انحكم عليها" : `${nf.format(answer.total)} مجموعة`}
                {Object.entries(counts).map(([a, n]) => ` · ${ACTION_AR[a as GroupDecision["action"]]} ${nf.format(n)}`)}
                {answer.off ? ` · ${nf.format(answer.off)} بلدها مطفي` : ""}
              </p>
            ) : null}
            {answer.rows.length ? (
              <ul className="space-y-1.5">
                {answer.rows.map((r) => (
                  <li key={r.adSetId} className="text-sm text-fg">
                    <span className="font-bold">{r.name}</span> <span className="text-fg-muted" dir="ltr">{r.country ?? "—"}</span> · {ACTION_AR[r.decision.action]}: <span className="text-fg-muted">{r.decision.why}</span>
                    {r.decision.action === "raise" || r.decision.action === "revert" ? <span className="text-fg-muted"> ({r.decision.from} ← {r.decision.to})</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {answer.total > answer.rows.length ? <p className="text-sm text-warn">عرضنا أول {nf.format(answer.rows.length)} من {nf.format(answer.total)}.</p> : null}
            {answer.held.length ? (
              <ul className="space-y-1 text-sm text-fg-muted">
                {answer.held.map((h) => (
                  <li key={h.targetId}>{h.why}</li>
                ))}
                {answer.heldMore ? <li>و{nf.format(answer.heldMore)} كمان.</li> : null}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
