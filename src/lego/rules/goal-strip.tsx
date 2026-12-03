"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isSiteNumber } from "@/core/goals";
import { callJson } from "@/lib/call";
import type { Proposal } from "@/server/goal-plan";
import { Icon } from "../icon";
import { LegoSheet, buzz, useLegoToast } from "../sheets";
import type { LegoGoals } from "../types";
import { DASH, GOAL_CHIP_TITLE, GOAL_ST, fmtN, gcalcSample, type GoalEditing, type GoalRow, type LegoGoalsX } from "./model";
import { LegoPickSheet, type PickOpt, type PickSpec } from "./pick-sheet";

/**
 * THE GOALS STRIP (mockup app.js:141–151 `gcalc` / `goalH`, scene2.js:78 the section «أهدافنا», and the sheets `gchip` · `gnew` · `ghow`, app.js:406–413).
 * Each goal is the mockup's card: «هدف [كل قديش؟]، نوصل [الرقم] [شو بنعدّ؟] على [على شو؟]»; how far we are (the number is the site's own reading, «—» when not known); the bar with the pace tick; the line under it;
 * «وإذا تأخرنا» and «كيف نوصل؟». The arithmetic is the site's `readGoal` (src/core/goals.ts) — it comes in `goal.calc` from `mapGoals`; the mockup's own formula is used only for a goal that brings none.
 * The owner changes a goal with its chips (a word at a time, PATCH /api/goals/:key), adds one with «هدف», edits its name / switch / deletes it from «تعديل», and asks «كيف نوصل؟» (POST /api/goals/:key/propose, then /plan — nothing is made before «وافق»).
 * Rendered by the office AND by the rules screen: this is the whole section (title, «هدف», the cards).
 */
type Sheet =
  | { k: "pick"; spec: PickSpec }
  | { k: "plan"; g: GoalRow; proposal: Proposal | null; error: string | null }
  | { k: "edit"; g: GoalRow; name: string; unit: string; enabled: boolean }
  | null;

const IFB: [string, string][] = [
  ["notify", "نبّهني بس"],
  ["plan", "اقترح خطة"],
  ["task", "شغّل مهمة"],
];
const PERIODS: [string, string][] = [
  ["day", "يومي"],
  ["week", "أسبوعي"],
  ["month", "شهري"],
];
const TARGETS = ["1000", "2000", "5000", "10000"];

