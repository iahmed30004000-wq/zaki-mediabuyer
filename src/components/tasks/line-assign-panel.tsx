"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { LINE_GENERAL, LINE_GENERAL_WORDS } from "@/core/business-lines";
import { callJson } from "@/lib/call";

export interface LineAssignItem {
  key: string;
  number: number | null;
  name: string;
  who: string;
}

/** the most tasks one request carries (the door's own cap) */
const BATCH = 60;

interface Answer {
  done?: number;
  failed?: { key: string; error: string }[];
}

/**
 * «بدها خط» (v7 · 9-C): the tasks that carry no line. The owner picks one line (or «عام») for one row, or for the rows he ticked; a task that has a line is never touched from here. Anybody else reads the list. The site gives no task a line by itself.
 */
export function LineAssignPanel({ items, offered, canAssign }: { items: LineAssignItem[]; offered: { key: string; nameAr: string }[]; canAssign: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(list: LineAssignItem[], line: string) {
    if (!line || !list.length) return;
    setBusy(true);
    // the door takes at most BATCH tasks at once: «الكل» on a long list goes in batches, one after the other, and stops at the first request that fails
    let done = 0;
    let firstFailure = "";
    let failedCount = 0;
    for (let i = 0; i < list.length; i += BATCH) {
      const r = await callJson<Answer>("/api/lines/assign", { method: "POST", body: { keys: list.slice(i, i + BATCH).map((x) => x.key), lines: [line] } });
      if (!r.ok) {
        firstFailure = r.error ?? "صار خطأ";
        failedCount += list.length - i;
        break;
      }
      done += r.data?.done ?? 0;
      for (const f of r.data?.failed ?? []) (failedCount++, (firstFailure ||= f.error));
    }
    setBusy(false);
    if (failedCount) toast(`${done ? `انحدّد ${done} و` : ""}${failedCount} ما انحدّد: ${firstFailure}`, "error");
    else toast(`انحدّد الخط لـ ${done}`, "success");
    setPicked(new Set());
    router.refresh();
  }

  if (!items.length) return <EmptyState title="كل المهام إلها خط" hint="ما في شي بدها خط." />;
  const tick = (k: string) => setPicked((p) => (p.has(k) ? new Set([...p].filter((x) => x !== k)) : new Set([...p, k])));
  const chosen = items.filter((i) => picked.has(i.key));
  const options = [...offered.map((o) => ({ key: o.key, label: o.nameAr })), { key: LINE_GENERAL, label: LINE_GENERAL_WORDS }];
  return (
    <section className="space-y-3" aria-label="بدها خط">
      <p className="text-base text-fg-muted">هدول المهام ما إلها خط. اختار خط من خطوطك، أو «عام» إذا بتخدمهم كلهم، لكل واحدة أو للمختارين (بخط واحد؛ اللي بتخدم أكتر من خط عدّلها من صفحتها). الخط عنوان وفلتر بس: ما بيغيّر شي بشغل المهمة. {canAssign && !offered.length ? "ما في خطوط لسا: ضيفها من الإعدادات ← متقدّم ← خطوط العمل." : ""}</p>
      {canAssign ? (
        <div className="flex flex-wrap items-center gap-2">
          <Checkbox label="الكل" checked={picked.size === items.length} onChange={() => setPicked(picked.size === items.length ? new Set() : new Set(items.map((i) => i.key)))} />
          <Select aria-label="الخط للمختارين" value={bulk} onChange={(e) => setBulk(e.target.value)} className="w-44">
            <option value="">اختار الخط</option>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </Select>
          <Button size="sm" loading={busy} disabled={!bulk || !chosen.length} onClick={() => void send(chosen, bulk)}>
            {chosen.length ? `حدّد الخط للمختارين (${chosen.length})` : "حدّد الخط للمختارين"}
          </Button>
        </div>
      ) : null}
      <ul className="divide-y divide-border rounded-card border border-border bg-surface-1">
        {items.map((i) => (
          <li key={i.key} className="flex flex-wrap items-center gap-3 px-4 py-2">
            {canAssign ? <Checkbox aria-label={i.name} checked={picked.has(i.key)} onChange={() => tick(i.key)} /> : null}
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold text-fg">
                {i.number !== null ? `#${String(i.number).padStart(2, "0")} ` : ""}
                {i.name}
              </div>
              <div className="text-base text-fg-muted">{i.who}</div>
            </div>
            <Pill>بلا خط</Pill>
          </li>
        ))}
      </ul>
    </section>
  );
}
