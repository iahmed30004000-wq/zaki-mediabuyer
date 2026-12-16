"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { VerdictLayers } from "@/components/videos/verdict-layers";
import { FIELDS, GROUP_STATES, GROUP_STATE_AR, MAX_CONDITIONS, MAX_RULES, OPS, OP_AR, VERDICTS, VERDICT_AR, fieldOf, ruleGaps, ruleSentence, videoDocSchema, type Condition, type FieldKey, type GroupState, type VideoRule, type VideoVerdictDoc } from "@/core/video-verdict";
import { safeFetch } from "@/lib/call";
import type { GroupVerdictRow } from "@/server/video-verdict-plan";

interface TryAnswer {
  gate: string | null;
  stale: boolean;
  capped: boolean;
  total: number;
  counts: { success: number; wronged: number; failed: number; none: number; stop: number; stopHeld: number };
  groups: GroupVerdictRow[];
}

const nf = new Intl.NumberFormat("en-US");
/** a value box keeps the text as typed; it becomes a number (or «not typed») when the rule is saved */
type Draft = Omit<Condition, "value"> & { text: string };
interface DraftRule extends Omit<VideoRule, "when"> {
  when: Draft[];
}
const toDraft = (r: VideoRule): DraftRule => ({ ...r, when: r.when.map((c) => ({ field: c.field, op: c.op, text: c.value === null ? "" : String(c.value) })) });
function fromDraft(r: DraftRule): VideoRule {
  return {
    ...r,
    when: r.when.map((c): Condition => {
      const f = fieldOf(c.field)!;
      if (f.kind === "pick") return { field: c.field, op: "eq", value: (GROUP_STATES as readonly string[]).includes(c.text) ? (c.text as GroupState) : null };
      const n = c.text.trim() === "" ? null : Number(c.text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[٫،]/g, "."));
      return { field: c.field, op: c.op, value: n !== null && Number.isFinite(n) ? n : null };
    }),
  };
}
const newId = (rules: readonly { id: string }[]) => {
  for (let i = rules.length + 1; ; i++) if (!rules.some((r) => r.id === `rule-${i}`)) return `rule-${i}`;
};

/**
 * «حكم الفيديوهات» — the owner writes the rules that give each video of an ad group its verdict (success · wronged · failed) and say whether its ad is stopped or kept. The pieces of a condition are the site's list
 * (the group's state, the video's share of the group's spend, the days it ran, the cost of its real order, its real orders, its spend, how many times it was wronged); the numbers are all his. His two rules come ready
 * as ordinary rules he can edit or switch off, and he adds his own from the same pieces. The first rule that holds decides, in the order shown. «جرّب على بياناتي» reads the real numbers and shows the two layers;
 * it stops nothing. Whether the night round may CARRY OUT the stops is a separate switch, off.
 */
