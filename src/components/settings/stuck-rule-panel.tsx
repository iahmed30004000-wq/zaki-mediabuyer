"use client";

import { useCallback, useEffect, useState } from "react";
import { Num } from "@/components/mb/num";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Loaded {
  setting: { on: boolean; cap: number | null; fix: "claude" | "propose" | null };
  active: boolean;
  would: number;
  opened: number;
}

/**
 * «الخطوة الواقفة بتروح لـClaude» (v7 · step 3-B): when a step stops while its doer is awake, the site asks Claude by itself — to do the step, find why it stopped, and fix it or say who must. It starts OFF: it only COUNTS what it would have
 * sent until the owner switches it on. It starts with a small daily number and the careful way (Claude proposes, the fix waits for his press); he changes both here. Whatever the choice, a fix never touches money, Meta, ad rules, who runs the task, or keys.
 */
export function StuckRulePanel() {
  const { toast } = useToast();
  const [d, setD] = useState<Loaded | null>(null);
  const [cap, setCap] = useState("");
  const [fix, setFix] = useState<"claude" | "propose" | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/tasks/stuck-rule");
    if (!r.ok) return;
    const j = (await r.json()) as Loaded;
    setD(j);
    setOn(j.setting.on);
    setCap(j.setting.cap === null ? "" : String(j.setting.cap));
    setFix(j.setting.fix);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!d) return null;

  async function save() {
    const n = cap.trim() === "" ? null : Number(cap);
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 200)) return toast("الرقم من 1 لـ200", "error");
    setBusy(true);
    try {
      const r = await safeFetch("/api/tasks/stuck-rule", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on, cap: n, fix }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast("انحفظت", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-base font-bold text-fg">الخطوة الواقفة بتروح لـClaude</p>
      <p className="text-base text-fg-muted">
        لما خطوة بتوقف والمنفّذ صاحي، الموقع بيطلب من Claude: ينفّذ الخطوة، يلاقي ليش وقفت، ويصلّحها أو يقول مين لازم. بيفتح طلب واحد بس لكل خطوة، ونفس الخطوة لو وقفت تاني بتنضم للمشكلة المفتوحة. التصليح ما بيلمس مصاري ولا ميتا ولا قواعد الإعلانات ولا مين بينفّذ المهمة ولا المفاتيح.
      </p>
      <div className="flex items-center gap-3">
        <Switch checked={on} onCheckedChange={setOn} label="شغّل القاعدة" />
        <span className="text-base text-fg">{d.active ? "شغّالة" : on ? "انحفظ، بس لسا ما اشتغل: اضغط احفظ" : "طافية: بتعدّ بس"}</span>
      </div>
      <Field label="أكتر عدد طلبات باليوم">
        <Input type="number" min={1} max={200} step="1" dir="ltr" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="اكتب رقمك" />
      </Field>
      <div className="space-y-1">
        <p className="text-base font-semibold text-fg">لو Claude لقي السبب</p>
        <Radio name="stuck-fix" label="يصلّح اللي مفتاحه بيسمحله فيه، ويسجّل قبل وبعد" checked={fix === "claude"} onChange={() => setFix("claude")} />
        <Radio name="stuck-fix" label="يقترح التصليح وبيستنى ضغطتك" checked={fix === "propose"} onChange={() => setFix("propose")} />
      </div>
      <p className="text-base text-fg-muted">
        اليوم: كان رح يروح <Num value={d.would} term="stuckWould" /> خطوة لـClaude، وراح فعلاً <Num value={d.opened} term="stuckOpened" />.
      </p>
      <Button size="sm" loading={busy} onClick={() => void save()}>
        احفظ
      </Button>
    </Panel>
  );
}
