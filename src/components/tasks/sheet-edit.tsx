"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  RESULT_KINDS,
  RESULT_KIND_WORDS,
  MAX_JOB_RULES,
  MAX_STEP_RULES,
  whoWords,
  type ResultKind,
} from "@/core/job-sheet";
import type { WfGraph, WfNode } from "@/core/workflow";
import { callJson } from "@/lib/call";

export interface SheetEditProps {
  jobKey: string;
  version: number;
  graph: WfGraph;
  rules: string | null;
  expectedMin: number | null;
  /** the directory (data): who can start a step or get it handed over */
  people: { key: string; name: string; kind: "person" | "agent" }[];
  /** the topic names of the Telegram register (settings) */
  topics: string[];
}

interface StepDraft {
  startedBy: string;
  handoffTo: string;
  kind: "" | ResultKind;
  name: string;
  ref: string;
  min: string;
  rules: string;
}

const draftOf = (n: WfNode): StepDraft => ({
  startedBy: n.startedBy ?? "",
  handoffTo: n.handoffTo ?? "",
  kind: n.resultTo?.kind ?? "",
  name: n.resultTo?.name ?? "",
  ref: n.resultTo?.ref ?? "",
  min: n.expectedMin ? String(n.expectedMin) : "",
  rules: n.rules ?? "",
});

/** A node with its sheet fields from the draft: a field left empty is taken off (never written as an empty word). */
function applyDraft(n: WfNode, d: StepDraft): WfNode {
  const {
    startedBy: _a,
    handoffTo: _b,
    resultTo: _c,
    expectedMin: _d,
    rules: _e,
    ...rest
  } = n;
  void [_a, _b, _c, _d, _e];
  const min = Number(d.min);
  return {
    ...rest,
    ...(d.startedBy ? { startedBy: d.startedBy } : {}),
    ...(d.handoffTo ? { handoffTo: d.handoffTo } : {}),
    ...(d.kind && d.name.trim()
      ? {
          resultTo: {
            kind: d.kind,
            name: d.name.trim(),
            ...(d.ref.trim() ? { ref: d.ref.trim() } : {}),
          },
        }
      : {}),
    ...(d.min.trim() && Number.isInteger(min) && min > 0
      ? { expectedMin: min }
      : {}),
    ...(d.rules.trim() ? { rules: d.rules.trim() } : {}),
  };
}