const num = (t: string): string | null => {
  const n = Number(t.replace(",", ".").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? String(n) : null;
};

export function GoalStrip({ goals }: { goals: LegoGoals }) {
  const x = goals as LegoGoalsX;
  const rows = x.goals as GoalRow[];
  const canEdit = !!x.canEdit && !!x.edit;
  const edit: GoalEditing = x.edit ?? { counts: [], tasks: [], products: [] };
  const router = useRouter();
  const toast = useLegoToast();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);

  const write = async (url: string, method: "POST" | "PATCH" | "DELETE", body?: object): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await callJson<{ demo?: boolean }>(url, {
        method,
        ...(body ? { body } : {}),
      });
      if (!r.ok) {
        toast(r.error ?? "صار خطأ");
        return false;
      }
      if (r.data?.demo) {
        toast("بالوضع التجريبي ما تغيّر شي");
        return false;
      }
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const pick = (spec: PickSpec) => setSheet({ k: "pick", spec });
  const countLabel = (k: string) => edit.counts.find(([key]) => key === k)?.[1] ?? k;

  /** `gchip` (app.js:406): the list a chip opens. */
  const gchip = (g: GoalRow, k: keyof typeof GOAL_CHIP_TITLE) => {
    const key = g.key;
    if (!key) return;
    const title = GOAL_CHIP_TITLE[k];
    if (k === "per")
      return pick({
        title,
        opts: PERIODS.map(([v, l]) => ({ v, l })),
        cur: g.period,
        onPick: (v) => void write(`/api/goals/${key}`, "PATCH", { period: v }),
      });
    if (k === "target") {
      const opts: PickOpt[] = TARGETS.map((v) => ({ v, l: v }));
      const now = String(Number(g.target));
      if (opts.every((o) => o.v !== now)) opts.unshift({ v: now, l: now });
      return pick({
        title,
        opts,
        cur: now,
        custom: (t) => num(t),
        customHint: "أو اكتب رقم",
        inputMode: "numeric",
        onPick: (v) => void write(`/api/goals/${key}`, "PATCH", { target: Number(v) }),
      });
    }
    if (k === "unit")
      return pick({
        title,
        opts: edit.counts.map(([v, l]) => ({ v, l })),
        cur: g.counts,
        onPick: (v) =>
          void write(`/api/goals/${key}`, "PATCH", {
            counts: v,
            name: countLabel(v).replace(/^عدّاد: /, ""),
            unit: null,
          }),
      });
    if (k === "on")
      return pick({
        title,
        opts: [{ v: "all", l: "كل المنتجات (عام)" }, ...(edit.countries ?? []).map(([v, l]) => ({ v: `country:${v}`, l: `كل ${l}` })), ...edit.products.map(([v, l]) => ({ v, l }))],
        cur: g.scope,
        onPick: (v) => void write(`/api/goals/${key}`, "PATCH", { scope: v }),
      });
    // ifb: «شغّل مهمة» also asks which task
    return pick({
      title,
      opts: IFB.map(([v, l]) => ({ v, l })),
      cur: g.ifBehind,
      onPick: (v) => {
        if (v !== "task")
          return void write(`/api/goals/${key}`, "PATCH", {
            ifBehind: v,
            ifBehindTask: null,
          });
        if (!edit.tasks.length) return toast("ما في مهام تنشغّل. اعمل مهمة أول");
        pick({
          title: "أي مهمة؟",
          opts: edit.tasks.map(([v2, l]) => ({ v: v2, l })),
          cur: g.ifBehindTask,
          onPick: (t) =>
            void write(`/api/goals/${key}`, "PATCH", {
              ifBehind: "task",
              ifBehindTask: t,
            }),
        });
      },
    });
  };

  /** `gnew` (app.js:408): what it counts, how often, how many — then the goal is made, and its words are changed like any other. */
  const gnew = () =>
    pick({
      title: GOAL_CHIP_TITLE.unit,
      opts: edit.counts.map(([v, l]) => ({ v, l })),
      onPick: (counts) =>
        pick({
          title: GOAL_CHIP_TITLE.per,
          opts: PERIODS.map(([v, l]) => ({ v, l })),
          onPick: (period) =>
            pick({
              title: GOAL_CHIP_TITLE.target,
              opts: TARGETS.map((v) => ({ v, l: v })),
              custom: (t) => num(t),
              customHint: "أو اكتب رقم",
              inputMode: "numeric",
              onPick: (target) => {
                const name = countLabel(counts).replace(/^عدّاد: /, "");
                void write("/api/goals", "POST", {
                  name,
                  counts,
                  target: Number(target),
                  period,
                  ifBehind: "plan",
                }).then((ok) => ok && (buzz(), toast("انضاف هدف. غيّر الكلمات البيضا متل ما بدك")));
              },
            }),
        }),
    });

  /** `ghow` (app.js:409): «كيف نوصل؟» — the plan is asked for, read, and made a task only on «وافق». */
  const ghow = async (g: GoalRow) => {
    if (!g.key) return;
    setSheet({ k: "plan", g, proposal: null, error: null });
    const r = await callJson<{ proposal?: Proposal; demo?: boolean }>(`/api/goals/${g.key}/propose`, { method: "POST" });
    if (!r.ok || !r.data?.proposal)
      return setSheet({
        k: "plan",
        g,
        proposal: null,
        error: r.error ?? (r.data?.demo ? "بالوضع التجريبي ما في خطة" : "ما قدرنا نجهّز الخطة"),
      });
    setSheet({ k: "plan", g, proposal: r.data.proposal, error: null });
  };
  const gplanok = async (g: GoalRow, p: Proposal) => {
    setBusy(true);
    try {
      const r = await callJson<{ href?: string; demo?: boolean }>(`/api/goals/${g.key}/plan`, { method: "POST", body: { draft: p.draft } });
      if (!r.ok) return toast(r.error ?? "ما انعملت المهمة");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي");
      setSheet(null);
      buzz();
      toast("انضافت مهمة للمهام");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const goalH = (g: GoalRow) => {
    const c = g.calc ?? gcalcSample(g);
    const [cls, word] = GOAL_ST[c.st];
    const off = g.enabled === false;
    const editable = canEdit && !!g.key;
    const chip = (k: keyof typeof GOAL_CHIP_TITLE, text: string, locked = false) =>
      editable && !locked ? (
        <button type="button" className="chip" onClick={() => gchip(g, k)}>
          {text}
        </button>
      ) : (
        <span className="chip">{text}</span>
      );
    // a counter an agent pushes has no products: the «على شو؟» word is only shown
    const sited = g.counts === undefined || isSiteNumber(g.counts);
    return (
      <div key={g.id} className={`gl${cls ? ` ${cls}` : ""}`} style={off ? { opacity: 0.6 } : undefined}>
        <div className="gl-tx">
          <b>هدف</b> {chip("per", g.per)}، نوصل {chip("target", g.target)} {chip("unit", g.unit)} على {chip("on", g.on, !sited)}
        </div>
        <div className="gl-n">
          <b>{c.got === null ? DASH : fmtN(c.got)}</b>
          <span>من {fmtN(c.T)}</span>
          <span className={`pill${cls ? ` ${cls}` : ""}`}>{off ? "موقّف" : word}</span>
        </div>
        <div className="bar" role="img" aria-label={c.got === null ? "الرقم مش معروف" : `وصلنا ${Math.round(c.pct)} بالمية`}>
          <i style={{ width: `${c.pct}%` }} />
          {c.exp !== null ? <s style={{ insetInlineStart: `${c.epct}%` }} /> : null}
        </div>
        <p className="gl-l">{c.line}</p>
        <div className="gl-f">
          <span className="tl">وإذا تأخرنا: {chip("ifb", g.ifb)}</span>
          {editable ? (
            <button
              type="button"
              className="mini"
              style={{ padding: "3px 10px" }}
              aria-label="تعديل الهدف"
              onClick={() =>
                setSheet({
                  k: "edit",
                  g,
                  name: g.name ?? g.unit,
                  unit: g.counts && !isSiteNumber(g.counts) ? (g.unit === g.name ? "" : g.unit) : "",
                  enabled: g.enabled !== false,
                })
              }
            >
              <Icon n="pencil-simple" />
            </button>
          ) : null}
          {editable && c.st !== "done" ? (
            <button type="button" className="mini ok" onClick={() => void ghow(g)}>
              <Icon n="magic-wand" />
              كيف نوصل؟
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  if (!rows.length && !canEdit) return null;
  return (
    <section className="blk" id="goals" data-tour="goals">
      <div className="blk-h">
        <h2>أهدافنا</h2>
        {canEdit ? (
          <button type="button" className="mini" onClick={gnew}>
            <Icon n="plus" />
            هدف
          </button>
        ) : null}
      </div>
      {rows.length ? rows.map(goalH) : <p className="gl-l">ما في أهداف لسا. اضغط «هدف» وحدّد أول واحد، مثلاً: نوصل 700 طلب هالأسبوع.</p>}

      {sheet?.k === "pick" ? <LegoPickSheet spec={sheet.spec} onClose={() => setSheet(null)} /> : null}

      {sheet?.k === "plan" ? (
        <LegoSheet open title="كيف نوصل؟" onClose={() => setSheet(null)}>
          {sheet.error ? (
            <p>{sheet.error}</p>
          ) : !sheet.proposal ? (
            <p>عم نجهّز الخطة…</p>
          ) : (
            <>
              <p>
                {sheet.proposal.why} {sheet.proposal.source === "assistant" ? "هاي خطة Claude." : "هاي خطة جاهزة."} ولا وحدة بتشتغل قبل ما توافق.
              </p>
              {sheet.proposal.note ? <p>{sheet.proposal.note}</p> : null}
              <div className="opts">
                <div className="opt">
                  <span className="oi">
                    <Icon n="target" />
                  </span>
                  <span>
                    {sheet.proposal.title}
                    <small style={{ whiteSpace: "pre-line" }}>{sheet.proposal.lines}</small>
                  </span>
                </div>
              </div>
              <button type="button" className="btn go full" disabled={busy} onClick={() => void gplanok(sheet.g, sheet.proposal!)}>
                <Icon n="check" />
                وافق وضيفهم للمهام
              </button>
            </>
          )}
          <button type="button" className="btn w full" onClick={() => setSheet(null)}>
            مش هلق
          </button>
        </LegoSheet>
      ) : null}

      {sheet?.k === "edit" ? (
        <LegoSheet open title="تعديل الهدف" onClose={() => setSheet(null)}>
          <p>اسم الهدف:</p>
          <div className="field">
            <input type="text" maxLength={80} autoComplete="off" value={sheet.name} onChange={(e) => setSheet({ ...sheet, name: e.target.value })} />
          </div>
          {sheet.g.counts && !isSiteNumber(sheet.g.counts) ? (
            <>
              <p>شو بنعدّ (مثلاً: لايك)؟</p>
              <div className="field">
                <input type="text" maxLength={20} autoComplete="off" value={sheet.unit} onChange={(e) => setSheet({ ...sheet, unit: e.target.value })} />
              </div>
            </>
          ) : null}
          <div className="opts">
            <div className="opt">
              <span>الهدف شغّال</span>
              <button type="button" className={`tg${sheet.enabled ? " on" : ""}`} aria-label="تشغيل وإيقاف" onClick={() => setSheet({ ...sheet, enabled: !sheet.enabled })} />
            </div>
          </div>
          <button
            type="button"
            className="btn go full"
            disabled={busy || !sheet.name.trim()}
            onClick={() => {
              const s = sheet;
              void write(`/api/goals/${s.g.key}`, "PATCH", {
                name: s.name.trim(),
                ...(s.g.counts && !isSiteNumber(s.g.counts) ? { unit: s.unit.trim() || null } : {}),
                enabled: s.enabled,
              }).then((ok) => ok && setSheet(null));
            }}
          >
            <Icon n="check" />
            احفظ الهدف
          </button>
          <button
            type="button"
            className="btn w full"
            onClick={() => {
              const g = sheet.g;
              pick({
                title: "نحذف الهدف؟",
                note: "بيتأرشف، وما بينحذف اللي انعدّ لحد هلق.",
                opts: [
                  { v: "yes", l: "احذفه", ic: "trash", red: true },
                  { v: "no", l: "لا، خليه" },
                ],
                onPick: (v) => {
                  if (v === "yes") void write(`/api/goals/${g.key}`, "DELETE").then((ok) => ok && toast("انحذف الهدف"));
                },
              });
            }}
          >
            <Icon n="trash" />
            احذف الهدف
          </button>
        </LegoSheet>
      ) : null}
    </section>
  );
}