export function VideoVerdictEditor({ initial, canEdit }: { initial: VideoVerdictDoc; canEdit: boolean }) {
  const { toast } = useToast();
  const [rules, setRules] = useState<DraftRule[]>(() => initial.rules.map(toDraft));
  const [keepMin, setKeepMin] = useState(String(initial.keepMin));
  const [run, setRun] = useState(initial.run);
  const [busy, setBusy] = useState(false);
  const [trying, setTrying] = useState(false);
  const [answer, setAnswer] = useState<TryAnswer | null>(null);
  const off = !canEdit || busy;
  const patch = (i: number, p: Partial<DraftRule>) => setRules((r) => r.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const patchCond = (i: number, j: number, p: Partial<Draft>) => patch(i, { when: rules[i]!.when.map((c, k) => (k === j ? { ...c, ...p } : c)) });
  const move = (i: number, by: -1 | 1) =>
    setRules((r) => {
      const j = i + by;
      if (j < 0 || j >= r.length) return r;
      const out = [...r];
      [out[i], out[j]] = [out[j]!, out[i]!];
      return out;
    });

  function doc(): VideoVerdictDoc | null {
    const n = Number(keepMin.trim());
    if (!Number.isInteger(n) || n < 0 || n > 50) {
      toast("عدد الفيديوهات اللي بتضل بالمجموعة: رقم صحيح من 0 لـ50", "error");
      return null;
    }
    const value: VideoVerdictDoc = { rules: rules.map(fromDraft), keepMin: n, run };
    const checked = videoDocSchema.safeParse(value);
    if (!checked.success) {
      toast(checked.error.issues[0]?.message ?? "فيه قاعدة مش صح", "error");
      return null;
    }
    return value;
  }

  async function save() {
    const value = doc();
    if (!value) return;
    setBusy(true);
    try {
      const r = await safeFetch("/api/settings/video.verdict", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }) });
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
      const r = await safeFetch("/api/videos/verdict/try", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as Partial<TryAnswer> & { error?: string };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نجرّب", "error");
      setAnswer({ gate: d.gate ?? null, stale: !!d.stale, capped: !!d.capped, total: d.total ?? 0, counts: d.counts ?? { success: 0, wronged: 0, failed: 0, none: 0, stop: 0, stopHeld: 0 }, groups: d.groups ?? [] });
    } finally {
      setTrying(false);
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted">كل فيديو جوّا مجموعة إعلانية بياخد حكم: ناجح (أخضر) أو مظلوم (برتقالي) أو فاشل (أحمر)، وبتقول القاعدة إذا بينوقّف إعلانو أو بيضل. القواعد بتنقرا بالترتيب وأول وحدة بتنطبق هي اللي بتحكم. قاعدتيك جاهزتين وكل رقم فيهم بينعدّل، وبتضيف قواعدك من نفس القطع. الحكم ما بيوقّف شي لحالو: التوقيف بجولة الليل ومطفي لحد ما تشغّلو تحت.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}

      <ol className="space-y-4">
        {rules.map((r, i) => {
          const gaps = ruleGaps(fromDraft(r));
          return (
            <li key={r.id} className="space-y-3 rounded-card border border-border bg-surface-1 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Checkbox label="شغّالة" checked={r.enabled} disabled={off} onChange={(e) => patch(i, { enabled: e.target.checked })} />
                <div className="min-w-48 flex-1">
                  <Input aria-label="اسم القاعدة" value={r.name} disabled={off} maxLength={120} onChange={(e) => patch(i, { name: e.target.value })} />
                </div>
                <IconButton aria-label="فوق" disabled={off || i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-5" aria-hidden /></IconButton>
                <IconButton aria-label="تحت" disabled={off || i === rules.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-5" aria-hidden /></IconButton>
                <IconButton aria-label="احذف القاعدة" disabled={off} onClick={() => setRules(rules.filter((_, k) => k !== i))}><Trash2 className="size-5" aria-hidden /></IconButton>
              </div>

              <ul className="space-y-2">
                {r.when.map((c, j) => {
                  const f = fieldOf(c.field)!;
                  return (
                    <li key={j} className="grid gap-2 md:grid-cols-[1.4fr_1fr_1fr_auto]">
                      <Select aria-label="الشرط" value={c.field} disabled={off} onChange={(e) => patchCond(i, j, { field: e.target.value as FieldKey, op: e.target.value === "groupState" ? "eq" : c.op, text: "" })}>
                        {FIELDS.map((x) => (
                          <option key={x.key} value={x.key}>{x.ar}</option>
                        ))}
                      </Select>
                      {f.kind === "pick" ? (
                        <>
                          <span className="flex min-h-10 items-center text-base text-fg-muted">هي</span>
                          <Select aria-label="الحالة" value={c.text} disabled={off} onChange={(e) => patchCond(i, j, { text: e.target.value })}>
                            <option value="">اختار…</option>
                            {GROUP_STATES.map((g) => (
                              <option key={g} value={g}>{GROUP_STATE_AR[g]}</option>
                            ))}
                          </Select>
                        </>
                      ) : (
                        <>
                          <Select aria-label="المقارنة" value={c.op} disabled={off} onChange={(e) => patchCond(i, j, { op: e.target.value as Condition["op"] })}>
                            {OPS.map((o) => (
                              <option key={o} value={o}>{OP_AR[o]}</option>
                            ))}
                          </Select>
                          <Input dir="ltr" inputMode="decimal" aria-label={`رقم ${f.ar}${f.unit ? ` (${f.unit})` : ""}`} placeholder={f.unit || "رقم"} value={c.text} disabled={off} onChange={(e) => patchCond(i, j, { text: e.target.value })} />
                        </>
                      )}
                      <IconButton aria-label="شيل الشرط" disabled={off} onClick={() => patch(i, { when: r.when.filter((_, k) => k !== j) })}><X className="size-5" aria-hidden /></IconButton>
                    </li>
                  );
                })}
              </ul>
              <Button variant="secondary" size="sm" disabled={off || r.when.length >= MAX_CONDITIONS} onClick={() => patch(i, { when: [...r.when, { field: "sharePct", op: "lt", text: "" }] })}><Plus className="size-4" aria-hidden /> شرط</Button>

              <div className="grid gap-3 md:grid-cols-2">
                <Field label="النتيجة">
                  <Select value={r.result} disabled={off} onChange={(e) => patch(i, { result: e.target.value as VideoRule["result"] })}>
                    {VERDICTS.map((v) => (
                      <option key={v} value={v}>{VERDICT_AR[v]}</option>
                    ))}
                  </Select>
                </Field>
                <div className="flex items-end">
                  <Checkbox label="وقّف إعلانو" checked={r.stop} disabled={off} onChange={(e) => patch(i, { stop: e.target.checked })} />
                </div>
              </div>
              <p className="text-base text-fg">{ruleSentence(fromDraft(r))}</p>
              {gaps.length ? <p className="text-sm text-warn">{gaps.join(" · ")}: القاعدة ما بتنطبق على حدا لحد ما تكتمل.</p> : null}
            </li>
          );
        })}
      </ol>

      <Button variant="secondary" disabled={off || rules.length >= MAX_RULES} onClick={() => setRules([...rules, { id: newId(rules), name: "قاعدة جديدة", enabled: false, when: [{ field: "groupState", op: "eq", text: "success" }], result: "wronged", stop: false }])}>
        <Plus className="size-4" aria-hidden /> قاعدة جديدة
      </Button>

      <div className="grid gap-3 md:grid-cols-2">
        <Field label="أقل عدد فيديوهات بتضل بالمجموعة الشغّالة" hint="التوقيف ما بينزّل المجموعة عن هالعدد (بيوقف الأضعف حصة أول). الديفولت 2.">
          <Input dir="ltr" inputMode="numeric" value={keepMin} disabled={off} onChange={(e) => setKeepMin(e.target.value)} />
        </Field>
        <div className="space-y-1">
          <Checkbox label="خلّي جولة الليل تنفّذ التوقيف (مرة باليوم، كلهم مع بعض)" checked={run} disabled={off} onChange={(e) => setRun(e.target.checked)} />
          <p className="text-sm text-fg-muted">مطفي لحد ما تشغّلو. التوقيف بيمرّ على نفس بوابات الإيقاف، وما بيوقّف آخر إعلان بالمجموعة.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ قواعد الفيديوهات</Button>
        <Button variant="secondary" loading={trying} disabled={!canEdit} onClick={() => void tryNow()}>جرّب على بياناتي</Button>
      </div>
      <p className="text-sm text-fg-muted">«جرّب» بيقرا الأرقام الحقيقية وبيعرض الحكم بالقواعد المحفوظة، وما بيوقّف ولا بيغيّر شي.</p>

      {answer ? (
        <div className="space-y-3" aria-live="polite">
          {answer.gate ? <p className="text-base text-warn">{answer.gate}</p> : null}
          {answer.stale ? <p className="text-sm text-warn">أرقام ميتا قديمة: الحكم تقريبي، وجولة الليل ما بتنفّذ عليها.</p> : null}
          {!answer.gate ? (
            <p className="text-base text-fg">
              {nf.format(answer.total)} مجموعة · ناجح {nf.format(answer.counts.success)} · مظلوم {nf.format(answer.counts.wronged)} · فاشل {nf.format(answer.counts.failed)} · بلا حكم {nf.format(answer.counts.none)}
              {answer.counts.stop ? ` · رح ينوقّف ${nf.format(answer.counts.stop)}` : ""}
              {answer.counts.stopHeld ? ` · ${nf.format(answer.counts.stopHeld)} ضلّوا لأنو المجموعة بدها تبقى فيها فيديوهات` : ""}
            </p>
          ) : null}
          {answer.capped ? <p className="text-sm text-fg-muted">فيه مجموعات أكتر من اللي انعرض: أول {nf.format(answer.groups.length)}.</p> : null}
          <VerdictLayers groups={answer.groups} />
        </div>
      ) : null}
    </div>
  );
}
