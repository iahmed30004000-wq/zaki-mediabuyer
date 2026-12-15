"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select, Textarea } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { defaultFileOf, targetCountryWord, targetWords, targetsFromLines, type SheetFile, type SheetFileDef, type SheetTarget } from "@/core/sheet-target";
import { callJson } from "@/lib/call";

export interface SheetTargetsProps {
  jobKey: string;
  /** the countries that each need an entry (the task's own; `all` for «عام»; none while it has no country) */
  need: string[];
  targets: SheetTarget[];
  /** a step of the task puts its result in a sheet: the file and tab are then asked for */
  asked: boolean;
  /** the owner edits; everybody else reads */
  canEdit: boolean;
  /** the owner's list of sheet files (name + link) */
  files: SheetFileDef[];
}

/** «ملف ونتيجة الشيت»: which Google file and which tab the result of the task is written in — one entry for each country of the task. The site does not write to the sheets; this only says where. */
export function SheetTargets({ jobKey, need, targets, asked, canEdit, files }: SheetTargetsProps) {
  const router = useRouter();
  const { toast } = useToast();
  const countries = need.length ? need : [...new Set(targets.map((t) => t.country))];
  const initial = (c: string) => ({ file: (targets.find((t) => t.country === c)?.file ?? defaultFileOf(c)) as SheetFile, tabs: targets.filter((t) => t.country === c).map((t) => t.tab).join("\n") });
  const [state, setState] = useState<Record<string, { file: SheetFile; tabs: string }>>(() => Object.fromEntries(countries.map((c) => [c, initial(c)])));
  const [busy, setBusy] = useState(false);
  const wanted = countries.flatMap((c) => targetsFromLines(c, state[c]?.file ?? defaultFileOf(c), state[c]?.tabs ?? ""));
  const key = (t: readonly SheetTarget[]) => JSON.stringify(t.map((x) => `${x.country}/${x.file}/${x.tab}`).sort());
  const dirty = key(wanted) !== key(targets);

  async function save() {
    setBusy(true);
    const r = await callJson(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", body: { sheetTargets: wanted } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    toast("انحفظ", "success");
    router.refresh();
  }

  if (!canEdit && !targets.length && !asked) return null;
  return (
    <div className="space-y-3 rounded-card border border-border bg-surface-1 p-4" data-tour="sheet-targets">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-base font-extrabold text-fg">ملف ونتيجة الشيت</h3>
        {asked && !targets.length ? <Pill tone="warn">ناقص</Pill> : null}
      </div>
      {!canEdit ? (
        targets.length ? (
          <ul className="space-y-1">
            {targets.map((t) => (
              <li key={`${t.country}/${t.file}/${t.tab}`} className="text-base text-fg">
                <span className="font-semibold">{targetCountryWord(t.country)}</span> · {targetWords(t, files)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-fg-muted">لسا ما انكتب وين بتنحط النتيجة بالشيت.</p>
        )
      ) : countries.length ? (
        <div className="space-y-4">
          <p className="text-base leading-7 text-fg-muted">وين بتكتب المهمة نتيجتها بالشيت: الملف وجوّاته اسم التاب (تاب بكل سطر). الموقع ما بيكتب على الشيت، ميوز هي اللي بتكتب.</p>
          {countries.map((c) => (
            <div key={c} className="space-y-2">
              {countries.length > 1 ? <p className="text-base font-semibold text-fg">{targetCountryWord(c)}</p> : null}
              <Field label="الملف">
                <Select value={state[c]?.file ?? defaultFileOf(c)} onChange={(e) => setState({ ...state, [c]: { file: e.target.value as SheetFile, tabs: state[c]?.tabs ?? "" } })}>
                  {files.some((f) => f.key === (state[c]?.file ?? defaultFileOf(c))) ? null : (
                    <option value={state[c]?.file ?? defaultFileOf(c)} disabled>
                      ملف انشال من القايمة
                    </option>
                  )}
                  {files.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="التاب">
                <Textarea rows={2} value={state[c]?.tabs ?? ""} onChange={(e) => setState({ ...state, [c]: { file: state[c]?.file ?? defaultFileOf(c), tabs: e.target.value } })} />
              </Field>
            </div>
          ))}
          <Button size="sm" loading={busy} disabled={!dirty} onClick={() => void save()}>
            احفظ
          </Button>
        </div>
      ) : (
        <p className="text-base text-fg-muted">حدّد بلد المهمة أول (فوق، «وين بتشتغل»)، وبعدين بتكتب الملف والتاب.</p>
      )}
    </div>
  );
}
