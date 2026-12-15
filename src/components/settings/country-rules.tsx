"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import { BASIS_AR, isException, type NumberBasis } from "@/core/country-rules";

const ORDER: NumberBasis[] = ["mixed", "oms", "meta", "meta_ratio"];
const OPTIONS = ORDER.map((value) => ({ value, label: BASIS_AR[value] }));

export interface CountryRow {
  code: string;
  name: string;
  basis: NumberBasis;
  ratio: number | null;
  /** everything else the country already has saved: a press of «احفظ» never wipes it */
  stored: Record<string, unknown>;
}

/**
 * «الرقم اللي بنحكم فيه لكل بلد»: each country is judged by the number the owner picks. «متل اليوم» is where every country starts (nothing changes until he picks);
 * «حقيقة الـOMS» is the written rule; Meta's number, alone or × a ratio, is an exception by his own word — marked here and in every decision it makes.
 */
export function CountryRules({ rows, baseRatio, canEdit }: { rows: CountryRow[]; baseRatio: number; canEdit: boolean }) {
  const { toast } = useToast();
  const [state, setState] = useState(rows);
  const [busy, setBusy] = useState<string | null>(null);
  const [ratios, setRatios] = useState<Record<string, string>>(Object.fromEntries(rows.map((r) => [r.code, r.ratio === null ? "" : String(r.ratio)])));

  async function save(row: CountryRow, basis: NumberBasis, ratioText: string) {
    const ratio = ratioText.trim() === "" ? null : Number(ratioText);
    if (basis === "meta_ratio" && (ratio === null || !Number.isFinite(ratio) || ratio < 1 || ratio > 3)) return toast("اكتب النسبة (من 1 لـ 3)", "error");
    setBusy(row.code);
    try {
      // «متل اليوم» with no ratio of its own clears the country's override: it is judged by the base rules again
      const { numberBasis: _b, realCostFactor: _r, ...rest } = row.stored;
      const own = { ...rest, ...(basis === "mixed" && ratio === null && !("numberBasis" in row.stored) ? {} : { numberBasis: basis }), ...(ratio !== null ? { realCostFactor: ratio } : {}) };
      const override = Object.keys(own).length ? own : null;
      const r = await callJson(`/api/rules/countries`, { method: "PUT", body: { country: row.code, override } });
      if (!r.ok) return toast(r.error ?? "ما زبط", "error");
      toast("انحفظ", "success");
      setState((s) => s.map((x) => (x.code === row.code ? { ...x, basis, ratio, stored: override ?? {} } : x)));
    } finally {
      setBusy(null);
    }
  }

  if (!state.length) return <p className="text-sm text-fg-muted">ما في بلد لسا — بيظهر لما ينربط حساب إعلاني.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-fg-muted">كل بلد بيتحكم عليه برقم. «متل اليوم» هو البداية: ما بيتغيّر شي لحد ما تختار. النسبة الأساسية {baseRatio}. التكبير لسا بيمشي على القواعد الأساسية لكل البلدان.</p>
      {state.map((r) => (
        <div key={r.code} className="space-y-2 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-medium">{r.name}</span>
            {isException(r.basis) ? <Pill tone="warn">استثناء بكلمتك</Pill> : null}
          </div>
          <Segmented label={`الرقم لـ${r.name}`} value={r.basis} onChange={(b) => canEdit && setState((s) => s.map((x) => (x.code === r.code ? { ...x, basis: b } : x)))} options={OPTIONS} className="flex-wrap" />
          {r.basis === "meta_ratio" || r.basis === "mixed" ? (
            <Field label={r.basis === "meta_ratio" ? "النسبة (ميتا × …)" : "نسبة هالبلد (فاضي = الأساسية)"}>
              <Input type="number" inputMode="decimal" min={1} max={3} step="0.01" value={ratios[r.code] ?? ""} onChange={(e) => setRatios((m) => ({ ...m, [r.code]: e.target.value }))} disabled={!canEdit} className="w-28" />
            </Field>
          ) : null}
          {canEdit ? (
            <Button size="md" loading={busy === r.code} onClick={() => void save(r, r.basis, ratios[r.code] ?? "")}>
              احفظ
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
