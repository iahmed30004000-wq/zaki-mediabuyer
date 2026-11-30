"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Pill } from "@/components/ui/pill";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Status {
  linked: boolean;
  urlOk: boolean;
  claude: { on: boolean; tasks: number };
  muse: { on: boolean; tasks: number };
  lastHour: number;
  perHour: number;
  today: number;
  dailyCap: number | null;
  last: { id: string; name: string; status: string; note: string | null; at: string; sessionUrl: string | null }[];
}

const WORD: Record<string, { word: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  sent: { word: "انبعت", tone: "ok" },
  sending: { word: "عم ينبعت", tone: "neutral" },
  retry: { word: "ناطر", tone: "warn" },
  unknown: { word: "ما وصل رد", tone: "warn" },
  failed: { word: "انرفض", tone: "danger" },
};
const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** «منفّذ Claude» (A16): the two switches «the site runs the tasks», how many runs were sent, and what became of the last ones. The address and the token are typed above, in «المفاتيح والروابط». */
export function RoutinePanel() {
  const { toast } = useToast();
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await safeFetch("/api/routine");
    if (r.ok) setS((await r.json()) as Status);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function flip(agent: "claude" | "muse", on: boolean) {
    setBusy(true);
    try {
      const r = await safeFetch("/api/routine", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ agent, on }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; switched?: number };
      if (!r.ok) toast(d.error ?? "صار خطأ", "error");
      else toast(on ? `الموقع صار يشغّل ${d.switched ?? 0} مهمة` : `رجعت ${d.switched ?? 0} مهمة متل ما كانت`, "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!s) return <p className="text-base text-fg-muted">عم نقرا…</p>;
  const rows = [
    { agent: "claude" as const, title: "الموقع يشغّل مهام Claude بمواعيدها", hint: s.linked ? (s.urlOk ? "كل موعد بينبعت للمنفّذ مرة وحدة." : "العنوان مش عنوان منفّذ Claude.") : "الصق العنوان والتوكن فوق بسطر «منفّذ Claude» أول." },
    { agent: "muse" as const, title: "الموقع يطلب مهام ميوز بمواعيدها", hint: "ميوز بتقرا الطلبات كل نص ساعة. شغّله بعد ما تنربط، وإلا بتطلع «ميوز ما استلم»." },
  ];
  return (
    <Panel className="space-y-3">
      {rows.map((r) => (
        <div key={r.agent} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-semibold text-fg">{r.title}</p>
            <p className="text-sm text-fg-muted">
              {r.hint}
              {s[r.agent].on ? ` · ${s[r.agent].tasks} مهمة تحوّلت` : ""}
            </p>
          </div>
          <Switch checked={s[r.agent].on} label={r.title} disabled={busy} onCheckedChange={(on) => void flip(r.agent, on)} />
        </div>
      ))}
      <p className="text-base text-fg">
        آخر ساعة: <span dir="ltr" className="tabular-nums">{s.lastHour}</span> من <span dir="ltr" className="tabular-nums">{s.perHour}</span> · اليوم: <span dir="ltr" className="tabular-nums">{s.today}</span>
        {s.dailyCap === null ? " (ما حطّيت حد لليوم)" : ` من ${s.dailyCap} · باقي ${Math.max(0, s.dailyCap - s.today)}`}
      </p>
      {s.last.length ? (
        <ul className="m-0 list-none divide-y divide-border p-0" aria-label="آخر الطلبات للمنفّذ">
          {s.last.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-base text-fg">{l.name}</span>
                <span className="block text-sm text-fg-muted">
                  {when(l.at)}
                  {l.note ? ` · ${l.note}` : ""}
                </span>
              </span>
              {l.sessionUrl ? (
                <a href={l.sessionUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm text-accent hover:underline">
                  افتح الجلسة
                </a>
              ) : null}
              <Pill tone={WORD[l.status]?.tone ?? "neutral"}>{WORD[l.status]?.word ?? l.status}</Pill>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-muted">لسا ما انبعت ولا طلب.</p>
      )}
    </Panel>
  );
}
