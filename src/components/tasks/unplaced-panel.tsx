"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import type { CountryOption } from "@/core/country-scope";
import { planSplit } from "@/core/country-split";
import { callJson } from "@/lib/call";
import { COUNTRY_URL } from "@/lib/country-urls";

export interface UnplacedItem {
  type: "job" | "task";
  key: string;
  number: number | null;
  name: string;
  /** what is written now, as words ("" when nothing) */
  written: string;
  why: "empty" | "many";
  who: string;
  /** what is written now, as codes (the button that splits a task of exactly two countries reads them) */
  countries: string[];
}

interface Answer {
  done?: number;
  failed?: { type: string; key: string; error: string }[];
  made?: { goalsLeft: number }[];
}

const idOf = (i: { type: string; key: string }) => `${i.type}:${i.key}`;

/**
 * «بدها تحديد بلد» (T11 · D179): the jobs and the people's tasks that say no country, or two or more. Nothing here is guessed or split: the owner picks ONE country (or «عام») for one row, or for the rows he ticked. Anybody else reads the list.
 * A task that says two countries keeps both until the owner picks one.
 */
export function UnplacedPanel({ items, options, canAssign }: { items: UnplacedItem[]; options: CountryOption[]; canAssign: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);
  // T11 · D187: the task the owner pressed «اقسمها لمهمتين» on, waiting for his confirm
  const [splitting, setSplitting] = useState<UnplacedItem | null>(null);
  const nameOf = (key: string) => options.find((o) => o.key === key)?.label ?? key;

  async function send(list: UnplacedItem[], country: string) {
    if (!country || !list.length) return;
    setBusy(true);
    const r = await callJson<Answer>(COUNTRY_URL.assign, { method: "POST", body: { items: list.map((i) => ({ type: i.type, key: i.key })), country } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    const failed = r.data?.failed ?? [];
    if (failed.length) toast(`${failed.length} ما انحدّدت: ${failed[0]!.error}`, "error");
    else toast(`انحدّد البلد لـ ${r.data?.done ?? list.length}`, "success");
    setPicked(new Set());
    router.refresh();
  }

  async function split(it: UnplacedItem) {
    setBusy(true);
    const r = await callJson<Answer>(COUNTRY_URL.split, { method: "POST", body: { items: [{ type: it.type, key: it.key }], confirm: true } });
    setBusy(false);
    setSplitting(null);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    const failed = r.data?.failed ?? [];
    if (failed.length) return toast(`ما انقسمت: ${failed[0]!.error}`, "error");
    const goals = r.data?.made?.[0]?.goalsLeft ?? 0;
    toast(goals ? `انقسمت لمهمتين. ${goals} هدف ضلّ مع المهمة الأصلية` : "انقسمت لمهمتين، والأصلية انحطّت بالأرشيف", "success");
    router.refresh();
  }

  if (!items.length) return <EmptyState title="كل المهام إلها بلد" hint="ما في شي بدها تحديد." />;
  const tick = (i: UnplacedItem) => setPicked((p) => (p.has(idOf(i)) ? new Set([...p].filter((x) => x !== idOf(i))) : new Set([...p, idOf(i)])));
  const chosen = items.filter((i) => picked.has(idOf(i)));
  return (
    <section className="space-y-3" aria-label="بدها تحديد بلد">
      <p className="text-base text-fg-muted">هدول ما بيطلعوا تحت أي بلد لأنو ما إلهم بلد، أو مكتوب إلهم أكتر من بلد. اختار بلد واحد أو «عام» لكل واحدة. اللي مكتوب إلها بلدين بتضل متل ما هي لحد ما تختار أو تقسمها لمهمتين (بعد ما تأكّد).</p>
      {canAssign ? (
        <div className="flex flex-wrap items-center gap-2">
          <Checkbox label="الكل" checked={picked.size === items.length} onChange={() => setPicked(picked.size === items.length ? new Set() : new Set(items.map(idOf)))} />
          <Select aria-label="البلد للمختارين" value={bulk} onChange={(e) => setBulk(e.target.value)} className="w-44">
            <option value="">اختار البلد</option>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </Select>
          <Button size="sm" loading={busy} disabled={!bulk || !chosen.length} onClick={() => void send(chosen, bulk)}>
            {chosen.length ? `حدّد البلد للمختارين (${chosen.length})` : "حدّد البلد للمختارين"}
          </Button>
        </div>
      ) : null}
      <ul className="divide-y divide-border rounded-card border border-border bg-surface-1">
        {items.map((i) => (
          <li key={idOf(i)} className="flex flex-wrap items-center gap-3 px-4 py-2">
            {canAssign ? <Checkbox aria-label={i.name} checked={picked.has(idOf(i))} onChange={() => tick(i)} /> : null}
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold text-fg">
                {i.number !== null ? `#${String(i.number).padStart(2, "0")} ` : ""}
                {i.name}
              </div>
              <div className="text-base text-fg-muted">
                {i.type === "job" ? "مهمة" : "مهمة شخص"} · {i.who}
                {i.why === "many" ? ` · مكتوب إلها: ${i.written}` : ""}
              </div>
            </div>
            <Pill tone={i.why === "many" ? "warn" : "neutral"}>{i.why === "many" ? "أكتر من بلد" : "بلا بلد"}</Pill>
            {canAssign && planSplit({ name: i.name, countries: i.countries, nameOf }).ok ? (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => setSplitting(i)}>
                اقسمها لمهمتين
              </Button>
            ) : null}
            {canAssign ? (
              <Select aria-label={`بلد ${i.name}`} value="" disabled={busy} onChange={(e) => void send([i], e.target.value)} className="w-40">
                <option value="">اختار البلد</option>
                {options.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </Select>
            ) : null}
          </li>
        ))}
      </ul>
      <SplitConfirm item={splitting} nameOf={nameOf} busy={busy} onCancel={() => setSplitting(null)} onConfirm={(it) => void split(it)} />
    </section>
  );
}

/** The confirm before a task is split in two: says the two names, what each keeps, and that the original is put away (not deleted). */
function SplitConfirm({ item, nameOf, busy, onCancel, onConfirm }: { item: UnplacedItem | null; nameOf: (key: string) => string; busy: boolean; onCancel: () => void; onConfirm: (it: UnplacedItem) => void }) {
  const plan = item ? planSplit({ name: item.name, countries: item.countries, nameOf }) : null;
  return (
    <Dialog open={!!item} onOpenChange={(o) => (o ? undefined : onCancel())}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>تقسم «{item?.name}» لمهمتين؟</DialogTitle>
          <DialogDescription>كل مهمة ببلد واحد، وبتاخد كل خطوات الأصلية وقواعدها وورقتها.</DialogDescription>
        </DialogHeader>
        {plan?.ok ? (
          <ul className="space-y-1 px-4 text-base text-fg">
            {plan.parts.map((p) => (
              <li key={p.country}>{p.name}</li>
            ))}
          </ul>
        ) : null}
        <p className="px-4 text-base text-fg-muted">الأصلية بتنحط بالأرشيف (ما بتنحذف). وما بتنقسم لحالها: هالزر إلك بس.</p>
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            لا
          </Button>
          <Button loading={busy} onClick={() => item && onConfirm(item)}>
            أيوه، اقسمها
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
