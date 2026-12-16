"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { FAMILY_AR, RULE_DEFS, RULE_MODES, RULE_MODE_AR, RULE_MODE_HINT, ruleModesSchema, type RuleFamily, type RuleMode, type RuleModes } from "@/core/rule-mode";
import { safeFetch } from "@/lib/call";

const FAMILIES: RuleFamily[] = ["ads", "groups", "scale"];
/** the value of «no choice»: the rule keeps doing what it does today */
const TODAY = "";

/**
 * «وضع كل قاعدة»: each built-in rule has three modes, chosen on the rule itself — «عارض» (it colours and tells, nothing is prepared) · «تنفيذي بزر تأكيد» (it prepares the action and waits for one press by the owner)
 * · «تنفيذي» (it does it by itself through the same gates and tells him). Every rule starts as «متل اليوم»: what it does now, unchanged. A rule that raises spend or creates something never runs by itself:
 * «تنفيذي» there is carried out as «بزر تأكيد», and the row says so. A written rule (the video verdicts) has its mode in its own card.
 */
export function RuleModesEditor({ initial, canEdit }: { initial: RuleModes; canEdit: boolean }) {
  const { toast } = useToast();
  const [modes, setModes] = useState<RuleModes>(initial);
  const [busy, setBusy] = useState(false);
  const off = !canEdit || busy;

  async function save() {
    const value = Object.keys(modes).length ? modes : null;
    const checked = ruleModesSchema.safeParse(value);
    if (!checked.success) return toast(checked.error.issues[0]?.message ?? "فيه قاعدة مش صح", "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/rules.modes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; demo?: boolean };
      if (!r.ok) return toast(d.error ?? "ما انحفظ", "error");
      toast(d.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", d.demo ? "info" : "success");
    } finally {
      setBusy(false);
    }
  }

  function pick(key: string, v: string) {
    setModes((m) => {
      const next = { ...m };
      if (v === TODAY) delete next[key];
      else next[key] = v as RuleMode;
      return next;
    });
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted">لكل قاعدة تلات أوضاع: «عارض» (بتلوّن وبتقلّك بس) · «تنفيذي بزر تأكيد» (بتجهّز وبتستنى ضغطتك بالموقع) · «تنفيذي» (بتنفّذ لحالها وبتبلّغك). الكل بيبدا «متل اليوم» يعني بلا أي تغيير. أي صرف أو إنشاء بيضل بموافقتك دايماً على قاعدة اخترت إلها وضع. «متل اليوم» بيمشي على «مين بينفّذ» تحت متل ما كان. انتبه: «عارض» على قاعدة إيقاف بيسكّت تنبيهها حتى على حساب «يدوي». {canEdit ? "" : "التعديل للمالك بس."}</p>
      {FAMILIES.map((f) => (
        <section key={f} className="space-y-2">
          <h3 className="text-base font-bold text-fg">{FAMILY_AR[f]}</h3>
          <ul className="space-y-2">
            {RULE_DEFS.filter((d) => d.family === f).map((d) => {
              const chosen = modes[d.key] ?? TODAY;
              return (
                <li key={d.key} className="grid gap-2 rounded-card border border-border bg-surface-1 p-3 md:grid-cols-[1.6fr_1fr]">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-fg">{d.title}</p>
                    <p className="text-sm text-fg-muted">{d.what}</p>
                    {chosen === "auto" && d.spends ? <p className="text-sm text-warn">بيتنفّذ «بزر تأكيد»: الصرف والإنشاء بموافقتك دايماً.</p> : chosen ? <p className="text-sm text-fg-muted">{RULE_MODE_HINT[chosen as RuleMode]}</p> : null}
                  </div>
                  <Select aria-label={`وضع ${d.title}`} value={chosen} disabled={off} onChange={(e) => pick(d.key, e.target.value)}>
                    <option value={TODAY}>متل اليوم</option>
                    {RULE_MODES.map((m) => (
                      <option key={m} value={m}>{m === "auto" && d.spends ? `${RULE_MODE_AR[m]} (بيضل بموافقتك)` : RULE_MODE_AR[m]}</option>
                    ))}
                  </Select>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ أوضاع القواعد</Button>
    </div>
  );
}
