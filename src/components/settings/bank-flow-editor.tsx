"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { docOfForm, type CountryRow, type FlowForm, type NumbersRow, type SeasonForm, type SlotRow } from "@/core/bank-flow-form";
import { DEFAULT_FLOW } from "@/core/bank-flow";
import { MAKERS, MAKER_AR } from "@/core/bank-intake";
import { safeFetch } from "@/lib/call";

interface IntakeAnswer {
  tried: number;
  leftMore: number;
  added: string[];
  left: { name: string; reason: string }[];
  noCard: string[];
  more: boolean;
}

const NO_NUMBERS: NumbersRow = { share: "", wronged: "", times: "", sales: "" };

/** One save to the settings door: say what happened, refresh the numbers. */
async function post(key: string, value: unknown, toast: (m: string, k?: "success" | "error" | "info") => void, refresh: () => void): Promise<boolean> {
  const r = await safeFetch(`/api/settings/${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }) });
  const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
  if (!r.ok) {
    toast(d.error ?? "ما انحفظ", "error");
    return false;
  }
  toast(d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", d.demo ? "info" : "success");
  refresh();
  return !d.demo;
}

function Slots({ rows, onChange, disabled }: { rows: SlotRow[]; onChange: (r: SlotRow[]) => void; disabled: boolean }) {
  const set = (i: number, patch: Partial<SlotRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.length === 0 ? <p className="text-sm text-fg-muted">ما في خانات لسا: كل منتج وبلد بتكتب إلو عدد الخانات (مثلاً 100 أو 200).</p> : null}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[4.5rem_1fr_6rem_auto] items-end gap-2">
          <Field label="البلد"><Input dir="ltr" maxLength={2} placeholder="SY" value={r.country} disabled={disabled} onChange={(e) => set(i, { country: e.target.value })} /></Field>
          <Field label="المنتج"><Input dir="ltr" placeholder="رمز المنتج" value={r.product} disabled={disabled} onChange={(e) => set(i, { product: e.target.value })} /></Field>
          <Field label="الخانات"><Input dir="ltr" inputMode="numeric" value={r.n} disabled={disabled} onChange={(e) => set(i, { n: e.target.value })} /></Field>
          <IconButton aria-label="احذف السطر" disabled={disabled} onClick={() => onChange(rows.filter((_, k) => k !== i))}><Trash2 className="size-5" aria-hidden /></IconButton>
        </div>
      ))}
      <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onChange([...rows, { country: rows.at(-1)?.country ?? "", product: "", n: "" }])}><Plus className="size-4" aria-hidden /> سطر جديد</Button>
    </div>
  );
}

function Numbers({ row, onChange, disabled, layer }: { row: NumbersRow; onChange: (r: NumbersRow) => void; disabled: boolean; layer: boolean }) {
  const hint = "فاضي = متل الأساس · — = ما انكتب لهالبلد/الموسم";
  return (
    <div className="grid gap-3 md:grid-cols-4">
      <Field label="الدفعة الأولى للإعلانات (%)" hint={layer ? hint : `الديفولت ${(DEFAULT_FLOW.firstWaveShare ?? 0) * 100}: هالنسبة من البنك بتطلع أول`}>
        <Input dir="ltr" inputMode="decimal" value={row.share} disabled={disabled} onChange={(e) => onChange({ ...row, share: e.target.value })} />
      </Field>
      <Field label="خانات المظلوم" hint={layer ? hint : "كم فيديو مظلوم بينحفظ لفرصة تانية. فاضي = ما بيرجع ولا واحد"}>
        <Input dir="ltr" inputMode="numeric" value={row.wronged} disabled={disabled} onChange={(e) => onChange({ ...row, wronged: e.target.value })} />
      </Field>
      <Field label="كم مرة بينظلم الفيديو" hint={layer ? hint : `الديفولت ${DEFAULT_FLOW.maxWrongedTimes}: بعد هالعدد بيصير فاشل للأبد`}>
        <Input dir="ltr" inputMode="numeric" value={row.times} disabled={disabled} onChange={(e) => onChange({ ...row, times: e.target.value })} />
      </Field>
      <Field label="مبيعات الناجح (طلبات حقيقية)" hint={layer ? hint : `الديفولت ${DEFAULT_FLOW.successMinSales}: الفيديو بيصير ناجح لما يبيع هالعدد أو أكتر (200 يعني 200 وفوق). فاضي = بلا هالشرط`}>
        <Input dir="ltr" inputMode="numeric" value={row.sales ?? ""} disabled={disabled} onChange={(e) => onChange({ ...row, sales: e.target.value })} />
      </Field>
    </div>
  );
}

function CountryRows({ rows, onChange, disabled }: { rows: CountryRow[]; onChange: (r: CountryRow[]) => void; disabled: boolean }) {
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
      <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onChange([...rows, { country: "", ...NO_NUMBERS }])}><Plus className="size-4" aria-hidden /> بلد جديد</Button>
    </div>
  );
}

/** The bank's numbers per country and season, on one screen. The owner's starting values are in the fields at first; every one is his to change, and nothing here is a fixed rule. */
export function BankFlowEditor({ initial, tags: savedTags, folderId: savedFolder, country: savedCountry, intakeSaved, canEdit }: { initial: FlowForm; tags: Record<string, string>; folderId: string; country: string; intakeSaved: Record<string, unknown> | null; canEdit: boolean }) {
  const { toast } = useToast();
  const [f, setF] = useState<FlowForm>(initial);
  const [tags, setTags] = useState<Record<string, string>>({ ...savedTags });
  const [intakeDoc, setIntakeDoc] = useState<Record<string, unknown> | null>(intakeSaved);
  const [folder, setFolder] = useState(savedFolder);
  const [country, setCountry] = useState(savedCountry);
  const [finals, setFinals] = useState(Array.isArray(intakeSaved?.finalsFolders) ? (intakeSaved.finalsFolders as string[]).join("\n") : "");
  const [every, setEvery] = useState(String(typeof intakeSaved?.finalsEveryMin === "number" ? intakeSaved.finalsEveryMin : 10));
  const [makers, setMakers] = useState<Record<string, string>>(() => (intakeSaved?.finalsMakers && typeof intakeSaved.finalsMakers === "object" ? { ...(intakeSaved.finalsMakers as Record<string, string>) } : {}));
  const [statesEvery, setStatesEvery] = useState(String(typeof intakeSaved?.statesEveryMin === "number" ? intakeSaved.statesEveryMin : 30));
  const [finalsReport, setFinalsReport] = useState<{ added: number; alreadyIn: number; files: number; more: boolean; left: { name: string; reason: string }[] } | null>(null);
  const [report, setReport] = useState<IntakeAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const off = !canEdit || busy;
  const setSeason = (i: number, patch: Partial<SeasonForm>) => setF({ ...f, seasons: f.seasons.map((s, k) => (k === i ? { ...s, ...patch } : s)) });

  async function saveFlow() {
    const out = docOfForm(f);
    if (!out.ok) return toast(out.reason, "error");
    setBusy(true);
    try {
      await post("bank.flow", out.doc, toast, () => undefined);
    } finally {
      setBusy(false);
    }
  }
  async function saveTags() {
    setBusy(true);
    try {
      const next = { ...(intakeDoc ?? {}), tags };
      if (await post("bank.intake", next, toast, () => undefined)) setIntakeDoc(next);
    } finally {
      setBusy(false);
    }
  }

  async function saveFolder() {
    setBusy(true);
    try {
      const next = { ...(intakeDoc ?? {}), folderId: folder.trim(), country: country.trim() };
      if (await post("bank.intake", next, toast, () => undefined)) setIntakeDoc(next);
    } finally {
      setBusy(false);
    }
  }
  async function saveFinals() {
    setBusy(true);
    try {
      const list = finals.split(/[\s,،]+/).map((x) => x.trim()).filter(Boolean);
      // each typed folder's maker (a folder left on «حسب الاسم» has none: the letter in the file name decides)
      const finalsMakers = Object.fromEntries(list.flatMap((id) => (makers[id] ? [[id, makers[id]]] : [])));
      const next = { ...(intakeDoc ?? {}), finalsFolders: list, finalsEveryMin: Number(every), finalsMakers, statesEveryMin: Number(statesEvery) };
      if (await post("bank.intake", next, toast, () => undefined)) setIntakeDoc(next);
    } finally {
      setBusy(false);
    }
  }
  async function readFinals() {
    setBusy(true);
    setFinalsReport(null);
    try {
      const r = await safeFetch("/api/bank/finals", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as { error?: string; added?: number; alreadyIn?: number; files?: number; more?: boolean; left?: { name: string; reason: string }[] };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نقرا", "error");
      setFinalsReport({ added: d.added ?? 0, alreadyIn: d.alreadyIn ?? 0, files: d.files ?? 0, more: !!d.more, left: d.left ?? [] });
    } finally {
      setBusy(false);
    }
  }
  async function readNow() {
    setBusy(true);
    setReport(null);
    try {
      const r = await safeFetch("/api/bank/intake", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as Partial<IntakeAnswer> & { error?: string };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نقرا", "error");
      setReport({ tried: d.tried ?? 0, leftMore: d.leftMore ?? 0, added: d.added ?? [], left: d.left ?? [], noCard: d.noCard ?? [], more: !!d.more });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted">أرقامك للبنك. الأساس لكل البلدان، وتحته بتغيّر لبلد معيّن أو لموسم. اللي بتتركه فاضي بالبلد أو الموسم بيمشي متل الأساس. ولا رقم من عندنا غير اللي كتبتو.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">الأساس</h3>
        <Numbers row={f.base} layer={false} disabled={off} onChange={(n) => setF({ ...f, base: { ...f.base, ...n } })} />
        <h4 className="text-base font-bold text-fg">خانات كل منتج بكل بلد</h4>
        <Slots rows={f.base.slots} disabled={off} onChange={(slots) => setF({ ...f, base: { ...f.base, slots } })} />
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-fg">لبلد معيّن</h3>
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
            <h4 className="text-base font-bold text-fg">خانات بهالموسم (بتغيّر بس اللي بتكتبو)</h4>
            <Slots rows={s.slots} disabled={off} onChange={(slots) => setSeason(i, { slots })} />
            <h4 className="text-base font-bold text-fg">أرقام بلد معيّن بهالموسم</h4>
            <CountryRows rows={s.countries} disabled={off} onChange={(countries) => setSeason(i, { countries })} />
          </div>
        ))}
        <Button variant="secondary" size="sm" disabled={off} onClick={() => setF({ ...f, seasons: [...f.seasons, { name: "", from: "", to: "", ...NO_NUMBERS, slots: [], countries: [] }] })}><Plus className="size-4" aria-hidden /> موسم جديد</Button>
      </section>

      <Button loading={busy} disabled={!canEdit} onClick={() => void saveFlow()}>احفظ أرقام البنك</Button>

      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-base font-extrabold text-fg">علامة كل صانع بآخر اسم الفيديو</h3>
        <p className="text-sm text-fg-muted">اسم الملف: المنتج_رقم الفيديو_التاريخ_العلامة. حروف إنجليزي وأرقام، وما بتتكرر.</p>
        <div className="grid gap-3 md:grid-cols-3">
          {MAKERS.map((m) => (
            <Field key={m} label={MAKER_AR[m]}><Input dir="ltr" value={tags[m] ?? ""} disabled={off} onChange={(e) => setTags({ ...tags, [m]: e.target.value })} /></Field>
          ))}
        </div>
        <Button variant="secondary" loading={busy} disabled={!canEdit} onClick={() => void saveTags()}>احفظ العلامات</Button>
      </section>

      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-base font-extrabold text-fg">قراءة الفيديوهات من الدرايف</h3>
        <p className="text-sm text-fg-muted">الموقع بيقرا مجلد «كل الفيديوهات» بس (ما بيغيّر ولا بيمسح شي بالدرايف) وبيحفظ النص ورابط الفيديو، بلا صور. ما بيقرا لحاله: بس لما تضغط «اقرا هلق».</p>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="رقم المجلد" hint="الجزء الأخير من رابط المجلد، والمجلد مشارك مع حساب الموقع" className="md:col-span-2"><Input dir="ltr" value={folder} disabled={off} onChange={(e) => setFolder(e.target.value)} /></Field>
          <Field label="بلد هالفيديوهات" hint="حرفين مثل SY. فاضي = بلا بلد"><Input dir="ltr" maxLength={2} value={country} disabled={off} onChange={(e) => setCountry(e.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" loading={busy} disabled={!canEdit} onClick={() => void saveFolder()}>احفظ المجلد</Button>
          <Button loading={busy} disabled={!canEdit || !intakeDoc || !("folderId" in intakeDoc) || !intakeDoc.folderId || folder.trim() !== intakeDoc.folderId} onClick={() => void readNow()}>اقرا هلق</Button>
        </div>
        {report ? (
          <div className="space-y-2 rounded-card border border-border p-3 text-base text-fg" aria-live="polite">
            <p className="font-bold">{report.added.length ? `انضاف ${report.added.length} فيديو` : "ما في فيديو جديد"}{report.more ? " · في كمان، اضغط مرة تانية" : ""}</p>
            {report.noCard.length ? <p className="text-sm text-warn">فيديوهات الشباب بلا بطاقة مهمة: {report.noCard.join("، ")}</p> : null}
            {report.left.length ? (
              <ul className="space-y-1 text-sm text-fg-muted">
                {report.left.slice(0, 30).map((l, i) => (
                  <li key={i}><span dir="ltr">{l.name}</span> — {l.reason}</li>
                ))}
                {report.left.length > 30 || report.leftMore ? <li>وغيرها ({Math.max(0, report.left.length - 30) + report.leftMore})</li> : null}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-base font-extrabold text-fg">الفيديوهات النهائية من الدرايف</h3>
        <p className="text-sm text-fg-muted">مجلد «الفيديوهات النهائية» (فيه مجلد لكل منتج) ومجلد ميوز: الموقع بيمشي عليهم لحالو (القراءة بس) وبيضيف كل فيديو جديد للبنك باسمو ومنتجو وتاريخو ومين عملو (M ميوز · L الشباب) ورابطو. ما بيغيّر ولا بيمسح شي.</p>
        <Field label="أرقام المجلدات" hint="كل رقم بسطر (الجزء الأخير من رابط المجلد)، والمجلدات مشاركة مع حساب الموقع"><Textarea dir="ltr" rows={3} value={finals} disabled={off} onChange={(e) => setFinals(e.target.value)} /></Field>
        <Field label="كل كم دقيقة بيقرا لحالو" hint="من 5 لـ180. الموقع بيمشي على المجلدات هالمدة وبينزّل أي فيديو جديد بلا ما تضغط شي (بيقرا بس، وما بيشيل فيديو أبداً)." className="max-w-xs"><Input type="number" inputMode="numeric" min={5} max={180} dir="ltr" value={every} disabled={off} onChange={(e) => setEvery(e.target.value)} /></Field>
        {finals.split(/[\s,،]+/).map((x) => x.trim()).filter(Boolean).map((id) => (
          <Field key={id} label={`مين بيعمل فيديوهات المجلد ${id.slice(0, 6)}…`} hint="مصدر الفيديو بيجي من مجلدو. الحرف باسم الملف (M ميوز · L الشباب) بيغلب لو موجود." className="max-w-xs">
            <Select value={makers[id] ?? ""} disabled={off} onChange={(e) => setMakers({ ...makers, [id]: e.target.value })}>
              <option value="">حسب الاسم بس</option>
              {MAKERS.map((m) => <option key={m} value={m}>{MAKER_AR[m]}</option>)}
            </Select>
          </Field>
        ))}
        <Field label="كل كم دقيقة بيحدّث حالات البنك لحالو" hint="من 10 لـ1440. الموقع بيقارن الفيديوهات بإعلاناتها وبيحرّك حالتها (جديد ← بالإعلان ← ناجح/مظلوم/فاشل) وبيعرف بلد الفيديو من حملتو، بلا ما تضغط شي." className="max-w-xs"><Input type="number" inputMode="numeric" min={10} max={1440} dir="ltr" value={statesEvery} disabled={off} onChange={(e) => setStatesEvery(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" loading={busy} disabled={!canEdit} onClick={() => void saveFinals()}>احفظ المجلدات</Button>
          <Button loading={busy} disabled={!canEdit || !intakeDoc || !Array.isArray(intakeDoc.finalsFolders) || intakeDoc.finalsFolders.length === 0} onClick={() => void readFinals()}>اقرا الفيديوهات النهائية</Button>
        </div>
        {finalsReport ? (
          <div className="space-y-2 rounded-card border border-border p-3 text-base text-fg" aria-live="polite">
            <p className="font-bold">{finalsReport.added ? `انضاف ${finalsReport.added} فيديو` : "ما في فيديو جديد"} · بالبنك أصلاً {finalsReport.alreadyIn}{finalsReport.more ? " · في كمان، اضغط مرة تانية" : ""}</p>
            {finalsReport.left.length ? (
              <ul className="space-y-1 text-sm text-fg-muted">
                {finalsReport.left.slice(0, 20).map((l, i) => (
                  <li key={i}><span dir="ltr">{l.name}</span> — {l.reason}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
