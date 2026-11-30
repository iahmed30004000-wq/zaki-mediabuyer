"use client";

import { useCallback, useEffect, useState } from "react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface State {
  card: boolean;
  linked?: boolean;
  lines: { id: string; at: string; who: string | null; text: string }[];
  why?: string;
  cards: { id: string; title: string }[];
}

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** The card behind a person's task: its «السجل» from Workspace, read when the task is opened. A task with no card can be linked to one that exists. */
export function CardLog({ taskId, onLinked }: { taskId: string; onLinked: () => void }) {
  const { toast } = useToast();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch(`/api/tasks/${taskId}/workspace`);
    if (r.ok) setS((await r.json()) as State);
  }, [taskId]);
  useEffect(() => {
    setS(null);
    void load();
  }, [load]);

  async function link(cardId: string) {
    if (!cardId) return;
    setBusy(true);
    try {
      const r = await safeFetch(`/api/tasks/${taskId}/workspace`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardId }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      toast("انربطت بالكرت", "success");
      await load();
      onLinked();
    } finally {
      setBusy(false);
    }
  }

  if (!s) return null;
  if (!s.card)
    return s.cards.length ? (
      <Field label="اربط بكرت موجود بالورك سبيس">
        <Select value="" disabled={busy} onChange={(e) => void link(e.target.value)}>
          <option value="">اختار كرت</option>
          {s.cards.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </Select>
      </Field>
    ) : null;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="text-sm font-semibold text-fg-muted">السجل (من الورك سبيس)</p>
      {s.why ? <p className="text-sm text-fg-muted">{s.why}</p> : null}
      {s.linked === false ? <p className="text-sm text-fg-muted">السجل بيطلع بعد المفتاح الجديد.</p> : null}
      {s.lines.length ? (
        <ul className="m-0 list-none space-y-1 p-0">
          {s.lines.map((l) => (
            <li key={l.id} className="text-sm text-fg">
              {l.text}
              <span className="text-fg-muted">{` · ${l.who ? `${l.who} · ` : ""}${when(l.at)}`}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
