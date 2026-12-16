"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { BANK_STATUSES, BANK_STATUS_AR, type BankStatus } from "@/core/bank-flow";
import { safeFetch } from "@/lib/call";
import type { BankView, SuccessView } from "@/server/bank-states";

interface Report {
  checked: number;
  changed: number;
  skipped: number;
  moves: { id: string; name: string; from: BankStatus; to: BankStatus; why: string }[];
}

/** the bank layer's colours (the owner: success green · wronged orange · failed red); the other states stay plain. The word is always beside the dot. */
const BANK_DOT: Partial<Record<BankStatus, string>> = { success: "bg-ok", wronged: "bg-warn", failed: "bg-danger" };
const nf = new Intl.NumberFormat("en-US");

/**
 * The two buttons of the bank (D338: they now live on the bank page too): «حدّث الحالات» moves videos by the real ads (and counts each video's whole life for the cards), «حلّل الناجح» reads the successes. Both only when pressed.
 * `children` sit between the two (the rules page puts the bars there).
 */
export function BankTools({ canEdit, children }: { canEdit: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);

  const [wins, setWins] = useState<SuccessView | null>(null);
  const [winBusy, setWinBusy] = useState(false);
  const [asked, setAsked] = useState<Record<string, boolean>>({});

  async function analyse() {
    setWinBusy(true);
    try {
      const r = await safeFetch("/api/bank/successes");
      const d = (await r.json().catch(() => ({}))) as Partial<SuccessView> & { error?: string };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نحلّل", "error");
      setWins({ groups: d.groups ?? [], total: d.total ?? 0, max: d.max ?? 500 });
    } finally {
      setWinBusy(false);
    }
  }

  async function askLike(key: string) {
    if (asked[key]) return;
    setAsked((a) => ({ ...a, [key]: true }));
    const r = await safeFetch("/api/videos/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, kind: "new_script", note: "سيناريو شبه هالفيديو الناجح" }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) {
      setAsked((a) => ({ ...a, [key]: false }));
      return toast(d.error ?? "ما انبعت الطلب", "error");
    }
    toast("انبعت الطلب، بتلاقيه بالمهام", "success");
  }

  async function refresh() {
    setBusy(true);
    setReport(null);
    try {
      const r = await safeFetch("/api/bank/states", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as Partial<Report> & { error?: string };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نحدّث", "error");
      setReport({ checked: d.checked ?? 0, changed: d.changed ?? 0, skipped: d.skipped ?? 0, moves: d.moves ?? [] });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" loading={busy} disabled={!canEdit} onClick={() => void refresh()}>حدّث الحالات</Button>
        {canEdit ? null : <p className="w-full text-sm text-fg-muted">الزر للمالك بس، وما بيشتغل بالوضع التجريبي.</p>}
        <p className="min-w-0 flex-1 text-sm text-fg-muted">بيحرّك الفيديوهات حسب إعلاناتها الحقيقية وأرقامك (جديد ← بالإعلان ← ناجح أو مظلوم أو فاشل). ما بيشتغل لحاله.</p>
      </div>
      {report ? (
        <div className="space-y-1 rounded-card border border-border p-3 text-base text-fg" aria-live="polite">
          <p className="font-bold">{report.changed ? `اتحرّك ${report.changed} فيديو من ${report.checked}` : `ما في شي يتحرّك (فحصنا ${report.checked})`}{report.skipped ? ` · ${report.skipped} كانوا اتحرّكوا قبل` : ""}</p>
          {report.moves.length ? (
            <ul className="space-y-1 text-sm text-fg-muted">
              {report.moves.slice(0, 30).map((m) => (
                <li key={m.id}><span dir="ltr">{m.name}</span> — {BANK_STATUS_AR[m.from]} ← {BANK_STATUS_AR[m.to]} · {m.why}</li>
              ))}
            </ul>
          ) : null}
          {report.changed > Math.min(report.moves.length, 30) ? <p className="text-sm text-fg-muted">و{nf.format(report.changed - Math.min(report.moves.length, 30))} كمان اتحرّكوا.</p> : null}
        </div>
      ) : null}
      {children}
      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" loading={winBusy} disabled={!canEdit} onClick={() => void analyse()}>حلّل الناجح</Button>
          <p className="min-w-0 flex-1 text-sm text-fg-muted">بيحسب الفيديوهات الناجحة لكل منتج وبلد (كم بيعت، بكم، كم يوم، مين عملها). بيقرا بس، وما بيطلب شي إلا لما تضغط «اطلب سيناريو شبهو».</p>
        </div>
        {wins ? (
          wins.groups.length === 0 ? (
            <p className="text-sm text-fg-muted">ما في فيديو ناجح لسا.</p>
          ) : (
            <ul className="space-y-3">
              {wins.groups.map((g) => (
                <li key={`${g.country}|${g.product}`} className="space-y-1.5 rounded-card border border-border p-3">
                  <p className="text-base font-bold text-fg"><span dir="ltr">{g.product}</span> · <span dir="ltr">{g.country ?? "—"}</span> · {nf.format(g.count)} ناجح</p>
                  <p className="text-sm text-fg-muted">
                    {`طلبات حقيقية ${nf.format(Math.round(g.orders))}`}
                    {` · التكلفة للطلب ${g.costPerOrder === null ? "—" : `$${g.costPerOrder.toFixed(2)}`}`}
                    {` · متوسط أيام الإعلانات ${g.avgHours === null ? "—" : `${nf.format(Math.round(g.avgHours / 24))} يوم`}`}
                    {` · ${Object.entries(g.makers).map(([m, n]) => `${m} ${nf.format(n)}`).join("، ")}`}
                  </p>
                  <ul className="space-y-1">
                    {g.best.map((b) => (
                      <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-fg">
                        <span dir="ltr">{b.name}</span>
                        <span className="text-fg-muted">{b.orders === null ? "—" : `${nf.format(Math.round(b.orders))} طلب`}</span>
                        <Button variant="ghost" disabled={!canEdit || !b.key || asked[b.key]} onClick={() => void askLike(b.key)}>{asked[b.key] ? "انطلب" : "اطلب سيناريو شبهو"}</Button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {wins && wins.total > wins.max ? <p className="text-sm text-warn">الناجحين {nf.format(wins.total)}: التحليل من أحدث {nf.format(wins.max)}.</p> : null}
      </div>
    </div>
  );
}

/** The bars: for each product and country how full the slots are, the count of each state, and who goes up next. Display only. */
export function BankBars({ view, compact = false }: { view: BankView; compact?: boolean }) {
  return (
    <div className="space-y-3">
      {view.error ? (
        <p className="text-sm text-warn">ما قدرنا نقرا البنك هلق. جرّب تحدّث الصفحة.</p>
      ) : view.rows.length === 0 && view.noCountry === 0 ? (
        <p className="text-sm text-fg-muted">{compact ? "ما في فيديوهات بالبنك لسا. بتنزل لما تضبط مجلد الدرايف وتضغط «اقرا هلق» من القواعد ← بنك الفيديوهات." : "ما في فيديوهات بالبنك لسا. اضغط «اقرا هلق» تحت لما يكون مجلد الدرايف جاهز."}</p>
      ) : (
        <ul className="space-y-3">
          {view.rows.map((r) => (
            <li key={`${r.country}|${r.product}`} className="space-y-1.5 rounded-card border border-border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-base font-bold text-fg"><span dir="ltr">{r.product}</span> · <span dir="ltr">{r.country}</span></p>
                <p className="text-sm text-fg-muted">{r.slots === null ? "ما انكتبت خانات" : `${nf.format(r.filled)} من ${nf.format(r.slots)} خانة${r.missing ? ` · ناقص ${nf.format(r.missing)}` : ""}`}</p>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.ratio === null ? undefined : Math.round(r.ratio * 100)} aria-label={`تعبئة ${r.product} ${r.country}`}>
                {r.ratio !== null ? <div className="h-full origin-right bg-accent" style={{ transform: `scaleX(${r.ratio})`, width: "100%" }} /> : null}
              </div>
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
                {BANK_STATUSES.map((st) => (
                  <span key={st} className="inline-flex items-center gap-1.5">
                    {BANK_DOT[st] ? <span aria-hidden className={`inline-block size-2.5 rounded-full ${BANK_DOT[st]}`} /> : null}
                    {BANK_STATUS_AR[st]} <span className="font-bold text-fg">{nf.format(r.counts[st])}</span>
                  </span>
                ))}
              </p>
              <p className="break-words text-sm text-fg-muted">
                {r.wave === null ? "الدفعة الأولى: ما انكتبت الخانات أو النسبة" : `الدفعة الأولى ${nf.format(r.wave.target)} · بيطلع هلق ${nf.format(r.wave.toLaunch)}`}
                {!compact && r.next.names.length ? ` · الجاي: ${r.next.names.join("، ")}${r.next.more ? ` و${nf.format(r.next.more)} كمان` : ""}` : ""}
                {r.next.note ? ` · ${r.next.note}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      {view.noCountry ? <p className="text-sm text-warn">{nf.format(view.noCountry)} فيديو بلا بلد: ما بيطلعوا بأي شريط. {compact ? "اكتب بلد المجلد من القواعد ← بنك الفيديوهات." : "اكتب بلد المجلد بالإعدادات تحت."}</p> : null}
      {view.cut ? <p className="text-sm text-warn">فيديوهات البنك كتيرة: الأشرطة من أول {nf.format(5000)} فيديو بس.</p> : null}
    </div>
  );
}

/** The bank as the owner reads it on the rules page: the bars between the two buttons. */
export function BankViewPanel({ view, canEdit }: { view: BankView; canEdit: boolean }) {
  return (
    <BankTools canEdit={canEdit}>
      <BankBars view={view} />
    </BankTools>
  );
}
