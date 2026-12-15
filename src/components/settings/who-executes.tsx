"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import { CHOICE_AR, CHOICE_HINT, DEFAULT_MAX_ITEMS, GROUPS, LOCKED, MAX_ITEMS_LIMIT, type Choice, type ChoiceMode, type Choices, type EDITABLE } from "@/core/who-executes";

const ORDER: ChoiceMode[] = ["level", "own", "own_except", "suggest"];
const OPTIONS = ORDER.map((value) => ({ value, label: CHOICE_AR[value] }));

/**
 * «مين بينفّذ»: for each kind of action the owner picks who does it — the site by itself, the site by itself except above a limit, or the site only proposes.
 * Every row starts «حسب مستوى الحساب» (today's table, nothing widened). Making the site do more by itself asks first; going back to proposing is one tap.
 */
export function WhoExecutes({ rows, choices, canEdit }: { rows: typeof EDITABLE; choices: Choices; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [asking, setAsking] = useState<{ kind: string; title: string; choice: Choice } | null>(null);
  const [busy, setBusy] = useState(false);
  const [limits, setLimits] = useState<Record<string, string>>({});

  async function save(kind: string, choice: Choice) {
    setBusy(true);
    try {
      const r = await callJson("/api/autonomy/choices", { method: "POST", body: { kind, mode: choice.mode, ...(choice.maxItems ? { maxItems: choice.maxItems } : {}) } });
      if (!r.ok) return toast(r.error ?? "ما زبط", "error");
      toast("انحفظ", "success");
      setAsking(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function pick(kind: string, title: string, mode: ChoiceMode, current: Choice | undefined) {
    if (!canEdit || busy || (current?.mode ?? "level") === mode) return;
    const typed = Number(limits[kind]);
    const maxItems = mode === "own_except" ? (Number.isInteger(typed) && typed >= 1 && typed <= MAX_ITEMS_LIMIT ? typed : (current?.maxItems ?? DEFAULT_MAX_ITEMS)) : undefined;
    const choice: Choice = maxItems ? { mode, maxItems } : { mode };
    // letting the site do more by itself is the owner's own act: it asks first. Back to «بيقترح» or to today's is one tap.
    if (mode === "own" || mode === "own_except") setAsking({ kind, title, choice });
    else void save(kind, choice);
  }

  return (
    <div className="space-y-5">
      {GROUPS.map((g) => {
        const here = rows.filter((r) => r.group === g.key);
        return (
          <section key={g.key} className="space-y-2" aria-label={g.title}>
            <h3 className="text-base font-extrabold text-fg">{g.title}</h3>
            {here.length ? (
              <ul className="divide-y divide-border rounded-card border border-border">
                {here.map((r) => {
                  const c = choices[r.kind];
                  const mode: ChoiceMode = c?.mode ?? "level";
                  return (
                    <li key={r.kind} className="space-y-2 px-4 py-3">
                      <p className="text-base font-semibold text-fg">{r.title}</p>
                      <p className="text-sm text-fg-muted">{r.what}</p>
                      <Segmented label={`مين بينفّذ: ${r.title}`} value={mode} onChange={(m) => pick(r.kind, r.title, m, c)} options={OPTIONS} className="flex-wrap" />
                      {mode === "own_except" ? (
                        <Field label="بيستنى موافقتك إذا التغيير فيه أكتر من (بند)">
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={MAX_ITEMS_LIMIT}
                            disabled={!canEdit}
                            defaultValue={c?.maxItems ?? DEFAULT_MAX_ITEMS}
                            onChange={(e) => setLimits((l) => ({ ...l, [r.kind]: e.target.value }))}
                            onBlur={() => {
                              const n = Number(limits[r.kind]);
                              if (limits[r.kind] !== undefined && Number.isInteger(n) && n >= 1 && n <= MAX_ITEMS_LIMIT && n !== c?.maxItems) void save(r.kind, { mode: "own_except", maxItems: n });
                            }}
                          />
                        </Field>
                      ) : null}
                      <p className="text-sm text-fg-muted">{CHOICE_HINT[mode]}</p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-fg-muted">{g.empty}</p>
            )}
          </section>
        );
      })}

      <section className="space-y-2" aria-label="ما بتتغيّر">
        <h3 className="text-base font-extrabold text-fg">ما بتتغيّر</h3>
        <ul className="divide-y divide-border rounded-card border border-border">
          {LOCKED.map((l) => (
            <li key={l.kind} className="flex min-h-12 items-center gap-3 px-4 py-3">
              <Lock className="size-5 shrink-0 text-fg-muted" aria-hidden />
              <span className="min-w-0 flex-1 text-base text-fg">{l.title}</span>
              <Pill tone="neutral">{l.fixed}</Pill>
            </li>
          ))}
        </ul>
        <p className="text-sm text-fg-muted">الموافقة بتصير من الموقع بس، أبداً مش من تيليجرام. وإيقاف بيعمله شخص بإيدو بيمشي فوراً مهما كانت الاختيارات.</p>
      </section>

      <Modal open={!!asking} title="بتخلّي الموقع ينفّذ لحاله؟" onClose={() => (busy ? undefined : setAsking(null))}>
        {asking ? (
          <div className="space-y-3">
            <p className="text-base leading-7 text-fg">«{asking.title}»: بعد هيك الموقع بينفّذها لحاله لما قاعدة أو مهمة بالموقع تقترحها وتطلع سليمة بالتجربة، بدون ما يستنى موافقتك. اقتراحات الوكلاء بتضل تستنى موافقتك. بتقدر ترجّعها لـ«بيقترح» بضغطة.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="md" loading={busy} onClick={() => void save(asking.kind, asking.choice)}>
                أيوه، لحاله
              </Button>
              <Button size="md" variant="secondary" disabled={busy} onClick={() => setAsking(null)}>
                لا
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
