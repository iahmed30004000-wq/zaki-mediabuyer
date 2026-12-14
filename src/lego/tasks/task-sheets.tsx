"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { WfGraph } from "@/core/workflow";
import { diffText, graphDiff } from "@/core/workflow-edit";
import type { VersionView } from "@/server/workflows";
import { Icon } from "../icon";
import { LegoSheet, useLegoToast } from "../sheets";
import { copyJob, deleteJob, patchJob, runNow, setEnabled, type Outcome } from "./actions";

/**
 * THE SHEETS OF A TASK (mockup app.js:340 `tmenu` · `rename` · `tdel` · :412 `trules`): the options list, the name, «تحذفها نهائياً؟» and the rules that apply. Every one goes through the site's existing endpoints (src/lego/tasks/actions.ts); the owner-only ones
 * are not offered to anyone else. What the mockup has no sheet for stays one tap away from here: the old versions of the drawing («النسخ السابقة»), «شغّلها هلق», archiving instead of deleting, and the places a task's data lives (the day board, the whole list,
 * the results, the team's tasks).
 */
export type TaskSheetKey = "menu" | "rename" | "delete" | "versions" | "rules";

export interface RuleLine {
  id: string;
  text: string;
  then: string | null;
}

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const who = (s: string | null) => (!s ? "" : s === "system" ? "النظام" : s.startsWith("c") && s.length > 20 ? "المالك" : s);

function Row({ ic, label, sub, red, onClick, href }: { ic: string; label: string; sub?: string; red?: boolean; onClick?: () => void; href?: string }) {
  const inner: ReactNode = (
    <>
      <span className="oi">
        <Icon n={ic} />
      </span>
      <span>
        {label}
        {sub ? <small>{sub}</small> : null}
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={`opt${red ? " red" : ""}`}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={`opt${red ? " red" : ""}`} onClick={onClick}>
      {inner}
    </button>
  );
}