/** «عدّل الورقة» (the owner only): the sheet's fields, step by step. A change to the sheet alone does not make a new version of the steps. */
export function SheetEdit({
  jobKey,
  version,
  graph,
  rules,
  expectedMin,
  people,
  topics,
}: SheetEditProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [jobRules, setJobRules] = useState(rules ?? "");
  const [jobMin, setJobMin] = useState(expectedMin ? String(expectedMin) : "");
  const [drafts, setDrafts] = useState<Record<string, StepDraft>>(() =>
    Object.fromEntries(graph.nodes.map((n) => [n.id, draftOf(n)])),
  );
  // opening starts from what the page has now (an agent may have written to the sheet meanwhile)
  const show = () => {
    setJobRules(rules ?? "");
    setJobMin(expectedMin ? String(expectedMin) : "");
    setDrafts(Object.fromEntries(graph.nodes.map((n) => [n.id, draftOf(n)])));
    setOpen(true);
  };
  const set = (id: string, patch: Partial<StepDraft>) =>
    setDrafts((all) => ({ ...all, [id]: { ...all[id]!, ...patch } }));
  const names = Object.fromEntries(people.map((p) => [p.key, p.name]));
  const persons = people.filter((p) => p.kind === "person");

  async function save() {
    setBusy(true);
    try {
      const min = Number(jobMin);
      const next: WfGraph = {
        ...graph,
        nodes: graph.nodes.map((n) =>
          applyDraft(n, drafts[n.id] ?? draftOf(n)),
        ),
      };
      const r = await callJson<{ gaps?: { text: string }[] }>(
        `/api/workflow/${encodeURIComponent(jobKey)}`,
        {
          method: "PATCH",
          body: {
            graph: next,
            rules: jobRules.trim() || null,
            expectedMin:
              jobMin.trim() && Number.isInteger(min) && min > 0 ? min : null,
            baseVersion: version,
          },
        },
      );
      if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
      toast(
        r.data?.gaps?.[0]?.text ?? "انحفظت الورقة",
        r.data?.gaps?.length ? "info" : "success",
      );
      setOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const known = (list: string[], v: string) =>
    v && !list.includes(v) ? [v] : [];
  const startOptions = [
    "claude",
    "muse",
    "site",
    ...persons.map((p) => `person:${p.key}`),
  ];
  const handOptions = [
    "site",
    "owner",
    ...people.map((p) => p.key).filter((k) => !["site", "owner"].includes(k)),
  ];

  return (
    <>
      <Button size="sm" variant="secondary" onClick={show}>
        عدّل الورقة
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>عدّل ورقة المهمة</SheetTitle>
            <SheetDescription>
              اللي بتتركه فاضي بيضل «—». تعديل الورقة لحالها ما بيغيّر خطوات
              المهمة ولا بيلغي «جرّب».
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-5">
            <Field
              label="قواعد المهمة (نصها الكامل)"
              hint={`الشروط والقواعد الخاصة فيها، لحد ${MAX_JOB_RULES} حرف. بلا أرقام زباين ولا مفاتيح.`}
            >
              <Textarea
                value={jobRules}
                maxLength={MAX_JOB_RULES}
                onChange={(e) => setJobRules(e.target.value)}
                rows={6}
              />
            </Field>
            <Field label="المدة المتوقعة للمهمة كاملة (بالدقايق)">
              <Input
                inputMode="numeric"
                value={jobMin}
                onChange={(e) =>
                  setJobMin(e.target.value.replace(/[^0-9]/g, ""))
                }
              />
            </Field>
            {graph.nodes.map((n, i) => {
              const d = drafts[n.id] ?? draftOf(n);
              return (
                <details
                  key={n.id}
                  className="rounded-xl border border-border bg-surface-1 px-4 py-3"
                >
                  <summary className="min-h-11 cursor-pointer text-base font-bold text-fg">
                    <span className="tabular-nums">{i + 1}</span> · {n.label}
                  </summary>
                  <div className="mt-3 space-y-4">
                    <Field label="مين بيبلّشها">
                      <Select
                        value={d.startedBy}
                        onChange={(e) =>
                          set(n.id, { startedBy: e.target.value })
                        }
                      >
                        <option value="">—</option>
                        {[
                          ...startOptions,
                          ...known(startOptions, d.startedBy),
                        ].map((v) => (
                          <option key={v} value={v}>
                            {whoWords(v, names)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    {n.type === "trigger" ? null : (
                      <>
                        <Field label="لمين بتسلّم بعدها">
                          <Select
                            value={d.handoffTo}
                            onChange={(e) =>
                              set(n.id, { handoffTo: e.target.value })
                            }
                          >
                            <option value="">—</option>
                            {[
                              ...handOptions,
                              ...known(handOptions, d.handoffTo),
                            ].map((v) => (
                              <option key={v} value={v}>
                                {whoWords(v, names)}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="وين بتكتب النتيجة">
                          <Select
                            value={d.kind}
                            onChange={(e) =>
                              set(n.id, {
                                kind: e.target.value as StepDraft["kind"],
                                name: "",
                              })
                            }
                          >
                            <option value="">—</option>
                            {RESULT_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {RESULT_KIND_WORDS[k]}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        {d.kind === "telegram_topic" ? (
                          <Field
                            label="اسم التوبيك"
                            hint="من الإعدادات ← الإشعارات ← تيليجرام. اسم مش مكتوب هناك بيظهر «ناقص»."
                          >
                            <Select
                              value={d.name}
                              onChange={(e) =>
                                set(n.id, { name: e.target.value })
                              }
                            >
                              <option value="">—</option>
                              {[...topics, ...known(topics, d.name)].map(
                                (t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ),
                              )}
                            </Select>
                          </Field>
                        ) : d.kind ? (
                          <>
                            <Field label="اسمه">
                              <Input
                                value={d.name}
                                maxLength={80}
                                onChange={(e) =>
                                  set(n.id, { name: e.target.value })
                                }
                              />
                            </Field>
                            <Field label="وين بالضبط (اختياري)">
                              <Input
                                value={d.ref}
                                maxLength={200}
                                onChange={(e) =>
                                  set(n.id, { ref: e.target.value })
                                }
                              />
                            </Field>
                          </>
                        ) : null}
                        <Field label="المدة المتوقعة (بالدقايق)">
                          <Input
                            inputMode="numeric"
                            value={d.min}
                            onChange={(e) =>
                              set(n.id, {
                                min: e.target.value.replace(/[^0-9]/g, ""),
                              })
                            }
                          />
                        </Field>
                        <Field label="قواعد الخطوة">
                          <Textarea
                            value={d.rules}
                            maxLength={MAX_STEP_RULES}
                            rows={4}
                            onChange={(e) =>
                              set(n.id, { rules: e.target.value })
                            }
                          />
                        </Field>
                      </>
                    )}
                  </div>
                </details>
              );
            })}
          </SheetBody>
          <SheetFooter>
            <Button block onClick={() => void save()} disabled={busy}>
              {busy ? "عم بحفظ…" : "احفظ الورقة"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