export function TaskSheets({
  open,
  onClose,
  go,
  jobKey,
  name,
  enabled,
  startText,
  owner,
  canControl,
  demo,
  rules,
  canEditDraft,
  onTime,
  onLoadDraft,
}: {
  open: TaskSheetKey | null;
  onClose: () => void;
  go: (to: TaskSheetKey) => void;
  jobKey: string;
  name: string;
  enabled: boolean;
  startText: string;
  owner: boolean;
  canControl: boolean;
  demo: boolean;
  rules: readonly RuleLine[];
  /** the steps are a plain line the owner may edit: an old version can be opened as a draft */
  canEditDraft: boolean;
  onTime: () => void;
  onLoadDraft: (g: WfGraph) => void;
}) {
  const router = useRouter();
  const toast = useLegoToast();
  const [busy, setBusy] = useState(false);
  const [nm, setNm] = useState(name);
  const [versions, setVersions] = useState<VersionView[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => setNm(name), [name, open]);
  useEffect(() => {
    if (open !== "versions" || demo) return;
    let alive = true;
    setVersions(null);
    setFailed(false);
    fetch(`/api/workflow/${encodeURIComponent(jobKey)}/versions`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { versions: VersionView[] }) => alive && setVersions(d.versions))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [open, jobKey, demo]);

  const finish = (r: Outcome, after?: () => void) => {
    toast(r.message);
    if (!r.ok) return;
    // a sheet that sends the person to another page does NOT close first: closing goes «back» over the sheet's history entry, and that Back beat the push and cancelled it (copy, archive and delete stayed on the old page)
    if (after) return after();
    onClose();
    if (r.refresh) router.refresh();
  };
  const act = async (f: () => Promise<Outcome>, after?: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      finish(await f(), after);
    } finally {
      setBusy(false);
    }
  };
  const enc = encodeURIComponent(jobKey);

  return (
    <>
      <LegoSheet open={open === "menu"} title="خيارات المهمة" onClose={onClose}>
        <div className="opts">
          {owner ? <Row ic="pencil-simple" label="غيّر الاسم" onClick={() => go("rename")} /> : null}
          {owner ? <Row ic="clock" label="غيّر الوقت" sub={startText} onClick={() => { onClose(); onTime(); }} /> : null}
          {owner ? <Row ic={enabled ? "pause" : "play"} label={enabled ? "وقّفها مؤقتاً" : "شغّلها"} sub={enabled ? "بتضل محفوظة وما بتشتغل لحد ما ترجّعها" : "بترجع تشتغل على وقتها"} onClick={() => void act(() => setEnabled(jobKey, !enabled))} /> : null}
          {canControl ? <Row ic="rocket" label="شغّلها هلق" sub="بتنطلب من اللي بينفّذها" onClick={() => void act(() => runNow(jobKey))} /> : null}
          {owner ? <Row ic="copy" label="انسخها" sub="نسخة تانية تعدّل عليها" onClick={() => void (async () => { if (busy) return; setBusy(true); try { const r = await copyJob(jobKey, name); finish(r, r.key ? () => router.push(`/tasks/${encodeURIComponent(r.key!)}`) : undefined); } finally { setBusy(false); } })()} /> : null}
          {owner ? <Row ic="stack" label="النسخ السابقة" sub="كل حفظ للقطع نسخة جديدة" onClick={() => go("versions")} /> : null}
          <Row ic="shield-check" label="القواعد اللي بتنطبق" sub={`${rules.length} قاعدة`} onClick={() => go("rules")} />
          <Row ic="receipt" label="كل التشغيلات والنتائج" sub="اللي قالته كل مرة اشتغلت فيها" href={`/tasks/results?v=list&job=${enc}`} />
          <Row ic="clock" label="جدول اليوم" href="/tasks/day" />
          <Row ic="stack" label="كل المهام" href="/tasks/all" />
          <Row ic="users-three" label="مهام الفريق" href="/tasks/team" />
          {owner ? <Row ic="trash" label="احذفها نهائياً" sub="بتنشال من كل مكان" red onClick={() => go("delete")} /> : null}
        </div>
      </LegoSheet>

      <LegoSheet open={open === "rename"} title="اسم المهمة" onClose={onClose}>
        <div className="field">
          <input type="text" autoComplete="off" maxLength={120} value={nm} onChange={(e) => setNm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && nm.trim() && nm.trim() !== name && void act(() => patchJob(jobKey, { name: nm.trim() }, "اتغيّر الاسم"))} />
          <button type="button" className="btn" disabled={busy || !nm.trim() || nm.trim() === name} onClick={() => void act(() => patchJob(jobKey, { name: nm.trim() }, "اتغيّر الاسم"))}>
            تم
          </button>
        </div>
      </LegoSheet>

      <LegoSheet open={open === "delete"} title="تحذفها نهائياً؟" onClose={onClose}>
        <p>«{name}» بتنشال من كل مكان، هي وكل نسخ خطواتها وتشغيلاتها، وما بترجع. بتتسجّل بالسجل. ما بتنحذف وهي شغّالة.</p>
        <button type="button" className="btn full" style={{ background: "var(--no)", boxShadow: "0 4px 0 var(--no-d)", color: "#fff" }} disabled={busy} onClick={() => void act(() => deleteJob(jobKey), () => { router.push("/tasks"); router.refresh(); })}>
          <Icon n="trash" />
          احذفها نهائياً
        </button>
        <button type="button" className="btn w full" disabled={busy} onClick={() => void act(() => patchJob(jobKey, { archived: true }, "انأرشفت المهمة"), () => { router.push("/tasks"); router.refresh(); })}>
          أرشفها بدل الحذف
        </button>
        <button type="button" className="btn w full" onClick={onClose}>
          خلّيها
        </button>
      </LegoSheet>

      <LegoSheet open={open === "versions"} title="النسخ السابقة" onClose={onClose}>
        <p>كل حفظ نسخة جديدة. الرجوع لنسخة قديمة بيعمل نسخة جديدة منها — ما في شي بينحذف.</p>
        {demo ? (
          <p>هاد الموقع على البيانات التجريبية: ما في نسخ محفوظة.</p>
        ) : failed ? (
          <p>ما قدرت أجيب النسخ — جرّب كمان مرة.</p>
        ) : versions === null ? (
          <p>…</p>
        ) : (
          <div className="opts">
            {versions.map((v, i) => {
              const older = versions[i + 1];
              const change = v.note ?? (older ? diffText(graphDiff(older.graph, v.graph)) : "");
              return (
                <div key={v.version} className="opt">
                  <span className="oi">
                    <Icon n="stack" />
                  </span>
                  <span>
                    النسخة {v.version}
                    {v.current ? " · الحالية" : ""}
                    <small>
                      {when(v.createdAt)} · {v.graph.nodes.length} خطوة{v.createdBy ? ` · ${who(v.createdBy)}` : ""}
                    </small>
                    {change ? <small>{change}</small> : null}
                    {canEditDraft && owner && !v.current ? (
                      <button type="button" className="mini" onClick={() => { onClose(); onLoadDraft(v.graph); }}>
                        افتحها كمسودة
                      </button>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </LegoSheet>

      <LegoSheet open={open === "rules"} title="قواعد هالمهمة" onClose={onClose}>
        <p>هدول بيتفحصوا لحالهم وقت التشغيل. التعديل من شاشة القواعد.</p>
        <div className="opts">
          {rules.map((r) => (
            <div key={r.id} className="opt">
              <span className="oi">
                <Icon n="shield-check" />
              </span>
              <span>
                {r.text}
                {r.then ? <small>وإذا انكسرت: {r.then}</small> : null}
              </span>
            </div>
          ))}
        </div>
        <Link href="/rules" className="btn w full">
          افتح القواعد
        </Link>
      </LegoSheet>
    </>
  );
}
